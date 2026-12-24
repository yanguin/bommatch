/* P1 问题清单修复回归验证（2026-12-23）
   覆盖 P1-3 外链与下载路径校验 / P1-4 产品库损坏回落与原子写入 /
         P1-5 授权检查 http 重定向与异常收敛 / P1-6 移动端版本比较 / P1-7 更新源与强制 SHA-256
   运行：node _test_p1_security.js */
const fs = require('fs');
const path = require('path');
const os = require('os');
const vm = require('vm');

const ROOT = __dirname;
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
let pass = 0, fail = 0;
function check(cond, label) {
  if (cond) { pass++; console.log('PASS  ' + label); }
  else { fail++; console.error('FAIL  ' + label); }
}
// 从源码抽取顶层函数并在隔离沙箱中运行，保证测的是真实代码而非重写副本
function extractFn(src, signature) {
  const start = src.indexOf(signature);
  if (start < 0) return null;
  const end = src.indexOf('\n}', start);
  return end < 0 ? null : src.slice(start, end + 2);
}

const mainSrc = read('main.js');
const lcSrc = read('license-checker.js');
const cfc = require('./copy-format-core.js');
const mobileSrc = read('mobile/app.js');
const rendererSrc = read('renderer.js');

// ---- P1-3 外链与下载路径校验 ----
check(mainSrc.includes('const safeName = sanitizeSaveName(t && t.saveName)') &&
      mainSrc.includes('!dest.startsWith(baseDir + path.sep)'), '[P1-3] download-specs 消毒文件名并校验目标目录边界');
check(mainSrc.includes('return isAllowedExternalUrl(url) ? url : null;') &&
      mainSrc.includes('return isAllowedExternalUrl(signed) ? signed : null;'), '[P1-3] resolveSpecPdfUrl 入口与抽取链接均过白名单');
check(mobileSrc.includes('return window.CFC ? window.CFC.specFullUrl(sp && sp.FileUrl) : \'\';') &&
      mobileSrc.includes('if (!url) continue; // 非官网域外链一律拒绝'), '[P1-3] 移动端规格书 URL 委托共享核心并过滤非法链接');
check(!/gh-proxy\.com|ghproxy\.net/.test(mobileSrc), '[P1-7] 移动端无第三方代理域名');

const sanitizeFn = extractFn(mainSrc, 'function sanitizeSaveName(raw)');
check(!!sanitizeFn, '[P1-3] sanitizeSaveName 可抽取');
const sbox = { path, URL };
vm.createContext(sbox);
vm.runInContext(sanitizeFn + '\nthis.fn = sanitizeSaveName;', sbox);
const sanitize = sbox.fn;
check(sanitize('..\\..\\evil.pdf') === 'evil.pdf', '[P1-3] 路径穿越 ..\\..\\evil.pdf → evil.pdf');
check(sanitize('C:\\Windows\\evil.pdf') === 'evil.pdf', '[P1-3] 绝对路径 → 仅保留基础名');
check(sanitize('..') === null && sanitize('') === null, '[P1-3] 空名与 .. 拒收');
check(sanitize('T225K0402X5R100NCT.pdf') === 'T225K0402X5R100NCT.pdf', '[P1-3] 正常型号文件名不变');

const specUrlCases = [
  ['https://www.viiyong.com/product/PR-15197', 'https://www.viiyong.com/product/PR-15197', '官网绝对 URL'],
  ['https://file.viiyong.com/uploads/a.pdf?Expires=1', 'https://file.viiyong.com/uploads/a.pdf?Expires=1', '签名 PDF'],
  ['/product/PR-15197', 'https://www.viiyong.com/product/PR-15197', '站内相对路径'],
  ['https://evil.com/a.pdf', '', '外域绝对 URL'],
  ['http://www.viiyong.com@evil.com/a.pdf', '', 'userinfo 混淆'],
  ['//evil.com/a.pdf', '', '协议相对 URL'],
  ['/../etc/passwd', '', '相对路径穿越'],
  ['javascript:alert(1)', '', 'javascript 协议']
];
for (const [input, want, label] of specUrlCases) {
  check(cfc.specFullUrl(input) === want, `[P1-3] specFullUrl ${label} → ${want || '空串'}`);
}

// ---- P1-4 产品库损坏回落与原子写入 ----
const loadFn = extractFn(mainSrc, 'function loadJsonData(relativePath, notFoundMsg)');
const atomicFn = extractFn(mainSrc, 'function writeJsonAtomic(dest, content)');
check(!!loadFn && !!atomicFn, '[P1-4] loadJsonData / writeJsonAtomic 可抽取');
const mbox = { fs, path, process, __dirname: ROOT, getDataFileCandidates: () => [] };
vm.createContext(mbox);
vm.runInContext(loadFn + '\n' + atomicFn + '\nthis.loadJsonData = loadJsonData; this.writeJsonAtomic = writeJsonAtomic;', mbox);

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bommatch-p1-'));
try {
  const bad = path.join(tmpDir, 'bad.json');
  const good = path.join(tmpDir, 'good.json');
  fs.writeFileSync(bad, '{broken');
  fs.writeFileSync(good, JSON.stringify({ total: 1, list: [{ productName: 'V104K0402X7R500NBT' }] }));
  mbox.getDataFileCandidates = () => [bad, good];
  const loaded = mbox.loadJsonData('x.json', '数据文件不存在');
  check(loaded.total === 1 && loaded.list[0].productName === 'V104K0402X7R500NBT', '[P1-4] 首个候选损坏时回落内置库');
  mbox.getDataFileCandidates = () => [bad];
  const allBad = mbox.loadJsonData('x.json', '数据文件不存在');
  check(!!allBad.error && allBad.error.includes('解析失败'), '[P1-4] 全部候选损坏时返回带原因的 error 而不抛异常');

  const dest = path.join(tmpDir, 'viiyong_products_full.json');
  fs.writeFileSync(dest, JSON.stringify({ total: 0, list: [] }));
  mbox.writeJsonAtomic(dest, JSON.stringify({ total: 2, list: [{ productName: 'A' }, { productName: 'B' }] }));
  check(JSON.parse(fs.readFileSync(dest, 'utf8')).total === 2, '[P1-4] 原子替换覆盖已有产品库成功');
  check(fs.readdirSync(tmpDir).filter(f => f.includes('.tmp-')).length === 0, '[P1-4] 无临时文件残留');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

// ---- P1-5 授权检查：http 重定向收敛、跳转上限、响应体积上限 ----
const httpGetFn = extractFn(lcSrc, 'function httpGet(url, callback, redirectsLeft)');
check(!!httpGetFn && lcSrc.includes('const MAX_REDIRECTS = 5;') && lcSrc.includes('const MAX_RESPONSE_BYTES = 1024 * 1024;'),
      '[P1-5] httpGet 可抽取且含跳转/体积上限常量');
const { EventEmitter } = require('events');
function runHttpGetCase(handler) {
  return new Promise(resolve => {
    const lbox = {
      URL,
      REMOTE_RAW_URL: 'https://gitee.com/yanguin/bommatch/raw/master/version.txt',
      https: { get: handler }
    };
    vm.createContext(lbox);
    const limits = (lcSrc.match(/const MAX_REDIRECTS = \d+;/) || [''])[0] + '\n' +
                   (lcSrc.match(/const MAX_RESPONSE_BYTES = [\d\s*]+;/) || [''])[0];
    vm.runInContext(limits + '\n' + httpGetFn + '\nthis.fn = httpGet;', lbox);
    let calls = 0;
    lbox.fn('https://gitee.com/a', (err, data, status) => { calls++; resolve({ err, data, status, calls }); });
  });
}
function mockReq() {
  return { on() { return this; }, setTimeout() { return this; }, destroy() {} };
}
(async () => {
  // 1) 重定向到 http：旧实现同步抛 ERR_INVALID_PROTOCOL，现收敛为 callback 错误
  let r = await runHttpGetCase((url, opts, cb) => {
    const res = new EventEmitter();
    res.statusCode = 302; res.headers = { location: 'http://gitee.com/target' }; res.resume = () => {};
    setImmediate(() => cb(res));
    return mockReq();
  });
  check(!!r.err && /非 HTTPS 重定向/.test(r.err.message) && r.calls === 1, '[P1-5] 302 到 http 收敛为 callback 错误，不再同步抛出');

  // 2) https 循环重定向 >5 次终止
  r = await runHttpGetCase((url, opts, cb) => {
    const res = new EventEmitter();
    res.statusCode = 302; res.headers = { location: '/loop' }; res.resume = () => {};
    setImmediate(() => cb(res));
    return mockReq();
  });
  check(!!r.err && /重定向次数/.test(r.err.message) && r.calls === 1, '[P1-5] 循环 302 在 5 跳后终止并回调错误');

  // 3) 响应体 >1MB 截断
  r = await runHttpGetCase((url, opts, cb) => {
    const res = new EventEmitter();
    res.statusCode = 200; res.headers = {}; res.destroy = () => {};
    setImmediate(() => { cb(res); res.emit('data', Buffer.alloc(1024 * 1024 + 1)); });
    return mockReq();
  });
  check(!!r.err && /1MB/.test(r.err.message) && r.calls === 1, '[P1-5] 超大响应被 1MB 上限截断并回调错误');

  // 4) 正常 200 响应
  r = await runHttpGetCase((url, opts, cb) => {
    const res = new EventEmitter();
    res.statusCode = 200; res.headers = {};
    setImmediate(() => { cb(res); res.emit('data', Buffer.from('1.4.8')); res.emit('end'); });
    return mockReq();
  });
  check(!r.err && r.data === '1.4.8' && r.status === 200, '[P1-5] 正常 HTTPS 200 响应行为不变');

  // ---- P1-6 移动端版本比较 ----
  const verFn = extractFn(mobileSrc, 'function compareDataVersions(a, b)');
  check(!!verFn, '[P1-6] compareDataVersions 可抽取');
  const vbox = {};
  vm.createContext(vbox);
  vm.runInContext(verFn + '\nthis.fn = compareDataVersions;', vbox);
  const cmp = vbox.fn;
  const verCases = [
    ['1.4.8', '1.4.7', 1, '多段纯数字升级'],
    ['1.4.7', '1.4.7', 0, '多段纯数字相等（修复 NaN 恒判）'],
    ['1.4.6', '1.4.7', -1, '多段纯数字降级'],
    ['1.10', '1.9', 1, '逐段数值而非字典序'],
    ['1.4.7-alpha.3', '1.4.7-alpha.3', 0, '预发布版本相等'],
    ['1.4.7-alpha.3', '1.4.7-alpha.4', -1, '预发布序号比较'],
    ['1.4.7-alpha.3', '1.4.7', -1, '预发布低于正式版'],
    ['1.4.8', '1.4.7-alpha.3', 1, '正式版高于旧预发布'],
    ['1.4.7-alpha.3', null, 1, '本地无版本视为发现新版本']
  ];
  for (const [a, b, want, label] of verCases) {
    check(cmp(a, b) === want, `[P1-6] ${label}：(${a}, ${b}) → ${want}`);
  }

  // ---- P1-7 更新源与 SHA-256 强制校验（静态契约） ----
  check(mobileSrc.includes("return ['https://github.com/yanguin/bommatch/releases/latest/download/' + file];"),
        '[P1-7] 更新资产仅走官方 GitHub 直链');
  check(mobileSrc.includes("throw new Error('当前环境不支持 SHA-256 校验（需安全上下文），已拒绝更新');") &&
        mobileSrc.includes("if (!m.sha256 || !/^[a-f0-9]{64}$/i.test(m.sha256)) throw new Error('远端元数据缺少有效 SHA-256，已拒绝更新');") &&
        !mobileSrc.includes('if (hex && hex !== m.sha256)'),
        '[P1-7] SHA-256 强制校验，无 subtle / 无哈希时拒绝而非静默跳过');
  check(mobileSrc.includes('if (!(window.isSecureContext && window.crypto && crypto.subtle))') &&
        rendererSrc.includes("this.$message.warning('规格书链接不在官网白名单内');"),
        '[P1-7] 非安全上下文入口拒绝更新；桌面非法规格链提示');

  console.log(`\nP1 修复验证：${pass} PASS / ${fail} FAIL`);
  process.exit(fail ? 1 : 0);
})();
