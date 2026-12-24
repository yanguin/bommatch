/* E2E 验证：移动端「命名规则」图片点击放大预览
   覆盖：微容/村田图库 → 点击弹出全屏 → 按钮缩放/滚轮缩放/拖动/重置 → 双指缩放 → 关闭/返回键关闭
   运行：node _verify_mobile_naming_zoom_e2e.js （console 错误必须为 0） */
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PORT = 8803;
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
  const waitText = async (text, timeout = 15000) => {
    const t0 = Date.now();
    for (;;) {
      if (await page.evaluate(t => document.body.innerText.includes(t), text)) return true;
      if (Date.now() - t0 > timeout) return false;
      await page.waitForTimeout(150);
    }
  };
  const vs = () => page.evaluate(() => {
    const v = document.querySelector('#app').__vue__.viewer;
    return { open: v.open, src: v.src, alt: v.alt, scale: v.scale, x: v.x, y: v.y };
  });

  await page.goto('http://127.0.0.1:' + PORT + '/mobile/index.html', { waitUntil: 'domcontentloaded' });
  ok('首页就绪（微容 22,471 条）', await waitText('22,471 条', 30000));
  await page.click('.nav button:has-text("命名规则")');
  ok('命名规则页显示微容 3 张规则图', await page.locator('.nimg').count() === 3);
  ok('.nimg 已声明 cursor:zoom-in', await page.locator('.nimg').first().evaluate(el => getComputedStyle(el).cursor === 'zoom-in'));

  // ① 点击第一张图 → 全屏预览打开
  await page.locator('.nimg').first().click();
  await page.waitForSelector('.imgviewer .iv-img', { timeout: 5000 });
  let v = await vs();
  ok('点击图片弹出全屏预览', v.open && v.src.includes('assets/rules/1.png') && v.alt.includes('微容命名规则'));
  ok('初始缩放 100% 且偏移归零', v.scale === 1 && v.x === 0 && v.y === 0);
  ok('预览显示缩放百分比与提示', await waitText('100%') && await waitText('双指缩放'));

  // ② 按钮放大 → scale 增大
  await page.click('.iv-btn[aria-label="放大"]');
  v = await vs();
  ok('「＋」按钮放大生效', v.scale > 1.3 && await waitText(Math.round(v.scale * 100) + '%'));

  // ③ 继续放大到超过屏幕高宽后，拖动平移 → x/y 均改变
  await page.click('.iv-btn[aria-label="放大"]');
  await page.click('.iv-btn[aria-label="放大"]');
  await page.click('.iv-btn[aria-label="放大"]');
  const box = await page.locator('.iv-stage').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2 + 40, { steps: 6 });
  await page.mouse.up();
  v = await vs();
  ok('拖动平移生效', v.x > 10 && v.y > 10);

  // ④ 滚轮缩放（以光标为焦点）
  const scaleBeforeWheel = v.scale;
  await page.mouse.wheel(0, -120);
  v = await vs();
  ok('滚轮放大生效', v.scale > scaleBeforeWheel);

  // ⑤ 重置
  await page.click('.iv-btn:has-text("重置")');
  v = await vs();
  ok('「重置」回到 100% 居中', v.scale === 1 && v.x === 0 && v.y === 0);

  // ⑥ 双指缩放（模拟 Android WebView TouchEvent）
  const pinch = await page.evaluate(() => {
    const st = document.querySelector('.iv-stage');
    const img = st.querySelector('img');
    const t = (id, x, y) => new Touch({ identifier: id, target: img, clientX: x, clientY: y, pageX: x, pageY: y });
    const ev = (type, touches, changed) => new TouchEvent(type, {
      bubbles: true, cancelable: true, touches, targetTouches: touches, changedTouches: changed || touches
    });
    st.dispatchEvent(ev('touchstart', [t(1, 160, 400), t(2, 230, 400)]));
    st.dispatchEvent(ev('touchmove', [t(1, 100, 400), t(2, 290, 400)]));
    st.dispatchEvent(ev('touchend', [], [t(1, 100, 400), t(2, 290, 400)]));
    return document.querySelector('#app').__vue__.viewer.scale;
  });
  ok('双指捏合放大生效', pinch > 1.5);

  // ⑦ 拖动与捏合不误关（等待超过单击关闭延时）
  await page.waitForTimeout(350);
  ok('拖动与捏合不误关预览', (await vs()).open);

  // ⑦½ 双击缩放不误关
  await page.locator('.iv-img').dblclick();
  await page.waitForTimeout(350);
  ok('双击缩放不误关预览', (await vs()).open);

  // ⑧ 返回键（popstate）关闭预览
  await page.evaluate(() => history.back());
  await page.waitForTimeout(200);
  ok('返回键关闭预览', !(await vs()).open && await page.locator('.imgviewer').count() === 0);

  // ⑨ 点击图片本体任意位置即可关闭
  await page.locator('.nimg').first().click();
  await page.waitForSelector('.imgviewer .iv-img', { timeout: 5000 });
  await page.locator('.iv-img').click({ position: { x: 40, y: 40 } });
  await page.waitForTimeout(350);
  ok('点击图片本体关闭预览', !(await vs()).open && await page.locator('.imgviewer').count() === 0);

  // ⑩ 点击预览空白区域关闭
  await page.locator('.nimg').first().click();
  await page.waitForSelector('.imgviewer .iv-img', { timeout: 5000 });
  await page.mouse.click(box.x + 12, box.y + 12);
  await page.waitForTimeout(350);
  ok('点击预览空白区域关闭预览', !(await vs()).open && await page.locator('.imgviewer').count() === 0);

  // ⑪ 点击标题栏（非按钮区）关闭
  await page.locator('.nimg').first().click();
  await page.waitForSelector('.imgviewer .iv-img', { timeout: 5000 });
  await page.locator('.iv-tt').click();
  await page.waitForTimeout(350);
  ok('点击标题栏关闭预览', !(await vs()).open && await page.locator('.imgviewer').count() === 0);

  // ⑫ 村田页图片同样支持放大，且「✕」关闭按钮依然可用
  await page.click('.chip:has-text("村田")');
  ok('村田页显示 4 张规则图', await page.locator('.nimg').count() === 4);
  await page.locator('.nimg').first().click();
  await page.waitForSelector('.imgviewer .iv-img', { timeout: 5000 });
  v = await vs();
  ok('村田图点击放大且 src 正确', v.open && v.src.includes('murata_01.png'));
  await page.click('.iv-btn.iv-close');
  ok('「✕」关闭预览仍可用', !(await vs()).open && await page.locator('.imgviewer').count() === 0);

  ok('console 0 错误', consoleErrors.length === 0);
  if (consoleErrors.length) console.log('console errors:', consoleErrors);
  console.log('结果: ' + results.filter(r => r.startsWith('✅')).length + ' pass / ' + results.filter(r => r.startsWith('❌')).length + ' fail');
  results.forEach(r => console.log(' ' + r));
  await browser.close();
  srv.close();
}

main().catch(e => { console.error(e); process.exit(1); });
