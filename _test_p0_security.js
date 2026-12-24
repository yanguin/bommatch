/* P0 安全加固回归验证（2026-12-23）
   1) 桌面：CDN 本地化 + CSP + 渲染进程降权 + preload 通道白名单与 main.js 对齐
   2) 行为：isAllowedExternalUrl 实测（合法/非法各分支）
   3) 加载链：Playwright 本地 HTTP 起页，验证 core-loader 顺序载入 + renderer.js 启动 + 0 远程请求 + 0 console 错误
   4) Android：MainActivity.java 白名单/消毒/大小上限/按扩展名 MIME 静态契约
   运行：node _test_p0_security.js */
const fs = require('fs');
const path = require('path');
const http = require('http');
const vm = require('vm');

const ROOT = __dirname;
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
let pass = 0, fail = 0;
function check(cond, label) {
  if (cond) { pass++; console.log('PASS  ' + label); }
  else { fail++; console.error('FAIL  ' + label); }
}

const indexHtml = read('index.html');
const mainSrc = read('main.js');
const preloadSrc = read('preload.js');
const loaderSrc = read('core-loader.js');
const rendererSrc = read('renderer.js');
const javaSrc = read('android/app/src/main/java/com/viiyong/bommatch/MainActivity.java');

// ---- 1. 桌面静态契约 ----
check(!/unpkg\.com|cdn\.|jsdelivr/i.test(indexHtml), '[桌面] index.html 无远程 CDN 引用');
check(indexHtml.includes('<meta http-equiv="Content-Security-Policy"') &&
      /script-src 'self' 'unsafe-eval'/.test(indexHtml), '[桌面] CSP 限制脚本仅 self（Vue 2 编译保留 unsafe-eval）');
check(indexHtml.includes('href="node_modules/element-ui/lib/theme-chalk/index.css"') &&
      indexHtml.includes('src="node_modules/vue/dist/vue.min.js"') &&
      indexHtml.includes('src="node_modules/element-ui/lib/index.js"'), '[桌面] Vue/Element UI 改本地 node_modules');
check(indexHtml.includes('<script src="core-loader.js"></script>') && !indexHtml.includes('<script src="renderer.js"></script>'),
      '[桌面] 入口脚本交 core-loader.js 串行载入');
check(/nodeIntegration:\s*false/.test(mainSrc) && /contextIsolation:\s*true/.test(mainSrc) &&
      /sandbox:\s*true/.test(mainSrc) && /preload:\s*path\.join\(__dirname,\s*'preload\.js'\)/.test(mainSrc),
      '[桌面] main.js 渲染进程降权并挂 preload');
check(!/enableRemoteModule/.test(mainSrc), '[桌面] 移除失效的 enableRemoteModule');
check(/contextBridge\.exposeInMainWorld\('bommatch'/.test(preloadSrc) &&
      /ipcRenderer:\s*\{/.test(preloadSrc) &&
      /INVOKE_CHANNELS\.includes\(channel\)/.test(preloadSrc) && /EVENT_CHANNELS\.includes\(channel\)/.test(preloadSrc),
      '[桌面] preload.js 仅暴露白名单 IPC/事件（结构与 renderer 解构一致）');
check(rendererSrc.startsWith("// 渲染进程主逻辑") &&
      /const \{ ipcRenderer, shell, clipboard \} = window\.bommatch;/.test(rendererSrc) &&
      !/require\(/.test(rendererSrc.split('\n').slice(0, 8).join('\n')),
      '[桌面] renderer.js 顶部无 Node require，改走 window.bommatch');
for (const [file, key] of [['matcher-core.js', 'MC'], ['matcher-resistor.js', 'MR'],
                           ['filter-core.js', 'FC'], ['copy-format-core.js', 'CFC'], ['utils.js', 'BMUtils']]) {
  check(loaderSrc.includes(`['${file}', '${key}']`), `[桌面] core-loader 挂载 ${file} → window.${key}`);
}
check(loaderSrc.includes("['node_modules/xlsx/dist/xlsx.full.min.js', null]") &&
      loaderSrc.includes("entry.src = 'renderer.js'"), '[桌面] core-loader 先载 XLSX 再启 renderer.js');

// preload 白名单与 main.js IPC 处理器集合必须完全一致
const mainChannels = [...mainSrc.matchAll(/ipcMain\.handle\('([^']+)'/g)].map(m => m[1]);
const preloadBlock = preloadSrc.slice(preloadSrc.indexOf('INVOKE_CHANNELS = ['), preloadSrc.indexOf('];', preloadSrc.indexOf('INVOKE_CHANNELS = [')));
const preloadChannels = [...preloadBlock.matchAll(/'([^']+)'/g)].map(m => m[1]);
const missing = mainChannels.filter(c => !preloadChannels.includes(c));
const extra = preloadChannels.filter(c => !mainChannels.includes(c));
check(missing.length === 0 && extra.length === 0 && mainChannels.length >= 20,
      `[桌面] IPC 白名单双向一致（${mainChannels.length} 通道，缺 ${missing.length} / 多 ${extra.length}）`);

// ---- 2. isAllowedExternalUrl 行为实测（从 main.js 抽取纯函数） ----
const fnMatch = mainSrc.match(/function isAllowedExternalUrl\(raw\) \{[\s\S]*?\n\}/);
const hostsMatch = mainSrc.match(/const ALLOWED_EXTERNAL_HOSTS = \[[^\]]+\];/);
check(!!fnMatch && !!hostsMatch, '[桌面] isAllowedExternalUrl 可抽取');
const sandbox = { URL };
vm.createContext(sandbox);
vm.runInContext(hostsMatch[0] + '\n' + fnMatch[0] + '\nthis.fn = isAllowedExternalUrl;', sandbox);
const isAllowed = sandbox.fn;
const urlCases = [
  ['https://www.viiyong.com/product/PR-15197', true, '官网详情页'],
  ['https://file.viiyong.com/uploads/a.pdf?Expires=123', true, '签名 PDF'],
  ['http://www.viiyong.com/a.pdf', true, 'http 官网'],
  ['https://cdn.viiyong.com/a.pdf', true, '官网子域'],
  ['https://www.viiyong.com.evil.com/a.pdf', false, '后缀混淆'],
  ['https://www.viiyong.com@evil.com/a.pdf', false, 'userinfo 混淆'],
  ['file:///C:/Windows/System32/cmd.exe', false, 'file 协议'],
  ['javascript:alert(1)', false, 'javascript 协议'],
  ['https://github.com/yanguin/bommatch', false, '非官网域']
];
for (const [url, want, label] of urlCases) {
  check(isAllowed(url) === want, `[桌面] 外链白名单 ${label} → ${want}`);
}

// ---- 3. Android 静态契约 ----
check(javaSrc.includes('private static final String APP_ORIGIN = "https://appassets.androidplatform.net"') &&
      javaSrc.includes('private boolean isTrustedOrigin()') &&
      javaSrc.includes('cur.startsWith(APP_PAGE_PREFIX)'), '[Android] JS 桥调用来源校验已落地');
check((javaSrc.match(/isAllowedUrl\(/g) || []).length >= 4 &&
      javaSrc.includes('"viiyong.com".equals(host) || host.endsWith(".viiyong.com")') &&
      javaSrc.includes('u.getUserInfo() != null') &&
      javaSrc.includes('!"http".equals(scheme) && !"https".equals(scheme)'),
      '[Android] URL 白名单限 http(s) + viiyong 域，拒绝 userinfo');
check(javaSrc.includes('MAX_DOWNLOAD_BYTES = 20 * 1024 * 1024') &&
      javaSrc.includes('MAX_HTML_BYTES = 2 * 1024 * 1024') &&
      javaSrc.includes('MAX_BASE64_LEN = 28 * 1024 * 1024') &&
      javaSrc.includes('MAX_TASKS_JSON_LEN = 256 * 1024') &&
      javaSrc.includes('if (bos.size() + len > maxBytes) throw new Exception("文件超过大小上限")') &&
      javaSrc.includes('conn.setInstanceFollowRedirects(false)'),
      '[Android] 下载/HTML/base64/参数大小上限 + 逐跳重定向校验');
check(javaSrc.includes('private static String sanitizeFileName(') &&
      (javaSrc.match(/sanitizeFileName\(/g) || []).length >= 4 &&
      javaSrc.includes('private static String mimeForName(') &&
      javaSrc.includes('DocumentsContract.createDocument(getContentResolver(), parentDocFromTree(picked), mimeForName(name), name)') &&
      javaSrc.includes('cv.put(MediaStore.Downloads.MIME_TYPE, mimeForName(safe))'),
      '[Android] 文件名消毒 + 按扩展名 MIME（不再写死 pdf）');
check(javaSrc.includes('public void pickSpecSave(String tasksJson)') && javaSrc.includes('public String saveFile(String name, String base64)'),
      '[Android] JS 桥方法签名保持不变');

// ---- 4. 桌面加载链 Playwright 实测 ----
const PORT = 8794;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.map': 'application/json' };
function startServer() {
  return new Promise(resolve => {
    const srv = http.createServer((req, res) => {
      const rel = decodeURIComponent(req.url.split('?')[0]);
      if (rel === '/favicon.ico') { res.writeHead(204); return res.end(); }
      const file = path.join(ROOT, rel === '/' ? 'index.html' : rel);
      if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
      fs.readFile(file, (err, buf) => {
        if (err) { res.writeHead(404); return res.end('not found: ' + rel); }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
        res.end(buf);
      });
    });
    srv.listen(PORT, '127.0.0.1', () => resolve(srv));
  });
}

(async () => {
  const srv = await startServer();
  try {
    let chromium;
    for (const mod of ['playwright', '@playwright/test', 'playwright-core',
      'C:/Users/yangu/.workbuddy/binaries/node/versions/22.23.4-6/node_modules/@playwright/cli/node_modules/playwright']) {
      try { ({ chromium } = require(mod)); if (chromium) break; } catch (e) { /* 下一个 */ }
    }
    if (!chromium) throw new Error('找不到 playwright 驱动模块');
    let browser = null;
    for (const channel of ['msedge', 'chrome', null]) {
      try { browser = await chromium.launch({ channel: channel || undefined, headless: true }); break; } catch (e) { /* 下一个 */ }
    }
    if (!browser) throw new Error('浏览器启动失败');
    const page = await browser.newPage();
    const errors = [], remote = [];
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', r => { if (!r.url().startsWith('http://127.0.0.1:' + PORT)) remote.push(r.url()); });
    await page.addInitScript(() => {
      window.bommatch = {
        ipcRenderer: {
          invoke: (ch) => Promise.resolve(ch === 'get-app-version' ? '1.4.7-alpha.3' : ch === 'get-pin-status' ? { pinned: false } : { ok: true }),
          on: () => () => {}
        },
        clipboard: { writeText() {} },
        shell: { openExternal() {}, showItemInFolder() {} }
      };
    });
    await page.goto('http://127.0.0.1:' + PORT + '/index.html', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.MC && window.MR && window.FC && window.CFC && window.BMUtils && document.querySelector('#app button'), { timeout: 15000 }).catch(() => {});
    const st = await page.evaluate(() => ({
      vue: typeof Vue, el: typeof ELEMENT,
      MC: !!(window.MC && window.MC.parseDesc),
      MR: !!(window.MR && window.MR.matchResistorToDayi),
      FC: !!(window.FC && window.FC.parseModelText),
      CFC: !!(window.CFC && window.CFC.copyRowsText),
      BMUtils: !!(window.BMUtils && window.BMUtils.splitInputLines),
      appMounted: !!document.querySelector('#app .el-button, #app button'),
      csp: (document.querySelector('meta[http-equiv="Content-Security-Policy"]') || {}).content || '',
      bommatch: !!window.bommatch
    }));
    check(st.vue === 'function' && st.el === 'object', '[桌面加载链] Vue + Element UI 本地加载成功');
    check(st.MC && st.MR && st.FC && st.CFC && st.BMUtils, '[桌面加载链] 五个核心模块全部挂载');
    check(st.appMounted && st.bommatch, '[桌面加载链] renderer.js 启动且 Vue 应用已挂载');
    check(st.csp.includes("script-src 'self' 'unsafe-eval'"), '[桌面加载链] CSP meta 生效');
    check(remote.length === 0, `[桌面加载链] 0 远程请求（实测 ${remote.length}）`);
    check(errors.length === 0, `[桌面加载链] console 0 错误（实测 ${errors.length}：${errors.slice(0, 3).join(' | ')}）`);

    // Electron 以 file:// 加载 index.html，同核验证 file:// + CSP 'self' 下动态脚本链
    const fp = await browser.newPage();
    const fErrors = [];
    fp.on('console', m => { if (m.type() === 'error') fErrors.push(m.text()); });
    fp.on('pageerror', e => fErrors.push(e.message));
    await fp.addInitScript(() => {
      window.bommatch = {
        ipcRenderer: { invoke: () => Promise.resolve('1.4.7-alpha.3'), on: () => () => {} },
        clipboard: { writeText() {} }, shell: { openExternal() {}, showItemInFolder() {} }
      };
    });
    await fp.goto('file:///' + ROOT.replace(/\\/g, '/') + '/index.html');
    await fp.waitForFunction(() => window.BMUtils && document.querySelector('#app button'), { timeout: 15000 }).catch(() => {});
    const fst = await fp.evaluate(() => ({
      cores: !!(window.MC && window.MR && window.FC && window.CFC && window.BMUtils),
      app: !!document.querySelector('#app button'), ipc: typeof ipcRenderer
    }));
    check(fst.cores && fst.app && fst.ipc === 'object', '[桌面加载链] file:// 下核心与 renderer.js 全部就绪');
    check(fErrors.length === 0, `[桌面加载链] file:// console 0 错误（实测 ${fErrors.length}）`);
    await browser.close();
  } finally {
    srv.close();
  }

  console.log(`\nP0 安全加固验证：${pass} PASS / ${fail} FAIL`);
  process.exit(fail > 0 ? 1 : 0);
})().catch(e => { console.error('FAIL  加载链异常: ' + e.message); process.exit(1); });
