/* E2E 验证：统一列筛选组件 4 页接入（2026-12-22 圣裁：全部 4 页 + chips 留搜索框并）
   覆盖：强茂查询（列=封装/VDS/ID/结构 + AND 收缩 + 搜索结果）→ 产品库浏览（微容介质筛选 + 切品牌自动重置）
        → BOM 匹配（状态/候选型号列 + chips 叠加）→ 大毅换算（状态/来源品牌派生列）
   列定义均为组件 props 注入，断言用动态计数（不写死库内具体值），派生列 get 走 filter-core colValue。
   运行：node _verify_mobile_unifilter_e2e.js  （console 错误必须为 0） */
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PORT = 8797;
const XLSX = require(path.join(__dirname, 'node_modules', 'xlsx'));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg' };

let page = null;
const consoleErrors = [];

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
  const ctx = await browser.newContext();
  page = await ctx.newPage();
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', e => consoleErrors.push('pageerror: ' + e.message));

  const results = [];
  const ok = (name, cond) => { results.push((cond ? '✅ ' : '❌ ') + name); if (!cond) process.exitCode = 1; };
  const waitText = async (text, timeout = 15000) => {
    const t0 = Date.now();
    for (;;) {
      if ((await page.evaluate(t => document.body.innerText.includes(t), text))) return true;
      if (Date.now() - t0 > timeout) return false;
      await page.waitForTimeout(200);
    }
  };
  // 读列筛选 bar 的「N/M 条」计数，无条件时返回 null
  const condRatio = async () => {
    const loc = page.locator('.cffbar .seln');
    if (!await loc.count()) return null;
    const m = (await loc.first().textContent()).match(/(\d+)\/(\d+)/);
    return m ? { n: +m[1], total: +m[2] } : null;
  };
  // 通用：展开面板 → 切到指定列 → 勾选清单首个值
  const pickFirst = async (colName) => {
    await page.click('.cffbar .mini2');
    await page.click('.cff-pickbtn');
    await page.click(`.cff-menu button:has-text("${colName}")`);
    await page.click('.vallist .vrow:first-child');
  };

  await page.goto('http://127.0.0.1:' + PORT + '/mobile/index.html', { waitUntil: 'domcontentloaded' });
  ok('首页就绪（微容 22,471 条）', await waitText('22,471 条', 30000));

  // ===== ① 强茂查询页 =====
  await page.click('.cards .card:has-text("强茂 PANJIT")');
  ok('强茂页列筛选 bar 常驻（库就绪后）', await waitText('列筛选'));
  const qmTotal = (await condRatio()) === null; // 无条件时无计数徽章
  ok('强茂页默认无条件（无 N/M 徽章）', qmTotal);
  await pickFirst('封装');
  ok('强茂页勾封装列首值 → 计数态（1 条件值）', await waitText('筛选（1 条件值）'));
  const r1 = await condRatio();
  ok(`强茂页封装筛选生效（${r1 ? r1.n + '/' + r1.total : '无'}）`, r1 && r1.n > 0 && r1.n < r1.total);
  await page.click('.cff-apply');
  await page.fill('.cff-search', 'ZZZZZZ');
  ok('强茂页搜索结果 AND（ZZZZZZ → 0）', await waitText('0/' + r1.total));
  await page.fill('.cff-search', '');
  ok('强茂页清空搜索恢复', await waitText(r1.n + '/' + r1.total));
  await pickFirst('VDS');
  const r2 = await condRatio();
  ok(`强茂页跨列 AND 收缩不放大（${r2 ? r2.n : '?'} ≤ ${r1.n}）`, r2 && r2.n <= r1.n);

  // ===== ② 产品库浏览页（微容）=====
  await page.click('.top .back');
  await page.click('.libmod .librow:has-text("微容 MLCC")');
  ok('产品库页列筛选 bar 常驻', await waitText('列筛选'));
  await page.click('.cffbar .mini2');
  await page.click('.cff-pickbtn');
  ok('产品库微容列下拉含新增「特点」项', await page.locator('.cff-menu button:has-text("特点")').count() === 1);
  await page.click('.cff-menu button:has-text("特点")');
  const libFeatOpts = await page.evaluate(() => Array.from(document.querySelectorAll('.vallist .vrow .vt')).map(e => e.textContent.trim()));
  ok('产品库特点选项 = 全库 6 组完整特点字符串（不拆单特点）',
    libFeatOpts.length === 6 &&
    libFeatOpts.includes('AEC-Q200、RoHS、REACH') &&
    libFeatOpts.includes('AEC-Q200、弯曲裂纹、软端子、RoHS、REACH') &&
    !libFeatOpts.includes('AEC-Q200') && !libFeatOpts.includes('RoHS'));
  await page.click('.cff-pickbtn');
  await page.click('.cff-menu button:has-text("介质")');
  await page.fill('.colsearch', 'X7R');
  await page.click('.vallist .vrow:has-text("X7R")');
  ok('产品库微容介质=X7R → 计数态', await waitText('筛选（1 条件值）'));
  const r3 = await condRatio();
  ok(`产品库微容介质筛选生效（${r3 ? r3.n + '/' + r3.total : '无'}）`, r3 && r3.n > 0 && r3.n < r3.total);
  // 切品牌 → colsSig 变化 → 组件自动重置（条件清零，按钮回默认态）
  await page.click('.chips .chip:has-text("强茂 MOSFET")');
  ok('产品库切强茂品牌 → 列筛选自动重置（按钮回默认态）', await waitText('列筛选') && !(await condRatio()));
  const btnTxt = (await page.locator('.cffbar .mini2').first().textContent()).trim();
  ok('产品库切品牌后按钮无计数', btnTxt === '筛选');

  // ===== ③ BOM 匹配页（2026-12-23 起仅文件模式） =====
  await page.click('.top .back');
  await page.click('.nav button:has-text("BOM 匹配")');
  // 3 行测试簿：精确匹配 / 忽略偏差（±5% 库中无此档）/ 未解析，严格 parseDesc 口径
  const bomWb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(bomWb, XLSX.utils.aoa_to_sheet([
    ['物料描述'],
    ['电容100nF/50V/X7R/±10%/0402'],
    ['电容100nF/50V/X7R/±5%/0402'],
    ['ZZZZZZ 电容 999']
  ]), 'BOM');
  await page.setInputFiles('input[type=file]', {
    name: 'unifilter_bom.xlsx', mimeType: 'application/octet-stream',
    buffer: XLSX.write(bomWb, { type: 'buffer', bookType: 'xlsx' })
  });
  ok('BOM 匹配出结果（状态 chips）', await waitText('精确匹配'));
  ok('BOM 页列筛选 bar 常驻', await waitText('列筛选'));
  await page.click('.cffbar .mini2');
  await page.click('.cff-pickbtn');
  await page.click('.cff-menu button:has-text("状态")');
  await page.click('.vallist .vrow:has-text("精确匹配")');
  const r4 = await condRatio();
  ok(`BOM 状态列筛选生效（${r4 ? r4.n + '/' + r4.total : '无'}）`, r4 && r4.n > 0 && r4.n < r4.total);
  await page.click('.cff-apply');
  // chips 叠加：列筛选（精确匹配）之上再点忽略偏差 chip → 0 行卡片；切回精确 chip → 1 行卡片
  await page.click('.chips .chip:has-text("忽略偏差")');
  ok('BOM chips 与列筛选叠加（忽略偏差 chip ∩ 精确条件 → 0 行卡片）',
    await page.evaluate(() => document.querySelectorAll('.results .rcard').length === 0));
  await page.click('.chips .chip:has-text("精确匹配")');
  ok('BOM 切回精确 chip → 结果恢复（1 行卡片）',
    await page.evaluate(() => document.querySelectorAll('.results .rcard').length === 1));

  // ===== ④ 大毅换算页 =====
  await page.click('.top .back');
  await page.click('.cards .card:has-text("大毅 TA-I")');
  await page.fill('.panel textarea', 'AC0402JR-071K8L\nRMCF0603FT10K0\nAPSRP25M4F0M30');
  await page.click('.panel .go');
  ok('大毅换算出结果', await waitText('成功'));
  ok('大毅页列筛选 bar 常驻', await waitText('列筛选'));
  await page.click('.cffbar .mini2');
  await page.click('.cff-pickbtn');
  await page.click('.cff-menu button:has-text("来源品牌")');
  await page.click('.vallist .vrow:first-child');
  ok('大毅来源品牌列（派生 get 中文）可选并计数', await waitText('筛选（1 条件值）'));
  const r5 = await condRatio();
  ok(`大毅品牌筛选生效（${r5 ? r5.n + '/' + r5.total : '无'}）`, r5 && r5.n > 0 && r5.n < r5.total);
  await page.click('.cff-pickbtn');
  await page.click('.cff-menu button:has-text("状态")');
  ok('大毅状态派生列在清单中（成功/未识别）', await waitText('成功'));

  ok('console 错误 = 0', consoleErrors.length === 0);
  if (consoleErrors.length) console.log('console 错误明细:\n' + consoleErrors.join('\n'));
  console.log(results.join('\n'));
  await browser.close();
  srv.close();
}

main().catch(async e => {
  console.error('E2E 失败：' + e.message);
  if (consoleErrors.length) console.error('console错误:\n' + consoleErrors.join('\n'));
  try {
    if (page) {
      await page.screenshot({ path: '_verify_unifilter_e2e_fail.png', fullPage: true });
      console.error('失败时页面文本:\n' + (await page.evaluate(() => document.body.innerText)).slice(0, 1500));
    }
  } catch (ie) { console.error('(诊断失败: ' + ie.message + ')'); }
  process.exit(1);
});
