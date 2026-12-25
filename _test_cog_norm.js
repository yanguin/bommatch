// 验证：normalizeModelInput（filter-core.js 真实实现）在真实库上——
// COG/NPO/NP0 误输归一可命中 + 数字相邻 O 笔误归一可命中 + 三星电压码 O 保留不毁。
// 2026-12-25 改版：删除内嵌的旧归一副本（/O/gi→0 已废止），改测 filter-core 真函数；
// 三星 CL21B225KOFVPNE 多型号规格回落修复的回归锚点（实 bug：全局 O→0 毁电压码 O）。
const fs = require('fs');
const { normalizeModelInput, aggressiveNormalize, parseModelText, filterProductsMulti, filterProducts } = require('./filter-core.js');

const db = JSON.parse(fs.readFileSync('C:/Users/yangu/Desktop/viiyong/bommatch/data/viiyong_products_full.json', 'utf8'));
const list = db.list || [];
console.log('库条数:', list.length);

// 从库里挑一个真实 C0G 型号做锚点
const anchor = list.find(p => p.productName && p.productName.includes('C0G') && p.productName.startsWith('T100F0402'));
if (!anchor) { console.log('未找到锚点型号，终止'); process.exit(1); }
const real = anchor.productName;
const typo = real.replace(/C0G/, 'COG');
console.log('真实型号:', real, '/ 用户误输:', typo);

let pass = 0, total = 0;
const check = (label, cond) => { total++; if (cond) { pass++; console.log('PASS', label); } else console.log('FAIL', label); };

const norm = normalizeModelInput(typo);
check('COG 误输归一结果等于真实型号', norm === real);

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
// 数字相邻 O 笔误归一（2026-12-25 收窄后的保留能力）：型号中部 1O0 → 100
const typoMidO = real.replace('100', '1O0');
check('型号中部数字相邻 O 归一后等于真实型号', normalizeModelInput(typoMidO) === real);
const midOHit = indexMap.get(normalizeModelInput(typoMidO).toUpperCase()) === anchor;
check('型号中部数字相邻 O 归一后精准命中', midOHit);
check('尺寸码笔误 O402→0402', normalizeModelInput('O4O2') === '0402');
check('数字相邻多个 O 全转', normalizeModelInput('O1O2O') === '01020');
// 三星电压码 O 保留（2026-12-25 修复回归）：两侧皆字母的 O 不得被毁
check('三星电压码 O 保留', normalizeModelInput('CL21B225KOFVPNE') === 'CL21B225KOFVPNE');
check('三星电压码 Q+O 保留', normalizeModelInput('CL21B475KOQVPNE') === 'CL21B475KOQVPNE');
check('三星电压码 O 后接厚度数字仍保留', normalizeModelInput('CL10A225KO8NNNC') === 'CL10A225KO8NNNC');
check('国巨 NPO 介质段保留后由专规归一', normalizeModelInput('CC0603JRNPO9BN103') === 'CC0603JRC0G9BN103');

// 端到端：三星型号多型号规格回落命中真实库（实 bug 场景）
const r1 = filterProductsMulti(db, ['CL21B225KOFVPNE'], [], false);
const d1 = (r1.data || []).filter(x => !x.unmatched);
check('多型号端到端 CL21B225KOFVPNE 命中', d1.length > 0);
console.log('  命中:', d1.slice(0, 3).map(x => x.productName).join(', '));
const r2 = filterProductsMulti(db, ['CL21B475KOQVPNE'], [], false);
const d2 = (r2.data || []).filter(x => !x.unmatched);
check('多型号端到端 CL21B475KOQVPNE 命中', d2.length > 0);
console.log('  命中:', d2.slice(0, 3).map(x => x.productName).join(', '));
const r3 = filterProductsMulti(db, ['CL10A225KO8NNNC'], [], false);
const d3 = (r3.data || []).filter(x => !x.unmatched);
check('多型号端到端 CL10A225KO8NNNC 命中', d3.length > 0);
console.log('  命中:', d3.slice(0, 3).map(x => x.productName).join(', '));

// 微容尺寸码笔误双变体（2026-12-25 皇上实测问例）：B475KO805X7R160NHR → 库内真实 B475K0805X7R160NHR
check('激进归一: KO805→K0805', aggressiveNormalize('B475KO805X7R160NHR') === 'B475K0805X7R160NHR');
const r4 = filterProductsMulti(db, ['B475KO805X7R160NHR'], [], false);
const d4 = (r4.data || []).filter(x => !x.unmatched);
check('多型号端到端微容笔误精确命中 B 系列', d4.length === 1 && d4[0].productName === 'B475K0805X7R160NHR');
console.log('  命中:', d4.slice(0, 3).map(x => x.productName).join(', '));
const r5 = filterProducts(db, { productName: 'B475KO805X7R160NHR' }, { productNameOnly: true });
check('单型号精准查询微容笔误命中', !r5.error && r5.data.length === 1 && r5.data[0].productName === 'B475K0805X7R160NHR');
const s6 = parseModelText('B475KO805X7R160NHR');
check('单型号解析回落微容笔误可解析', !!s6 && s6.series === 'B' && s6.size === '0805/2012M' && s6.volt === 16);
console.log('  parseModelText:', JSON.stringify(s6));
// 激进归一安全性：库型号名 0 条含字母 O（微容输入 O 必为笔误）
check('库型号名 0 条含字母O（激进归一零误伤前提）', !list.some(p => /[O]/.test(p.productName || '')));

console.log(`\n${pass}/${total} PASS`);
process.exit(pass === total ? 0 : 1);
