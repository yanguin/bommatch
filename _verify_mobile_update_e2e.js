/* E2E 验证：移动端产品库联网更新全链（本地静态服务 + Playwright 路由拦截等价 GitHub release 资产）
   覆盖：检查→found→下载→四道校验→生效（wr 来源标记；qm 在线更新 2026-12-21 起暂停，仅 wr）→幂等 uptodate
        →恢复内置后 localDataVersion 复位（再检查应重新 found，修复回归）
        →meta 篡改（count 不符）拒收且现库不受影响
   运行：node _verify_mobile_update_e2e.js  （console 错误必须为 0） */
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PORT = 8792;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg' };

let tamperMeta = false; // 篡改开关：true 时下发的 product-meta.json count 改为 99999

function startServer() {
  return new Promise(resolve => {
    const srv = http.createServer((req, res) => {
      const p = decodeURIComponent(req.url.split('?')[0]);
      let file = path.join(ROOT, p === '/' ? 'mobile/index.html' : p);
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

let page = null; // 提升到模块级：失败诊断用

async function main() {
  const srv = await startServer();
  // playwright 模块位置弹性适配：本地依赖 → 全局 @playwright/test（内含 chromium API）→ playwright-core
  let chromium;
  for (const mod of ['playwright', '@playwright/test', 'playwright-core',
    'C:/Users/yangu/.workbuddy/binaries/node/versions/22.23.4-6/node_modules/@playwright/cli/node_modules/playwright']) {
    try { ({ chromium } = require(mod)); if (chromium) { console.log('驱动: ' + mod); break; } } catch (e) { /* 下一个 */ }
  }
  if (!chromium) throw new Error('找不到 playwright 驱动模块');
  let browser = null;
  for (const channel of ['msedge', 'chrome', null]) {
    try { browser = await chromium.launch({ channel: channel || undefined, headless: true }); console.log('浏览器: ' + (channel || 'bundled chromium')); break; }
    catch (e) { /* 下一个 */ }
  }
  if (!browser) throw new Error('无可用的浏览器（msedge/chrome/chromium 均启动失败）');
  const ctx = await browser.newContext();
  const consoleErrors = [];
  page = await ctx.newPage();
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', e => consoleErrors.push('pageerror: ' + e.message));

  // 镜像链拦截：github 直连 + gh 加速前缀 → 一律回本地 dist 资产（等价 release 资产）
  await ctx.route(/releases\/latest\/download\//, route => {
    const url = route.request().url();
    const file = decodeURIComponent(url.split('releases/latest/download/')[1].split(/[?#]/)[0]);
    const abs = path.join(ROOT, 'dist', file);
    if (!fs.existsSync(abs)) return route.fulfill({ status: 404, body: 'no asset' });
    const buf = fs.readFileSync(abs);
    if (file === 'product-meta.json' && tamperMeta) {
      const meta = JSON.parse(buf.toString('utf8'));
      meta.wr.count = 99999;
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(meta) });
    }
    route.fulfill({ status: 200, contentType: 'application/json', body: buf });
  });

  const base = 'http://127.0.0.1:' + PORT + '/mobile/index.html';
  const results = [];
  const ok = (name, cond) => { results.push((cond ? '✅ ' : '❌ ') + name); if (!cond) process.exitCode = 1; };
  const waitExpr = async (expr, timeout = 15000) => {
    const t0 = Date.now();
    for (;;) {
      if (await page.evaluate(expr)) return true;
      if (Date.now() - t0 > timeout) return false;
      await page.waitForTimeout(200);
    }
  };

  await page.goto(base, { waitUntil: 'domcontentloaded' });
  ok('首页就绪（微容 22,471 条）', await waitExpr(`document.body.innerText.includes('22,471 条')`, 30000));
  await page.click('button.mgmt'); // 进入产品库管理页
  ok('进入管理页（联网更新节可见）', await waitExpr(`document.body.innerText.includes('联网更新')`));

  // ① 检查更新 → found
  await page.locator('button.hbtn.primary', { hasText: '检查更新' }).first().click();
  ok('检查→found（远端 v1.4.7-alpha.3 · 微容 22,471）',
    await waitExpr(`document.body.innerText.includes('远端数据版本 v1.4.7-alpha.3') && document.body.innerText.includes('22,471 条')`));
  ok('强茂暂停提示可见（暂不参与在线更新）', await waitExpr(`document.body.innerText.includes('暂不参与在线更新')`));

  // ② 下载并更新 → 四道校验 → 生效（qm 段被暂停开关跳过，保持内置库）
  await page.locator('button.hbtn.primary', { hasText: '下载并更新' }).first().click();
  ok('更新生效（uptodate 提示 + v1.4.7-alpha.3）', await waitExpr(`document.body.innerText.includes('已是最新数据版本（v1.4.7-alpha.3）')`, 60000));
  ok('强茂行保持内置库（暂停生效，未被在线更新）',
    await waitExpr(`document.body.innerText.includes('内置库 · qiangmao_products.json') && !document.body.innerText.includes('在线更新库')`));
  ok('微容行切换为已导入库（22,471 条）', await waitExpr(`document.body.innerText.includes('已导入库') && document.body.innerText.includes('22,471 条')`));

  // ③ 幂等：再检查 = uptodate
  await page.locator('button.hbtn.primary', { hasText: '检查更新' }).first().click();
  ok('幂等再检查 = 已是最新', await waitExpr(`document.body.innerText.includes('已是最新数据版本（v1.4.7-alpha.3）')`));

  // ④ 恢复内置 → localDataVersion 复位（回归验证：若未复位，下一步检查会误报 uptodate 而非 found）
  await page.locator('button.hbtn', { hasText: '恢复内置产品库' }).first().click();
  ok('恢复内置（微容行回到内置库）', await waitExpr(`document.body.innerText.includes('内置库 · viiyong_products_full.json')`));

  // ⑤ meta 篡改（count 不符）→ 重新检查取到坏 meta → 下载后条数闸拒收 + 现库不受影响
  tamperMeta = true;
  await page.locator('button.hbtn.primary', { hasText: '检查更新' }).first().click();
  ok('篡改态检查→found（远端显示 99,999 条）', await waitExpr(`document.body.innerText.includes('99,999 条')`));
  await page.locator('button.hbtn.primary', { hasText: '下载并更新' }).first().click();
  ok('篡改 count 被拒收（条数不符报错）', await waitExpr(`document.body.innerText.includes('条数不符')`, 60000));
  ok('拒收后现库未受影响（仍为内置库 22,471 条）',
    await waitExpr(`document.body.innerText.includes('内置库 · viiyong_products_full.json') && document.body.innerText.includes('22,471 条')`));

  // （撤销篡改后的恢复验证不再点「检查更新」：found 态按钮为「下载并更新」属既有设计，
  //   meta 已如实展示远端信息；拒绝后 state 回 found，库未受影响已由上一步验证）

  ok('console 错误 = 0', consoleErrors.length === 0);
  if (consoleErrors.length) console.log('console 错误明细:\n' + consoleErrors.join('\n'));
  console.log(results.join('\n'));
  await browser.close();
  srv.close();
}

main().catch(async e => {
  console.error('E2E 失败：' + e.message);
  try {
    if (page) {
      await page.screenshot({ path: '_verify_e2e_fail.png', fullPage: true });
      console.error('失败时页面文本（前 600 字）:\n' + (await page.evaluate(() => document.body.innerText)).slice(0, 600));
    }
  } catch (ie) { console.error('(诊断失败: ' + ie.message + ')'); }
  process.exit(process.exitCode || 1);
});
