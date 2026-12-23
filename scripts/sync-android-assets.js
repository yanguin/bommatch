#!/usr/bin/env node
/* 同步 Android 壳 assets：mobile/** + 产品库双 JSON + package.json → android/app/src/main/assets/
   APK 内置库即产品库（离线可用）；联网更新 / 手动导入仍可在应用内替换（IndexedDB）。
   幂等：先清 assets 再拷。 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DEST = path.join(ROOT, 'android', 'app', 'src', 'main', 'assets');

function rmrf(p) {
  if (!fs.existsSync(p)) return;
  for (const e of fs.readdirSync(p, { withFileTypes: true })) {
    const cur = path.join(p, e.name);
    e.isDirectory() ? rmrf(cur) : fs.unlinkSync(cur);
  }
  fs.rmdirSync(p);
}
function copy(src, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

rmrf(DEST);
let n = 0;
// 1) mobile/ 全部（含 vendor/vue、assets/rules 命名规则图、logo）
(function walk(dir, rel) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const s = path.join(dir, e.name);
    const r = path.join(rel || '', e.name);
    if (e.isDirectory()) walk(s, r);
    else if (!/^_preview_|^\./.test(e.name)) { copy(s, path.join(DEST, 'mobile', r)); n++; }
  }
})(path.join(ROOT, 'mobile'), '');
// 2) 产品库双 JSON + package.json（版本号来源）
copy(path.join(ROOT, 'data', 'viiyong_products_full.json'), path.join(DEST, 'data', 'viiyong_products_full.json'));
copy(path.join(ROOT, 'data', 'qiangmao_products.json'), path.join(DEST, 'data', 'qiangmao_products.json'));
copy(path.join(ROOT, 'package.json'), path.join(DEST, 'package.json'));
n += 3;
// 3) 逻辑核心四件：mobile/ 经 ../ 引用，必须落在 assets 根（/assets/matcher-core.js ← ../matcher-core.js）
for (const f of ['matcher-core.js', 'matcher-resistor.js', 'filter-core.js', 'copy-format-core.js']) {
  copy(path.join(ROOT, f), path.join(DEST, f));
  n++;
}
// 3) 应用图标（APK 桌面图标，来源 logo.jpg）
copy(path.join(ROOT, 'data', 'logo.jpg'), path.join(ROOT, 'android', 'app', 'src', 'main', 'res', 'drawable', 'logo.jpg'));

console.log('assets 同步完成：', n, '个文件 →', DEST);
