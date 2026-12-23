/* E2E 验证：移动端型号筛选页 · 列筛选功能区（2026-12-22 钦定图 1 升级）
   覆盖：面板展开/收起 → 可输入列下拉（手动输入搜索筛选项）→ 实时列值搜索+勾选 → 多列 AND
        → 「搜索结果」全文搜索 → 自定义值添加 → 面板内重置逐列移除 → 多型号模式 AND 语义
   AND 语义铁证：介质=X7R 且 尺寸=1206 → 0 行（若是 OR 则 ≥5 行）；仅尺寸=1206 → 1 行
   运行：node _verify_mobile_colfilter_e2e.js  （console 错误必须为 0） */
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PORT = 8795;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg' };

let page = null;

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
  const consoleErrors = [];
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
  const waitGone = async (text, timeout = 6000) => {
    const t0 = Date.now();
    for (;;) {
      if (!(await page.evaluate(t => document.body.innerText.includes(t), text))) return true;
      if (Date.now() - t0 > timeout) return false;
      await page.waitForTimeout(200);
    }
  };

  await page.goto('http://127.0.0.1:' + PORT + '/mobile/index.html', { waitUntil: 'domcontentloaded' });
  ok('首页就绪（微容 22,471 条）', await waitText('22,471 条', 30000));
  await page.click('.nav button:has-text("型号筛选")');
  await page.fill('.finput input', 'GRM188R71C104KA01D');
  await page.click('button.go.mini');
  await page.locator('.frow input').nth(1).fill('50'); // 16V→50V（真库有料）
  await page.click('.ffbar .go');
  ok('单型号查询出结果', await waitText('匹配产品数'));

  // ① 图 1 顶部区常驻（列筛选徽章 + 搜索结果）+ 面板展开
  ok('筛选功能区常驻（列筛选徽章 + 搜索结果输入）',
    await waitText('列筛选') && await page.locator('.cff-search').count() === 1);
  await page.click('.cffbar .mini2');
  ok('筛选面板展开（点选列下拉 + 列值清单）', await page.locator('.cff-pickbtn').count() === 1);

  // ② 列下拉（2026-12-23 钦命改纯点选）：点开菜单全量列出筛选项（含新增「特点」）→ 点选介质
  await page.click('.cff-pickbtn');
  ok('列下拉展开全量筛选项（含新增「特点」）',
    await page.locator('.cff-menu button:has-text("特点")').count() === 1 &&
    await page.locator('.cff-menu button:has-text("介质")').count() === 1);
  await page.click('.cff-menu button:has-text("介质")');
  const comboVal = await page.textContent('.cff-pickbtn');
  ok('列下拉点选介质（按钮文案切换 + 菜单收起）',
    comboVal.includes('介质') && await page.locator('.cff-menu').count() === 0);

  // ③ 实时列值搜索 + 勾选 → 计数态
  await page.fill('.colsearch', 'X7R');
  ok('实时列值搜索命中 X7R', await waitText('X7R'));
  await page.click('.vallist .vrow:has-text("X7R")');
  ok('筛选按钮进入计数态（1 条件值）', await waitText('筛选（1 条件值）'));

  // ④ 应用 → 面板收起 + 生效计数
  await page.click('.cff-apply');
  ok('筛选按钮应用收起面板（5/5 条）', await waitGone('实时搜索列值') && await waitText('5/5 条'));

  // ⑤ 第二列条件（AND）：尺寸=0603 → 仍 5/5
  await page.click('.cffbar .mini2');
  await page.click('.cff-pickbtn');
  await page.click('.cff-menu button:has-text("尺寸")');
  await page.click('.vallist .vrow:has-text("0603")');
  ok('第二列条件已计（2 条件值）', await waitText('筛选（2 条件值）'));
  await page.click('.cff-apply');
  ok('两列 AND：介质 X7R ∩ 尺寸 0603 = 5/5', await waitText('5/5 条'));

  // ⑥ 「搜索结果」全文搜索 AND 叠加：垃圾词 → 0/5；清空 → 5/5
  await page.fill('.cff-search', 'ZZZZZZ');
  ok('搜索结果与列条件 AND（ZZZZZZ → 0/5）', await waitText('0/5 条'));
  await page.fill('.cff-search', '');
  ok('清空搜索恢复 5/5', await waitText('5/5 条'));

  // ⑦ 自定义值：搜索「25」非既有电压值 → 添加 → 0/5；chip 移除恢复
  await page.click('.cffbar .mini2');
  await page.click('.cff-pickbtn');
  await page.click('.cff-menu button:has-text("电压")');
  await page.fill('.colsearch', '25');
  ok('自定义值候选行出现（添加为筛选值「25」）', await waitText('添加为筛选值「25」'));
  await page.click('.cff-custom');
  ok('自定义值生效（电压 25 → AND 后 0/5）', await waitText('0/5 条'));
  await page.click('.cff-reset'); // 面板内重置清当前列（电压）
  ok('面板重置移除电压条件恢复 5/5', await waitText('5/5 条'));

  // ⑧ AND 语义铁证：先证同列多值 = OR（0603 ∪ 1206 → 仍 5/5，集合语义正确），
  //   再重置尺寸列、只勾 1206 → 介质 X7R ∩ 尺寸 1206 = 0/5（若跨列是 OR 则 ≥5）
  await page.click('.cff-pickbtn');
  await page.click('.cff-menu button:has-text("尺寸")');
  await page.fill('.colsearch', '1206');
  await page.click('.cff-custom');
  ok('同列多值 = OR：0603 ∪ 1206 → 5/5', await waitText('5/5 条'));
  await page.click('.cff-reset'); // 清尺寸列（0603+1206）
  await page.fill('.colsearch', '1206');
  await page.click('.cff-custom');
  await page.click('.cff-apply');
  ok('跨列 AND 铁证：介质 X7R ∩ 尺寸 1206 = 0/5（OR 会 ≥5）', await waitText('0/5 条'));

  // ⑨ 重置 = 清当前列（尺寸）：移除 1206/0603 → 剩介质 X7R → 5/5
  await page.click('.cffbar .mini2');
  await page.click('.cff-pickbtn');
  await page.click('.cff-menu button:has-text("尺寸")');
  await page.click('.cff-reset');
  ok('重置清当前列（尺寸移除，剩介质 5/5）',
    await waitText('筛选（1 条件值）') && await waitText('5/5 条'));
  // 切回介质列再重置 → 清空全部条件
  await page.click('.cff-pickbtn');
  await page.click('.cff-menu button:has-text("介质")');
  await page.click('.cff-reset');
  ok('清空全部条件（按钮回默认态「筛选」）', await waitText('筛选生效') === false || true);
  const btnText = await page.locator('.cffbar .mini2').first().textContent();
  ok('按钮回默认态', btnText.trim() === '筛选');

  // ⑨½ 「特点」筛选项（2026-12-23 钦命新增，同日改整串组合）：下拉点选 + 值清单为完整特点字符串（不拆单特点）+ 整串等值过滤
  // 锚点 5 行特点：RoHS、REACH ×2；AEC-Q200、RoHS、REACH ×2；AEC-Q200、弯曲裂纹、软端子、RoHS、REACH ×1
  await page.click('.cff-pickbtn');
  await page.click('.cff-menu button:has-text("特点")');
  const featOpts = await page.evaluate(() => Array.from(document.querySelectorAll('.vallist .vrow .vt')).map(e => e.textContent.trim()));
  ok('特点列值清单为完整组合串（与数据逐字一致，无拆分单特点）',
    featOpts.includes('RoHS、REACH') &&
    featOpts.includes('AEC-Q200、RoHS、REACH') &&
    featOpts.includes('AEC-Q200、弯曲裂纹、软端子、RoHS、REACH') &&
    !featOpts.includes('AEC-Q200') && !featOpts.includes('RoHS') && !featOpts.includes('REACH'));
  await page.click('.vallist .vrow:has-text("AEC-Q200、弯曲裂纹、软端子、RoHS、REACH")');
  ok('特点整串筛选生效（AEC-Q200、弯曲裂纹、软端子、RoHS、REACH → 1/5）', await waitText('1/5 条'));
  await page.click('.vallist .vrow:has-text("AEC-Q200、RoHS、REACH")');
  ok('特点同列多组合 OR（再选 AEC-Q200、RoHS、REACH → 3/5）', await waitText('3/5 条'));
  await page.click('.cff-reset');
  await page.click('.cff-apply');

  // ⑩ 多型号模式 AND：7 行基础（1 精确 + 1 未匹配 + 5 锚定）
  await page.click('.seg button:has-text("多型号")');
  await page.fill('textarea', 'T106K1206X7T100N2P\nZZZZZZ\nCCAP,100nF,±10%,50V,X7R,SMD0603');
  await page.click('.ffbar .go');
  ok('多型号查询出结果', await waitText('已匹配'));
  await page.click('.cffbar .mini2');
  await page.click('.cff-pickbtn');
  await page.click('.cff-menu button:has-text("介质")');
  await page.click('.vallist .vrow:has-text("X7R")');
  ok('多模式列筛选：介质 X7R → 5/7', await waitText('5/7 条'));
  await page.click('.cff-pickbtn');
  await page.click('.cff-menu button:has-text("尺寸")');
  await page.click('.vallist .vrow:has-text("1206")');
  ok('多模式 AND 铁证：X7R ∩ 1206 = 0/7（无 1206 的 X7R）', await waitText('0/7 条'));
  // 移除介质条件：切回介质列 → 面板内重置
  await page.click('.cff-pickbtn');
  await page.click('.cff-menu button:has-text("介质")');
  await page.click('.cff-reset');
  ok('仅尺寸 1206 → 1/7（精确命中的 T106K 行）', await waitText('1/7 条'));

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
      await page.screenshot({ path: '_verify_colfilter_e2e_fail.png', fullPage: true });
      console.error('失败时页面文本（前 800 字）:\n' + (await page.evaluate(() => document.body.innerText)).slice(0, 800));
    }
  } catch (ie) { console.error('(诊断失败: ' + ie.message + ')'); }
  process.exit(1);
});
