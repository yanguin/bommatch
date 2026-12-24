/* E2E 验证：移动端型号筛选页（桌面 filter-core.js 同源链路）
   覆盖：解析回填（回显+chips）→ 单型号查询命中 → 勾选/全选/反选 → 批量规格书（本地 mock PDF 拦截）
        → 空条件拦截 → 多型号（精确+未匹配占位+规格描述锚定）+ 统计
   运行：node _verify_mobile_filter_e2e.js  （console 错误必须为 0） */
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PORT = 8793;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg' };
const MOCK_PDF = Buffer.from('%PDF-1.4\n%BOMMatch mock datasheet for E2E\n%%EOF');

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

  // 官网 /product/<ID> 详情页 → 含当日签名 datasheet 链接的 HTML；/datasheet/ → mock PDF
  // 与桌面 resolveSpecPdfUrl 链路保持一致，带 CORS 头供 WebView/浏览器 fetch 解析
  await ctx.route(/https:\/\/www\.viiyong\.com\//, route => {
    const u = route.request().url();
    if (/\/product\//.test(u)) {
      route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: '<html><a href="https://www.viiyong.com/uploads/product-assets/datasheet/mock.pdf?token=e2e&amp;ts=1">datasheet</a></html>' });
    } else {
      route.fulfill({ status: 200, contentType: 'application/pdf',
        headers: { 'Access-Control-Allow-Origin': '*' }, body: MOCK_PDF });
    }
  });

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
  ok('进入筛选页（默认单型号态）', await waitText('解析回填'));

  // ① 解析回填：村田型号 → 回显摘要 + chips 点亮 + 容量/电压精确回填
  await page.fill('.finput input', 'GRM188R71C104KA01D');
  await page.click('button.go.mini');
  ok('解析摘要回显（0603/X7R/100nF/±10%/16V）', await waitText('0603/X7R/100nF/±10%/16V'));
  const chipOn = await page.evaluate(() => Array.from(document.querySelectorAll('.fsec .chip.on')).map(b => b.textContent.trim()));
  ok('chips 点亮（0603/1608M + X7R + ±10%）', chipOn.includes('0603/1608M') && chipOn.includes('X7R') && chipOn.includes('±10%'));
  const capVal = await page.inputValue('.frow input');
  const capUnit = await page.inputValue('.frow select');
  ok('容量精确回填（100 nF）', capVal === '100' && capUnit === 'nF');

  // 解析出 16V（库内 0603 X7R 104 无 16V 档，真实覆盖缺口）→ 改 50V（真库有 V104K0603X7R500NDT）保证命中
  await page.locator('.frow input').nth(1).fill('50');

  // ② 查询 → 结果列表 + 选择条
  await page.click('.ffbar .go');
  ok('查询出结果（匹配产品数 > 0）', await waitText('匹配产品数'));
  const cardN = await page.locator('.rcard').count();
  ok('结果卡片渲染（' + cardN + ' 张）', cardN > 0);

  // ③ 卡片按钮文案「详情」+ 全选/反选/批量规格书（详情页解析签名 PDF → 文件下载，不 window.open）
  const specBtnN = await page.locator('.specbtn').count();
  ok('卡片规格书按钮已改名为「详情」', specBtnN === 0 || (await page.locator('.specbtn').first().innerText()).trim() === '详情');
  await page.click('.selbar .mini2:has-text("全选")');
  const selAll = await page.evaluate(() => {
    const m = document.body.innerText.match(/已选 (\d+)/);
    return m ? +m[1] : 0;
  });
  ok('全选生效（已选 ' + selAll + '）', selAll === Math.min(cardN, 200));
  await page.evaluate(() => {
    window.__openCalls = [];
    window.open = function(u) { window.__openCalls.push(u); return null; };
  });
  const downloads = [];
  page.on('download', d => downloads.push(d.suggestedFilename()));
  await page.click('.selbar .mini2.primary2');
  if (specBtnN > 0) {
    ok('批量下载成功（无回退打开）', await waitText('下载 ' + selAll + ' 份'));
    ok('下载不调用 window.open', await page.evaluate(() => window.__openCalls.length === 0));
    ok('触发文件下载（a[download]）', downloads.length > 0 && downloads[0].endsWith('.pdf'));
  } else {
    ok('勾选行均无规格书 → 如实提示', await waitText('勾选的行都没有规格书'));
  }
  // ③½ 下载提示栏 + APK SAF 回调链路（防「下载中」卡死回归：回调必须挂 window）
  if (specBtnN > 0) {
    ok('下载提示栏显示完成态与 100%', await page.locator('.dlbar.ok').count() === 1 &&
       (await page.locator('.dlbar .dlpct').innerText()).trim() === '100%');
    ok('下载结束后按钮恢复（不卡「下载中」）', (await page.locator('.selbar .mini2.primary2').innerText()).trim() === '↓ 规格书');
    await page.evaluate(() => {
      window.AndroidBridge = {
        pickSpecSave: json => {
          const tasks = JSON.parse(json);
          setTimeout(() => window.__bommatchSpecSaveProgress && window.__bommatchSpecSaveProgress(0, tasks.length, 45, tasks[0].saveName, '下载 PDF'), 40);
          setTimeout(() => window.__bommatchSpecSaveCb && window.__bommatchSpecSaveCb(tasks.map(t => ({ name: t.saveName, ok: true, err: '' }))), 400);
        }
      };
    });
    await page.click('.selbar .mini2.primary2');
    ok('APK 路径注册 window.__bommatchSpecSaveCb', await page.evaluate(() => typeof window.__bommatchSpecSaveCb === 'function'));
    ok('下载提示栏实时显示进度（45%）', await waitText('45%'));
    ok('APK 回调完成后提示成功且解除下载中', await waitText('已保存到所选位置') &&
       await page.locator('.dlbar.ok').count() === 1 &&
       (await page.locator('.selbar .mini2.primary2').innerText()).trim() === '↓ 规格书');
    ok('回调结束后清理 window 全局钩子', await page.evaluate(() => !window.__bommatchSpecSaveCb && !window.__bommatchSpecSaveProgress));
    await page.evaluate(() => {
      window.AndroidBridge.pickSpecSave = json => {
        const tasks = JSON.parse(json);
        setTimeout(() => window.__bommatchSpecSaveCb && window.__bommatchSpecSaveCb(tasks.map(t => ({ name: t.saveName, ok: false, err: 'HTTP 403' }))), 40);
      };
    });
    await page.click('.selbar .mini2.primary2');
    ok('失败回调显示失败态并解除下载中', await waitText('失败 ' + selAll + ' 份') &&
       await page.locator('.dlbar.fail').count() === 1 &&
       (await page.locator('.selbar .mini2.primary2').innerText()).trim() === '↓ 规格书');
    await page.evaluate(() => { delete window.AndroidBridge; });
  }
  await page.click('.selbar .mini2:has-text("反选")');
  ok('反选清零（全选态反选）', await waitText('已选 0'));

  // ④ 重置 + 空条件拦截
  await page.click('.ffbar .ghost');
  await page.click('.ffbar .go');
  ok('空条件拦截提示', await waitText('请至少设置一个筛选条件'));
  ok('空条件不出结果', await waitGone('匹配产品数'));

  // ⑤ 多型号：精确命中 + 未匹配占位行 + 规格描述锚定 + 统计
  await page.click('.seg button:has-text("多型号")');
  ok('切多型号（批量输入态）', await waitText('批量输入 · 每行一个'));
  await page.fill('textarea', 'T106K1206X7T100N2P\nZZZZZZ\nCCAP,100nF,±10%,50V,X7R,SMD0603');
  await page.click('.ffbar .go');
  ok('多型号统计（输入 3 · 匹配 2 · 未匹配 1）', await waitText('已匹配') && await waitText('未匹配'));
  const statsOk = await page.evaluate(() => {
    const ns = Array.from(document.querySelectorAll('.stat .n')).map(e => e.textContent.trim());
    return ns[0] === '3' && ns[1] === '2' && ns[2] === '1' && ns[3] >= 1;
  });
  ok('统计数值正确（3/2/1/产品数≥1）', statsOk);
  ok('未匹配占位行可见（ZZZZZZ）', await waitText('ZZZZZZ') && await waitText('暂无匹配'));
  ok('规格描述锚定命中（CCAP 行出产品）', await waitText('CCAP,100nF,±10%,50V,X7R,SMD0603'));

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
      await page.screenshot({ path: '_verify_filter_e2e_fail.png', fullPage: true });
      console.error('失败时页面文本（前 800 字）:\n' + (await page.evaluate(() => document.body.innerText)).slice(0, 800));
    }
  } catch (ie) { console.error('(诊断失败: ' + ie.message + ')'); }
  process.exit(1);
});
