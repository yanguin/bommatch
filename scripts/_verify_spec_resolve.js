// 换签名链路真机验证：从 main.js 抽 resolveSpecPdfUrl 整体（fetchHtml 用 node fetch mock），真详情页端到端
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
// 抽 fetchHtml 与 resolveSpecPdfUrl 两个函数源码
const f1 = src.match(/\/\/ 用 Electron net 抓取页面 HTML[\s\S]*?function fetchHtml\(url\) \{[\s\S]*?\n\}/);
const f2 = src.match(/async function resolveSpecPdfUrl\(url\) \{[\s\S]*?\n\}/);
if (!f1 || !f2) { console.error('FAIL: 未在 main.js 找到 fetchHtml/resolveSpecPdfUrl'); process.exit(1); }

// node fetch 版 fetchHtml（签名与真函数同构：200 校验 + HTML 返回）——顶层命名，供 eval 出的函数引用
const fetchHtml = async (url) => {
  const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 Chrome/124.0.0.0' } });
  if (r.status !== 200) throw new Error('HTTP ' + r.status);
  return r.text();
};
eval(f2[0]); // eval 出的函数声明提升到模块作用域，直接引用裸名 resolveSpecPdfUrl

(async () => {
  // 1) 相对路径形态
  const realUrl = await resolveSpecPdfUrl('/product/PR-15197');
  console.log('签名链接:', realUrl.slice(0, 110) + '...');
  if (!realUrl || !/Expires=|Signature=/.test(realUrl)) { console.error('FAIL: 未解析出签名链接'); process.exit(1); }

  // 2) 签名链接可下载（GET + Range：OSS 签名含 HTTP method，HEAD 会被 403；只取前 100 字节验证）
  const h = await fetch(realUrl, { headers: { Range: 'bytes=0-99' } });
  console.log('GET+Range:', h.status, h.headers.get('content-type'), h.headers.get('content-range'));
  const buf = Buffer.from(await h.arrayBuffer());
  if (h.status !== 206 && h.status !== 200) { console.error('FAIL: 签名链接不可下载'); process.exit(1); }
  if (!buf.slice(0, 5).toString('latin1').startsWith('%PDF')) { console.error('FAIL: 内容非 PDF'); process.exit(1); }

  // 3) specFullUrl 补全后的完整 URL 形态（download-specs 传入形态）
  const full = await resolveSpecPdfUrl('https://www.viiyong.com/product/PR-15197');
  if (!full || !/Signature=/.test(full)) { console.error('FAIL: 完整 URL 形态未解析'); process.exit(1); }
  console.log('完整 URL 形态 OK');

  // 4) 非详情页 URL 原样返回
  const passthrough = await resolveSpecPdfUrl('/UploadFiles/规格书-CN/x.pdf');
  if (passthrough !== '/UploadFiles/规格书-CN/x.pdf') { console.error('FAIL: 非详情页 URL 被改写'); process.exit(1); }
  console.log('验证通过');
})();
