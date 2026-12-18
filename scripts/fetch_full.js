// 重新拉取全量产品数据(含所有字段: 电压/容量偏差等), 保存为 viiyong_products_full.json
// 供 BOM 匹配使用. 若已存在则跳过拉取.
//
// 2026-12-18 官网改版适配：
//   旧接口 POST /Ajax/product.ashx 已下线，新版产品搜索页 https://www.viiyong.com/product-search
//   把全量产品以 JSON 内联在页面 JS 变量 `var PRODUCTS = [...]` 中（约 27MB HTML）。
//   规格书/曲线等文件链接全部改为 OSS 私有桶「当日签名 URL」（几小时过期），
//   故 specs.FileUrl 存详情页相对路径 /product/<ID>——详情页每次请求由服务端
//   生成新的当日签名 PDF 链接（main.js resolveSpecPdfUrl 换签名后直开/下载）。
//   字段映射保持旧库 schema 不变（productName/status/features/.../specs），下游零改动。
const fs = require('fs');
const path = require('path');

const PAGE_URL = 'https://www.viiyong.com/product-search';
const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 1500;

const OUTPUT_JSON = path.join(__dirname, 'viiyong_products_full.json');

// feature 标签 → 前景色（背景 = 同色 rgba 0.1 透明度），与旧库 features HTML 形态逐字节一致
const FEATURE_COLORS = {
  'RoHS': '#d81c60',
  'REACH': '#29b5f6',
  'AEC-Q200': '#146ac1',
  '弯曲裂纹': '#ff5f57',
  '软端子': '#579962',
  '射频高功率': '#1a5e1e',
  '微波': '#795548',
  '射频': '#374850',
};

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// features 数组 → 旧库 HTML span 串（renderer getFeatureTags 解析标签文本不受影响）
function featuresToHtml(features) {
  if (!Array.isArray(features) || features.length === 0) return '';
  return features.map((f) => {
    const color = FEATURE_COLORS[f];
    if (!color) {
      // 官网新增未知标签：无官方色码，用中性灰兜底并保留文本（不丢标签语义）
      console.warn(`  [警告] 未知 feature 标签「${f}」，用灰色兜底`);
      return `<span class="chart " style="background-color:rgba(120, 120, 120, 0.1);color: #787878;">${f}</span>`;
    }
    const [r, g, b] = hexToRgb(color);
    return `<span class="chart " style="background-color:rgba(${r}, ${g}, ${b}, 0.1);color: ${color};">${f}</span>`;
  }).join('');
}

// 去掉 OSS 签名参数，保留裸 URL 作档案（私有桶 403，仅存路径形态）
function bareUrl(u) {
  return String(u || '').split('?')[0].trim();
}

// 从详情页/ OSS 链接路径取可读文件名（去扩展名），作档案条目 Title
function titleFromUrl(u) {
  try {
    const seg = decodeURIComponent(bareUrl(u).split('/').pop());
    return seg.replace(/\.(pdf|png|jpg|s2p)$/i, '') || '';
  } catch (e) { return ''; }
}

// 新版 PRODUCTS 条目 → 旧库 schema
function mapProduct(p) {
  const s = p.spec || {};
  const voltage = String(s.voltage || '').replace(/V$/i, ''); // 新版带 V 尾，旧库纯数字
  return {
    productName: p.title,
    status: '',
    features: featuresToHtml(s.features),
    application: s.application || '',
    size: s.size || '',
    length: s.length || '',
    width: s.width || '',
    thickness: s.thickness || '',
    tempCharacteristics: s.temp || '',
    capacity: s.capacitance || '',
    capacityDeviation: s.tolerance || '',
    voltage,
    // 规格书：存详情页相对路径（旧版为 /UploadFiles/... 直链，改版后已全部失效）
    specs: s.datasheet ? [{ Title: p.title, FileUrl: '/product/' + p.id }] : [],
    // 特性曲线 PDF（新版 spec.curve 为换行分隔的签名 URL）→ 存裸 URL 档案（UI 未使用该字段）
    characteristicCurves: String(s.curve || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean)
      .map(u => ({ Title: titleFromUrl(u), FileUrl: bareUrl(u) })),
    // S 参数 → 同上
    sParams: String(s.sparam || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean)
      .map(u => ({ Title: titleFromUrl(u), FileUrl: bareUrl(u) })),
  };
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchPage() {
  let lastErr;
  for (let a = 1; a <= MAX_RETRIES; a++) {
    try {
      const res = await fetch(PAGE_URL, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Accept-Language': 'zh-CN,zh;q=0.9',
        },
      });
      if (res.status !== 200) throw new Error('HTTP ' + res.status);
      return await res.text();
    } catch (e) {
      lastErr = e;
      console.error(`  [第${a}次失败] ${e.message}`);
      if (a < MAX_RETRIES) await sleep(RETRY_DELAY_MS * a);
    }
  }
  throw lastErr;
}

// 从 HTML 中抽出内联 PRODUCTS JSON（数据内字符串不会有真实的「];+换行」序列）
function extractProducts(html) {
  const marker = 'var PRODUCTS = ';
  const start = html.indexOf(marker);
  if (start === -1) throw new Error('页面中未找到 var PRODUCTS 变量（官网结构又变了？）');
  const from = start + marker.length;
  const end = html.indexOf('];\n', from);
  if (end === -1) throw new Error('未找到 PRODUCTS 数组结束标记');
  return JSON.parse(html.slice(from, end + 1));
}

async function main() {
  if (fs.existsSync(OUTPUT_JSON)) {
    const old = JSON.parse(fs.readFileSync(OUTPUT_JSON, 'utf8'));
    if (old && old.total && old.list && old.list.length >= old.total) {
      console.log(`已存在完整数据 ${old.list.length}/${old.total}, 跳过拉取.`);
      return;
    }
  }
  const t0 = Date.now();
  console.log('拉取页面:', PAGE_URL);
  const html = await fetchPage();
  console.log(`页面 ${(html.length / 1024 / 1024).toFixed(1)}MB, 耗时 ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  const arr = extractProducts(html);
  console.log(`解析到 ${arr.length} 条产品`);

  // 校验：无空料号、无重复
  const seen = new Set();
  let empty = 0;
  for (const p of arr) {
    if (!p.title) empty++;
    if (seen.has(p.title)) throw new Error('重复料号: ' + p.title);
    seen.add(p.title);
  }
  if (empty > 0) throw new Error(`存在 ${empty} 条空料号`);
  if (arr.length === 0) throw new Error('解析结果为空');

  const list = arr.map(mapProduct);
  fs.writeFileSync(OUTPUT_JSON, JSON.stringify({ total: list.length, list }));
  console.log(`完成, 共 ${list.length} 条 -> ${OUTPUT_JSON} (耗时 ${((Date.now() - t0) / 1000).toFixed(0)}s)`);
}

main().catch((e) => {
  console.error('失败:', e);
  process.exit(1);
});
