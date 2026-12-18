// 真库抽查：新库在 matcher-core 匹配链路上可用（构建索引 + 型号精确/规格匹配命中）
const fs = require('fs');
const path = require('path');
const core = require('../matcher-core');

const lib = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'viiyong_products_full.json'), 'utf8'));
const built = core.buildIndex(lib); // 入参为整个库对象，返回 { index, total }

let pass = 0, fail = 0;
function check(name, fn) {
  try {
    const ok = fn();
    if (ok) { pass++; console.log('PASS', name); } else { fail++; console.log('FAIL', name); }
  } catch (e) { fail++; console.log('FAIL', name, '-', e.message); }
}

// 1) 微容自型号解析 → 精确命中（matchSpec 返回 {items, names, matchType}）
check('微容自型号 T106K1206X7T100N2P 精确命中', () => {
  const spec = core.parseProductName('T106K1206X7T100N2P');
  if (!spec) return false;
  const hits = core.matchSpec(spec, built.index);
  return hits.matchType === 'exact' && hits.items.some(h => h.name === 'T106K1206X7T100N2P');
});

// 2) 他牌型号解析 → 规格命中（三星 CL10B104KB8NNNC：0603/X7R/100nF/50V，基线可解析样本）
check('三星 CL10B104KB8NNNC 解析→库中命中', () => {
  const spec = core.parseOtherBrandMlcc('CL10B104KB8NNNC');
  if (!spec) return false;
  const hits = core.matchSpec(spec, built.index);
  return hits.items.length > 0;
});

// 3) 新下架型号确认不在库
check('下架型号 A104M0603X8R500NDT 已不在库', () => {
  return !lib.list.some(x => x.productName === 'A104M0603X8R500NDT');
});

// 4) 新库 specs.FileUrl 形态抽检
check('specs.FileUrl 均为 /product/ 详情页路径', () => {
  return lib.list.every(x => !x.specs.length || /^\/product\/PR-\d+$/.test(x.specs[0].FileUrl));
});

console.log(`\n真库抽查: ${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
