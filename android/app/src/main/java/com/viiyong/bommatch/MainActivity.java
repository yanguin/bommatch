package com.viiyong.bommatch;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Looper;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.ValueCallback;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.webkit.WebViewAssetLoader;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * BOMMatch 移动版 WebView 壳（R1 路线：mobile/ 零改动渲染）。
 * 关键点：经 WebViewAssetLoader 以 https://appassets.androidplatform.net 提供 assets，
 * 使 mobile 页面运行在 https 源下（fetch / IndexedDB / crypto.subtle 全部可用，
 * 规避 file:// 源下 fetch 受限与 SHA-256 闸降级）。
 * assets 由 scripts/sync-android-assets.js 从 mobile/ + data/ 同步（APK 内置库即产品库）。
 */
public class MainActivity extends Activity {

    private static final int REQ_FILE_CHOOSER = 4001;
    private static final int REQ_SAVE_SPEC = 4002;

    // JS 桥安全边界（2026-12-23 P0-2）：仅 APK 内置 https 源可调用桥，仅官网与签名 PDF 域可下载
    private static final String APP_ORIGIN = "https://appassets.androidplatform.net";
    private static final String APP_PAGE_PREFIX = APP_ORIGIN + "/assets/mobile/";
    private static final int MAX_DOWNLOAD_BYTES = 20 * 1024 * 1024;  // 单份规格书 / 导出文件 20MB 上限
    private static final int MAX_HTML_BYTES = 2 * 1024 * 1024;       // 详情页 HTML 2MB 上限
    private static final int MAX_BASE64_LEN = 28 * 1024 * 1024;      // 20MB 二进制的 base64 长度上限
    private static final int MAX_TASKS_JSON_LEN = 256 * 1024;        // pickSpecSave 参数上限
    private static final int MAX_REDIRECTS = 5;

    private WebView web;
    private ValueCallback<Uri[]> pendingFileCallback;
    private String[] pendingSpecNames;
    private String[] pendingSpecUrls;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        final WebViewAssetLoader assetLoader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        web = new WebView(this);
        WebSettings st = web.getSettings();
        st.setJavaScriptEnabled(true);
        st.setDomStorageEnabled(true);   // localStorage（最近使用）与 IndexedDB（库持久化/命名规则导入）
        st.setDatabaseEnabled(true);
        st.setAllowFileAccess(false);    // 一律走 https 源，不开 file 访问
        // 规格书直接落盘桥：JS 侧 blob→base64 → MediaStore Downloads（2026-12-22 钦定，替代打开预览）
        web.addJavascriptInterface(new FileBridge(), "AndroidBridge");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                // 官网详情页 / 签名 PDF 由 Java 原生抓取并补 CORS 响应头（2026-12-24）：
                // appassets 源下 WebView fetch 官网会因缺 Access-Control-Allow-Origin 报 "Failed to fetch"，
                // 亦兜底 JS 桥未就绪时的浏览器下载路径；仍受 isAllowedUrl 白名单与字节上限约束。
                String target = request.getUrl() == null ? "" : request.getUrl().toString();
                if (isAllowedUrl(target) && !"POST".equalsIgnoreCase(request.getMethod())) {
                    return proxyAllowedRequest(target);
                }
                return assetLoader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                String scheme = url.getScheme() == null ? "" : url.getScheme();
                // 非 appassets 域（规格书页等外部链接）一律交给系统浏览器
                if (!"https".equals(scheme) || !Uri.parse(APP_ORIGIN).getHost().equals(url.getHost())) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, url));
                    } catch (Exception ignored) { }
                    return true;
                }
                return false;
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            // 命名规则页「＋ 导入」：<input type=file> 必须经 onShowFileChooser 才能弹出系统选择器
            // （缺此实现时 WebView 里点击无任何反应；桌面 E2E 由 Playwright 接管 file chooser 测不出此坑）
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> filePathCallback,
                                             FileChooserParams fileChooserParams) {
                if (pendingFileCallback != null) {
                    pendingFileCallback.onReceiveValue(null);
                }
                pendingFileCallback = filePathCallback;
                try {
                    Intent intent = fileChooserParams.createIntent();
                    intent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
                    startActivityForResult(intent, REQ_FILE_CHOOSER);
                } catch (Exception e) {
                    pendingFileCallback = null;
                    return false;
                }
                return true;
            }

            // window.open（单份规格书新窗口查看）→ 捕获目标 URL 交系统浏览器
            @Override
            public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, android.os.Message resultMsg) {
                final WebView hit = new WebView(view.getContext());
                final boolean[] released = {false};
                final Runnable release = () -> {
                    if (released[0]) return;
                    released[0] = true;
                    try { hit.destroy(); } catch (Exception ignored) { }
                };
                hit.setWebViewClient(new WebViewClient() {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                        Uri u = req.getUrl();
                        // P2-12：临时 WebView 用毕即销毁，外链同样受白名单约束
                        if (u != null && isAllowedUrl(u.toString())) {
                            try {
                                startActivity(new Intent(Intent.ACTION_VIEW, u));
                            } catch (Exception ignored) { }
                        }
                        v.post(release);
                        return true;
                    }
                });
                WebView.WebViewTransport t = (WebView.WebViewTransport) resultMsg.obj;
                t.setWebView(hit);
                resultMsg.sendToTarget();
                // 兜底：目标 URL 未触发加载时也要释放临时 WebView
                hit.postDelayed(release, 10000);
                return true;
            }
        });

        setContentView(web);
        web.loadUrl(APP_PAGE_PREFIX + "index.html");
    }

    /** 仅允许官网及其子域（与桌面 main.js isAllowedExternalUrl 同口径），拒绝 file/javascript/data 与 userinfo 混淆 */
    private static boolean isAllowedUrl(String raw) {
        if (raw == null || raw.isEmpty() || raw.length() > 4096) return false;
        Uri u;
        try { u = Uri.parse(raw); } catch (Exception e) { return false; }
        String scheme = u.getScheme() == null ? "" : u.getScheme().toLowerCase();
        String host = u.getHost() == null ? "" : u.getHost().toLowerCase();
        if (!"http".equals(scheme) && !"https".equals(scheme)) return false;
        if (u.getUserInfo() != null) return false;
        return "viiyong.com".equals(host) || host.endsWith(".viiyong.com");
    }

    /** 官网资源同源代理：补 CORS 头，使 appassets 源下 fetch 详情页与签名 PDF 不再因跨源被拒。 */
    private static WebResourceResponse proxyAllowedRequest(String url) {
        final boolean pdf = url.toLowerCase().contains(".pdf");
        final String mime = pdf ? "application/pdf" : "text/html; charset=utf-8";
        final java.util.Map<String, String> headers = new java.util.HashMap<>();
        headers.put("Access-Control-Allow-Origin", APP_ORIGIN);
        headers.put("Access-Control-Allow-Methods", "GET, OPTIONS");
        headers.put("Access-Control-Allow-Headers", "*");
        headers.put("Cache-Control", "no-store");
        try {
            byte[] bytes = httpGetBytes(url, 15000, pdf ? MAX_DOWNLOAD_BYTES : MAX_HTML_BYTES, null);
            return new WebResourceResponse(mime, "UTF-8", 200, "OK", headers,
                    new java.io.ByteArrayInputStream(bytes));
        } catch (Exception e) {
            String msg = e.getMessage() == null ? "代理请求失败" : e.getMessage();
            return new WebResourceResponse("text/plain; charset=utf-8", "UTF-8", 502, "Bad Gateway", headers,
                    new java.io.ByteArrayInputStream(msg.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
        }
    }

    /** JS 桥调用来源校验：当前页面必须仍为 APK 内置 https 源（仅可在主线程调用，web.getUrl 是 WebView 方法） */
    private boolean isTrustedOrigin() {
        String cur = web == null ? null : web.getUrl();
        return cur != null && cur.startsWith(APP_PAGE_PREFIX);
    }

    /**
     * @JavascriptInterface 运行在 JavaBridge 线程，禁止直接调用任何 WebView 方法。
     * 切回主线程取当前 URL 并同步等待结果，超时按不可信处理。
     */
    private boolean isTrustedOriginFromBridge() {
        if (Looper.myLooper() == Looper.getMainLooper()) return isTrustedOrigin();
        final AtomicReference<String> ref = new AtomicReference<>();
        final CountDownLatch latch = new CountDownLatch(1);
        runOnUiThread(() -> {
            try {
                ref.set(web == null ? null : web.getUrl());
            } finally {
                latch.countDown();
            }
        });
        try {
            if (!latch.await(2, TimeUnit.SECONDS)) return false;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return false;
        }
        String cur = ref.get();
        return cur != null && cur.startsWith(APP_PAGE_PREFIX);
    }

    /** 异常文案压成单行并限长，防 Java 堆栈灌入 UI 提示栏 */
    private static String briefErr(Throwable e) {
        if (e == null) return "未知错误";
        String msg = e.getMessage();
        if (msg == null || msg.isEmpty()) return e.getClass().getSimpleName();
        String oneLine = msg.replaceAll("[\\r\\n\\t]+", " ").trim();
        return oneLine.length() > 160 ? oneLine.substring(0, 160) : oneLine;
    }

    /** 文件名消毒：去路径分隔符/控制字符，防连续点，限长 120 */
    private static String sanitizeFileName(String name, String fallback) {
        if (name == null) return fallback;
        String s = name.trim().replaceAll("[\\\\/:*?\"<>|\\x00-\\x1F]", "_").replaceAll("\\.{2,}", ".");
        if (s.isEmpty() || ".".equals(s) || "..".equals(s)) return fallback;
        return s.length() > 120 ? s.substring(0, 120) : s;
    }

    /** 按扩展名给出 MIME（规格书 PDF / 导出 xlsx / csv，不再写死 application/pdf） */
    private static String mimeForName(String name) {
        String n = name == null ? "" : name.toLowerCase();
        if (n.endsWith(".xlsx")) return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
        if (n.endsWith(".xls")) return "application/vnd.ms-excel";
        if (n.endsWith(".csv")) return "text/csv";
        if (n.endsWith(".pdf")) return "application/pdf";
        return "application/octet-stream";
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_FILE_CHOOSER && pendingFileCallback != null) {
            Uri[] uris = null;
            if (resultCode == RESULT_OK && data != null && data.getClipData() != null) {
                int n = data.getClipData().getItemCount();
                uris = new Uri[n];
                for (int i = 0; i < n; i++) uris[i] = data.getClipData().getItemAt(i).getUri();
            } else if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                uris = new Uri[]{ data.getData() };
            }
            pendingFileCallback.onReceiveValue(uris);
            pendingFileCallback = null;
        } else if (requestCode == REQ_SAVE_SPEC) {
            final String[] names = pendingSpecNames;
            final String[] urls = pendingSpecUrls;
            pendingSpecNames = null;
            pendingSpecUrls = null;
            if (resultCode != RESULT_OK || data == null || data.getData() == null) {
                notifySpecSave(new JSONArray(), "已取消保存");
                return;
            }
            final Uri picked = data.getData();
            new Thread(() -> doSpecSave(picked, names, urls)).start();
        } else {
            super.onActivityResult(requestCode, resultCode, data);
        }
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) {
            web.goBack();
        } else {
            super.onBackPressed();
        }
    }

    /**
     * 规格书下载：SAF 文件选择器（单份 ACTION_CREATE_DOCUMENT 选位置/文件名，
     * 多份 ACTION_OPEN_DOCUMENT_TREE 选目标文件夹），随后 Java 原生解析详情页并下载 PDF 写入。
     * 原生下载规避 WebView 跨域限制，且不再 window.open 打开浏览器预览。
     * 过程中通过 __bommatchSpecSaveProgress 向 JS 实时回报进度，完成后 __bommatchSpecSaveCb 回报结果。
     */
    private void doSpecSave(Uri picked, String[] names, String[] urls) {
        JSONArray results = new JSONArray();
        final int n = names.length;
        notifySpecProgress(0, n, 0, "", "准备下载");
        for (int i = 0; i < n; i++) {
            String name = sanitizeFileName(names[i], "规格书.pdf");
            String err = null;
            try {
                notifySpecProgress(i, n, pct(i, n, 0), name, "解析规格书链接");
                final int idx = i;
                if (!isAllowedUrl(urls[i])) throw new Exception("规格书链接不在允许域名内");
                String realUrl = resolvePdfUrlNative(urls[i]);
                if (realUrl == null) throw new Exception("无法解析规格书 PDF 链接");
                byte[] bytes = httpGetBytes(realUrl, 20000, p -> {
                    if (p >= 0 && p <= 100) notifySpecProgress(idx, n, pct(idx, n, p), name, "下载 PDF");
                });
                if (bytes.length == 0) throw new Exception("规格书内容为空");
                notifySpecProgress(i, n, pct(i, n, 99), name, "写入文件");
                Uri dest = (n == 1) ? picked
                        : DocumentsContract.createDocument(getContentResolver(), parentDocFromTree(picked), mimeForName(name), name);
                if (dest == null) throw new Exception("目标文件创建失败");
                try (OutputStream os = getContentResolver().openOutputStream(dest)) {
                    if (os == null) throw new Exception("目标文件不可写");
                    os.write(bytes);
                    os.flush();
                }
            } catch (Exception e) {
                err = "下载失败：" + briefErr(e);
            }
            notifySpecProgress(i + 1, n, pct(i + 1, n, 0), name, err == null ? "已完成" : "失败");
            try {
                results.put(new JSONObject().put("name", name).put("ok", err == null).put("err", err == null ? "" : err));
            } catch (Exception ignored) { }
        }
        notifySpecSave(results, "");
    }

    /**
     * ACTION_OPEN_DOCUMENT_TREE 返回 .../tree/<id>，而 DocumentsContract.createDocument
     * 要求父目录的 .../document/<id>；直接传 tree URI 会报 Invalid URI。
     */
    private static Uri parentDocFromTree(Uri tree) {
        try {
            String treeId = DocumentsContract.getTreeDocumentId(tree);
            return DocumentsContract.buildDocumentUriUsingTree(tree, treeId);
        } catch (Exception e) {
            return tree; // 已是 document URI（或非常规 provider）时原样回退
        }
    }

    private static int pct(int done, int total, int innerPct) {
        if (total <= 0 || done >= total) return 100;
        return Math.max(0, Math.min(99, (done * 100 + innerPct) / total));
    }

    /** 实时进度回调 → JS 下载提示栏（done=已完成份数，total=总份数，pct=总百分比）。 */
    private void notifySpecProgress(int done, int total, int pct, String name, String phase) {
        final StringBuilder js = new StringBuilder();
        js.append("window.__bommatchSpecSaveProgress && window.__bommatchSpecSaveProgress(")
                .append(done).append(',').append(total).append(',').append(pct).append(',')
                .append(JSONObject.quote(name == null ? "" : name)).append(',')
                .append(JSONObject.quote(phase == null ? "" : phase)).append(");");
        evalJs(js.toString());
    }

    private void notifySpecSave(JSONArray results, String cancelReason) {
        final StringBuilder js = new StringBuilder();
        js.append("window.__bommatchSpecSaveCb && window.__bommatchSpecSaveCb(");
        if (cancelReason != null && !cancelReason.isEmpty()) {
            js.append("[{name:'',ok:false,err:").append(JSONObject.quote(cancelReason)).append("}]");
        } else {
            js.append(results.toString());
        }
        js.append(");");
        evalJs(js.toString());
    }

    private void evalJs(final String js) {
        runOnUiThread(() -> {
            if (web != null) web.evaluateJavascript(js, null);
        });
    }

    /** 官网详情页 /product/<ID> → 当日签名 PDF 链接（与桌面 main.js resolveSpecPdfUrl 同规则）。 */
    private static String resolvePdfUrlNative(String url) throws Exception {
        if (!isAllowedUrl(url)) throw new Exception("详情页链接不在允许域名内");
        if (!url.contains("/product/")) return url;
        String html = new String(httpGetBytes(url, 15000, MAX_HTML_BYTES, null), "UTF-8");
        Matcher m = Pattern.compile("https?://[^\"'\\s\\\\]+/datasheet/[^\"'\\s\\\\]+\\.pdf(\\?[^\"'\\s\\\\]*)?").matcher(html);
        if (!m.find()) throw new Exception("详情页未包含签名 PDF 链接");
        String found = m.group(0).replace("&amp;", "&");
        if (!isAllowedUrl(found)) throw new Exception("签名 PDF 链接不在允许域名内");
        return found;
    }

    private interface DownloadProgress {
        void onProgress(int percent);
    }

    private static byte[] httpGetBytes(String url, int timeoutMs) throws Exception {
        return httpGetBytes(url, timeoutMs, MAX_DOWNLOAD_BYTES, null);
    }

    private static byte[] httpGetBytes(String url, int timeoutMs, DownloadProgress progress) throws Exception {
        return httpGetBytes(url, timeoutMs, MAX_DOWNLOAD_BYTES, progress);
    }

    /** 流式下载：逐跳校验域名白名单与重定向次数，超过 maxBytes 立即中止，防 OOM 与外域跳转。 */
    private static byte[] httpGetBytes(String url, int timeoutMs, int maxBytes, DownloadProgress progress) throws Exception {
        String current = url;
        for (int hop = 0; hop <= MAX_REDIRECTS; hop++) {
            if (!isAllowedUrl(current)) throw new Exception("下载链接不在允许域名内");
            HttpURLConnection conn = (HttpURLConnection) new URL(current).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(timeoutMs);
            conn.setReadTimeout(timeoutMs);
            conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android) BOMMatch/1.0");
            try {
                int code = conn.getResponseCode();
                if (code >= 300 && code < 400) {
                    String loc = conn.getHeaderField("Location");
                    if (loc == null) throw new Exception("HTTP " + code + " 缺少重定向地址");
                    current = new URL(new URL(current), loc).toString();
                    continue;
                }
                if (code != 200) throw new Exception("HTTP " + code);
                long total = conn.getContentLengthLong();
                if (total > maxBytes) throw new Exception("文件超过大小上限");
                InputStream is = conn.getInputStream();
                ByteArrayOutputStream bos = new ByteArrayOutputStream();
                byte[] buf = new byte[8192];
                int len;
                int lastPct = -1;
                try {
                    while ((len = is.read(buf)) != -1) {
                        if (bos.size() + len > maxBytes) throw new Exception("文件超过大小上限");
                        bos.write(buf, 0, len);
                        if (progress != null && total > 0) {
                            int p = (int) (bos.size() * 100L / total);
                            if (p != lastPct) { lastPct = p; progress.onProgress(Math.min(100, p)); }
                        }
                    }
                } finally {
                    is.close();
                }
                return bos.toByteArray();
            } finally {
                conn.disconnect();
            }
        }
        throw new Exception("重定向次数过多");
    }

    /** JS 桥：规格书 PDF 直接落盘到系统「下载」目录（API 29+ 走 MediaStore，无需存储权限）。 */
    private class FileBridge {
        @JavascriptInterface
        public void pickSpecSave(String tasksJson) {
            try {
                if (!isTrustedOriginFromBridge()) {
                    notifySpecSave(new JSONArray(), "非法调用来源");
                    return;
                }
                if (tasksJson == null || tasksJson.length() > MAX_TASKS_JSON_LEN) throw new Exception("保存参数过大");
                final JSONArray arr = new JSONArray(tasksJson);
                final int n = arr.length();
                if (n == 0) return;
                pendingSpecNames = new String[n];
                pendingSpecUrls = new String[n];
                for (int i = 0; i < n; i++) {
                    JSONObject o = arr.getJSONObject(i);
                    String url = o.optString("url", "");
                    if (!isAllowedUrl(url)) {
                        pendingSpecNames = null;
                        pendingSpecUrls = null;
                        notifySpecSave(new JSONArray(), "规格书链接不在允许域名内");
                        return;
                    }
                    pendingSpecNames[i] = sanitizeFileName(o.optString("saveName", ""), "规格书.pdf");
                    pendingSpecUrls[i] = url;
                }
                runOnUiThread(() -> {
                    Intent intent;
                    if (n == 1) {
                        intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                        intent.addCategory(Intent.CATEGORY_OPENABLE);
                        intent.setType(mimeForName(pendingSpecNames[0]));
                        intent.putExtra(Intent.EXTRA_TITLE, pendingSpecNames[0]);
                    } else {
                        intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
                        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION
                                | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                                | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
                    }
                    try {
                        startActivityForResult(intent, REQ_SAVE_SPEC);
                    } catch (Exception e) {
                        pendingSpecNames = null;
                        pendingSpecUrls = null;
                        notifySpecSave(new JSONArray(), "无法打开文件选择器：" + briefErr(e));
                    }
                });
            } catch (Exception e) {
                notifySpecSave(new JSONArray(), "保存参数无效：" + briefErr(e));
            }
        }

        @JavascriptInterface
        public String saveFile(String name, String base64) {
            if (!isTrustedOriginFromBridge()) return "保存失败：非法调用来源";
            try {
                if (base64 == null || base64.length() > MAX_BASE64_LEN) return "保存失败：文件内容过大";
                byte[] data = Base64.decode(base64, Base64.DEFAULT);
                if (data.length > MAX_DOWNLOAD_BYTES) return "保存失败：文件内容过大";
                String safe = sanitizeFileName(name, "download.pdf");
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues cv = new ContentValues();
                    cv.put(MediaStore.Downloads.DISPLAY_NAME, safe);
                    cv.put(MediaStore.Downloads.MIME_TYPE, mimeForName(safe));
                    Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
                    if (uri == null) return "保存失败：Downloads 注册失败";
                    try (OutputStream os = getContentResolver().openOutputStream(uri)) {
                        if (os == null) return "保存失败：输出流不可用";
                        os.write(data);
                    }
                    return "OK";
                }
                // API < 29：写应用专属下载目录（无需权限；路径如实返回供 JS toast 展示）
                File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                if (dir == null) dir = getFilesDir();
                File out = new File(dir, safe);
                try (FileOutputStream fos = new FileOutputStream(out)) {
                    fos.write(data);
                }
                return "OK:" + out.getAbsolutePath();
            } catch (Exception e) {
                return "保存失败：" + briefErr(e);
            }
        }
    }
}
