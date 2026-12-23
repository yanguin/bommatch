/* E2E 验证 P1 三修复（2026-12-22 皇上钦命）
   P1-1 强茂库加载失败后可重试（原：失败一次永久死锁）
   P1-2 BOM 切到「跳过」sheet 结果区清空（原：残留上一 sheet 陈旧行）
   P1-3 大毅导出走 saveBlob 桥（原：APK WebView a[download] 静默失败）
   运行：node _verify_mobile_p1fix_e2e.js  （console 错误必须为 0） */
const http = require('http');
const fs = require('fs');
const path = require('path');
const XLSX = require(path.join(__dirname, 'node_modules', 'xlsx'));

const ROOT = __dirname;
const PORT = 8801;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg' };

let page = null;
const consoleErrors = [];

// 两 sheet 测试簿：主表（有规格列）+ 备注表（无规格列 → skipped）
function buildWorkbook() {
  const rows = [
    ['序号', 'PLMTITLE', '数量'],
    [1, '0402,100nF,±10%,50V,X7R', 10],
    [2, 'C/222/K/50/X5R/0402/A/RoHS', 5]
  ];
  const rows2 = [['序号', '备注'], [1, 'no spec col']];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), '主表');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows2), '备注表');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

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
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  page = await ctx.newPage();
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('net::ERR_FAILED')) consoleErrors.push(m.text()); });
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

  await page.goto('http://127.0.0.1:' + PORT + '/mobile/index.html', { waitUntil: 'domcontentloaded' });
  ok('首页就绪（微容 22,471 条）', await waitText('22,471 条', 30000));

  // ===== P1-1：强茂加载失败 → 重试按钮 → 重试成功 =====
  await page.route('**/data/qiangmao_products.json', r => r.abort());
  await page.click('.librow:has-text("强茂 MOSFET")');           // openLib('qm') → ensureQm → 失败
  ok('失败后徽章显示「失败」', await waitText('失败', 8000));
  await page.click('.top .back');                                // 重试按钮在首页产品库模块
  await page.waitForTimeout(400);
  const retryBtn = await page.evaluate(() => {
    const row = Array.from(document.querySelectorAll('.librow')).find(r => r.textContent.includes('强茂 MOSFET'));
    const b = row && row.querySelector('.loadbtn');
    return b ? b.textContent.trim() : null;
  });
  ok('失败后出现「重试」按钮（原版永久死锁）', retryBtn === '重试');
  await page.unroute('**/data/qiangmao_products.json');
  await page.click('.librow:has-text("强茂 MOSFET") .loadbtn');  // 重试
  ok('重试后徽章变「就绪」', await waitText('就绪', 20000));
  await page.click('.cards .card:has-text("强茂")');
  ok('强茂查询页可正常浏览（列筛选 bar 出现）', await waitText('列筛选'));
  await page.click('.top .back');
  await page.waitForTimeout(400);

  // ===== P1-2：BOM 切到跳过 sheet → 结果区清空，切回恢复 =====
  await page.click('.nav button:has-text("BOM 匹配")');
  ok('BOM 页文件模式就绪', await waitText('选择 Excel / CSV 文件'));
  await page.setInputFiles('input[type=file]', { name: 'bom两表.xlsx', mimeType: 'application/octet-stream', buffer: buildWorkbook() });
  ok('匹配完成（9 卡统计出现）', await waitText('成功解析', 30000));
  const rcardsBefore = await page.evaluate(() => document.querySelectorAll('.results .rcard').length);
  ok('主表结果渲染（' + rcardsBefore + ' 行卡片）', rcardsBefore === 2);
  await page.click('.sheet-tab:has-text("备注表")');
  ok('切换到跳过 sheet 显示原因提示', await waitText('该 sheet 未找到规格列'));
  const rcardsSkipped = await page.evaluate(() => document.querySelectorAll('.results .rcard').length);
  ok('跳过 sheet 结果区清空 0 行（原版残留上一 sheet 陈旧行，实际 ' + rcardsSkipped + ' 行）', rcardsSkipped === 0);
  await page.click('.sheet-tab:has-text("主表")');
  const rcardsBack = await page.evaluate(() => document.querySelectorAll('.results .rcard').length);
  ok('切回主表恢复 ' + rcardsBack + ' 行卡片', rcardsBack === 2);

  // ===== P1-3：大毅导出走 saveBlob 桥（模拟注入 AndroidBridge） =====
  await page.click('.top .back');
  await page.click('.cards .card:nth-child(3)');                 // 大毅换算卡
  ok('大毅页就绪', await waitText('开始换算'));
  await page.fill('.panel textarea', 'AC0402JR-071K8L');         // 国巨实样本
  await page.click('.panel button:has-text("开始换算")');
  ok('换算出结果', await waitText('大毅', 8000));
  // 注入桥（模拟 APK WebView）：捕获 saveFile 调用
  await page.evaluate(() => {
    window.__saved = null;
    window.AndroidBridge = { saveFile: (name, b64) => { window.__saved = { name, bytes: b64.length }; return 'OK'; } };
  });
  await page.click('.actions button:has-text("导出")');
  ok('桥路径 toast「已保存 …（下载目录）」', await waitText('已保存 大毅换算结果.csv', 6000));
  const saved = await page.evaluate(() => window.__saved);
  ok('AndroidBridge.saveFile 被调用且带 base64 内容（' + (saved ? saved.bytes + 'B' : '未调用') + '）', saved && saved.name === '大毅换算结果.csv' && saved.bytes > 100);

  ok('console 错误 = 0', consoleErrors.length === 0);
  if (consoleErrors.length) console.log('console 错误明细:\n' + consoleErrors.join('\n'));
  console.log(results.join('\n'));
  await browser.close();
  srv.close();
}

main().catch(async e => {
  console.error('E2E 失败：' + e.message);
  if (consoleErrors.length) console.error('console 错误:\n' + consoleErrors.join('\n'));
  try {
    if (page) {
      await page.screenshot({ path: '_verify_p1fix_e2e_fail.png', fullPage: true });
      console.error('失败时页面文本:\n' + (await page.evaluate(() => document.body.innerText)).slice(0, 1200));
    }
  } catch (ie) { console.error('(诊断失败: ' + ie.message + ')'); }
  process.exit(1);
});
