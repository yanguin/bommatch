/* E2E 验证：移动端型号筛选「复制详细信息」（与电脑端 copy-format-core.js 同源）
   覆盖：未勾选禁用 → 默认预设复制逐字一致 → 预设菜单切换（ERP反查）→ 记忆 lastId → 全选多行复制 → 反选清零
   运行：node _verify_mobile_copy_e2e.js （console 错误必须为 0） */
const http = require('http');
const fs = require('fs');
const path = require('path');
const CFC = require('./copy-format-core.js');

const ROOT = __dirname;
const PORT = 8799;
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
  const ctx = await browser.newContext();
  await ctx.addInitScript(() => {
    window.__copiedText = '';
    window.__copyCalls = 0;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: t => { window.__copiedText = t; window.__copyCalls++; return Promise.resolve(); } }
    });
  });
  const consoleErrors = [];
  const page = await ctx.newPage();
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', e => consoleErrors.push('pageerror: ' + e.message));

  const results = [];
  const ok = (name, cond) => { const line = (cond ? '✅ ' : '❌ ') + name; results.push(line); console.log(line); if (!cond) process.exitCode = 1; };
  const waitText = async (text, timeout = 15000) => {
    const t0 = Date.now();
    for (;;) {
      if (await page.evaluate(t => document.body.innerText.includes(t), text)) return true;
      if (Date.now() - t0 > timeout) return false;
      await page.waitForTimeout(200);
    }
  };
  const selRows = () => page.evaluate(() => {
    const app = document.querySelector('#app').__vue__;
    return app.cfFilteredRows.filter(r => r._sel).map(r => ({
      productName: r.productName || '', inputName: r.inputName || '',
      size: r.size || '', tempCharacteristics: r.tempCharacteristics || '',
      capacity: r.capacity || '', capacityDeviation: r.capacityDeviation || '',
      voltage: r.voltage, unmatched: !!r.unmatched, specs: r.specs || []
    }));
  });

  await page.goto('http://127.0.0.1:' + PORT + '/mobile/index.html', { waitUntil: 'domcontentloaded' });
  ok('首页就绪（微容 22,471 条）', await waitText('22,471 条', 30000));
  await page.click('.nav button:has-text("型号筛选")');
  ok('共享核心 CFC 已加载', await page.evaluate(() => !!window.CFC && window.CFC.COPY_BUILT_IN_PRESETS.length === 7));

  // 查询出真实结果（村田 GRM188R71C104KA01D → 16V 库内无档，改 50V 命中真库）
  await page.fill('.finput input', 'GRM188R71C104KA01D');
  await page.click('button.go.mini');
  await waitText('0603/X7R/100nF/±10%/16V');
  await page.locator('.frow input').nth(1).fill('50');
  await page.click('.ffbar .go');
  ok('查询出结果（匹配产品数 > 0）', await waitText('匹配产品数'));

  // ① 未勾选行：复制按钮禁用，菜单不出现
  ok('未勾选行时复制按钮禁用', await page.locator('.ffCopyDetail').isDisabled());
  ok('未勾选行时格式按钮禁用', await page.locator('.ffCopyFmtBtn').isDisabled());

  // ② 勾选第一行 → 默认预设「型号/规格」复制，与 Node 侧桌面核心逐字一致
  await page.locator('.rcard .rcheck input').first().check();
  ok('勾选 1 行生效', await waitText('已选 1'));
  await page.click('.ffCopyDetail');
  const rows1 = await selRows();
  const expect1 = CFC.copyRowsText(CFC.findCopyPreset('modelSpec'), rows1).text;
  const copied1 = await page.evaluate(() => window.__copiedText);
  ok('默认预设「型号/规格」复制内容与桌面核心逐字一致', rows1.length === 1 && copied1 === expect1 && copied1.includes('/0402/X7R/') === false && /\/0603\/X7R\/100nF\/±10%\/50V$/.test(copied1));

  // ③ 展开预设菜单 → 6 个可选预设（含「ERP反查」）→ 切换预设后复制内容同步、记忆 lastId
  await page.click('.ffCopyFmtBtn');
  const menuN = await page.locator('.ffCopyFmtItem').count();
  ok('预设菜单列出 6 个内置预设（除默认项）', menuN === 6);
  await page.click('.ffCopyFmtItem:has-text("ERP反查")');
  const expect2 = CFC.copyRowsText(CFC.findCopyPreset('erpLookup'), rows1).text;
  const copied2 = await page.evaluate(() => window.__copiedText);
  ok('「ERP反查」复制内容与桌面核心逐字一致', copied2 === expect2 && copied2.startsWith('CCAP,100NF,±10%,50V,X7R,SMD0603==》'));
  ok('主按钮跟随上次使用预设名', await waitText('复制详细信息（ERP反查）'));
  const lastId = await page.evaluate(() => JSON.parse(localStorage.getItem('bommatch_copy_cfg') || '{}').lastId);
  ok('lastId 持久化与电脑端同键名', lastId === 'erpLookup');

  // ④ 全选 → 多行复制行数与已选数一致，且按当前记忆预设逐行填充
  await page.click('.selbar .mini2:has-text("全选")');
  const selAll = await page.evaluate(() => {
    const m = document.body.innerText.match(/已选 (\d+)/);
    return m ? +m[1] : 0;
  });
  await page.click('.ffCopyDetail');
  const allRows = await selRows();
  const expectAll = CFC.copyRowsText(CFC.findCopyPreset('erpLookup'), allRows).text;
  const copiedAll = await page.evaluate(() => window.__copiedText);
  ok('全选多行复制（' + selAll + ' 行）与桌面核心逐字一致', selAll > 1 && allRows.length === selAll && copiedAll === expectAll);
  ok('复制反馈 toast 含行数与格式名', await waitText('已复制 ' + selAll + ' 行（格式：ERP反查）'));

  // ⑤ 反选清零 → 按钮恢复禁用
  await page.click('.selbar .mini2:has-text("反选")');
  ok('反选清零后复制按钮禁用', await page.locator('.ffCopyDetail').isDisabled());

  // ⑥ 复制产品型号（与桌面 copySelectedModels 逐字一致：\n 分隔 / 暂无匹配）
  await page.click('.selbar .mini2:has-text("全选")');
  const allRows2 = await selRows();
  await page.click('.ffCopyModels');
  const copiedModels = await page.evaluate(() => window.__copiedText);
  ok('「复制产品型号」与桌面输出逐字一致（多行换行）',
     copiedModels === allRows2.map(r => r.productName || (r.unmatched ? '暂无匹配' : '')).filter(Boolean).join('\n'));

  // ⑦ 自定义复制格式弹窗（对齐桌面 copyDlg：换行/Tab、分隔符、风格、字段胶囊、预设存删恢复）
  await page.click('.ffCopyFmtBtn');
  await page.click('.ffCopyDlgBtn');
  ok('自定义复制格式弹窗打开', await page.locator('.sheet.copydlg').isVisible());
  const dlgPresetN = await page.locator('.cd-pill').count();
  ok('弹窗列出全部 7 个内置预设', dlgPresetN === 7);
  const previewInit = await page.locator('.cd-pre').innerText();
  const expectPreviewInit = CFC.copyRowsText(CFC.findCopyPreset('erpLookup'), allRows2.slice(0, 2)).text;
  ok('弹窗预览（前 2 行）与桌面核心逐字一致（初始 lastId=ERP反查）', previewInit === expectPreviewInit);

  // 多行改 Tab 分隔（贴 Excel 自动分列）
  await page.selectOption('.copydlg select', 't');
  const previewTab = await page.locator('.cd-pre').innerText();
  const expectTab = CFC.copyRowsText({ ...CFC.findCopyPreset('erpLookup'), rowSep: 't' }, allRows2.slice(0, 2)).text;
  ok('多行 Tab 分隔预览与桌面核心逐字一致', previewTab === expectTab && previewTab.includes('\t'));

  // 字段胶囊增删调序
  await page.locator('.cd-tok').first().locator('b').click();
  await page.locator('.cd-add:has-text("＋ 规格书链接")').click();
  await page.locator('.cd-tok').last().locator('a').first().click();
  const dlgCfg = await page.evaluate(() => JSON.parse(JSON.stringify(document.querySelector('#app').__vue__.copyDlg)));
  ok('字段胶囊增删调序生效', !dlgCfg.tokens.includes('ccap') && dlgCfg.tokens.includes('spec') && dlgCfg.tokens.length === 8);
  const previewEdited = await page.locator('.cd-pre').innerText();
  ok('编辑后预览与桌面核心逐字一致', previewEdited === CFC.copyRowsText(dlgCfg, allRows2.slice(0, 2)).text);

  // 按当前编辑态直接复制（不必先存预设）
  await page.fill('.cd-name', '我的Tab格式');
  await page.click('.cd-pri');
  const copiedDlg = await page.evaluate(() => window.__copiedText);
  ok('弹窗直接复制含 Tab 分隔且与桌面核心逐字一致',
     copiedDlg === CFC.copyRowsText({ ...dlgCfg, name: '我的Tab格式' }, allRows2).text && copiedDlg.includes('\t'));
  ok('弹窗复制后自动收起', !(await page.locator('.sheet.copydlg').isVisible()));
  ok('弹窗复制反馈含格式名', await waitText('已复制 ' + allRows2.length + ' 行（格式：我的Tab格式）'));

  // 存为预设 → 格式菜单出现自定义项 → 点选即按自定义格式复制
  await page.click('.ffCopyFmtBtn');
  await page.click('.ffCopyDlgBtn');
  await page.locator('.cd-pill:has-text("ERP反查")').click();
  await page.selectOption('.copydlg select', 't');
  await page.fill('.cd-name', '我的Tab格式');
  await page.click('.cd-sec');
  await page.click('.sheet.copydlg .x');
  await page.click('.ffCopyFmtBtn');
  ok('自定义预设出现在格式菜单', (await page.locator('.ffCopyFmtItem').count()) === 7 && await waitText('我的Tab格式'));
  await page.click('.ffCopyFmtItem:has-text("我的Tab格式")');
  const customPreset = await page.evaluate(() => document.querySelector('#app').__vue__.copyCustomPresets[0]);
  const copiedCustom = await page.evaluate(() => window.__copiedText);
  ok('点选自定义预设复制与桌面核心逐字一致（含 Tab 分隔）',
     copiedCustom === CFC.copyRowsText(customPreset, allRows2).text && copiedCustom.includes('\t'));
  ok('自定义预设持久化与电脑端同键名', await page.evaluate(() => {
    const cfg = JSON.parse(localStorage.getItem('bommatch_copy_cfg') || '{}');
    return Array.isArray(cfg.custom) && cfg.custom.length === 1 && cfg.custom[0].name === '我的Tab格式';
  }));

  // 删自定义预设 + 删内置预设 + 恢复内置预设
  await page.click('.ffCopyFmtBtn');
  await page.click('.ffCopyDlgBtn');
  await page.locator('.cd-pill[data-id^="custom_"] b').click();
  await page.locator('.cd-pill[data-id="spec"] b').click();
  const delState = await page.evaluate(() => {
    const app = document.querySelector('#app').__vue__;
    return { custom: app.copyCustomPresets.map(p => p.name), hidden: app.copyHiddenBuiltIn };
  });
  ok('删除自定义与内置预设生效', delState.custom.length === 0 && delState.hidden.includes('spec'));
  ok('出现「恢复内置预设」入口', await page.locator('.cd-link:has-text("恢复内置预设")').isVisible());
  await page.click('.cd-link:has-text("恢复内置预设")');
  ok('一键恢复全部内置预设', await page.evaluate(() => document.querySelector('#app').__vue__.copyHiddenBuiltIn.length === 0));
  ok('恢复后弹窗预设回到 7 个', (await page.locator('.cd-pill').count()) === 7);

  ok('console 错误为 0', consoleErrors.length === 0);
  if (consoleErrors.length) console.log('consoleErrors:', consoleErrors);

  console.log('\n' + results.join('\n'));
  console.log(`\n共 ${results.length} 项：${results.filter(r => r.startsWith('✅')).length} PASS / ${results.filter(r => r.startsWith('❌')).length} FAIL`);
  await browser.close();
  srv.close();
}
main().catch(e => { console.error(e); process.exit(1); });
