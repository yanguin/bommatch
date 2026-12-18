// 新库 vs 归档旧库逐字段校验（同型号字段应一致；specs.FileUrl 形态变化属预期）
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..', 'data');
const newLib = JSON.parse(fs.readFileSync(path.join(__dirname, 'viiyong_products_full.json'), 'utf8'));
const oldLib = JSON.parse(fs.readFileSync(path.join(dir, 'archive_20261218', 'viiyong_products_full.json'), 'utf8'));

console.log('新库 total:', newLib.total, ' 实际:', newLib.list.length, ' 旧库:', oldLib.total);
if (newLib.total !== newLib.list.length) throw new Error('total 与 list 不一致');

// 空料号 / 重复
const names = newLib.list.map(x => x.productName);
if (names.some(n => !n)) throw new Error('存在空料号');
if (names.length !== new Set(names).size) throw new Error('存在重复料号');

// 新增/下架
const oldSet = new Set(oldLib.list.map(x => x.productName));
const newSet = new Set(names);
const added = names.filter(n => !oldSet.has(n));
const removed = oldLib.list.map(x => x.productName).filter(n => !newSet.has(n));
console.log('新增:', added.length, JSON.stringify(added));
console.log('下架:', removed.length, JSON.stringify(removed));

// 共有型号逐字段比对（specs.FileUrl 与 curves/sParams 为形态变化，跳过）
const FIELDS = ['status', 'features', 'application', 'size', 'length', 'width', 'thickness',
  'tempCharacteristics', 'capacity', 'capacityDeviation', 'voltage'];
const oldMap = new Map(oldLib.list.map(x => [x.productName, x]));
let mismatch = 0;
const mismatchSamples = [];
for (const row of newLib.list) {
  const old = oldMap.get(row.productName);
  if (!old) continue;
  for (const f of FIELDS) {
    if ((row[f] || '') !== (old[f] || '')) {
      mismatch++;
      if (mismatchSamples.length < 10) mismatchSamples.push(`${row.productName}.${f}: 新=${JSON.stringify(row[f])} 旧=${JSON.stringify(old[f])}`);
    }
  }
}
console.log('共有型号字段比对不一致:', mismatch);
mismatchSamples.forEach(s => console.log('  ', s));

// specs 结构抽检
const s1 = newLib.list.find(x => x.productName === 'V561K0084X5R6R3N1P');
console.log('抽检 V561K0084X5R6R3N1P:', JSON.stringify({ size: s1.size, voltage: s1.voltage, capacity: s1.capacity, specs: s1.specs, features: s1.features.slice(0, 120) }));

// 无 datasheet 的条数（specs 为空）
const noSpec = newLib.list.filter(x => !x.specs || x.specs.length === 0).length;
console.log('无规格书条数:', noSpec);

// characteristicCurves / sParams
console.log('有特性曲线:', newLib.list.filter(x => x.characteristicCurves.length).length,
  ' 有S参数:', newLib.list.filter(x => x.sParams.length).length);

if (mismatch > 0) process.exit(2);
console.log('校验通过');
