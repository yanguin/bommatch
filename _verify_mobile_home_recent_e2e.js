// 2026-12-22 验证：① 首页布局（产品库模块在品牌卡上方）② 最近使用陈旧/非法 ts 清洗 ③ 正常记录相对时间
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = process.cwd(), PORT = 8788;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg' };
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) { pass++; console.log('✅ ' + name); } else { fail++; console.log('❌ ' + name); } };

const srv = http.createServer((req, res) => {
  const p = decodeURIComponent(req.url.split('?')[0]);
  const f = path.join(ROOT, p === '/' ? 'mobile/index.html' : p);
  fs.readFile(f, (e, b) => {
    if (e) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
    res.end(b);
  });
});

async function main() {
  await new Promise(r => srv.listen(PORT, '127.0.0.1', r));
  const pw = ['playwright', '@playwright/test', 'playwright-core',
    'C:/Users/yangu/.workbuddy/binaries/node/versions/22.23.4-6/node_modules/@playwright/cli/node_modules/playwright'];
  let chromium; for (const m of pw) { try { ({ chromium } = require(m)); if (chromium) break; } catch (e) {} }
  let browser; for (const c of ['msedge', 'chrome', null]) { try { browser = await chromium.launch({ channel: c || undefined, headless: true }); break; } catch (e) {} }
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', x => { if (x.type() === 'error') errs.push(x.text()); });
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));

  const waitText = async (t, ms = 6000) => {
    try { await page.waitForFunction(t2 => document.body.innerText.includes(t2), t, { timeout: ms }); return true; }
    catch (e) { return false; }
  };

  // ① 布局顺序：libmod 在 .cards 之前，且都在 .top 之后
  await page.goto('http://127.0.0.1:' + PORT + '/mobile/index.html', { waitUntil: 'domcontentloaded' });
  for (let i = 0; i < 150; i++) { if (await page.evaluate(() => document.body.innerText.includes('22,471 条') || document.body.innerText.includes('产品库'))) break; await page.waitForTimeout(200); }
  const order = await page.evaluate(() => {
    const top = document.querySelector('.page > .top');
    const lib = document.querySelector('.page > .libmod');
    const cards = document.querySelector('.page > .cards');
    if (!top || !lib || !cards) return null;
    return { topThen: top.compareDocumentPosition(lib) & Node.DOCUMENT_POSITION_FOLLOWING, libThen: lib.compareDocumentPosition(cards) & Node.DOCUMENT_POSITION_FOLLOWING,
      libText: lib.innerText.slice(0, 12) };
  });
  ok('产品库模块存在且紧跟页面标题（top → libmod）', order && order.topThen !== 0);
  ok('品牌卡在产品库模块之后（libmod → cards）', order && order.libThen !== 0);
  ok('产品库模块内容完整（标题+管理）', order && order.libText.includes('产品库') && await waitText('管理'));

  // ② localStorage 注入四类记录：正常 3 分钟前 / 陈旧 1099 小时前 / 超前 1 天 / ts 非字符串
  await page.evaluate(() => {
    const now = Date.now();
    const list = [
      { view: 'filter', icon: '⌕', title: '型号筛选', sub: '正常 · 3 分钟前', ts: now - 3 * 60000 },
      { view: 'bom', icon: '▦', title: 'BOM 匹配', sub: '陈旧 1099 小时', ts: now - 1099 * 3600000 },
      { view: 'dayi', icon: '≈', title: '大毅换算', sub: '时钟超前 1 天', ts: now + 86400000 },
      { view: 'qm', icon: '≡', title: '强茂查询', sub: 'ts 是字符串', ts: 'not-a-number' }
    ];
    localStorage.setItem('bommatch_recent', JSON.stringify(list));
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1200);
  const recentTxt = await page.evaluate(() => {
    const el = document.querySelector('.recent');
    return el ? el.innerText : '(no .recent)';
  });
  ok('正常记录保留并显示「3 分钟前」', recentTxt.includes('3 分钟前'));
  ok('陈旧记录（1099 小时）被清洗', !recentTxt.includes('1099 小时') && !recentTxt.includes('45 天前'));
  ok('时钟超前记录被清洗', !recentTxt.includes('大毅换算'));
  ok('非法 ts 记录被清洗', !recentTxt.includes('强茂查询'));
  // 30 天上限兜底验证：45.8 天前的记录不该出现
  ok('清洗后仅剩 1 条', await page.evaluate(() => document.querySelectorAll('.recent .row').length === 1));

  // ③ 功能回归：产品库「管理」入口、品牌卡点击仍可用
  await page.click('.libmod .mgmt');
  ok('产品库「管理」入口可用（进入管理页）', await waitText('产品库管理'));
  await page.click('.top .back');
  ok('返回首页正常', await waitText('最近使用'));
  await page.click('.cards .card >> nth=0');
  ok('品牌卡第一张可点击（进入型号筛选）', await waitText('型号筛选'));

  console.log('\nconsole 错误: ' + (errs.length ? errs.slice(0, 5).join(' | ') : '(无)'));
  ok('console 0 错误', errs.length === 0);
  console.log(`\n结果: ✅${pass} ❌${fail}`);
  await browser.close(); srv.close(); process.exit(fail ? 1 : 0);
}
main().catch(async e => { console.error('E2E 失败：' + e.message); try { await browser.close(); } catch (x) {} srv.close(); process.exit(1); });
