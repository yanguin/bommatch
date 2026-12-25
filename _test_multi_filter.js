// 单测：filter-products-multi 筛选逻辑（2026-12-21 逻辑搬移至 filter-core.js 后改为直测共享模块）
// 保留原全部断言；另断言 main.js 真实接线（IPC handler 委托 filter-core），防壳漂移
const fs = require('fs');
const { filterProductsMulti, filterProducts, normalizeModelInput, aggressiveNormalize, cleanFeatures, columnValues, applyColFilters } = require('./filter-core.js');

// 接线断言：main.js 必须真实 require filter-core 并注册两个 filter IPC handler
const src = fs.readFileSync('C:/Users/yangu/Desktop/viiyong/bommatch/main.js', 'utf8');
if (!src.includes("require('./filter-core.js')")) throw new Error('main.js 未接线 filter-core.js');
if (!src.includes("ipcMain.handle('filter-products-multi'")) throw new Error('main.js 丢失 filter-products-multi handler');
if (!src.includes("ipcMain.handle('filter-products'")) throw new Error('main.js 丢失 filter-products handler');

// 与 IPC handler 同参签名（event 仅兼容旧调用形态）
const fn = (event, { products, names, series, exactOnly }) => filterProductsMulti(products, names, series, exactOnly);

// 构造测试产品库
const products = {
  list: [
    { productName: 'T106K1206X7T100N2P', features: '<span>软端子</span>', size: '1206/3216M', tempCharacteristics: 'X7T', capacity: '10pF', capacityDeviation: '±10%', voltage: '25', specs: [{ Title: 'S1', FileUrl: 'u1' }] },
    { productName: 'B106K0603X7R100N2P', features: '', size: '0603/1608M', tempCharacteristics: 'X7R', capacity: '10pF', capacityDeviation: '±10%', voltage: '50', specs: [] },
    { productName: 'V106K0805X5R100N2P', features: '', size: '0805/2012M', tempCharacteristics: 'X5R', capacity: '10pF', capacityDeviation: '±20%', voltage: '16', specs: [] },
    { productName: 'A106K0402X7R100N2P', features: '', size: '0402/1005M', tempCharacteristics: 'X7R', capacity: '10pF', capacityDeviation: '±10%', voltage: '100', specs: [] },
    { productName: 'T100F0402C0G250NBT', features: '', size: '0402/1005M', tempCharacteristics: 'C0G', capacity: '10pF', capacityDeviation: '±5%', voltage: '25', specs: [] },
    { productName: 'T225K0805X7R160N2P', features: '', size: '0805/2012M', tempCharacteristics: 'X7R', capacity: '2.2uF', capacityDeviation: '±10%', voltage: '16', specs: [] },
    { productName: 'T475K0805X7R160N2P', features: '', size: '0805/2012M', tempCharacteristics: 'X7R', capacity: '4.7uF', capacityDeviation: '±10%', voltage: '16', specs: [] },
    { productName: 'T225K0603X5R160N2P', features: '', size: '0603/1608M', tempCharacteristics: 'X5R', capacity: '2.2uF', capacityDeviation: '±10%', voltage: '16', specs: [] },
    { productName: 'B475K0805X7R160NHR', features: '', size: '0805/2012M', tempCharacteristics: 'X7R', capacity: '4.7uF', capacityDeviation: '±10%', voltage: '16', specs: [] }
  ]
};

const event = { sender: { send: () => {} } };
let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name); }
}

(async () => {
  // 1. 基本顺序 + 精确匹配 + 大小写不敏感
  let r = await fn(event, { products, names: ['t106k1206x7t100n2p', 'B106K0603X7R100N2P'] });
  check('两条精确命中', r.data.length === 2 && r.stats.matchedInputs === 2 && r.stats.unmatchedInputs === 0);
  check('按输入顺序', r.data[0].inputName === 't106k1206x7t100n2p' && r.data[0].productName === 'T106K1206X7T100N2P' && r.data[1].productName === 'B106K0603X7R100N2P');
  check('带 inputIndex', r.data[0].inputIndex === 0 && r.data[1].inputIndex === 1);

  // 2. 模糊匹配（includes 兜底）
  r = await fn(event, { products, names: ['V106'] });
  check('模糊命中', r.data.length === 1 && r.data[0].productName === 'V106K0805X5R100N2P');

  // 2b. 输入归一（2026-12-02 钦定 O→0；2026-12-25 两轮收窄：O 两侧均为数字/串边界才转 0，保三星电压码 O）+ NP0/NPO→C0G
  check('归一: COG→C0G', normalizeModelInput('xCOGy') === 'xC0Gy');
  check('归一: 小写 cog→C0G', normalizeModelInput('xcog').toUpperCase() === 'XC0G');
  check('归一: NPO(字母O)→C0G', normalizeModelInput('xNPOy') === 'xC0Gy');
  check('归一: NP0(数字0)→C0G', normalizeModelInput('xNP0y') === 'xC0Gy');
  check('归一: 小写 npo→C0G', normalizeModelInput('xnpo').toUpperCase() === 'XC0G');
  check('归一: 数字相邻 O→0', normalizeModelInput('x1O2o3') === 'x10203');
  check('归一: 尺寸码笔误 O402→0402', normalizeModelInput('O4O2') === '0402');
  check('归一: 三星电压码 O 保留', normalizeModelInput('CL21B225KOFVPNE') === 'CL21B225KOFVPNE');
  check('归一: 三星电压码 Q 后 O 保留', normalizeModelInput('CL21B475KOQVPNE') === 'CL21B475KOQVPNE');
  check('归一: 三星电压码 O 后接厚度数字 8 仍保留', normalizeModelInput('CL10A225KO8NNNC') === 'CL10A225KO8NNNC');
  // 激进归一（双变体兜底，2026-12-25）：微容输入 O 全转 0；他牌型号由保守变体承担
  check('激进归一: 微容尺寸码笔误 KO805→K0805', aggressiveNormalize('B475KO805X7R160NHR') === 'B475K0805X7R160NHR');
  check('激进归一: 三星电压码会被毁（由保守变体承担，互不干扰）', aggressiveNormalize('CL21B225KOFVPNE') === 'CL21B225K0FVPNE');
  check('归一: 已正确的 C0G 不变', normalizeModelInput('xC0Gy') === 'xC0Gy');
  // 端到端：精准路径（仅本型号）
  r = await fn(event, { products, names: ['T100F0402COG250NBT'], exactOnly: true });
  check('归一后精准命中 COG 误输', r.data.length === 1 && r.data[0].productName === 'T100F0402C0G250NBT');
  // 端到端：模糊路径
  r = await fn(event, { products, names: ['T100F0402COG250NBT'] });
  check('归一后模糊命中 COG 误输', r.data.length === 1 && r.data[0].productName === 'T100F0402C0G250NBT');
  // 端到端：NPO/NP0 写法（库里无 NP0 型号，归一后命中 C0G 型号）
  r = await fn(event, { products, names: ['T100F0402NPO250NBT'] });
  check('归一后命中 NPO 误输', r.data.length === 1 && r.data[0].productName === 'T100F0402C0G250NBT');
  r = await fn(event, { products, names: ['T100F0402NP0250NBT'] });
  check('归一后命中 NP0 标准写法', r.data.length === 1 && r.data[0].productName === 'T100F0402C0G250NBT');
  // 端到端：三星型号（电压码 O）经规格回落命中（2026-12-25 修复回归，实 bug：CL21B225KOFVPNE）
  r = await fn(event, { products, names: ['CL21B225KOFVPNE'] });
  check('三星型号规格回落命中（电压码 O 不被毁）', r.data.length === 1 && r.data[0].productName === 'T225K0805X7R160N2P' && r.data[0].unmatched !== true);
  r = await fn(event, { products, names: ['CL21B475KOQVPNE'] });
  check('三星 475 型号规格回落命中', r.data.length === 2 && r.data.some(x => x.productName === 'T475K0805X7R160N2P') && r.data.every(x => x.unmatched !== true));
  // 端到端：三星电压码 O 后接厚度数字（CL10A225KO8NNNC，2026-12-25 第二轮收窄回归）
  r = await fn(event, { products, names: ['CL10A225KO8NNNC'] });
  check('三星 KO8 型号规格回落命中', r.data.length === 1 && r.data[0].productName === 'T225K0603X5R160N2P' && r.data[0].unmatched !== true);
  // 端到端：微容尺寸码笔误双变体命中（B475KO805X7R160NHR → 激进变体精确命中 B 系列，2026-12-25 皇上实测问例）
  r = await fn(event, { products, names: ['B475KO805X7R160NHR'] });
  check('微容笔误型号激进变体精确命中（普通模式）', r.data.length === 1 && r.data[0].productName === 'B475K0805X7R160NHR' && r.data[0].unmatched !== true);
  r = await fn(event, { products, names: ['B475KO805X7R160NHR'] , exactOnly: true });
  check('微容笔误型号激进变体精确命中（仅本型号模式）', r.data.length === 1 && r.data[0].productName === 'B475K0805X7R160NHR' && r.data[0].unmatched !== true);
  // 端到端：单型号精准查询（filterProducts productNameOnly）双变体
  r = filterProducts(products, { productName: 'B475KO805X7R160NHR' }, { productNameOnly: true });
  check('单型号精准查询双变体命中', !r.error && r.data.length === 1 && r.data[0].productName === 'B475K0805X7R160NHR');

  // 3. 未匹配计数 + 占位行（未匹配输入在表格中可见）
  r = await fn(event, { products, names: ['T106K1206X7T100N2P', 'ZZZZZZ'] });
  check('未匹配计数', r.stats.totalInputs === 2 && r.stats.matchedInputs === 1 && r.stats.unmatchedInputs === 1);
  check('未匹配占位行', r.data.length === 2 && r.data[1].unmatched === true && r.data[1].inputName === 'ZZZZZZ');
  check('productCount 排除占位行', r.stats.productCount === 1);

  // 4. 不同输入命中同一产品：各自生成行（便于逐行核对）
  r = await fn(event, { products, names: ['T106K1206X7T100N2P', 'T106'] });
  check('重复命中各自成行', r.data.length === 2 && r.data[0].inputIndex === 0 && r.data[1].inputIndex === 1 && r.data[1].productName === 'T106K1206X7T100N2P');

  // 4b. 重复输入不去重：各自成组、各自计数（与用户输入一一对应）
  r = await fn(event, { products, names: ['T106K1206X7T100N2P', 't106k1206x7t100n2p'] });
  check('重复输入各自成行', r.stats.totalInputs === 2 && r.data.length === 2 && r.data.every(d => d.productName === 'T106K1206X7T100N2P'));

  // 5. names 为空 / 非数组
  r = await fn(event, { products, names: [] });
  check('空 names 报错', !!r.error);
  r = await fn(event, { products, names: 'x' });
  check('非数组 names 报错', !!r.error);

  // 6. products 未加载
  r = await fn(event, { products: null, names: ['A'] });
  check('products 防御', r.error === '产品数据未加载');

  // 7. 元素校验：非字符串/超长剔除
  r = await fn(event, { products, names: [123, 'x'.repeat(101), '   ', 'A106K0402X7R100N2P'] });
  check('剔除无效元素', r.data.length === 1 && r.stats.totalInputs === 1);

  // 8. 超 200 行截断（未匹配输入也生成占位行）
  const many = [];
  for (let i = 0; i < 205; i++) many.push('NOMATCH' + i);
  many[0] = 'T106K1206X7T100N2P';
  r = await fn(event, { products, names: many });
  check('截断 200 + truncated', r.truncated === true && r.stats.totalInputs === 200 && r.data.length === 200 && r.stats.productCount === 1 && r.stats.unmatchedInputs === 199);

  // 9. specs/features 透传
  r = await fn(event, { products, names: ['T106K1206X7T100N2P'] });
  check('specs 透传', Array.isArray(r.data[0].specs) && r.data[0].specs.length === 1);
  check('features 清洗', r.data[0].features === '软端子');

  // 10. 规格描述匹配（容量为锚定字段）；无命中生成占位行
  r = await fn(event, { products, names: ['CCAP,560pF,±10%,50V,X7R,SMD0402'] });
  check('规格无匹配产品', r.stats.unmatchedInputs === 1 && r.data.length === 1 && r.data[0].unmatched === true);

  // 构造含规格可命中产品的库：10pF ±10% 50V X7R 0402
  const products2 = {
    list: [
      { productName: 'B104K0402X7R500N2P', features: '', size: '0402/1005M', tempCharacteristics: 'X7R', capacity: '100pF', capacityDeviation: '±10%', voltage: '50', specs: [] },
      { productName: 'A104K0402X7R500N2P', features: '', size: '0402/1005M', tempCharacteristics: 'X7R', capacity: '100pF', capacityDeviation: '±10%', voltage: '50', specs: [] },
      { productName: 'V104K0402X7R500N2P', features: '', size: '0402/1005M', tempCharacteristics: 'X7R', capacity: '100pF', capacityDeviation: '±10%', voltage: '50', specs: [] },
      { productName: 'B104K0402C0G500N2P', features: '', size: '0402/1005M', tempCharacteristics: 'C0G', capacity: '100pF', capacityDeviation: '±5%', voltage: '50', specs: [] },
      { productName: 'B224K0603X7R500N2P', features: '', size: '0603/1608M', tempCharacteristics: 'X7R', capacity: '220pF', capacityDeviation: '±10%', voltage: '50', specs: [] }
    ]
  };

  // 11. 规格描述：全字段命中（多产品，跨系列）
  r = await fn(event, { products: products2, names: ['CCAP,100pF,±10%,50V,X7R,SMD0402'] });
  check('规格全字段多产品命中', r.stats.matchedInputs === 1 && r.data.length === 3);
  check('规格命中产品集合', r.data.every(d => ['B104K0402X7R500N2P', 'A104K0402X7R500N2P', 'V104K0402X7R500N2P'].includes(d.productName)));
  check('规格 inputName 透传', r.data[0].inputName === 'CCAP,100pF,±10%,50V,X7R,SMD0402');

  // 12. 规格描述：NP0 归一 C0G + 偏差过滤
  r = await fn(event, { products: products2, names: ['CCAP,100pF,±5%,50V,NP0,SMD0402'] });
  check('NP0 归一 C0G 命中', r.data.length === 1 && r.data[0].productName === 'B104K0402C0G500N2P');

  // 13. 规格描述：容量换算（nF/uF）
  r = await fn(event, { products: products2, names: ['CCAP,0.22nF,±10%,50V,X7R,SMD0603'] });
  check('nF 换算命中 0603', r.data.length === 1 && r.data[0].productName === 'B224K0603X7R500N2P');

  // 14. 型号 + 规格混合输入
  r = await fn(event, { products: products2, names: ['B104K0402C0G500N2P', 'CCAP,100pF,±10%,50V,X7R,SMD0402', 'ZZZ'] });
  check('混合输入统计', r.stats.totalInputs === 3 && r.stats.matchedInputs === 2 && r.stats.unmatchedInputs === 1);
  check('混合输入结果含型号与规格命中', r.data.length === 5 && r.data.filter(d => d.unmatched).length === 1);

  // 15. 无容量字段不触发规格匹配（纯型号误输入防误判；避开产品名子串）
  r = await fn(event, { products: products2, names: ['FOOBAR'] });
  check('无容量不触发规格匹配', r.stats.unmatchedInputs === 1 && r.data.length === 1 && r.data[0].unmatched === true);

  // 16. 系列查询条件：限定搜索范围（products2 中 100pF/X7R/0402 规格分布在 A/B/V 三系列）
  r = await fn(event, { products: products2, names: ['CCAP,100pF,±10%,50V,X7R,SMD0402'], series: ['A'] });
  check('系列限定只搜 A', r.data.length === 1 && r.data[0].productName === 'A104K0402X7R500N2P');
  check('系列限定命中数 hitCount', r.data[0].hitCount === 1);
  // 16b. 所选系列无该规格产品 → 未匹配占位行（hitCount 0）
  r = await fn(event, { products: products2, names: ['CCAP,100pF,±10%,50V,X7R,SMD0402'], series: ['T'] });
  check('系列内无产品→未匹配占位', r.stats.unmatchedInputs === 1 && r.data.length === 1 && r.data[0].unmatched === true && r.data[0].hitCount === 0);
  // 16c. 系列限定作用于精确/模糊匹配
  r = await fn(event, { products, names: ['T106K1206X7T100N2P'], series: ['A'] });
  check('系列限定精确匹配', r.stats.unmatchedInputs === 1 && r.data[0].unmatched === true);
  r = await fn(event, { products, names: ['T106K1206X7T100N2P'], series: ['T'] });
  check('系列内精确命中', r.data.length === 1 && r.data[0].hitCount === 1);
  // 16d. series 非法值防御：只认 A/T/B/V，纯非法值集 = 不过滤；空数组 = 不过滤
  r = await fn(event, { products, names: ['T106K1206X7T100N2P'], series: ['X'] });
  check('非法系列值忽略', r.data.length === 1 && r.data[0].productName === 'T106K1206X7T100N2P');
  r = await fn(event, { products, names: ['T106K1206X7T100N2P'], series: [] });
  check('空系列不过滤', r.data.length === 1 && r.data[0].productName === 'T106K1206X7T100N2P');

  // 17. 特点列筛选（2026-12-23 钦命改整串组合）：选项与过滤均为完整特点字符串，不拆单特点
  const appSrc = fs.readFileSync('C:/Users/yangu/Desktop/viiyong/bommatch/mobile/app.js', 'utf8');
  check('移动端特点列定义不拆单特点（无 features.split）',
    (appSrc.match(/features.*split\(['"]、['"]\)/g) || []).length === 0 &&
    (appSrc.match(/\{ k: 'features', t: '特点', get: r => FC\.cleanFeatures\(r\.features\) \}/g) || []).length === 2);
  const featRows = [
    { features: '<span>AEC-Q200</span><span>弯曲裂纹</span><span>软端子</span><span>RoHS</span><span>REACH</span>' },
    { features: 'AEC-Q200、RoHS、REACH' },
    { features: 'RoHS、REACH' },
    { features: 'AEC-Q200、RoHS、REACH' }
  ];
  const featCol = { k: 'features', t: '特点', get: r => cleanFeatures(r.features) };
  const featVals = columnValues(featRows, featCol, '');
  check('特点选项 = 3 组完整组合串（与数据逐字一致，计数正确）',
    featVals.length === 3 &&
    featVals.some(v => v.k === 'AEC-Q200、弯曲裂纹、软端子、RoHS、REACH' && v.n === 1) &&
    featVals.some(v => v.k === 'AEC-Q200、RoHS、REACH' && v.n === 2) &&
    featVals.some(v => v.k === 'RoHS、REACH' && v.n === 1));
  check('特点整串精确过滤（选 AEC-Q200、RoHS、REACH → 2 行）',
    applyColFilters(featRows, { features: ['AEC-Q200、RoHS、REACH'] }, [featCol]).length === 2);
  check('特点同列多组合 OR（两组齐全 → 3 行）',
    applyColFilters(featRows, { features: ['AEC-Q200、RoHS、REACH', 'AEC-Q200、弯曲裂纹、软端子、RoHS、REACH'] }, [featCol]).length === 3);

  // 18. P2-8 索引等价性：容量 ±0.001pF 边界桶与模糊首个命中顺序
  const edgeLib = {
    list: [
      { productName: 'A104K0402X7R500N2P', features: '', size: '0402/1005M', tempCharacteristics: 'X7R', capacity: '100pF', capacityDeviation: '±10%', voltage: '50', specs: [] },
      { productName: 'B104K0402X7R500N2P', features: '', size: '0402/1005M', tempCharacteristics: 'X7R', capacity: '100.0005pF', capacityDeviation: '±10%', voltage: '50', specs: [] },
      { productName: 'V104K0402X7R500N2P', features: '', size: '0402/1005M', tempCharacteristics: 'X7R', capacity: '100.002pF', capacityDeviation: '±10%', voltage: '50', specs: [] }
    ]
  };
  r = await fn(event, { products: edgeLib, names: ['CCAP,100pF,±10%,50V,X7R,SMD0402'] });
  check('容量 ±0.001pF 桶边界（含 100.0005、排除 100.002，保持列表顺序）',
    r.data.length === 2 && r.data[0].productName === 'A104K0402X7R500N2P' && r.data[1].productName === 'B104K0402X7R500N2P');
  r = await fn(event, { products: edgeLib, names: ['104K0402X7R'] });
  check('2-gram 模糊路径首个命中保持列表顺序', r.data.length === 1 && r.data[0].productName === 'A104K0402X7R500N2P');

  console.log(`\n结果: ${pass} pass / ${fail} fail`);
  process.exit(fail > 0 ? 1 : 0);
})();
