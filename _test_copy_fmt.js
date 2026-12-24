// 复制格式模板引擎回归测试（不依赖 Electron）
// 直测共享核心 copy-format-core.js + 断言桌面 renderer.js / 移动端 app.js 同源接线
const fs = require('fs');
const path = require('path');

const cfc = require('./copy-format-core.js');
const COPY_BUILT_IN_PRESETS = cfc.COPY_BUILT_IN_PRESETS;
const fillCopyTemplate = (cfg, row) => cfc.fillCopyTemplate(cfg, row);

// mock 行：与设计示例对齐的真实字段形态
const row = {
  productName: 'T225K0402X5R100NCT',
  inputName: '输入的原型号',
  size: '0402/1005M',
  tempCharacteristics: 'X5R(-55℃~85℃)',
  capacity: '2.2uF',
  capacityDeviation: '±10%',
  voltage: 10,
  unmatched: false
};
const PRESETS = ['modelSpec', 'spec', 'spec2model', 'erpLookup', 'erpFull', 'origDesc', 'modelInput'];

// 期望输出（皇上钦定的示例）
const EXPECT = {
  modelSpec:  'T225K0402X5R100NCT/0402/X5R/2.2uF/±10%/10V',
  spec:       '0402/X5R/2.2uF/±10%/10V',
  spec2model: '0402/X5R/2.2uF/±10%/10V==》T225K0402X5R100NCT',
  erpLookup:  'CCAP,2.2UF,±10%,10V,X5R,SMD0402==》T225K0402X5R100NCT',
  erpFull:    'CCAP,2.2UF,±10%,10V,X5R,SMD0402,T225K0402X5R100NCT',
  origDesc:   'CCAP,2.2UF,±10%,10V,X5R,SMD0402',
  modelInput: 'T225K0402X5R100NCT/输入的原型号'
};

let pass = 0, fail = 0;
function check(ok, name, extra) {
  if (ok) { pass++; console.log('PASS  ' + name); }
  else { fail++; console.log('FAIL  ' + name + (extra ? '\n  ' + extra : '')); }
}
for (const id of PRESETS) {
  const p = COPY_BUILT_IN_PRESETS.find(x => x.id === id);
  const out = fillCopyTemplate(p, row);
  check(out === EXPECT[id], id + ': ' + out, '期望: ' + EXPECT[id] + '\n  实际: ' + out);
}

// ---- 边界用例 ----
const edgeCases = [
  // 暂无匹配行：规格全空 + 型号走「暂无匹配」，spec2model 下悬空 ==》 应被清理
  { name: 'unmatched行清理悬空推导符',
    row: { unmatched: true, productName: '', size: '', tempCharacteristics: '', capacity: '', capacityDeviation: '', voltage: '' },
    preset: 'spec2model', expect: '暂无匹配' },
  // 字段中间空段省略：无偏差时用 / 连接不留空段
  { name: '空段自动省略',
    row: { unmatched: false, productName: '', size: '0603', tempCharacteristics: 'C0G(-55℃~125℃)', capacity: '100nF', capacityDeviation: '', voltage: 50 },
    preset: 'spec', expect: '0603/C0G/100nF/50V' },
  // 单型号模式无 inputName：modelInput 只剩型号
  { name: '输入型号为空省略',
    row: { unmatched: false, productName: 'T104K0201X5R100NJT', inputName: '', size: '', tempCharacteristics: '', capacity: '', capacityDeviation: '', voltage: '' },
    preset: 'modelInput', expect: 'T104K0201X5R100NJT' },
  // 风格关闭时容值/封装保持原样
  { name: '非ERP预设不做大写与SMD',
    row: { unmatched: false, productName: '', size: '0402/1005M', tempCharacteristics: 'X5R(-55℃~85℃)', capacity: '2.2uF', capacityDeviation: '±10%', voltage: 10 },
    preset: 'spec', expect: '0402/X5R/2.2uF/±10%/10V' },
];
for (const c of edgeCases) {
  const p = COPY_BUILT_IN_PRESETS.find(x => x.id === c.preset);
  const out = fillCopyTemplate(p, c.row);
  check(out === c.expect, '[边界] ' + c.name + ': ' + out, '期望: ' + c.expect + '\n  实际: ' + out);
}

// ---- 规格书链接字段（spec 胶囊）----
const SPEC_REL = '/UploadFiles/2024/T225K0402X5R100NCT.pdf';
const specPresets = [
  { id: 't1', name: '型号+规格书', sep: '/', tokens: ['model', 'spec'] },
  { id: 't2', name: '仅规格书(逗号分隔,多份)', sep: ',', tokens: ['spec'] }
];
const specCases = [
  { name: '单份规格书（相对路径补域名）',
    cfg: specPresets[0],
    row: { productName: 'T225K0402X5R100NCT', specs: [{ FileUrl: SPEC_REL }] },
    expect: 'T225K0402X5R100NCT/https://www.viiyong.com' + SPEC_REL },
  { name: '多份规格书按分隔符连接',
    cfg: specPresets[1],
    row: { specs: [{ FileUrl: SPEC_REL }, { FileUrl: 'https://file.viiyong.com/uploads/other.pdf' }] },
    expect: 'https://www.viiyong.com' + SPEC_REL + ',https://file.viiyong.com/uploads/other.pdf' },
  { name: '无规格书：字段整段省略',
    cfg: specPresets[0],
    row: { productName: 'T225K0402X5R100NCT', specs: [] },
    expect: 'T225K0402X5R100NCT' },
  { name: 'specs 缺失：字段整段省略',
    cfg: specPresets[1],
    row: { productName: 'X' },
    expect: '' }
];
for (const c of specCases) {
  const out = fillCopyTemplate(c.cfg, c.row);
  check(out === c.expect, '[规格书] ' + c.name, '期望: ' + c.expect + '\n  实际: ' + out);
}

// ---- 多行文本与行分隔符（copyRowsText）----
const modelSpec = COPY_BUILT_IN_PRESETS[0];
const rows = [row, { ...row, productName: 'T104K0201X5R100NJT', capacity: '100nF', voltage: 100, unmatched: false }];
const r1 = cfc.copyRowsText(modelSpec, rows);
check(r1.text === EXPECT.modelSpec + '\n' + 'T104K0201X5R100NJT/0402/X5R/100nF/±10%/100V', '[多行] 默认换行分隔');
const r2 = cfc.copyRowsText({ ...modelSpec, rowSep: 't' }, rows);
check(r2.rowSep === '\t' && r2.text.includes('\t'), '[多行] Tab 分隔可直贴 Excel');
const r3 = cfc.copyRowsText(modelSpec, [{ unmatched: true }]);
check(r3.text === '暂无匹配' && r3.unmatched === 1, '[多行] 暂无匹配行计数');

// ---- 桌面 / 移动端同源接线断言 ----
const rendererSrc = fs.readFileSync(path.join(__dirname, 'renderer.js'), 'utf8');
const appSrc = fs.readFileSync(path.join(__dirname, 'mobile', 'app.js'), 'utf8');
const htmlSrc = fs.readFileSync(path.join(__dirname, 'mobile', 'index.html'), 'utf8');
const loaderSrc = fs.readFileSync(path.join(__dirname, 'core-loader.js'), 'utf8');
check(rendererSrc.includes('const copyFormatCore = window.CFC;') && rendererSrc.includes('copyFormatCore.fillCopyTemplate') && rendererSrc.includes('copyFormatCore.copyRowsText') && loaderSrc.includes("['copy-format-core.js', 'CFC']"), '[接线] renderer.js 经 core-loader.js 委托共享核心');
check(appSrc.includes('window.CFC.copyRowsText') && appSrc.includes('window.CFC.COPY_BUILT_IN_PRESETS'), '[接线] mobile/app.js 委托共享核心');
check(htmlSrc.includes('<script src="../copy-format-core.js"></script>'), '[接线] mobile/index.html 直引共享核心');
check(appSrc.includes('ffOpenCopyDlg') && appSrc.includes('ffDlgCopy') && appSrc.includes('ffCopySelectedModels') &&
      appSrc.includes('window.CFC.copyRowsText(cfg, rows)') && appSrc.includes('window.CFC.fillCopyTemplate(this.copyDlg, r)'),
      '[接线] 移动端自定义格式弹窗与复制产品型号委托共享核心');
check(htmlSrc.includes('ffCopyDlgBtn') && htmlSrc.includes('class="sheet copydlg"') && htmlSrc.includes('ffCopySelectedModels'),
      '[接线] 移动端自定义格式弹窗与复制产品型号入口已挂载');

console.log(`\n共 ${pass + fail} 条：PASS ${pass} / FAIL ${fail}`);
process.exit(fail > 0 ? 1 : 0);
