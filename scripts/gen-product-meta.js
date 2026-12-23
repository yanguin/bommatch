/* 生成产品库联网更新资产（CI release job 与本地共用）
   产出（dist/）：
   - product-meta.json          版本元数据：dataVersion/日期/双库的 sha256/size/count
   - viiyong_products_full.json 微容全量库副本（发布为 release 资产）
   - qiangmao_products.json     强茂库副本
   移动端管理页「联网更新」按 meta 校验（条数 + SHA-256）后才替换本地库。 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const pkg = require('../package.json');

function assetInfo(relFile) {
  const abs = path.join(__dirname, '..', relFile);
  const buf = fs.readFileSync(abs);
  const j = JSON.parse(buf.toString('utf8'));
  if (!Array.isArray(j.list) || !j.list.length) {
    throw new Error(relFile + ' 缺少非空 list 数组，拒绝生成元数据');
  }
  return {
    file: path.basename(relFile),
    sha256: crypto.createHash('sha256').update(buf).digest('hex'),
    size: buf.length,
    count: j.list.length
  };
}

const meta = {
  dataVersion: pkg.version,              // 随 package.json 版本走（= release tag）
  date: new Date().toISOString().slice(0, 10),
  wr: assetInfo('data/viiyong_products_full.json'),
  qm: assetInfo('data/qiangmao_products.json')
};

const dist = path.join(__dirname, '..', 'dist');
fs.mkdirSync(dist, { recursive: true });
fs.writeFileSync(path.join(dist, 'product-meta.json'), JSON.stringify(meta, null, 1));
fs.copyFileSync(path.join(__dirname, '..', 'data', meta.wr.file), path.join(dist, meta.wr.file));
fs.copyFileSync(path.join(__dirname, '..', 'data', meta.qm.file), path.join(dist, meta.qm.file));

console.log('product-meta.json:', JSON.stringify(meta));
console.log('OK: dist/product-meta.json + ' + meta.wr.file + ' + ' + meta.qm.file);
