// 临时验证：字母 O 一律转 0 + NP0/NPO→C0G 归一后，单型号模糊 / 多型号精准+模糊 三条路径都能命中真实库
const fs = require('fs');

function normalizeModelInput(s) {
  return typeof s === 'string'
    ? s.replace(/O/gi, '0').replace(/NP0/gi, 'C0G')
    : s;
}

const db = JSON.parse(fs.readFileSync('C:/Users/yangu/Desktop/viiyong/bommatch/data/viiyong_products_full.json', 'utf8'));
const list = db.list || [];
console.log('库条数:', list.length);

// 从库里挑一个真实 C0G 型号做锚点
const anchor = list.find(p => p.productName && p.productName.includes('C0G') && p.productName.startsWith('T100F0402'));
if (!anchor) { console.log('未找到锚点型号，终止'); process.exit(1); }
const real = anchor.productName;
// 构造字母 O 版本（把 C0G 的数字 0 换回字母 O）
const typo = real.replace(/C0G/, 'COG');
console.log('真实型号:', real, '/ 用户误输:', typo);

let pass = 0, total = 0;
const check = (label, cond) => { total++; if (cond) { pass++; console.log('PASS', label); } else console.log('FAIL', label); };

const norm = normalizeModelInput(typo);
check('归一结果等于真实型号', norm === real);

// 单型号精准查询路径：includes
const singleHit = list.some(p => p.productName && p.productName.toLowerCase().includes(norm.toLowerCase()));
check('单型号模糊命中', singleHit);

// 多型号精准(仅本型号)路径：indexMap 精确命中
const indexMap = new Map();
for (const item of list) if (item.productName && !indexMap.has(item.productName.toUpperCase())) indexMap.set(item.productName.toUpperCase(), item);
check('多型号精准命中', indexMap.get(norm.toUpperCase()) === anchor);

// 不归一时的对照：确认原输入确实匹配不上（问题存在性证明）
const noNormSingle = list.some(p => p.productName && p.productName.toLowerCase().includes(typo.toLowerCase()));
check('不归一时模糊确实不命中(对照)', !noNormSingle);
const noNormExact = indexMap.get(typo.toUpperCase());
check('不归一时精准确实不命中(对照)', !noNormExact);

// 已正确的输入不受影响
check('正确输入 C0G 不被误改', normalizeModelInput(real) === real);
// 小写输入
check('小写 cog 也归一', normalizeModelInput(typo.toLowerCase()).toUpperCase() === real.toUpperCase());
// NPO(字母O)/NP0(数字0) → C0G：库里 0 条 NP0 型号，必须归到 C0G 才能命中（2026-12-02）
const typoNpo = real.replace(/C0G/, 'NPO');
const typoNp0 = real.replace(/C0G/, 'NP0');
check('NPO 误输归一后等于真实型号', normalizeModelInput(typoNpo) === real);
check('NP0 标准写法归一后等于真实型号', normalizeModelInput(typoNp0) === real);
const npoHit = list.some(p => p.productName && p.productName.toLowerCase().includes(normalizeModelInput(typoNpo).toLowerCase()));
check('NPO 误输归一后模糊命中', npoHit);
// 遇 O 必转 0（2026-12-02 午后扩权）：O 不止出现在 COG/NPO 里
const typoMidO = real.replace('100', '1O0');
check('型号中部 O 归一后等于真实型号', normalizeModelInput(typoMidO) === real);
const midOHit = indexMap.get(normalizeModelInput(typoMidO).toUpperCase()) === anchor;
check('型号中部 O 归一后精准命中', midOHit);
check('全小写 o 也转 0', normalizeModelInput('cog') === 'c0g');
check('多个 O 全转', normalizeModelInput('O1O2O') === '01020');

console.log(`\n${pass}/${total} PASS`);
process.exit(pass === total ? 0 : 1);
