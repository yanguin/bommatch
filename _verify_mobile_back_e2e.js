/* E2E 验证：Android 返回键 —— 匹配子页回首页，首页/命名规则/图片预览保持原行为
   覆盖：bom / filter / dayi / qm / lib / libmgmt 返回键回首页 + 连跳一次回首页 + 命名规则与预览不拦截
   运行：node _verify_mobile_back_e2e.js （console 错误必须为 0） */
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PORT = 8812;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg' };

function startServer() {
  return new Promise(resolve => {
    const srv = http.createServer((req, res) => {
      const p = decodeURIComponent(req.url.split('?')[0]);
      const file = path.join(ROOT, p === '/' ? 'mobile/index.html' : p);
      if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
      fs.readFile(file, (err, buf) => {
        if (err) { res.writeHead(404); return res.end('not found: ' + p); }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
        res.end(buf);
      });
    });
    srv.listen(PORT, '127.0.0.1', () => resolve(srv));
  });
}

async function main() {
  const srv = await startServer();
  let chromium;
  for (const mod of ['playwright', '@playwright/test', 'playwright-core',
    'C:/Users/yangu/.workbuddy/binaries/node/versions/22.23.4-6/node_modules/@playwright/cli/node_modules/playwright']) {
    try { ({ chromium } = require(mod)); if (chromium) break; } catch (e) { /* 下一个 */ }
  }
  if (!chromium) throw new Error('找不到 playwright 驱动模块');
  let browser = null;
  for (const channel of ['msedge', 'chrome', null]) {
    try { browser = await chromium.launch({ channel: channel || undefined, headless: true }); break; }
    catch (e) { /* 下一个 */ }
  }
  if (!browser) throw new Error('无可用浏览器');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const consoleErrors = [];
  const page = await ctx.newPage();
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', e => consoleErrors.push('pageerror: ' + e.message));

  const results = [];
  const ok = (name, cond) => { results.push((cond ? '✅ ' : '❌ ') + name); if (!cond) process.exitCode = 1; };
  const appState = () => page.evaluate(() => {
    const app = document.querySelector('#app').__vue__;
    return { view: app.view, viewer: app.viewer.open, state: history.state, copyDlg: app.copyDlg.visible };
  });
  const goView = v => page.evaluate(v => document.querySelector('#app').__vue__.go(v), v);
  // 安卓 onBackPressed 在 canGoBack() 为真时调 web.goBack()，浏览器侧等价为 page.goBack()
  const pressBack = () => page.goBack();
  // 回到根状态即等价 WebView canGoBack()==false（Playwright 初始 about:blank 不计入）
  const atRootState = async () => page.evaluate(() => { const st = history.state; return !st || !st.bommatchPage; });

  try {
    await page.goto(`http://127.0.0.1:${PORT}/mobile/index.html`, { waitUntil: 'domcontentloaded' });
    for (let i = 0; i < 60; i++) {
      if (await page.evaluate(() => document.body.innerText.includes('产品库已就绪'))) break;
      await page.waitForTimeout(150);
    }
    ok('首页就绪', (await appState()).view === 'home');

    // ① 六个匹配子页逐个验证：返回键回首页、历史收敛、无多余回退
    for (const v of ['bom', 'filter', 'dayi', 'qm', 'lib', 'libmgmt']) {
      await goView(v);
      const entered = await appState();
      ok(`进入 ${v} 压一条子页历史`, entered.view === v && !!(entered.state && entered.state.bommatchPage));
      await pressBack();
      const back = await appState();
      ok(`${v} 按返回键回首页`, back.view === 'home' && !(back.state && back.state.bommatchPage));
      ok(`${v} 返回后历史回到根状态`, await atRootState());
    }

    // ② 连跳子页：一次返回键直接回首页，不回退到中间页
    await goView('bom');
    await goView('filter');
    await pressBack();
    ok('连跳 bom → filter 后一次返回键直接回首页', (await appState()).view === 'home');
    ok('连跳返回后历史回到根状态', await atRootState());

    // ③ 真实点击底部导航进入子页，返回键同样回首页
    await page.click('.nav button:has-text("BOM 匹配")');
    ok('底部导航进入 BOM 匹配', (await appState()).view === 'bom');
    await pressBack();
    ok('底部导航进入后返回键回首页', (await appState()).view === 'home');
    ok('导航返回后历史回到根状态', await atRootState());

    // ④ 命名规则页保持原行为：返回键不拦截（不回首页，由原生层退出）
    await goView('bom');
    await goView('naming');
    ok('进入命名规则页不压子页历史', !(await appState()).state.bommatchPage);
    await pressBack();
    ok('命名规则页返回键不拦截（仍停留命名规则）', (await appState()).view === 'naming');
    ok('命名规则页返回后历史回到根状态', await atRootState());

    // ⑤ 图片预览仍由返回键优先关闭，且不改变命名规则页状态
    await goView('naming');
    await page.click('.nimg');
    ok('命名规则图打开全屏预览', (await appState()).viewer);
    await pressBack();
    const afterPreview = await appState();
    ok('返回键关闭预览并保持命名规则页', !afterPreview.viewer && afterPreview.view === 'naming');
    ok('预览关闭后历史回到根状态', await atRootState());

    // ⑥ 首页按返回键保持原行为（不拦截，由原生层退出）
    await goView('bom');
    await goView('home');
    ok('界面按钮回首页收敛历史', !(await appState()).state.bommatchPage);
    await pressBack();
    ok('首页返回键不拦截（仍停留首页）', (await appState()).view === 'home');
    ok('首页返回后历史回到根状态', await atRootState());

    // ⑦ 子页弹窗态返回首页时弹窗一并关闭
    await goView('filter');
    await page.evaluate(() => { document.querySelector('#app').__vue__.copyDlg.visible = true; });
    await pressBack();
    const dlgBack = await appState();
    ok('子页弹窗态返回首页且弹窗关闭', dlgBack.view === 'home' && !dlgBack.copyDlg);

    // ⑧ 2026-12-23 返回箭头改 SVG 几何居中（原 ‹ 字符基线偏移：Noto Sans SC 下墨迹偏下 3px）
    const svgViews = ['bom', 'filter', 'dayi', 'qm', 'lib', 'naming', 'libmgmt'];
    const svgChecks = [];
    for (const v of svgViews) {
      await goView(v);
      svgChecks.push(await page.evaluate(() => {
        const btn = document.querySelector('.top .back');
        const svg = btn && btn.querySelector('svg');
        if (!btn || !svg) return { ok: false, why: 'NO_SVG' };
        const br = btn.getBoundingClientRect(), sr = svg.getBoundingClientRect();
        const cs = getComputedStyle(svg), bs = getComputedStyle(btn);
        const gaps = [sr.top - br.top, br.bottom - sr.bottom, sr.left - br.left, br.right - sr.right];
        return {
          ok: !btn.textContent.includes('‹') && cs.display === 'block' &&
              Math.abs(parseFloat(bs.lineHeight) - parseFloat(bs.fontSize)) < 0.1 &&
              gaps.every(g => Math.abs(g - 7) <= 0.5),
          gaps: gaps.map(g => +g.toFixed(1)), why: ''
        };
      }));
    }
    ok('7 个子页左上角返回箭头均为 SVG 且无 ‹ 字符残留', svgChecks.every(c => c.ok));
    ok('SVG 在 34×34 按钮内上下左右各留白 7px（几何居中，无基线偏移）',
      svgChecks.every(c => c.ok) && svgChecks.every(c => c.gaps.every(g => Math.abs(g - 7) <= 0.5)));
    await page.click('.top .back');
    ok('点击 SVG 返回按钮仍回首页', (await appState()).view === 'home');

    ok('console 错误为 0', consoleErrors.length === 0);
  } finally {
    await browser.close();
    srv.close();
  }

  const pass = results.filter(r => r.startsWith('✅')).length;
  const fail = results.length - pass;
  console.log(results.join('\n'));
  console.log(`结果: ${pass} pass / ${fail} fail`);
}

main().catch(e => { console.error(e); process.exit(1); });
