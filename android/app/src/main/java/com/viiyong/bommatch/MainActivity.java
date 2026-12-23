package com.viiyong.bommatch;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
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

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

/**
 * BOMMatch 移动版 WebView 壳（R1 路线：mobile/ 零改动渲染）。
 * 关键点：经 WebViewAssetLoader 以 https://appassets.androidplatform.net 提供 assets，
 * 使 mobile 页面运行在 https 源下（fetch / IndexedDB / crypto.subtle 全部可用，
 * 规避 file:// 源下 fetch 受限与 SHA-256 闸降级）。
 * assets 由 scripts/sync-android-assets.js 从 mobile/ + data/ 同步（APK 内置库即产品库）。
 */
public class MainActivity extends Activity {

    private static final int REQ_FILE_CHOOSER = 4001;

    private WebView web;
    private ValueCallback<Uri[]> pendingFileCallback;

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
                return assetLoader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                String scheme = url.getScheme() == null ? "" : url.getScheme();
                // 非 appassets 域（规格书页等外部链接）一律交给系统浏览器
                if (!"https".equals(scheme) || !"appassets.androidplatform.net".equals(url.getHost())) {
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
                hit.setWebViewClient(new WebViewClient() {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                        try {
                            startActivity(new Intent(Intent.ACTION_VIEW, req.getUrl()));
                        } catch (Exception ignored) { }
                        return true;
                    }
                });
                WebView.WebViewTransport t = (WebView.WebViewTransport) resultMsg.obj;
                t.setWebView(hit);
                resultMsg.sendToTarget();
                return true;
            }
        });

        setContentView(web);
        web.loadUrl("https://appassets.androidplatform.net/assets/mobile/index.html");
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

    /** JS 桥：规格书 PDF 直接落盘到系统「下载」目录（API 29+ 走 MediaStore，无需存储权限）。 */
    private class FileBridge {
        @JavascriptInterface
        public String saveFile(String name, String base64) {
            try {
                byte[] data = Base64.decode(base64, Base64.DEFAULT);
                String safe = (name == null || name.trim().isEmpty()) ? "download.pdf"
                        : name.replaceAll("[\\\\/:*?\"<>|]", "_");
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues cv = new ContentValues();
                    cv.put(MediaStore.Downloads.DISPLAY_NAME, safe);
                    cv.put(MediaStore.Downloads.MIME_TYPE, "application/pdf");
                    Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
                    if (uri == null) return "保存失败：Downloads 注册失败";
                    OutputStream os = getContentResolver().openOutputStream(uri);
                    if (os == null) return "保存失败：输出流不可用";
                    os.write(data);
                    os.close();
                    return "OK";
                }
                // API < 29：写应用专属下载目录（无需权限；路径如实返回供 JS toast 展示）
                File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                if (dir == null) dir = getFilesDir();
                File out = new File(dir, safe);
                FileOutputStream fos = new FileOutputStream(out);
                fos.write(data);
                fos.close();
                return "OK:" + out.getAbsolutePath();
            } catch (Exception e) {
                return "保存失败：" + e.getMessage();
            }
        }
    }
}
