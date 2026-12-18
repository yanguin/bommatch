// AVX 车规 K 系列 + 太诱车规 M 系（UMJ）解析回归测试（2026-12-18 皇上实样本驱动）
// 运行：node _test_avx_ty_auto.js
// 锚点来源：皇上 4 条实样本 + DigiKey/官方 PDF 页面参数（逐条注明）
const mc = require('./matcher-core.js');

let pass = 0, fail = 0;

function check(name, actual, expect) {
  const a = JSON.stringify(actual), e = JSON.stringify(expect);
  if (a === e) { pass++; }
  else { fail++; console.log(`FAIL ${name}\n  实际: ${a}\n  期望: ${e}`); }
}

// 便捷取值
function spec(model) {
  const r = mc.parseOtherBrandMlcc(model);
  if (!r) return null;
  return { size: r.size, temp: r.temp, cap: r.cap, dev: r.dev, volt: r.volt, series: r.series };
}

// ===== 一、皇上 4 条实样本 =====
check('KAM31GR71E225KU', spec('KAM31GR71E225KU'),
  { size: '1206', temp: 'X7R', cap: 2200000, dev: '±10%', volt: 25, series: 'A' });
check('UMJ325KB7106KMHP', spec('UMJ325KB7106KMHP'),
  { size: '1210', temp: 'X7R', cap: 10000000, dev: '±10%', volt: 50, series: 'T' });
check('KAF21KR72A104KL', spec('KAF21KR72A104KL'),
  { size: '0805', temp: 'X7R', cap: 100000, dev: '±10%', volt: 100, series: 'A' });
// 注意：描述写 ±10%，型号码 J=±5%，以型号为准
check('KAF21KR71H224JU', spec('KAF21KR71H224JU'),
  { size: '0805', temp: 'X7R', cap: 220000, dev: '±5%', volt: 50, series: 'A' });

// ===== 二、AVX K 系 DigiKey/官方锚点 =====
check('KAM15AR71H104JT(DK:0603/0.1uF/±5%/50V/X7R)', spec('KAM15AR71H104JT'),
  { size: '0603', temp: 'X7R', cap: 100000, dev: '±5%', volt: 50, series: 'A' });
check('KAM15AR72A102JT(DK:0603/1000pF/±5%/100V/X7R)', spec('KAM15AR72A102JT'),
  { size: '0603', temp: 'X7R', cap: 1000, dev: '±5%', volt: 100, series: 'A' });
check('KAM15AR71C105KT(DK:0603/1uF/±10%/16V/X7R)', spec('KAM15AR71C105KT'),
  { size: '0603', temp: 'X7R', cap: 1000000, dev: '±10%', volt: 16, series: 'A' });
check('KAM21BCG2A150JT(DK:0805/15pF/±5%/100V/C0G)', spec('KAM21BCG2A150JT'),
  { size: '0805', temp: 'C0G', cap: 15, dev: '±5%', volt: 100, series: 'A' });
check('KAM15ACG2A221GT(DK:0603/220pF/±2%/100V/C0G)', spec('KAM15ACG2A221GT'),
  { size: '0603', temp: 'C0G', cap: 220, dev: '±2%', volt: 100, series: 'A' });
check('KAM15AR81E681JT(Mouser:0603/680pF/±5%/25V/X8R)', spec('KAM15AR81E681JT'),
  { size: '0603', temp: 'X8R', cap: 680, dev: '±5%', volt: 25, series: 'A' });
check('KAM21AT70J226KU(DK别表:0805/22uF/±10%/6.3V/X7T)', spec('KAM21AT70J226KU'),
  { size: '0805', temp: 'X7T', cap: 22000000, dev: '±10%', volt: 6.3, series: 'A' });
check('KAF32LR71H106KUTR(DK:1210/10uF/±10%/50V/X7R)', spec('KAF32LR71H106KUTR'),
  { size: '1210', temp: 'X7R', cap: 10000000, dev: '±10%', volt: 50, series: 'A' });
check('KGM32ER71E105KUCT(DK替代表:1210/1uF/±10%/25V/X7R)', spec('KGM32ER71E105KUCT'),
  { size: '1210', temp: 'X7R', cap: 1000000, dev: '±10%', volt: 25, series: 'A' });

// ===== 三、太诱 M 系 DigiKey 锚点（UMJ/TMK，验证首字母=电压）=====
check('UMJ325AB7225MMHP(DK:1210/2.2uF/±20%/50V/X7R)', spec('UMJ325AB7225MMHP'),
  { size: '1210', temp: 'X7R', cap: 2200000, dev: '±20%', volt: 50, series: 'T' });
check('UMJ325AB7225KMHP(DK:1210/2.2uF/±10%/50V/X7R)', spec('UMJ325AB7225KMHP'),
  { size: '1210', temp: 'X7R', cap: 2200000, dev: '±10%', volt: 50, series: 'T' });
check('TMK325B7106MN-TR(DK:1210/10uF/±20%/25V/X7R)', spec('TMK325B7106MN-TR'),
  { size: '1210', temp: 'X7R', cap: 10000000, dev: '±20%', volt: 25, series: null });
check('TMK325B7105KD-T(DK:1210/1uF/±10%/25V/X7R)', spec('TMK325B7105KD-T'),
  { size: '1210', temp: 'X7R', cap: 1000000, dev: '±10%', volt: 25, series: null });
check('TMK325B7106KM-TD(DK:1210/10uF/±10%/25V/X7R)', spec('TMK325B7106KM-TD'),
  { size: '1210', temp: 'X7R', cap: 10000000, dev: '±10%', volt: 25, series: null });

// ===== 四、既有通用系列不回归 =====
check('JMK212BC6226MG-T(历史实样本)', spec('JMK212BC6226MG-T'),
  { size: '0805', temp: 'X6S', cap: 22000000, dev: '±20%', volt: 6.3, series: null });
check('LMK107B7225KA-TR(历史实样本)', spec('LMK107B7225KA-TR'),
  { size: '0603', temp: 'X7R', cap: 2200000, dev: '±10%', volt: 10, series: null });
check('MCASU105SCG101JFNA01(2026-11-09 修复样本)', spec('MCASU105SCG101JFNA01'),
  { size: '0402', temp: 'C0G', cap: 100, dev: '±5%', volt: 50, series: 'T' });

// ===== 五、厂商识别 =====
check('brand UMJ', mc.detectBrand('UMJ325KB7106KMHP'), 'TAIYO YUDEN(太阳诱电)');
check('brand KAM', mc.detectBrand('KAM31GR71E225KU'), 'KYOCERA AVX(京瓷AVX)');
check('brand KAF', mc.detectBrand('KAF21KR72A104KL'), 'KYOCERA AVX(京瓷AVX)');
check('brand TMK 不回归', mc.detectBrand('TMK325B7106MN-TR'), 'TAIYO YUDEN(太阳诱电)');

console.log(`\n结果: ${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
