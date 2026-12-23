/* E2E 验证：BOM 匹配文件模式（2026-12-22 对齐桌面 exe）
   覆盖：Excel 文件上传（SheetJS）→ PLMTITLE 列名自动回退 → 9 卡统计（重复物料/空描述/未解析）
        → 系列分组型号卡片（letter 列）→ 统一列筛选（状态/匹配数量/系列列）→ 多 sheet 切换 + 跳过提示 → 导出 Excel
   测试簿内嵌生成（node xlsx 同款 0.20.3），行内容来自真库锚点（0402 X7R 100nF 50V 真机容差命中）。
   运行：node _verify_mobile_bomfile_e2e.js  （console 错误必须为 0） */
const http = require('http');
const fs = require('fs');
const path = require('path');
const XLSX = require(path.join(__dirname, 'node_modules', 'xlsx'));

const ROOT = __dirname;
const PORT = 8799;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg' };

let page = null;
const consoleErrors = [];

function buildWorkbook() {
  // Sheet1：表头用 PLMTITLE（非默认「物料描述」，验证列名回退）
  const rows = [
    ['序号', 'PLMTITLE', '数量'],
    [1, '0402,100nF,±10%,50V,X7R', 10],
    [2, '0402,100nF,±10%,50V,X7R', 10],            // 重复物料
    [3, 'C/222/K/50/X5R/0402/A/RoHS', 5],
    [4, null, 1],                                   // 空描述
    [5, 'ZZZZZZ 电容 999', 1]                       // 未解析
  ];
  // Sheet2：无规格列 → skipped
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
  const statVal = async (label) => page.evaluate(lb => {
    const cards = Array.from(document.querySelectorAll('.stats .stat'));
    const c = cards.find(x => x.querySelector('.l') && x.querySelector('.l').textContent === lb);
    return c ? +c.querySelector('.n').textContent : null;
  }, label);

  await page.goto('http://127.0.0.1:' + PORT + '/mobile/index.html', { waitUntil: 'domcontentloaded' });
  ok('首页就绪（微容 22,471 条）', await waitText('22,471 条', 30000));
  await page.click('.nav button:has-text("BOM 匹配")');
  ok('BOM 页默认文件模式（选择文件按钮）', await waitText('选择 Excel / CSV 文件'));

  // 上传测试簿（PLMTITLE 表头 + 重复/空描述/未解析 + 第二个 sheet 无规格列）
  await page.setInputFiles('input[type=file]', { name: 'bom测试.xlsx', mimeType: 'application/octet-stream', buffer: buildWorkbook() });
  ok('匹配完成（9 卡统计出现）', await waitText('成功解析', 30000));

  // 统计口径（与桌面 matchSingleSheet 一致：total=5, duplicate=1, empty=1, unparse=1）
  ok('数据行 = 5', (await statVal('数据行')) === 5);
  ok('成功解析 = 2（PLMTITLE 列名回退生效）', (await statVal('成功解析')) === 2);
  ok('重复物料 = 1', (await statVal('重复物料')) === 1);
  ok('空描述 = 1', (await statVal('空描述')) === 1);
  ok('未解析 = 1', (await statVal('未解析')) === 1);
  
  const vE = await statVal('精确匹配'), vF = await statVal('容差匹配'), vI = await statVal('忽略偏差');
  const hitSum = vE + vF + vI;
  ok('精确+容差 ≥ 1（桌面口径：重复物料按唯一描述计次，精确=' + vE + ' 容差=' + vF + ' 忽略=' + vI + '）', hitSum >= 1);
  ok('chips 按行数计数（精确匹配 2 行，含重复）', await waitText('精确匹配 2'));

  // 系列分组卡片（letter 分组 pill + 匹配数量）
  ok('系列分组型号出现（X系列 pill）', await waitText('系列'));
  ok('匹配数量徽章出现', await waitText('匹配 '));

  // 统一列筛选：状态列 + 系列动态列
  await page.click('.cffbar .mini2');
  await page.click('.cff-pickbtn');
  ok('列下拉展开列出「匹配状态/匹配数量」', await page.locator('.cff-menu button:has-text("匹配数量")').count() === 1);
  ok('动态系列列在列下拉中', await page.locator('.cff-menu button:has-text("系列")').count() >= 1);
  await page.click(`.cff-menu button:has-text("系列")`);
  await page.click('.vallist .vrow:has-text("A104")');
  ok('系列列筛选生效（计数态）', await waitText('筛选（1 条件值）'));
  const ratio = await page.evaluate(() => {
    const el = document.querySelector('.cffbar .seln');
    if (!el) return null;
    const m = el.textContent.match(/(\d+)\/(\d+)/);
    return m ? { n: +m[1], total: +m[2] } : null;
  });
  ok(`系列列任一命中语义生效（${ratio ? ratio.n + '/' + ratio.total : '无'}）`, ratio && ratio.n > 0 && ratio.n < ratio.total);
  await page.click('.cff-reset');

  // chips 叠加：未解析 chip
  await page.click('.cff-apply');
  await page.click('.chips .chip:has-text("未解析")');
  ok('chips 未解析过滤（仅 ZZZZZZ 行）', await page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll('.results .rcard'));
    return cards.length === 1 && cards[0].textContent.includes('ZZZZZZ');
  }));
  await page.click('.chips .chip:has-text("全部")');

  // 多 sheet 切换 + 跳过提示
  ok('多 sheet 标签出现（含跳过）', await waitText('（跳过）'));
  await page.click('.sheet-tab:has-text("备注表")');
  ok('切换到跳过 sheet 显示原因', await waitText('该 sheet 未找到规格列'));
  await page.click('.sheet-tab:has-text("主表")');
  ok('切回主表恢复结果', await waitText('匹配 '));

  // 导出 Excel（浏览器路径 a[download]，无异常即可）
  await page.click('.actions button:has-text("导出 Excel")');
  ok('导出 Excel 无报错', await waitText('已导出 BOM匹配结果.xlsx'));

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
      await page.screenshot({ path: '_verify_bomfile_e2e_fail.png', fullPage: true });
      console.error('面板HTML:////n' + (await page.evaluate(() => { const el=document.querySelector('.cff'); return el ? el.outerHTML : 'NO .cff'; })));
    }
  } catch (ie) { console.error('(诊断失败: ' + ie.message + ')'); }
  process.exit(1);
});
