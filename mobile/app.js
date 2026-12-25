/* BOMMatch 移动版 —— 逻辑复用 matcher-core / matcher-resistor（经 window shim），零复制
   数据与数字全部运行时实测填充，不写死 */
/* global Vue, MC, MR */

// 【强茂在线更新暂停开关 · 2026-12-21 皇上钦定】
// 暂停原因：强茂产品库目前暂无新版数据（远端库未维护更新），官网也无法查询到相关产品数据，
// 在线拉取无实际意义且易误导用户。恢复方法：此常量改回 false 即可，
// applyLibUpdate 内强茂段的实现原样保留，无需任何代码改动。
const QM_LIB_UPDATE_PAUSED = true;

// 数据版本比较（逐段数值比较，修复 Number('1.4.8')=NaN 恒判需更新；支持 -alpha.3 预发布段）
// 返回值：1=a 更新，-1=a 更旧，0=相等；任一方为空按 0 处理（首次检查视为发现新版本）
function compareDataVersions(a, b) {
  const split = v => {
    const s = String(v == null ? '' : v).trim().replace(/^[vV]/, '');
    const dash = s.indexOf('-');
    const core = dash >= 0 ? s.slice(0, dash) : s;
    const pre = dash >= 0 ? s.slice(dash + 1).split('.') : null;
    return { nums: core.split('.').map(x => /^\d+$/.test(x) ? Number(x) : NaN), pre };
  };
  const x = split(a), y = split(b);
  const n = Math.max(x.nums.length, y.nums.length);
  for (let i = 0; i < n; i++) {
    const p = Number.isFinite(x.nums[i]) ? x.nums[i] : 0;
    const q = Number.isFinite(y.nums[i]) ? y.nums[i] : 0;
    if (p !== q) return p < q ? -1 : 1;
  }
  if (!x.pre && !y.pre) return 0;
  if (!x.pre) return 1;
  if (!y.pre) return -1;
  const m = Math.max(x.pre.length, y.pre.length);
  for (let i = 0; i < m; i++) {
    const p = x.pre[i], q = y.pre[i];
    if (p === undefined) return -1;
    if (q === undefined) return 1;
    const pn = /^\d+$/.test(p), qn = /^\d+$/.test(q);
    if (pn && qn) { if (+p !== +q) return +p < +q ? -1 : 1; }
    else if (pn) return -1;
    else if (qn) return 1;
    else if (p !== q) return p < q ? -1 : 1;
  }
  return 0;
}

// 命名规则图片全屏预览的手势瞬态（非响应式，避免 touchmove 每帧触发 Vue 重渲染）
let ivGesture = null;
let ivLastTap = null;
let ivLastClick = null;
let ivSuppressClickUntil = 0;

// ---------- 统一列筛选组件（2026-12-22 五页共用） ----------
// 状态全在组件内：随页面 v-if 卸载自动重置；rows 变化（新查询/切品牌）也自动重置。
// 过滤纯函数走 filter-core.js（applyColFilters / columnValues），与桌面同源。
// 模板在 index.html 的 <script type="text/x-template" id="tpl-colfilter">，class 名与旧版一致。
Vue.component('colfilter', {
  props: {
    rows: { type: Array, default: () => [] },
    cols: { type: Array, default: () => [] },          // [{k, t, get?}] get 用于派生列（状态/品牌中文等）
    searchFn: { type: Function, default: null }        // (row)=>文本，供「搜索结果」全文 AND
  },
  data() {
    return {
      picked: {},        // { colKey: [值…] }——各列勾选互不覆盖，过滤时全部列 AND
      query: '',         // 「搜索结果」全文搜索
      open: false,       // 面板展开
      col: '', comboOpen: false, valSearch: '',
      _comboT: null
    };
  },
  computed: {
    // 已生效条件值总数（筛选按钮计数态）
    count() { return Object.values(this.picked).reduce((s, arr) => s + (arr || []).length, 0); },
    // 过滤结果（多列 AND + 全文 AND），变化即向父页回传
    filtered() { return FC.applyColFilters(this.rows, this.picked, this.cols, this.searchFn, this.query); },
    // 列下拉：2026-12-23 钦命由输入过滤改为纯点选——菜单直接列出全部筛选项（含「特点」），无需手动输入
    // 当前列标题（下拉按钮文案）
    curColT() { const c = this.cols.find(c => c.k === this.col); return c ? c.t : this.col; },
    // 当前列值清单（含计数，来自全部行）
    values() { return FC.columnValues(this.rows, this.curColDef || this.col, this.valSearch); },
    curColDef() { return this.cols.find(c => c.k === this.col) || this.col; },
    // 自定义值：输入非空、非精确命中既有值、未勾过 → 显示「添加为筛选值」行
    // 2026-12-22 修 P2-8：存在性检查走 colMatch（数组派生列任一元素命中即算存在，避免「A104」明明有值还提示添加）
    customCandidate() {
      const q = this.valSearch.trim();
      if (!q) return '';
      const exists = this.rows.some(r => FC.colMatch(r, this.curColDef, new Set([q])));
      const picked = (this.picked[this.col] || []).includes(q);
      return (!exists && !picked) ? q : '';
    },
    // 列签名：品牌切换等导致列集变化 → watch 自动重置
    colsSig() { return this.cols.map(c => c.k).join(','); }
  },
  watch: {
    filtered: { immediate: true, handler(v) { this.$emit('filtered', v); } },
    rows() { this.resetAll(); },
    colsSig(v) {
      this.resetAll();
      const first = this.cols[0];
      if (first) this.col = first.k;
    }
  },
  created() {
    const first = this.cols[0];
    if (first) this.col = first.k;
  },
  methods: {
    isPicked(v) { const arr = this.picked[this.col]; return !!(arr && arr.includes(v)); },
    pickToggle(v) {
      const arr = (this.picked[this.col] || []).slice();
      const i = arr.indexOf(v);
      if (i >= 0) arr.splice(i, 1); else arr.push(v);
      if (arr.length) this.$set(this.picked, this.col, arr); else this.$delete(this.picked, this.col);
    },
    addCustom() {
      const q = this.valSearch.trim();
      if (!q) return;
      const arr = (this.picked[this.col] || []).slice();
      if (!arr.includes(q)) arr.push(q);
      this.$set(this.picked, this.col, arr);
      this.valSearch = '';
    },
    resetCol() { this.$delete(this.picked, this.col); this.valSearch = ''; },
    resetAll() { this.picked = {}; this.query = ''; this.open = false; this.valSearch = ''; this.comboOpen = false; },
    apply() { this.open = false; },
    // 列下拉：点选开合 / 失焦延迟收起（焦点回归即取消关闭，避免重开竞态）
    comboToggle() { clearTimeout(this._comboT); this.comboOpen = !this.comboOpen; },
    comboPick(c) { this.col = c.k; this.valSearch = ''; clearTimeout(this._comboT); this.comboOpen = false; },
    comboBlur() { clearTimeout(this._comboT); this._comboT = setTimeout(() => { this.comboOpen = false; }, 220); }
  },
  template: '#tpl-colfilter'
});

// ---------- 多选 chips 选择器组件（2026-12-23 抽取，7 处模板复用：筛选页系列/尺寸/介质/偏差/特性 + BOM 系列 + 多型号系列） ----------
// 两种形态：传 options = 多选数组模式（value 为数组，emit 新数组）；
//           只传 label + 布尔 value = 单开关模式（emit 布尔，特性 3 chip 用）。
// bare = 只渲染 chip 按钮本身（外层 .fchips 容器由父页提供，避免多个组件各起一行）。
// class 名（fchips/chip/on）与旧版一致，E2E 选择器兼容。
Vue.component('chip-select', {
  props: {
    value: { default: null },
    options: { type: Array, default: null },
    label: { type: String, default: '' },
    bare: { type: Boolean, default: false }
  },
  computed: {
    isBool() { return typeof this.value === 'boolean'; },
    items() {
      if (this.isBool) return [{ k: true, t: this.label }];
      return (this.options || []).map(o => (typeof o === 'string' ? { k: o, t: o } : o));
    }
  },
  methods: {
    on(v) { return this.isBool ? this.value === true : Array.isArray(this.value) && this.value.includes(v); },
    toggle(v) {
      if (this.isBool) { this.$emit('input', !this.value); return; }
      const arr = Array.isArray(this.value) ? this.value.slice() : [];
      const i = arr.indexOf(v);
      if (i >= 0) arr.splice(i, 1); else arr.push(v);
      this.$emit('input', arr);
    }
  },
  template: '#tpl-chip-select'
});

// ---------- 状态 chips 组件（2026-12-23 抽取，BOM/大毅「状态 chips ∩ 列筛选」二层过滤共用） ----------
// options = [{t, cls?, n}]（不含「全部」，由组件自带）；value 走 v-model（'全部' 或状态文案）。
Vue.component('status-chips', {
  props: {
    options: { type: Array, default: () => [] },
    total: { type: Number, default: 0 },
    value: { type: String, default: '全部' }
  },
  methods: { pick(t) { this.$emit('input', t); } },
  template: '#tpl-status-chips'
});

new Vue({
  el: '#app',
  data: {
    splash: true,
    view: 'home',
    // 数据加载
    loading: true,
    loadErr: '',
    loadPct: 0,
    wrData: null,      // {total, list}
    qmData: null,      // {total, brand, fields, list}
    wrState: 'loading',   // loading | ready | error
    qmState: 'idle',      // idle（按需加载）| loading | ready | error
    qmSource: { type: 'builtin', name: 'qiangmao_products.json' }, // builtin | online（联网更新后标记）
    wrSource: { type: 'builtin', name: 'viiyong_products_full.json' }, // builtin | imported
    libHistory: [],       // 导入历史 [{id, name, size, count, ts}]
    libErr: '', importing: false,
    // 联网更新（release 资产）
    libUpdateState: '',   // '' | checking | found | downloading | verifying | uptodate
    libUpdatePct: 0,
    libUpdateErr: '',
    remoteMeta: null,     // 远端 product-meta.json {dataVersion, date, wr, qm}
    qmUpdatePaused: QM_LIB_UPDATE_PAUSED, // 强茂在线更新暂停中（UI 提示用），恢复时随开关自动解除
    localDataVersion: null, // 本库数据版本（在线更新写入；手动导入不清空，供比对）
    version: '—',
    matchIndex: null,
    // BOM 匹配（2026-12-22 对齐桌面 exe：仅文件输入 + 列名/系列/容差 + 9 卡统计 + 系列分组 + sheet 标签 + 导出 Excel；
    // 2026-12-23 移除粘贴文本模式，与型号筛选多型号页重复）
    bomResults: [], bomDone: false, bomFilter: '全部', bomCf: [],
    bomFileName: '', bomDescCol: '物料描述', bomSeries: [], bomFuzzy: 5,
    bomSheets: [],          // [{name, skipped, reason, stats, rows, letters}]
    bomSheetIdx: 0, bomStats: null, bomMatching: false, bomSpecRow: null,
    // 型号筛选（桌面 filter-core.js 同源链路：单型号=筛选表单，多型号=顺序匹配）
    ffMode: 'single',
    ffInput: '', ffParseText: '',
    ffForm: { series: [], sizes: [], temps: [], deviations: [], capacityMode: 'exact', capacityValue: '', capacityUnit: 'pF', capacityFrom: '', capacityTo: '', capacityToUnit: 'pF', voltageMode: 'exact', voltageValue: '', voltageFrom: '', voltageTo: '', rf: false, highPower: false, softTerminal: false },
    ffSeriesOpts: [{ k: 'A', t: '车载动力总成/安全设备' }, { k: 'T', t: '车载信息娱乐/舒适设备' }, { k: 'B', t: '工业设备' }, { k: 'V', t: '通用设备' }],
    ffSizeOpts: ['008004/0201M', '01005/0402M', '0201/0603M', '0402/1005M', '0603/1608M', '0704/1810', '0805/2012M', '1111/2828', '1206/3216M', '1210/3225M', '2220/5750M'],
    ffTempOpts: ['C0G', 'X5R', 'X6S', 'X6T', 'X7R', 'X7S', 'X7T', 'X8G', 'X8L', 'X3H'],
    ffDevOpts: ['±0.05pF', '±0.1pF', '±0.25pF', '±0.5pF', '±1%', '±2%', '±5%', '±10%', '±20%'],
    ffResults: [], ffDone: false,
    ffMultiText: '', ffMultiSeries: [], ffMultiExactOnly: false,
    // 列筛选结果（统一组件回传；状态/重置全在 <colfilter> 组件内，随页面卸载自动清零）
    cfFilteredRows: [],
    ffFilterCols: [
      { k: 'productName', t: '产品型号' }, { k: 'inputName', t: '输入型号' }, { k: 'series', t: '系列' }, { k: 'size', t: '尺寸' },
      { k: 'capacity', t: '容量' }, { k: 'capacityDeviation', t: '偏差' },
      { k: 'voltage', t: '电压' }, { k: 'tempCharacteristics', t: '介质' },
      // 特点（2026-12-23 钦命新增，同日改整串组合）：选项 = 数据中的完整特点字符串（顿号分隔，如「AEC-Q200、RoHS、REACH」），
      // 不拆单个特点；勾选 = 整串精确等值匹配，与桌面 featureCombo 整串语义一致
      { k: 'features', t: '特点', get: r => FC.cleanFeatures(r.features) }
    ],
    ffMultiResults: [], ffMultiStats: null, ffMultiTruncated: false,
    ffDownloading: false,
    // 规格书下载提示栏（实时百分比/进度条 + 成功/失败结果）
    ffDlVisible: false, ffDlPct: 0, ffDlMsg: '', ffDlDone: 0, ffDlTotal: 0, ffDlState: 'running',
    // 复制详细信息（与电脑端模板引擎 copy-format-core.js 同源：预设/字段/分隔符/空段省略一致）
    copyCfg: { lastId: 'modelSpec' },
    copyCustomPresets: [], copyHiddenBuiltIn: [],
    ffCopyMenuOpen: false,
    // 自定义复制格式弹窗（对齐桌面 copyDlg 编辑态：字段胶囊/分隔符/风格/多行换行或 Tab）
    copyDlg: { visible: false, name: '', tokens: [], sep: '/', capUpper: false, sizeSmd: false, rowSep: 'n' },
    // 大毅换算
    dyText: '', dyResults: [], dyDone: false, dyFilter: '全部', dyCf: [],
    // 强茂查询
    qmCf: [], qmDetail: null,
    qmRdsFields: [
      { k: '10V', v: 'rdsOn_10V' }, { k: '7V', v: 'rdsOn_7V' },
      { k: '6V', v: 'rdsOn_6V' }, { k: '4.5V', v: 'rdsOn_4_5V' },
      { k: '2.5V', v: 'rdsOn_2_5V' }, { k: '1.8V', v: 'rdsOn_1_8V' },
      { k: '1.5V', v: 'rdsOn_1_5V' }, { k: '1.2V', v: 'rdsOn_1_2V' }
    ],
    // 产品库
    libBrand: 'wr', libCf: [],
    recent: [],
    // 命名规则
    namingTab: 'viiyong',          // 'viiyong' | 'murata' | 自定义页签 id
    customTabs: [],                // [{id, name, type:'img'|'pdf', blob, url}]（IndexedDB 持久化）
    // 命名规则图片全屏预览（2026-12-23）
    viewer: { open: false, src: '', alt: '', scale: 1, x: 0, y: 0 },
    ivDragging: false
  },
  computed: {
    wrCount() { return this.wrData && this.wrData.list ? this.wrData.list.length : 0; },
    qmCount() { return this.qmData && this.qmData.list ? this.qmData.list.length : 0; },
    indexReady() { return !!this.matchIndex; },
    readyTitle() {
      if (this.loadErr) return '产品库加载失败';
      if (this.loading) return '产品库加载中…';
      return '产品库已就绪';
    },
    readySub() {
      if (this.loadErr) return this.loadErr;
      if (this.loading) return '正在拉取本地产品数据（微容全量库约 15MB，首次需数秒）';
      const wr = this.wrCount ? '微容 ' + this.wrCount.toLocaleString() + ' 条' : '微容库缺失';
      const qm = this.qmCount ? ' · 强茂 MOSFET 库 ' + this.qmCount + ' 条' : ' · 强茂库未加载（用时自动加载）';
      return wr + qm + ' · 大毅换算规则已就绪（模型内置，库未接入）';
    },
    // 已选 BOM 文件（BOM 统计口径与桌面 runMatch 一致）
    bomHasInput() { return !!this.bomFileName; },
    currentBomSheet() { return this.bomSheets[this.bomSheetIdx] || null; },
    // 当前 sheet 状态 chips（含忽略偏差/空描述，按出现次数与桌面状态集对齐）
    bomStatusChips() {
      const order = [
        { t: '精确匹配', cls: 'g' }, { t: '忽略偏差', cls: 'g' }, { t: '容差匹配', cls: 'o' },
        { t: '暂无匹配', cls: '' }, { t: '未解析', cls: 'r' }, { t: '空描述', cls: '' }
      ];
      const cnt = {};
      for (const r of this.bomResults) cnt[r.status] = (cnt[r.status] || 0) + 1;
      return order.filter(s => cnt[s.t]).map(s => ({ ...s, n: cnt[s.t] }));
    },
    // 动态系列列（型号首字母分组，对齐桌面 letter_X 列；get 返回数组=任一命中语义）
    bomLetters() {
      return this.currentBomSheet && !this.currentBomSheet.skipped ? this.currentBomSheet.letters : [];
    },
    bomCols() {
      const cols = [
        { k: 'status', t: '匹配状态' },
        { k: 'matchCount', t: '匹配数量', get: r => String(r.matchCount == null ? '' : r.matchCount) }
      ];
      for (const L of this.bomLetters) {
        cols.push({ k: 'letter_' + L, t: L + '系列', get: r => (r['letter_' + L] || '').split('\n').filter(Boolean) });
      }
      return cols;
    },
    filteredBom() {
      if (this.bomFilter === '全部') return this.bomCf;
      return this.bomCf.filter(r => r.status === this.bomFilter);
    },
    // 型号筛选：可见行（移动端 DOM 渲染上限 200 条，与产品库浏览页口径一致；勾选/全选只作用于可见行）
    ffBaseRows() { return this.ffMode === 'single' ? this.ffResults : this.ffMultiResults; },
    // 列筛选过滤层改由统一组件 <colfilter> 承担（filter-core.js applyColFilters），结果经 @filtered 回传至 cfFilteredRows
    ffVisibleRows() {
      return this.cfFilteredRows.slice(0, 200); // 2026-12-22 修 P3-13①：不再在 computed 内突变行对象（_key 改模板索引键）
    },
    ffRowsTruncated() { return this.cfFilteredRows.length > 200; },
    ffSelCount() { return this.cfFilteredRows.filter(r => r._sel).length; },
    ffAllSelected() {
      const rows = this.ffVisibleRows;
      return rows.length > 0 && rows.every(r => r._sel);
    },
    // 复制格式预设菜单（与电脑端 copyMenuPresets / copyLastPreset 同口径）
    ffCopyPresets() {
      if (!window.CFC) return [];
      return window.CFC.COPY_BUILT_IN_PRESETS
        .filter(p => p.id !== 'modelSpec' && !this.copyHiddenBuiltIn.includes(p.id))
        .concat(this.copyCustomPresets);
    },
    ffCopyLastPreset() {
      return (window.CFC && window.CFC.findCopyPreset(this.copyCfg.lastId, this.copyCustomPresets)) ||
             (window.CFC && window.CFC.COPY_BUILT_IN_PRESETS[0]) || { name: '型号/规格' };
    },
    // 自定义格式弹窗：预设列表与实时预览（与桌面 copyDlgPresetList / copyDlgPreview 同口径）
    ffCopyDlgPresetList() {
      if (!window.CFC) return [];
      return window.CFC.COPY_BUILT_IN_PRESETS
        .filter(p => !this.copyHiddenBuiltIn.includes(p.id))
        .concat(this.copyCustomPresets);
    },
    ffCopyDlgPreview() {
      if (!window.CFC) return '';
      return this.cfFilteredRows.filter(r => r._sel).slice(0, 2)
        .map(r => window.CFC.fillCopyTemplate(this.copyDlg, r)).filter(Boolean)
        .join(this.copyDlg.rowSep === 't' ? '\t' : '\n');
    },
    ffCopyFieldDefs() {
      return (window.CFC ? window.CFC.COPY_FIELD_DEFS : []).concat([{ id: 'ARROW', label: '==》' }]);
    },
    // 大毅列定义与搜索文本（状态/来源品牌为派生列）
    dyCols() {
      return [
        { k: 'ok', t: '状态', get: r => r.ok ? '成功' : '未识别' },
        { k: 'brand', t: '来源品牌', get: r => this.brandCn(r.brand) },
        { k: 'size', t: '尺寸' }, { k: 'tol', t: '容差' }, { k: 'res', t: '阻值' }
      ];
    },
    // 大毅：状态 chips 数据（成功/未识别计数，供 <status-chips>）
    dyStatusChips() {
      const ok = this.dyResults.filter(r => r.ok).length;
      return [
        { t: '成功', cls: 'g', n: ok },
        { t: '未识别', cls: 'r', n: this.dyResults.length - ok }
      ];
    },
    // 大毅：状态 chips 在列筛选结果之上再过滤
    filteredDy() {
      if (this.dyFilter === '全部') return this.dyCf;
      return this.dyCf.filter(r => (this.dyFilter === '成功') ? r.ok : !r.ok);
    },
    // BOM：可见行（渲染上限 200）与搜索文本（描述 + 匹配型号 + 系列分组型号）
    bomVisibleRows() {
      return this.filteredBom.slice(0, 200); // 2026-12-22 修 P3-13①：同上，去 computed 副作用
    },
    bomRowsTruncated() { return this.filteredBom.length > 200; },
    // 强茂列定义与搜索文本（型号/封装/VDS/结构）
    qmCols() {
      return [
        { k: 'package', t: '封装' }, { k: 'vds', t: 'VDS' },
        { k: 'id', t: 'ID' }, { k: 'config', t: '结构' }
      ];
    },
    // 产品库浏览：整库行池 + 列定义随品牌切换（切列后组件 colsSig 变化自动重置）
    libRowsAll() {
      if (this.libBrand === 'wr') return this.wrData ? this.wrData.list : [];
      return this.qmData ? this.qmData.list : [];
    },
    libCols() { return this.libBrand === 'wr' ? [
      { k: 'size', t: '尺寸' }, { k: 'tempCharacteristics', t: '介质' },
      { k: 'voltage', t: '电压' }, { k: 'application', t: '应用' },
      // 特点（整库行 features 是原始 HTML 残渣，cleanFeatures 清洗后保留完整组合串，不拆单标签；强茂库无此字段，不挂）
      { k: 'features', t: '特点', get: r => FC.cleanFeatures(r.features) }
    ] : this.qmCols; },
    // 产品库浏览：列筛选结果截断 200（与原口径一致）
    libList() { return this.libCf.slice(0, 200); },
    // 强茂查询：列筛选结果截断 200
    qmList() { return this.qmCf.slice(0, 200); },
    currentCustom() {
      return this.customTabs.find(t => t.id === this.namingTab) || null;
    }
  },
  methods: {
    // ---------- 启动：全部数字实时获取 ----------
    async boot() {
      // 匹配核心守卫：静态单文件预览下 ../matcher-core.js 拉不到，直接如实报错并退场
      if (!window.MC) {
        this.loadErr = '匹配核心未加载（本页依赖项目根的 matcher-core.js，静态单文件预览不可用）。请经本地 HTTP 服务访问：http://127.0.0.1:8643/mobile/index.html';
        this.loading = false;
        setTimeout(() => { this.splash = false; }, 400);
        return;
      }
      const jobs = [
        this.fetchJson('../package.json').then(j => { this.version = j.version || '—'; this.bumpLoad(); })
          .catch(() => { this.version = '—'; this.bumpLoad(); }),
        this.initWr()
      ];
      await Promise.all(jobs);
      this.loadLibHistory();
      this.loading = false;
      setTimeout(() => { this.splash = false; }, 600);
    },
    // 微容库初始化：已导入库（IndexedDB 持久化）优先，否则拉内置 JSON
    async initWr() {
      this.wrState = 'loading';
      try {
        const imported = await this.libGetCurrent().catch(() => null);
        if (imported && imported.data && Array.isArray(imported.data.list) && imported.data.list.length) {
          this.applyWr(imported.data, { type: 'imported', name: imported.name, ts: imported.ts });
          this.localDataVersion = imported.dataVersion || null;
        } else {
          const j = await this.fetchJson('../data/viiyong_products_full.json');
          this.applyWr(j, { type: 'builtin', name: 'viiyong_products_full.json' });
        }
        this.wrState = 'ready';
      } catch (e) {
        this.wrState = 'error';
        this.loadErr = '微容库拉取失败：' + e.message + '（请经本地 HTTP 服务访问，勿直接双击文件）';
      }
      this.bumpLoad();
    },
    // 应用产品库数据 + 重建匹配索引（首页/管理页/导入/恢复共用的唯一入口）
    applyWr(data, source) {
      this.wrData = data;
      this.wrSource = source;
      // 2026-12-22 修 P2-6：只存真索引（原存 {index,total} 包装对象，任何 matchSpec(spec, this.matchIndex) 直用必崩）；
      // 该索引同时作为 indexReady 依据与 BOM/型号筛选默认索引
      this.matchIndex = MC.buildIndex({ list: data.list }, null).index;
    },
    // 强茂库按需加载：进入强茂查询/产品库强茂页/管理页时触发
    ensureQm() {
      // 2026-12-22 修 P1-1：error 态允许重进，否则失败一次后「加载/重试」永久不可用
      if (this.qmState !== 'idle' && this.qmState !== 'error') return;
      this.qmState = 'loading';
      this.fetchJson('../data/qiangmao_products.json').then(j => {
        this.qmData = j; this.qmState = 'ready';
      }).catch(e => { this.qmState = 'error'; this.toast('强茂库加载失败：' + e.message); });
    },
    fetchJson(url, timeoutMs = 30000) {
      return new Promise((resolve, reject) => {
        const ctl = new AbortController();
        const timer = setTimeout(() => { ctl.abort(); reject(new Error('超时 ' + timeoutMs + 'ms')); }, timeoutMs);
        fetch(url, { signal: ctl.signal }).then(res => {
          clearTimeout(timer);
          if (!res.ok) throw new Error('HTTP ' + res.status);
          return res.json();
        }).then(resolve).catch(e => { clearTimeout(timer); reject(e); });
      });
    },
    bumpLoad() { this.loadPct = Math.min(95, this.loadPct + 30); },
    // ---------- BOM 匹配（2026-12-22 对齐桌面 exe；引擎全走 matcher-core，零复制） ----------
    // 仅文件模式：选择文件后立即走 onBomFile → matchSingleSheet；此按钮为文件选择入口
    runBom() {
      if (this.bomMatching || !this.indexReady) return;
      if (this.$refs.bomFile) this.$refs.bomFile.click();
    },
    // 行组装（镜像桌面 renderer.js：#/描述/状态/匹配数量/matchNames/letter_X 分组/specsList 冻结）
    buildBomRow(idx, desc, res, letters) {
      const items = res.items || [];
      const specsList = items.flatMap(it => it.specs || []);
      const item = {
        originalIndex: idx,
        desc: desc || '',
        status: res.status,
        matchCount: (res.names || []).length,
        matchNames: (res.names || []).join('\n'),
        specsList: Object.freeze(specsList)
      };
      for (const L of letters) {
        const arr = res.byLetter ? res.byLetter.get(L) : null;
        item['letter_' + L] = arr && arr.length ? arr.map(it => it.name).join('\n') : null;
      }
      return item;
    },
    // 结果行统计（口径同 matchSingleSheet.stats）
    statRows(rows) {
      const s = { total: rows.length, parsed: 0, unparse: 0, empty: 0, duplicate: 0, exact: 0, ignoreDev: 0, fuzzy: 0, noMatch: 0, letters: [] };
      const seen = new Set();
      for (const r of rows) {
        if (!r.desc) s.empty++;
        else if (seen.has(r.desc)) s.duplicate++;
        else if (r.status === '未解析') s.unparse++;
        else s.parsed++;
        // 2026-12-22 修 P2-4：状态计数只在首次出现时累计——镜像桌面 matchSingleSheet 的重复物料缓存分支
        // （重复行走缓存不重复计数），保证统计口径与桌面一致
        if (!seen.has(r.desc)) {
          if (r.status === '精确匹配') s.exact++;
          else if (r.status === '忽略偏差') s.ignoreDev++;
          else if (r.status === '容差匹配') s.fuzzy++;
          else if (r.status === '暂无匹配') s.noMatch++;
        }
        seen.add(r.desc);
      }
      return s;
    },
    aggregateBomStats(sheets) {
      const agg = { total: 0, parsed: 0, unparse: 0, empty: 0, duplicate: 0, exact: 0, ignoreDev: 0, fuzzy: 0, noMatch: 0 };
      const letters = new Set();
      for (const s of sheets) {
        if (s.skipped) continue;
        for (const k of Object.keys(agg)) agg[k] += s.stats[k] || 0;
        for (const L of (s.stats.letters || [])) letters.add(L);
      }
      return { ...agg, letters: [...letters].sort() };
    },
    bomLettersFrom(rows) {
      const set = new Set();
      for (const r of rows) for (const k of Object.keys(r)) if (k.startsWith('letter_') && r[k]) set.add(k.slice(7));
      return [...set].sort();
    },
    // 文件选择：File → SheetJS → matchSingleSheet 逐 sheet（表头定位/列名回退/重复缓存全在 matcher-core 内）
    async onBomFile(e) {
      const file = e && e.target && e.target.files && e.target.files[0];
      e.target.value = ''; // 允许重复选同一文件
      if (!file) return;
      if (!this.indexReady) { this.toast('产品库加载中，请稍候'); return; }
      if (!window.XLSX) { this.toast('表格解析组件未加载'); return; }
      this.bomFileName = file.name;
      this.bomMatching = true;
      try {
        const buf = new Uint8Array(await file.arrayBuffer());
        const wb = window.XLSX.read(buf, { type: 'array' });
        // P2-11：未选系列直接复用 applyWr 预建的 matchIndex，避免每次选文件重建 22,471 条索引
        const index = this.bomSeries.length
          ? MC.buildIndex(this.wrData, this.bomSeries.slice()).index
          : this.matchIndex;
        const fuzzy = Math.max(0, Math.min(50, +this.bomFuzzy || 0)) / 100;
        const descCol = (this.bomDescCol || '物料描述').trim() || '物料描述';
        const sheets = [];
        for (const name of wb.SheetNames) {
          const ws = wb.Sheets[name];
          if (!ws) continue;
          const sr = MC.matchSingleSheet(ws, name, index, { exactFirst: true, fuzzyTolerance: fuzzy, descColumnName: descCol });
          const rows = sr.skipped ? [] : sr.data.results.map((res, i) => {
            const row = sr.data.rows[sr.data.headerIdx + 1 + i] || [];
            return this.buildBomRow(i + 1, row[sr.data.descCol], res, sr.data.letters);
          });
          sheets.push({
            name: sr.sheetName, skipped: !!sr.skipped, reason: sr.reason || '',
            stats: sr.stats,
            rows: sr.skipped ? [] : rows.map((r, i) => { r.originalIndex = i + 1; return r; }),
            letters: sr.skipped ? [] : sr.data.letters
          });
        }
        const valid = sheets.filter(s => !s.skipped);
        if (!valid.length) { this.toast('所有 sheet 均未找到「' + descCol + '」列'); this.bomMatching = false; return; }
        this.bomSheets = sheets;
        this.bomSheetIdx = sheets.findIndex(s => !s.skipped);
        this.bomStats = this.aggregateBomStats(sheets);
        this.bomResults = this.bomSheets[this.bomSheetIdx].rows;
        this.bomDone = true;
        this.bomFilter = '全部';
        this.pushRecent({ view: 'bom', icon: '▦', title: 'BOM 匹配', sub: file.name + ' · ' + this.bomStats.total + ' 行 · 精确 ' + this.bomStats.exact });
        window.scrollTo(0, document.body.scrollHeight);
      } catch (err) {
        this.toast('读取 BOM 文件失败：' + err.message);
      }
      this.bomMatching = false;
      if (e && e.target) e.target.value = '';
    },
    switchBomSheet(i) {
      if (i === this.bomSheetIdx) return;
      this.bomSheetIdx = i;
      const s = this.bomSheets[i];
      this.bomResults = s.rows;
      // 2026-12-22 修 P1-2：跳过 sheet 的 rows 为空且 colfilter 因 v-if 卸载不再回传，必须手动清空 bomCf，
      // 否则 .results 渲染上一 sheet 的陈旧过滤行，与「未找到规格列」提示同屏矛盾
      this.bomCf = s.rows;
      this.bomFilter = '全部';
    },
    openBomSpecs(r) {
      if (!r.specsList || !r.specsList.length) { this.toast('该行暂无规格书'); return; }
      if (r.specsList.length === 1) { this.openSpecUrl(r.specsList[0].FileUrl); return; }
      this.bomSpecRow = r;
    },
    openSpecUrl(url) {
      const u = this.ffSpecUrl(url);
      if (!u) { this.toast('该产品暂无规格书'); return; }
      window.open(u, '_blank');
    },
    redoBom() {
      this.bomDone = false; this.bomResults = []; this.bomSheets = []; this.bomSheetIdx = 0;
      this.bomStats = null; this.bomFilter = '全部'; this.bomFileName = ''; this.bomSpecRow = null;
    },
    badgeCls(status) {
      return { '精确匹配': 'b-exact', '容差匹配': 'b-fuzzy', '忽略偏差': 'b-ignore', '暂无匹配': 'b-none', '空描述': 'b-none', '未解析': 'b-fail', '未识别': 'b-fail', '命中': 'b-exact' }[status] || 'b-none';
    },
    // 导出 Excel（对齐桌面：多 sheet、# / 描述 / 状态 / 数量 / 系列列 / 规格书数，走 saveBlob 落下载目录）
    exportBomExcel() {
      if (!window.XLSX) { this.toast('表格组件未加载'); return; }
      const wb = window.XLSX.utils.book_new();
      let added = 0;
      for (const s of this.bomSheets) {
        if (s.skipped) continue;
        const aoa = [['#', '物料描述', '匹配状态', '匹配数量', ...s.letters.map(L => L + '系列'), '规格书数']];
        for (const r of s.rows) {
          aoa.push([r.originalIndex, r.desc, r.status, r.matchCount,
            ...s.letters.map(L => (r['letter_' + L] || '').replace(/\n/g, ' / ')),
            r.specsList ? r.specsList.length : 0]);
        }
        const name = (s.name || ('Sheet' + (added + 1))).replace(/[\\/:*?"[\]]/g, '_').slice(0, 28) || 'Sheet';
        window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.aoa_to_sheet(aoa), name + (added ? '_' + (added + 1) : ''));
        added++;
      }
      if (!added) { this.toast('无可导出结果'); return; }
      const buf = window.XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
      this.saveBlob('BOM匹配结果.xlsx', new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    },
    // 通用文件落盘：APK 走 AndroidBridge.saveFile（MediaStore Downloads），浏览器走 a[download]
    async saveBlob(name, blob) {
      const bridge = (window.AndroidBridge && typeof window.AndroidBridge.saveFile === 'function') ? window.AndroidBridge : null;
      if (bridge) {
        // 2026-12-22 修 P3-14：Java 层异常原先是 unhandled rejection 且无提示——兜底后回退浏览器下载
        try {
          const buf = new Uint8Array(await blob.arrayBuffer());
          let bin = '';
          for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, Math.min(i + 0x8000, buf.length)));
          const st = bridge.saveFile(name, btoa(bin));
          if (st !== 'OK' && !st.startsWith('OK:')) { this.toast('保存失败：' + st + '，改为浏览器下载'); this.browserSave(name, blob); return; }
          this.toast('已保存 ' + name + '（下载目录）');
        } catch (e) {
          this.toast('保存失败：' + e.message + '，改为浏览器下载');
          this.browserSave(name, blob);
        }
      } else {
        this.browserSave(name, blob);
      }
    },
    browserSave(name, blob) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = name; a.click();
      URL.revokeObjectURL(a.href);
      this.toast('已导出 ' + name);
    },
    // ---------- 型号筛选（逻辑全走 filter-core.js，与桌面 main.js/renderer.js 同源零复制） ----------
    ffSetMode(m) {
      if (m === this.ffMode) return;
      this.ffMode = m;
      // 对齐桌面 toggleFilterInputMode：切换即清双方结果与统计
      this.ffResults = []; this.ffDone = false;
      this.ffMultiResults = []; this.ffMultiStats = null; this.ffMultiTruncated = false;
      window.scrollTo(0, 0);
    },
    // 多选/单开关 chips 一律走 <chip-select> 组件（v-model 双向），原 ffToggleArr 已被组件取代
    // 解析回填：三级回落解析 + 表单补丁（与桌面 parseAndFill 同源同语义）
    ffParse() {
      if (!window.FC) { this.toast('筛选核心未加载，请经本地 HTTP 服务访问'); return; }
      const text = this.ffInput;
      if (!text || !text.trim()) { this.toast('请先输入规格描述或产品型号'); return; }
      try {
        const spec = FC.parseModelText(text);
        if (!spec) { this.toast('无法解析该规格描述或产品型号，请检查格式'); return; }
        const { patch, identified, snapshot } = FC.backfillFormFromSpec(spec, this.ffForm);
        Object.assign(this.ffForm, patch);
        // 解析摘要与桌面「所见即所复制」同格式：0805/X7R/10uF/±10%/25V
        this.ffParseText = [snapshot.size, snapshot.temp, snapshot.cap, snapshot.dev, snapshot.volt].filter(Boolean).join('/');
        this.ffInput = '';
        this.toast(identified.length ? '解析成功，已填充: ' + identified.join('、') : '解析成功，但未识别到有效字段');
      } catch (e) { this.toast('解析失败: ' + e.message); }
    },
    ffHasCondition() {
      const f = this.ffForm;
      return !!(this.ffInput.trim() || f.series.length || f.sizes.length || f.temps.length || f.deviations.length ||
        f.capacityValue || (f.capacityMode === 'range' && (f.capacityFrom || f.capacityTo)) ||
        f.voltageValue || (f.voltageMode === 'range' && (f.voltageFrom || f.voltageTo)) ||
        f.rf || f.highPower || f.softTerminal);
    },
    ffQuery() {
      if (!window.FC || !this.wrData) return;
      if (!this.ffHasCondition()) { this.toast('请至少设置一个筛选条件或输入型号，否则会返回全部产品'); return; }
      const form = Object.assign({ productName: this.ffInput.trim() }, this.ffForm);
      const r = FC.filterProducts(this.wrData, form, {});
      if (r.error) { this.toast(r.error); return; }
      this.ffResults = r.data.map(row => Object.assign({}, row, { _sel: false, specs: Object.freeze(row.specs || []) }));
      this.ffDone = true;
      this.toast('筛选完成，共 ' + r.data.length + ' 个产品' + (r.maxReached ? '（已达 2000 上限，建议增加条件）' : ''));
      window.scrollTo(0, 0);
      this.pushRecent({ view: 'filter', icon: '⌕', title: '型号筛选', sub: '单型号筛选 · 命中 ' + r.data.length });
    },
    ffMultiRun() {
      if (!window.FC || !this.wrData) return;
      const lines = this.ffMultiText.split(/\n+/).map(s => s.trim()).filter(Boolean);
      if (!lines.length) { this.toast('请先输入型号，每行一个'); return; }
      const r = FC.filterProductsMulti(this.wrData, lines, this.ffMultiSeries, this.ffMultiExactOnly);
      if (r.error) { this.toast(r.error); return; }
      this.ffMultiResults = r.data.map(row => Object.assign({}, row, { _sel: false, specs: Object.freeze(row.specs || []) }));
      this.ffMultiStats = r.stats;
      this.ffMultiTruncated = r.truncated;
      window.scrollTo(0, 0);
      this.pushRecent({ view: 'filter', icon: '⌕', title: '型号筛选', sub: r.stats.totalInputs + ' 行 · 命中 ' + r.stats.matchedInputs });
    },
    // 2026-12-22 全选改切换：已全选状态下再点 = 取消全选
    ffSelectAll() {
      const all = this.ffAllSelected;
      this.ffVisibleRows.forEach(r => { r._sel = !all; });
    },
    ffInvertSel() { this.ffVisibleRows.forEach(r => { r._sel = !r._sel; }); },
    // 载入电脑端同键名的复制格式配置（lastId / custom / hiddenBuiltIn）
    loadCopyCfg() {
      if (!window.CFC) return;
      const cfg = window.CFC.loadCopyCfg(localStorage);
      this.copyCfg.lastId = cfg.lastId || 'modelSpec';
      this.copyCustomPresets = Array.isArray(cfg.custom) ? cfg.custom : [];
      this.copyHiddenBuiltIn = Array.isArray(cfg.hiddenBuiltIn) ? cfg.hiddenBuiltIn : [];
    },
    // 复制勾选行：主按钮按上次使用的预设直接复制（对齐电脑端「复制详细信息」）
    ffCopyDetail() { this.ffCopyWithCfg(this.copyCfg.lastId); },
    // 按指定预设复制勾选行（范围 = 列筛选后已勾选行，与电脑端 specSelectedRows 一致）
    ffCopyWithCfg(id) {
      this.ffCopyMenuOpen = false;
      if (!window.CFC) { this.toast('复制格式核心未加载，请经本地 HTTP 服务访问'); return; }
      const rows = this.cfFilteredRows.filter(r => r._sel);
      if (!rows.length) { this.toast('请先勾选要复制的行'); return; }
      const preset = window.CFC.findCopyPreset(id, this.copyCustomPresets);
      if (!preset) return;
      const out = window.CFC.copyRowsText(preset, rows);
      if (!out.lines.length) { this.toast('勾选的行没有可复制的信息'); return; }
      this.copyText(out.text, `已复制 ${out.lines.length} 行（格式：${preset.name}）` + (out.unmatched ? `，含 ${out.unmatched} 行暂无匹配` : ''));
      this.ffSetCopyLast(id);
    },
    ffSetCopyLast(id) {
      this.copyCfg.lastId = id;
      if (window.CFC) window.CFC.saveCopyCfg(localStorage, id, this.copyCustomPresets, this.copyHiddenBuiltIn);
    },
    // 复制勾选行产品型号（多行 \n 分隔，暂无匹配行输出「暂无匹配」，与桌面 copySelectedModels 一致）
    ffCopySelectedModels() {
      const rows = this.cfFilteredRows.filter(r => r._sel);
      const names = rows.map(r => r.productName || (r.unmatched ? '暂无匹配' : '')).filter(Boolean);
      if (!names.length) { this.toast('勾选的行没有可复制的产品型号'); return; }
      this.copyText(names.join('\n'), `已复制 ${names.length} 个产品型号` +
        (rows.filter(r => r.unmatched).length ? `（含 ${rows.filter(r => r.unmatched).length} 个暂无匹配的输入型号）` : ''));
    },
    // ---- 自定义复制格式弹窗（委托 copy-format-core.js，与桌面 copyDlg 同格式）----
    ffOpenCopyDlg() {
      this.ffCopyMenuOpen = false;
      this.ffCopyDlgLoad(this.ffCopyLastPreset);
      this.copyDlg.visible = true;
    },
    ffCopyDlgLoad(p) {
      this.copyDlg.name = p.name;
      this.copyDlg.tokens = (p.tokens || []).slice();
      this.copyDlg.sep = p.sep || '/';
      this.copyDlg.capUpper = !!p.capUpper;
      this.copyDlg.sizeSmd = !!p.sizeSmd;
      this.copyDlg.rowSep = p.rowSep === 't' ? 't' : 'n';
    },
    ffCopyFieldLabel(t) {
      if (t === 'ARROW') return '==》';
      const f = window.CFC && window.CFC.COPY_FIELD_DEFS.find(d => d.id === t);
      return f ? f.label : t;
    },
    ffCopyDlgAdd(id) { this.copyDlg.tokens.push(id); },
    ffCopyDlgRemove(i) { this.copyDlg.tokens.splice(i, 1); },
    ffCopyDlgMove(i, d) {
      const t = this.copyDlg.tokens;
      const j = i + d;
      if (j < 0 || j >= t.length) return;
      const tmp = t.slice();
      tmp.splice(j, 0, tmp.splice(i, 1)[0]);
      this.copyDlg.tokens = tmp;
    },
    // 删除预设：自定义物理移除；内置记入隐藏名单（可一键恢复），与桌面 removePreset 同语义
    ffCopyDlgRemovePreset(p) {
      const isCustom = p.id.indexOf('custom_') === 0;
      if (isCustom) this.copyCustomPresets = this.copyCustomPresets.filter(x => x.id !== p.id);
      else this.copyHiddenBuiltIn = this.copyHiddenBuiltIn.concat([p.id]);
      if (this.copyCfg.lastId === p.id) this.ffSetCopyLast('modelSpec');
      else this.ffSetCopyLast(this.copyCfg.lastId);
      this.toast('已删除预设：' + p.name);
    },
    ffRestoreBuiltInPresets() {
      this.copyHiddenBuiltIn = [];
      this.ffSetCopyLast(this.copyCfg.lastId);
      this.toast('已恢复全部内置预设');
    },
    ffSaveCopyPreset() {
      if (!this.copyDlg.tokens.length) { this.toast('模板为空，请先添加字段'); return; }
      const name = (this.copyDlg.name || '').trim();
      if (!name) { this.toast('请填写格式名称'); return; }
      this.copyCustomPresets.push({
        id: 'custom_' + Date.now(),
        name: name,
        sep: this.copyDlg.sep,
        capUpper: this.copyDlg.capUpper,
        sizeSmd: this.copyDlg.sizeSmd,
        rowSep: this.copyDlg.rowSep,
        tokens: this.copyDlg.tokens.slice()
      });
      this.ffSetCopyLast(this.copyCfg.lastId);
      this.toast('已存为预设，可在「格式」菜单直接使用');
    },
    // 按当前编辑态直接复制（不必先存预设），与桌面 dlgCopy 逐字一致
    ffDlgCopy() {
      if (!this.copyDlg.tokens.length) { this.toast('模板为空，请先添加字段'); return; }
      const rows = this.cfFilteredRows.filter(r => r._sel);
      if (!rows.length) { this.toast('请先勾选要复制的行'); return; }
      if (!window.CFC) { this.toast('复制格式核心未加载，请经本地 HTTP 服务访问'); return; }
      const cfg = Object.assign({}, this.copyDlg, { name: this.copyDlg.name || '自定义格式' });
      const out = window.CFC.copyRowsText(cfg, rows);
      if (!out.lines.length) { this.toast('勾选的行没有可复制的信息'); return; }
      this.copyText(out.text, `已复制 ${out.lines.length} 行（格式：${cfg.name}）`);
      this.copyDlg.visible = false;
    },
    // 型号筛选页搜索文本（列筛选「搜索结果」全文 AND；字段与原 ffFilteredRows 拼接口径一致）
    ffSearchText(r) {
      return (r.inputName || '') + ' ' + (r.productName || '') + ' ' + (r.series || '') + ' ' +
        (r.size || '') + ' ' + (r.capacity || '') + ' ' + (r.capacityDeviation || '') + ' ' +
        (r.voltage || '') + ' ' + (r.tempCharacteristics || '') + ' ' + (r.features || '');
    },
    // 各页搜索文本（统一列筛选组件用）
    bomSearch(r) {
      return [r.desc, r.matchNames, ...this.bomLetters.map(L => r['letter_' + L] || '')].join(' ');
    },
    dySearch(r) {
      return [r.input, r.ok ? this.brandCn(r.brand) : '', r.size, r.tol, r.res, r.dayi, r.reason].join(' ');
    },
    qmSearch(r) {
      return [r.partNumber, r.package, r.vds, r.config].join(' ');
    },
    libSearch(r) {
      return this.libBrand === 'wr'
        ? [r.productName, r.capacity, r.size, r.tempCharacteristics].join(' ')
        : [r.partNumber, r.package].join(' ');
    },
    // 2026-12-22 钦定互斥：勾任一系列 → 取消「仅本型号」；勾「仅本型号」→ 清空系列选择
    // 多型号系列走 <chip-select> 回传新数组（不能 v-model 直写，需保留互斥副作用）
    ffMultiSeriesInput(arr) {
      this.ffMultiSeries = arr;
      if (arr.length) this.ffMultiExactOnly = false;
    },
    ffExactOnlyPicked() {
      if (this.ffMultiExactOnly) this.ffMultiSeries = [];
    },
    // 规格书 URL 补全（与桌面同源 copy-format-core.specFullUrl：仅官网域/站内相对路径，其余返回空串）
    ffSpecUrl(sp) {
      return window.CFC ? window.CFC.specFullUrl(sp && sp.FileUrl) : '';
    },
    // 卡片「详情」按钮：FileUrl 是官网详情页路径（/product/PR-xxxxx），只打开详情页，不冒充下载
    ffOpenDetail(row) {
      const url = this.ffSpecUrl(row.specs && row.specs[0]);
      if (!url) { this.toast('该产品暂无详情'); return; }
      window.open(url, '_blank');
    },
    // 收集勾选行规格书任务（与桌面 collectSpecTasks 同规则：型号.pdf，重复加 _2/_3，同份去重）
    ffCollectTasks() {
      const tasks = []; let skipped = 0;
      const used = new Map(); const seen = new Set();
      const rows = this.ffMode === 'single' ? this.ffResults : this.ffMultiResults;
      for (const row of rows) {
        if (!row._sel) continue;
        if (row.unmatched || !row.specs || !row.specs.length) { skipped++; continue; }
        for (const sp of row.specs) {
          if (!sp || !sp.FileUrl) continue;
          const url = this.ffSpecUrl(sp);
          if (!url) continue; // 非官网域外链一律拒绝，不进入下载/打开流程
          const key = row.productName + '|' + sp.FileUrl;
          if (seen.has(key)) continue;
          seen.add(key);
          const base = String(row.productName || '规格书').replace(/[\\/:*?"<>|]/g, '_');
          const n = (used.get(base) || 0) + 1;
          used.set(base, n);
          tasks.push({ url, saveName: base + (n > 1 ? '_' + n : '') + '.pdf' });
        }
      }
      return { tasks, skipped };
    },
    // 官网详情页（/product/PR-xxxxx）→ 当日签名 PDF 链接（与桌面 main.js resolveSpecPdfUrl 同规则）
    async resolveSpecPdfUrl(url) {
      this._lastSpecResolveErr = '';
      if (!url) return '';
      const allowed = window.CFC ? window.CFC.isAllowedSpecUrl : null;
      if (!/\/product\//.test(url)) return (allowed && allowed(url)) ? url : '';
      const pathPart = url.startsWith('/') ? url : new URL(url).pathname;
      if (!/^\/product\/[A-Za-z0-9_-]+$/.test(pathPart)) {
        this._lastSpecResolveErr = '详情页路径格式无效';
        return '';
      }
      try {
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), 15000);
        const res = await fetch('https://www.viiyong.com' + pathPart, { signal: ctl.signal });
        clearTimeout(timer);
        if (!res.ok) throw new Error('详情页 HTTP ' + res.status);
        const html = await res.text();
        const m = html.match(/https?:\/\/[^"'\s\\]+\/datasheet\/[^"'\s\\]+\.pdf(\?[^"'\s\\]*)?/i);
        const signed = m ? m[0].replace(/&amp;/g, '&') : '';
        if (!signed) throw new Error('详情页未包含签名 PDF 链接');
        if (!(allowed && allowed(signed))) throw new Error('签名 PDF 链接不在允许域名内');
        return signed;
      } catch (e) {
        const raw = e && e.message ? e.message : '跨源读取被拒（浏览器环境，请在 APK 内下载）';
        this._lastSpecResolveErr = e && e.name === 'AbortError' ? '解析超时'
          : (/failed to fetch/i.test(raw) ? '详情页跨源读取被拒（' + raw + '）' : raw);
        return '';
      }
    },
    // 下载提示栏：实时进度 + 成功/失败状态
    ffDlStart(total, msg) {
      this.ffDlVisible = true; this.ffDlState = 'running';
      this.ffDlPct = 0; this.ffDlDone = 0; this.ffDlTotal = total;
      this.ffDlMsg = msg || '准备下载…';
    },
    ffDlProgress(done, total, pct, msg) {
      this.ffDlVisible = true; this.ffDlState = 'running';
      this.ffDlDone = done; this.ffDlTotal = total || this.ffDlTotal;
      this.ffDlPct = Math.max(0, Math.min(100, Math.round(pct || 0)));
      this.ffDlMsg = msg || '下载中…';
    },
    ffDlFinish(state, msg) {
      this.ffDlState = state; this.ffDlPct = 100;
      this.ffDlMsg = msg || (state === 'ok' ? '下载完成' : '下载失败');
    },
    ffDlClose() { this.ffDlVisible = false; },
    // APK：SAF 文件选择器（单份选保存位置/文件名，多份选目标文件夹），Java 原生解析详情页并下载 PDF
    // 回调必须挂在 window 上供 MainActivity.evaluateJavascript 调用（实例属性 _specSaveCb 会导致回调丢失、永远「下载中」）
    pickSpecSaveAndroid(tasks) {
      const bridge = window.AndroidBridge;
      if (!bridge || typeof bridge.pickSpecSave !== 'function') {
        this._lastSpecResolveErr = '原生保存桥未注入';
        return Promise.resolve(false);
      }
      const vm = this;
      return new Promise(resolve => {
        let settled = false;
        const cleanup = () => {
          clearTimeout(timer);
          vm._specSaveCb = null;
          try { delete window.__bommatchSpecSaveCb; delete window.__bommatchSpecSaveProgress; } catch (e) { /* 忽略 */ }
        };
        const done = res => {
          if (settled) return;
          settled = true; cleanup();
          if (res.length === 1 && res[0].err === '已取消保存') {
            vm.ffDlFinish('cancel', '已取消保存');
            vm.toast('已取消保存');
            resolve(true); return;
          }
          const ok = res.filter(x => x.ok).length;
          const bad = res.length - ok;
          const firstErr = (res.find(x => !x.ok) || {}).err || '';
          const msg = '规格书：下载 ' + ok + ' 份' + (bad ? ' · 失败 ' + bad + ' 份' + (firstErr ? '（' + firstErr + '）' : '') : ' · 已保存到所选位置');
          vm.ffDlFinish(bad ? 'fail' : 'ok', msg);
          vm.toast(msg);
          resolve(true);
        };
        const timer = setTimeout(() => {
          if (settled) return;
          settled = true; cleanup();
          vm.ffDlFinish('fail', '下载超时，请检查网络后重试');
          vm.toast('规格书：下载超时，请重试');
          resolve(true);
        }, 180000);
        vm._specSaveCb = done;
        window.__bommatchSpecSaveCb = done;
        window.__bommatchSpecSaveProgress = (d, t, pct, name, phase) => {
          const label = (phase || '下载中…') + (name ? ' · ' + name : '');
          vm.ffDlProgress(d, t, pct, label);
        };
        try { bridge.pickSpecSave(JSON.stringify(tasks)); }
        catch (e) {
          settled = true; cleanup();
          vm._lastSpecResolveErr = '原生保存桥调用异常：' + (e && e.message ? e.message : String(e));
          resolve(false);
        }
      });
    },
    // 批量下载：不再 window.open 打开预览；单份「另存为」/ 多份「选文件夹」，PDF 落本地目录
    async ffDownloadSelected() {
      if (this.ffDownloading) return;
      const { tasks, skipped } = this.ffCollectTasks();
      if (!tasks.length) { this.toast('勾选的行都没有规格书'); return; }
      this.ffDownloading = true;
      this.ffDlStart(tasks.length, '等待选择保存位置…');
      try {
        const bridgeOk = await this.pickSpecSaveAndroid(tasks);
        if (bridgeOk) return;
        const bridgeErr = this._lastSpecResolveErr || '';
        // 浏览器：解析签名 PDF → blob → a[download] 触发浏览器「另存为」，失败如实提示不打开页面
        let ok = 0, fail = 0, firstErr = '';
        for (const t of tasks) {
          this.ffDlProgress(ok + fail, tasks.length, Math.round((ok + fail) * 100 / tasks.length), '下载中… · ' + t.saveName);
          try {
            const pdfUrl = await this.resolveSpecPdfUrl(t.url);
            if (!pdfUrl) throw new Error('无法获取规格书 PDF 链接（' + (this._lastSpecResolveErr || bridgeErr || '跨源读取被拒，请在 APK 内下载') + '）');
            const ctl = new AbortController();
            const timer = setTimeout(() => ctl.abort(), 20000);
            const res = await fetch(pdfUrl, { signal: ctl.signal });
            clearTimeout(timer);
            if (!res.ok) throw new Error('HTTP ' + res.status);
            const blob = await res.blob();
            if (!blob.size) throw new Error('空文件');
            this.browserSave(t.saveName, blob);
            ok++;
          } catch (e) { fail++; if (!firstErr) firstErr = e.message; }
        }
        const msg = '规格书：下载 ' + ok + ' 份' + (fail ? ' · 失败 ' + fail + ' 份' + (firstErr ? '（' + firstErr + '）' : '') : ' · 已触发文件下载') + (skipped ? ' · 跳过无规格书 ' + skipped + ' 行' : '');
        this.ffDlFinish(fail ? 'fail' : 'ok', msg);
        this.toast(msg);
      } finally { this.ffDownloading = false; }
    },
    ffReset() {
      this.ffForm = { series: [], sizes: [], temps: [], deviations: [], capacityMode: 'exact', capacityValue: '', capacityUnit: 'pF', capacityFrom: '', capacityTo: '', capacityToUnit: 'pF', voltageMode: 'exact', voltageValue: '', voltageFrom: '', voltageTo: '', rf: false, highPower: false, softTerminal: false };
      this.ffInput = ''; this.ffParseText = '';
      this.ffResults = []; this.ffDone = false;
    },
    fmtCap(pf) {
      if (pf == null) return '—';
      if (pf >= 1e6) return (pf / 1e6) + 'uF';
      if (pf >= 1e3) return (pf / 1e3) + 'nF';
      return pf + 'pF';
    },
    // ---------- 大毅换算 ----------
    runDayi() {
      // 2026-12-22 修 P2-7：MR 未加载时裸调 matchResistorToDayi 会 NPE 且无提示
      if (typeof MR === 'undefined' || !MR.matchResistorToDayi) { this.toast('电阻解析核心未加载，请刷新页面重试'); return; }
      const lines = this.dyText.split(/\n+/).map(s => s.trim()).filter(Boolean);
      const brandCn = { yageo: '国巨', koa: 'KOA', rohm: '罗姆', vishay: '威世', prosemi: '普森美', dayi: '大毅' };
      let results;
      try {
        results = lines.map(line => {
        const r = MR.matchResistorToDayi(line);
        if (!r || !r.ok) return { input: line, ok: false, reason: (r && r.error) || '无法识别厂家/格式' };
        return {
          input: line, ok: true,
          brand: r.brand, size: r.size, tol: r.tol,
          res: r.resistanceFormatted, power: r.power || r.srcPower || '',
          warn: (r.warnings && r.warnings[0]) || r.warning || '',
          dayi: r.dayiModel || ''
        };
      });
      } catch (e) {
        this.dyDone = false; this.dyResults = [];
        this.toast('大毅换算失败：' + e.message);
        return;
      }
      this.dyResults = results;
      this.dyDone = true;
      this.dyFilter = '全部';
      this._brandCn = brandCn;
      const ok = results.filter(r => r.ok).length;
      this.pushRecent({ view: 'dayi', icon: '≈', title: '大毅换算', sub: results.length + ' 行 · 成功 ' + ok });
    },
    brandCn(b) { return (this._brandCn && this._brandCn[b]) || b || '—'; },
    copyDy() {
      const text = this.dyResults.filter(r => r.ok).map(r => r.input + ' → ' + r.dayi).join('\n');
      this.copyText(text, '已复制 ' + this.dyResults.filter(r => r.ok).length + ' 条换算结果');
    },
    exportDy() {
      const rows = [['输入型号', '来源品牌', '尺寸', '容差', '阻值', '额定功率', '大毅型号', '警告']];
      this.dyResults.forEach(r => rows.push([r.input, r.ok ? this.brandCn(r.brand) : '', r.ok ? r.size : '', r.ok ? r.tol : '', r.ok ? r.res : '', r.ok ? (r.power || '') : '', r.ok ? r.dayi : '', r.ok ? (r.warn || '') : (r.reason || '')]));
      this.downloadCsv('大毅换算结果.csv', rows);
    },
    // ---------- 工具 ----------
    downloadCsv(name, rows) {
      const csv = '\ufeff' + rows.map(r => r.map(c => '"' + String(c == null ? '' : c).replace(/"/g, '""') + '"').join(',')).join('\r\n');
      // 2026-12-22 修 P1-3：统一走 saveBlob——APK WebView 里 a[download] 不生效，原实现静默失败
      this.saveBlob(name, new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    },
    copyText(text, msg) {
      const done = () => this.toast(msg);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done).catch(() => this.fallbackCopy(text, msg));
      } else this.fallbackCopy(text, msg);
    },
    fallbackCopy(text, msg) {
      const ta = document.createElement('textarea');
      ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); this.toast(msg); } catch (e) { this.toast('复制失败，请手动选择'); }
      document.body.removeChild(ta);
    },
    toast(msg) {
      const el = document.createElement('div');
      el.className = 'toast'; el.textContent = msg;
      document.body.appendChild(el);
      setTimeout(() => el.remove(), 1600);
    },
    go(view) {
      this.view = view; this.qmDetail = null; this.ffCopyMenuOpen = false; this.copyDlg.visible = false; window.scrollTo(0, 0);
      if (view === 'qm') this.ensureQm(); // 强茂库按需加载
      // 安卓返回键：匹配子页压一条历史，返回键 popstate 时统一回首页（首页/命名规则不压栈，保留原退出行为）
      if (view !== 'home' && view !== 'naming') {
        if (!history.state || !history.state.bommatchPage) {
          try { history.pushState({ bommatchPage: 1 }, ''); } catch (e) { /* 忽略 */ }
        }
      } else if (history.state && history.state.bommatchPage) {
        // 通过界面按钮回首页时收敛历史，避免多按一次返回键
        try { history.replaceState({ bommatchRoot: 1 }, ''); } catch (e) { /* 忽略 */ }
      }
    },
    openLib(brand) {
      this.libBrand = brand;
      if (brand === 'qm') this.ensureQm();
      this.go('lib');
    },
    // ---------- 命名规则：自定义页签（图片 / PDF，IndexedDB 持久化） ----------
    async loadCustomTabs() {
      try {
        const tabs = await this.idbAll();
        this.customTabs = tabs.map(t => Object.assign({}, t, { url: URL.createObjectURL(t.blob) }));
      } catch (e) { /* IndexedDB 不可用（隐私模式等）：功能降级为会话内有效 */ }
    },
    async onNamingFiles(e) {
      const files = Array.from(e.target.files || []);
      e.target.value = '';
      if (!files.length) return;
      // 2026-12-22 修 P3-14：多文件逐条 toast 会连刷——汇总一条；namingTab 收敛到最后添加的页签
      let added = 0; const rejected = [];
      for (const f of files) {
        let type = null;
        if (f.type && f.type.indexOf('image/') === 0) type = 'img';
        else if (f.type === 'application/pdf') type = 'pdf';
        if (!type) { rejected.push(f.name); continue; }
        const tab = {
          id: 'c' + Date.now() + Math.random().toString(36).slice(2, 6),
          name: f.name.replace(/\.[^.]+$/, ''),
          type: type,
          blob: f
        };
        try { await this.idbPut(tab); } catch (err) { /* 不可用时仅本会话有效 */ }
        this.customTabs.push(Object.assign({}, tab, { url: URL.createObjectURL(f) }));
        this.namingTab = tab.id;
        added++;
      }
      if (added) this.toast('已添加 ' + added + ' 个页签' + (rejected.length ? '，跳过不支持格式 ' + rejected.length + ' 个' : ''));
      else if (rejected.length) this.toast('仅支持图片或 PDF，已跳过 ' + rejected.length + ' 个文件');
    },
    async delCustom(tab) {
      try { await this.idbDel(tab.id); } catch (e) { /* 忽略 */ }
      this.customTabs = this.customTabs.filter(t => t.id !== tab.id);
      if (tab.url) URL.revokeObjectURL(tab.url);
      this.namingTab = 'viiyong';
      this.toast('已删除页签');
    },
    openPdf(tab) { window.open(tab.url, '_blank'); },
    idbOpen() {
      return new Promise((resolve, reject) => {
        const rq = indexedDB.open('bommatch_naming', 1);
        rq.onupgradeneeded = () => { rq.result.createObjectStore('tabs', { keyPath: 'id' }); };
        rq.onsuccess = () => resolve(rq.result);
        rq.onerror = () => reject(rq.error);
      });
    },
    idbAll() {
      return this.idbOpen().then(db => new Promise((resolve, reject) => {
        const rq = db.transaction('tabs', 'readonly').objectStore('tabs').getAll();
        rq.onsuccess = () => { const out = rq.result || []; db.close(); resolve(out); };
        rq.onerror = () => { db.close(); reject(rq.error); };
      }));
    },
    idbPut(tab) {
      return this.idbOpen().then(db => new Promise((resolve, reject) => {
        const tx = db.transaction('tabs', 'readwrite');
        tx.objectStore('tabs').put(tab);
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => { db.close(); reject(tx.error); };
      }));
    },
    idbDel(id) {
      return this.idbOpen().then(db => new Promise((resolve, reject) => {
        const tx = db.transaction('tabs', 'readwrite');
        tx.objectStore('tabs').delete(id);
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => { db.close(); reject(tx.error); };
      }));
    },
    // ---------- 产品库管理：导入 / 校验 / 恢复 / 历史（IndexedDB 持久化，重启后仍生效） ----------
    // 校验 JSON 产品库：{list:[...]}，条目须带 productName（与匹配索引对齐）
    // P2-11：改全量校验，对齐桌面 main.js validateProductJson（total/list 一致、逐条 productName、无重复料号）
    validateLibJson(obj) {
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return '不是 JSON 对象（须为 {"list":[…]} 结构）';
      if (!Array.isArray(obj.list)) return '缺少 list 数组字段（须为 {"list":[…]} 结构）';
      if (!obj.list.length) return 'list 为空数组，无有效数据';
      const total = Number(obj.total);
      if (obj.list.length !== total) return `total(${obj.total}) 与 list 条数(${obj.list.length}) 不一致`;
      const seen = new Set();
      for (let i = 0; i < obj.list.length; i++) {
        const p = obj.list[i];
        if (!p || typeof p !== 'object' || typeof p.productName !== 'string' || !p.productName.trim()) {
          return `第 ${i + 1} 条缺少 productName 字段，无法建匹配索引`;
        }
        if (seen.has(p.productName)) return `存在重复料号：${p.productName}`;
        seen.add(p.productName);
      }
      return '';
    },
    async onLibFile(e) {
      const file = (e.target.files || [])[0];
      e.target.value = '';
      if (!file) return;
      this.importing = true; this.libErr = '';
      try {
        const text = await file.text();
        let obj;
        try { obj = JSON.parse(text); } catch (pe) { throw new Error('JSON 解析失败：' + pe.message); }
        const err = this.validateLibJson(obj);
        if (err) throw new Error(err);
        const ts = Date.now();
        // 1. 立即生效：替换数据源 + 重建索引
        this.applyWr(obj, { type: 'imported', name: file.name, ts: ts });
        this.wrState = 'ready';
        // 2. 持久化（重启后仍生效）；IDB 不可用时仅本会话有效并如实提示
        let persisted = true;
        try { await this.libPutCurrent({ slot: 'wr', name: file.name, size: file.size, data: obj, ts: ts }); }
        catch (ie) { persisted = false; }
        // 3. 记入导入历史
        const rec = { id: 'h' + ts, name: file.name, size: file.size, count: obj.list.length, ts: ts };
        try { await this.libPutHistory(rec); } catch (ie) { /* 忽略 */ }
        this.loadLibHistory();
        this.toast(persisted
          ? '校验通过，已生效：' + obj.list.length.toLocaleString() + ' 条（已持久化）'
          : '校验通过，已生效：' + obj.list.length.toLocaleString() + ' 条（存储不可用，仅本次会话有效）');
      } catch (ie2) {
        this.libErr = ie2.message;
        this.toast('导入被拒绝：' + ie2.message);
      }
      this.importing = false;
    },
    async restoreBuiltin() {
      if (this.wrSource.type !== 'imported') return;
      try { await this.libDelCurrent(); } catch (e) { /* 忽略 */ }
      // 数据版本基准随 IDB current 一并作废：否则残留旧 dataVersion，远端同版时误报「已是最新」
      this.localDataVersion = null;
      try {
        const j = await this.fetchJson('../data/viiyong_products_full.json');
        this.applyWr(j, { type: 'builtin', name: 'viiyong_products_full.json' });
        this.wrState = 'ready';
        this.libErr = '';
        this.toast('已恢复内置产品库：' + j.list.length.toLocaleString() + ' 条');
      } catch (e) {
        // 2026-12-22 修 P3-9：此时 IDB current 已删、localDataVersion 已清，但会话内 wrData 仍是旧导入库——
        // 提示必须如实说明这一状态差，避免用户误以为已在用内置库
        this.wrState = 'error';
        this.loadErr = '内置库拉取失败：' + e.message + '。已删除持久化导入数据（重启后为内置库），当前会话仍显示旧导入库。';
        this.toast('恢复失败：' + e.message + '（旧库本会话仍可用，重试或重启后为内置库）');
      }
    },
    loadLibHistory() {
      this.libGetAllHistory().then(hs => {
        this.libHistory = hs.sort((a, b) => b.ts - a.ts).slice(0, 5);
      }).catch(() => { this.libHistory = []; });
    },
    fmtSize(n) {
      if (n == null) return '—';
      if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB';
      if (n >= 1024) return Math.round(n / 1024) + ' KB';
      return n + ' B';
    },
    // 产品库专用 IndexedDB：bommatch_lib { current(slot), history(id) }
    libIdbOpen() {
      return new Promise((resolve, reject) => {
        const rq = indexedDB.open('bommatch_lib', 1);
        rq.onupgradeneeded = () => {
          const db = rq.result;
          if (!db.objectStoreNames.contains('current')) db.createObjectStore('current', { keyPath: 'slot' });
          if (!db.objectStoreNames.contains('history')) db.createObjectStore('history', { keyPath: 'id' });
        };
        rq.onsuccess = () => resolve(rq.result);
        rq.onerror = () => reject(rq.error);
      });
    },
    libGetCurrent() {
      return this.libIdbOpen().then(db => new Promise((resolve, reject) => {
        const rq = db.transaction('current', 'readonly').objectStore('current').get('wr');
        rq.onsuccess = () => { const out = rq.result || null; db.close(); resolve(out); };
        rq.onerror = () => { db.close(); reject(rq.error); };
      }));
    },
    libPutCurrent(rec) {
      return this.libIdbOpen().then(db => new Promise((resolve, reject) => {
        const tx = db.transaction('current', 'readwrite');
        tx.objectStore('current').put(rec);
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => { db.close(); reject(tx.error); };
      }));
    },
    libDelCurrent() {
      return this.libIdbOpen().then(db => new Promise((resolve, reject) => {
        const tx = db.transaction('current', 'readwrite');
        tx.objectStore('current').delete('wr');
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => { db.close(); reject(tx.error); };
      }));
    },
    libGetAllHistory() {
      return this.libIdbOpen().then(db => new Promise((resolve, reject) => {
        const rq = db.transaction('history', 'readonly').objectStore('history').getAll();
        rq.onsuccess = () => { const out = rq.result || []; db.close(); resolve(out); };
        rq.onerror = () => { db.close(); reject(rq.error); };
      }));
    },
    libPutHistory(rec) {
      return this.libIdbOpen().then(db => new Promise((resolve, reject) => {
        const tx = db.transaction('history', 'readwrite');
        tx.objectStore('history').put(rec);
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => { db.close(); reject(tx.error); };
      }));
    },
    // ---------- 联网更新：拉取 release 资产（meta 先行 → 比对 → 下载 → 校验 → 生效） ----------
    // release 资产仅走官方 GitHub 直链（P1-7：移除不受控第三方加速代理，
    // 避免中间人替换 product-meta.json 及 15MB 产品库数据）
    libAssetUrls(file) {
      return ['https://github.com/yanguin/bommatch/releases/latest/download/' + file];
    },
    async fetchFirst(urls, { timeout = 10000, onPct = null } = {}) {
      let lastErr = null;
      for (const url of urls) {
        try {
          const ctl = new AbortController();
          const timer = setTimeout(() => ctl.abort(), timeout);
          try {
            const res = await fetch(url, { signal: ctl.signal });
            if (!res.ok) throw new Error('HTTP ' + res.status);
            if (!onPct) return await res.arrayBuffer();
            // 大文件流式下载：读 Content-Length 算进度
            const total = +res.headers.get('Content-Length') || 0;
            const reader = res.body.getReader();
            const chunks = []; let got = 0;
            for (;;) {
              const { done, value } = await reader.read();
              if (done) break;
              chunks.push(value); got += value.length;
              if (total) onPct(Math.min(99, Math.round(got / total * 100)));
            }
            onPct(100);
            // P2-11：直拼连续缓冲区，去掉 new Blob(chunks).arrayBuffer() 的额外整份拷贝
            if (chunks.length === 1) return chunks[0].buffer;
            const out = new Uint8Array(got);
            let off = 0;
            for (const c of chunks) { out.set(c, off); off += c.length; }
            return out.buffer;
          } finally { clearTimeout(timer); }
        } catch (e) { lastErr = e; }
      }
      throw lastErr || new Error('全部源不可达');
    },
    async sha256Hex(arrayBuf) {
      if (!(window.isSecureContext && window.crypto && crypto.subtle)) {
        throw new Error('当前环境不支持 SHA-256 校验（需安全上下文），已拒绝更新');
      }
      const d = await crypto.subtle.digest('SHA-256', arrayBuf);
      return Array.from(new Uint8Array(d)).map(b => b.toString(16).padStart(2, '0')).join('');
    },
    // 单库四道校验：JSON 解析 → 结构 → 条数 vs meta → 强制 SHA-256 vs meta（不再静默降级跳过）
    async verifyLibAsset(arrayBuf, m, nameField) {
      const text = new TextDecoder().decode(arrayBuf);
      let obj;
      try { obj = JSON.parse(text); } catch (e) { throw new Error('JSON 解析失败：' + e.message); }
      if (!Array.isArray(obj.list) || !obj.list.length) throw new Error(m.file + ' 缺少非空 list 数组');
      // P2-11：全量逐条校验（原仅查前 10 条，第 11 条起损坏可漏网）
      const seen = new Set();
      for (let i = 0; i < obj.list.length; i++) {
        const p = obj.list[i];
        if (!p || typeof p !== 'object' || typeof p[nameField] !== 'string' || !p[nameField].trim()) {
          throw new Error('第 ' + (i + 1) + ' 条缺少 ' + nameField + ' 字段，疑似损坏数据');
        }
        if (seen.has(p[nameField])) throw new Error('存在重复料号：' + p[nameField]);
        seen.add(p[nameField]);
      }
      if (obj.list.length !== m.count) throw new Error('条数不符：远端应 ' + m.count.toLocaleString() + ' 条，实得 ' + obj.list.length.toLocaleString() + ' 条（疑似传输截断）');
      if (!m.sha256 || !/^[a-f0-9]{64}$/i.test(m.sha256)) throw new Error('远端元数据缺少有效 SHA-256，已拒绝更新');
      const hex = await this.sha256Hex(arrayBuf);
      if (hex !== m.sha256.toLowerCase()) throw new Error('SHA-256 校验不符（传输损坏），已拒绝替换');
      return obj;
    },
    async checkLibUpdate() {
      if (['checking', 'downloading', 'verifying'].includes(this.libUpdateState)) return;
      this.libUpdateErr = '';
      this.libUpdateState = 'checking';
      // P1-7：无安全上下文（如 file://）拿不到 crypto.subtle，强制拒绝而非跳过哈希闸
      if (!(window.isSecureContext && window.crypto && crypto.subtle)) {
        this.libUpdateState = '';
        this.libUpdateErr = '当前环境不支持 SHA-256 校验（需 HTTPS 安全上下文），已拒绝联网更新；请在 APK 或本地安全地址下使用。';
        return;
      }
      let meta = null, lastErr = null;
      for (const url of this.libAssetUrls('product-meta.json')) {
        try { meta = await this.fetchJson(url, 10000); break; } catch (e) { lastErr = e; }
      }
      // 补 wr.file / wr.sha256 校验（缺失时 fetchFirst 拼出 .../undefined 才 404；缺哈希一律拒收）
      if (!meta || !meta.dataVersion || !meta.wr || !meta.wr.count || !meta.wr.file ||
          !meta.wr.sha256 || !/^[a-f0-9]{64}$/i.test(meta.wr.sha256)) {
        this.libUpdateState = '';
        this.libUpdateErr = '远端元数据不可达或缺少哈希校验信息' + (lastErr ? '（' + lastErr.message + '）' : '') + '。请确认仓库已发布含产品库资产的正式 Release，或稍后重试。';
        return;
      }
      this.remoteMeta = meta;
      // P1-6：逐段数值比较，修复 Number('1.4.8')=NaN 恒判需更新（含预发布段语义）
      const cmp = compareDataVersions(meta.dataVersion, this.localDataVersion);
      if (cmp === 0) {
        this.libUpdateState = 'uptodate';
        this.toast('已是最新数据版本 v' + meta.dataVersion);
        return;
      }
      if (cmp < 0) {
        this.libUpdateState = '';
        this.toast('远端版本 v' + meta.dataVersion + ' 低于本地 v' + this.localDataVersion + '，不执行降级；如需回退请手动导入');
        return;
      }
      this.libUpdateState = 'found'; // 展示远端信息 + 「下载并更新」按钮（二次确认，避免弱网盲拉 15MB）
    },
    async applyLibUpdate() {
      const meta = this.remoteMeta;
      if (!meta) return;
      try {
        // 微容全量库
        this.libUpdateState = 'downloading'; this.libUpdatePct = 0;
        const wrBuf = await this.fetchFirst(this.libAssetUrls(meta.wr.file), { timeout: 180000, onPct: p => { this.libUpdatePct = p; } });
        this.libUpdateState = 'verifying';
        const wrData = await this.verifyLibAsset(wrBuf, meta.wr, 'productName');
        // 强茂库（小文件，同样校验；meta 缺 qm 则跳过）
        // 【2026-12-21 暂停】强茂产品库暂无新版（远端未维护更新，官网也无法查询到相关产品数据），
        // 皇上钦定暂停强茂在线更新：下方实现原样保留，仅由 QM_LIB_UPDATE_PAUSED 开关跳过本段，
        // 微容更新不受影响；恢复时把开关改回 false 即可，此处无需改动。
        let qmData = null;
        if (!QM_LIB_UPDATE_PAUSED && meta.qm && meta.qm.file) {
          const qmBuf = await this.fetchFirst(this.libAssetUrls(meta.qm.file), { timeout: 60000 });
          qmData = await this.verifyLibAsset(qmBuf, meta.qm, 'partNumber');
        }
        // 全部校验通过才替换：生效 + 持久化 + 历史（任何一环失败都不会走到这里，现库安全）
        this.applyWr(wrData, { type: 'imported', name: meta.wr.file, ts: Date.now() });
        this.wrState = 'ready';
        this.localDataVersion = meta.dataVersion;
        if (qmData) {
          this.qmData = qmData; this.qmState = 'ready';
          this.qmSource = { type: 'online', name: meta.qm.file }; // 管理页强茂行如实显示来源
        }
        let persisted = true;
        try {
          await this.libPutCurrent({ slot: 'wr', name: meta.wr.file, size: meta.wr.size, data: wrData, ts: Date.now(), dataVersion: meta.dataVersion });
        } catch (e) { persisted = false; }
        const rec = { id: 'h' + Date.now(), name: '在线更新 v' + meta.dataVersion, size: meta.wr.size, count: meta.wr.count, ts: Date.now() };
        try { await this.libPutHistory(rec); } catch (e) { /* 忽略 */ }
        this.loadLibHistory();
        this.libUpdateState = 'uptodate';
        const scope = (qmData ? ' · 强茂 ' + meta.qm.count + ' 条' : '') + (persisted ? '' : '（存储不可用，仅本次会话有效）');
        this.toast('已更新至 v' + meta.dataVersion + '：微容 ' + meta.wr.count.toLocaleString() + ' 条' + scope);
      } catch (e) {
        this.libUpdateState = 'found';
        this.libUpdateErr = '更新失败：' + e.message + '（当前库未受影响）';
      }
    },
    // ---------- 最近使用（localStorage 持久化） ----------
    pushRecent(item) {
      const list = (this.loadRecent() || []).filter(r => !(r.view === item.view && r.title === item.title));
      item.ts = Date.now();
      list.unshift(item);
      const trimmed = list.slice(0, 5);
      this.recent = trimmed.map(r => Object.assign({}, r, { ago: this.ago(r.ts) }));
      try { localStorage.setItem('bommatch_recent', JSON.stringify(trimmed)); } catch (e) { /* 隐私模式忽略 */ }
    },
    loadRecent() {
      this.recent = [];
      let list = [];
      try { list = JSON.parse(localStorage.getItem('bommatch_recent') || '[]'); } catch (e) { /* 忽略 */ }
      // 2026-12-22 清洗陈旧/非法记录（根因修复）：localStorage 跨 APK 重装保留，早期测试写入的
      // ts（尤其真机时钟未同步时）会原样显示成「1099 小时前」这类异常相对时间——
      // ① ts 非有限数字 ② 超前当前时钟 5 分钟以上 ③ 超过 30 天，一律丢弃
      const now = Date.now();
      list = (list || []).filter(r => r && typeof r.ts === 'number' && isFinite(r.ts)
        && r.ts <= now + 5 * 60000 && (now - r.ts) <= 30 * 86400000);
      this.recent = list.map(r => Object.assign({}, r, { ago: this.ago(r.ts) }));
      return list;
    },
    clearRecent() {
      this.recent = [];
      try { localStorage.removeItem('bommatch_recent'); } catch (e) { /* 忽略 */ }
    },
    ago(ts) {
      if (!ts || typeof ts !== 'number' || !isFinite(ts)) return '';
      const m = Math.floor((Date.now() - ts) / 60000);
      if (m < 1) return '刚刚';
      if (m < 60) return m + ' 分钟前';
      const h = Math.floor(m / 60);
      if (h < 24) return h + ' 小时前';
      return Math.floor(h / 24) + ' 天前';
    },
    // 2026-12-22 每 60 秒重算相对时间（原 ago 只在载入/写入时计算一次冻结，「刚刚→分钟前」永不刷新）
    refreshAges() { this.recent = this.recent.map(r => Object.assign({}, r, { ago: this.ago(r.ts) })); },

    // ---------- 命名规则：图片全屏预览（2026-12-23） ----------
    // 背景：viewport 设了 user-scalable=no（防 App 界面误缩放），WebView 也未开内置缩放，
    // 导致宽幅命名规则图只能按屏宽静态显示、无法放大。此处自建全屏手势查看器，不动桌面端。
    openImgViewer(src, alt) {
      if (!src) return;
      clearTimeout(this._ivCloseTimer);
      ivGesture = null; ivLastTap = null; ivLastClick = null; ivSuppressClickUntil = 0;
      this.ivDragging = false;
      this.viewer = { open: true, src: src, alt: alt || '命名规则', scale: 1, x: 0, y: 0 };
      // 安卓返回键优先关闭预览：pushState 让 WebView canGoBack() 为真，popstate 再收起
      try { history.pushState({ bommatchImgViewer: 1 }, ''); this._ivHistory = true; } catch (e) { this._ivHistory = false; }
    },
    closeImgViewer() {
      if (!this.viewer.open) return;
      clearTimeout(this._ivCloseTimer);
      this.viewer.open = false;
      ivGesture = null; ivLastTap = null; ivLastClick = null; ivSuppressClickUntil = 0;
      this.ivDragging = false;
      if (this._ivHistory) { this._ivHistory = false; try { history.back(); } catch (e) { /* 忽略 */ } }
    },
    ivStageSize() {
      const st = this.$refs.viewerStage;
      return { W: st ? st.clientWidth : window.innerWidth, H: st ? st.clientHeight : window.innerHeight };
    },
    ivClamp() {
      const v = this.viewer;
      v.scale = Math.min(6, Math.max(0.5, v.scale));
      const img = this.$refs.viewerImg;
      if (!img) return;
      const { W, H } = this.ivStageSize();
      // offsetWidth/Height 是未缩放的适配基准尺寸；缩放后至少留 60px 在视口内，避免拖丢
      const mx = Math.max(0, (img.offsetWidth * v.scale - W) / 2 + 60);
      const my = Math.max(0, (img.offsetHeight * v.scale - H) / 2 + 60);
      v.x = Math.min(mx, Math.max(-mx, v.x));
      v.y = Math.min(my, Math.max(-my, v.y));
    },
    // 以 (cx,cy) 为焦点缩放；不传则绕视口中心（按钮缩放）
    ivZoom(factor, cx, cy) {
      const v = this.viewer;
      const s1 = Math.min(6, Math.max(0.5, v.scale * factor));
      const k = s1 / v.scale;
      const { W, H } = this.ivStageSize();
      const px = cx === undefined ? 0 : cx - W / 2;
      const py = cy === undefined ? 0 : cy - H / 2;
      v.x = px - k * (px - v.x);
      v.y = py - k * (py - v.y);
      v.scale = s1;
      this.ivClamp();
    },
    ivReset() { this.viewer.scale = 1; this.viewer.x = 0; this.viewer.y = 0; this.ivClamp(); },
    ivToggleZoom() { if (this.viewer.scale > 1.2) this.ivReset(); else this.ivZoom(2.5 / this.viewer.scale); },
    ivWheel(e) {
      const r = this.$refs.viewerStage.getBoundingClientRect();
      this.ivZoom(e.deltaY < 0 ? 1.18 : 1 / 1.18, e.clientX - r.left, e.clientY - r.top);
    },
    ivTouchStart(e) {
      const ts = e.touches;
      this.ivDragging = false;
      if (ts.length >= 2) {
        const a = ts[0], b = ts[1];
        ivGesture = {
          mode: 'pinch',
          dist: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
          mx: (a.clientX + b.clientX) / 2, my: (a.clientY + b.clientY) / 2,
          s0: this.viewer.scale, x0: this.viewer.x, y0: this.viewer.y
        };
      } else if (ts.length === 1) {
        ivGesture = {
          mode: 'pan', x0: ts[0].clientX, y0: ts[0].clientY,
          bx: this.viewer.x, by: this.viewer.y, moved: false
        };
      }
    },
    ivTouchMove(e) {
      const ts = e.touches, g = ivGesture;
      if (!g) return;
      const { W, H } = this.ivStageSize();
      if (g.mode === 'pinch' && ts.length >= 2) {
        const a = ts[0], b = ts[1];
        const dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
        const mx = (a.clientX + b.clientX) / 2, my = (a.clientY + b.clientY) / 2;
        const s1 = Math.min(6, Math.max(0.5, g.s0 * (g.dist > 0 ? dist / g.dist : 1)));
        const k = s1 / g.s0;
        // 保持双指中点压在图片同一位置
        this.viewer.scale = s1;
        this.viewer.x = (mx - W / 2) - k * (g.mx - W / 2 - g.x0);
        this.viewer.y = (my - H / 2) - k * (g.my - H / 2 - g.y0);
        this.ivDragging = true;
        this.ivClamp();
      } else if (g.mode === 'pan' && ts.length === 1) {
        const dx = ts[0].clientX - g.x0, dy = ts[0].clientY - g.y0;
        if (Math.abs(dx) > 6 || Math.abs(dy) > 6) g.moved = true;
        this.viewer.x = g.bx + dx;
        this.viewer.y = g.by + dy;
        this.ivDragging = true;
        this.ivClamp();
      }
    },
    ivTouchEnd(e) {
      const g = ivGesture;
      ivGesture = null; this.ivDragging = false;
      // 拖动/捏合结束后的合成 click 不视为关闭
      if (g && (g.mode === 'pinch' || g.moved)) { ivSuppressClickUntil = Date.now() + 400; return; }
      if (!g || g.mode !== 'pan') return;
      const t = e.changedTouches && e.changedTouches[0];
      if (!t) return;
      const now = Date.now();
      if (ivLastTap && now - ivLastTap.t < 300 && Math.hypot(t.clientX - ivLastTap.x, t.clientY - ivLastTap.y) < 30) {
        ivLastTap = null;
        clearTimeout(this._ivCloseTimer);
        ivSuppressClickUntil = Date.now() + 400;
        this.ivToggleZoom();
        return;
      }
      ivLastTap = { x: t.clientX, y: t.clientY, t: now };
      // 单击关闭统一交给 click（触屏会合成 click），避免双击缩放与单击关闭抢先
    },
    ivMouseDown(e) {
      if (e.button !== 0) return;
      ivGesture = { mode: 'pan', x0: e.clientX, y0: e.clientY, bx: this.viewer.x, by: this.viewer.y, moved: false };
      this.ivDragging = false;
    },
    ivMouseMove(e) {
      const g = ivGesture;
      if (!g || g.mode !== 'pan') return;
      const dx = e.clientX - g.x0, dy = e.clientY - g.y0;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) g.moved = true;
      if (!g.moved) return;
      this.viewer.x = g.bx + dx;
      this.viewer.y = g.by + dy;
      this.ivDragging = true;
      this.ivClamp();
    },
    ivMouseUp() {
      if (ivGesture && ivGesture.moved) ivSuppressClickUntil = Date.now() + 400;
      ivGesture = null; this.ivDragging = false;
    },
    // 单击预览任意位置（含图片/标题/空白/提示）关闭；工具栏按钮与缩放/拖动/双击手势不误关
    ivOverlayClick(e) {
      if (Date.now() < ivSuppressClickUntil) return;
      if (e.target.closest && e.target.closest('.iv-acts')) return;
      const now = Date.now(), x = e.clientX, y = e.clientY;
      if (ivLastClick && now - ivLastClick.t < 300 && Math.hypot(x - ivLastClick.x, y - ivLastClick.y) < 30) {
        clearTimeout(this._ivCloseTimer);   // 双击留给 ivToggleZoom，不关闭
        ivLastClick = null;
        return;
      }
      ivLastClick = { x: x, y: y, t: now };
      clearTimeout(this._ivCloseTimer);
      this._ivCloseTimer = setTimeout(() => {
        this._ivCloseTimer = null;
        if (this.viewer.open) this.closeImgViewer();
      }, 260);
    }
  },
  created() {
    this.loadRecent(); this.loadCustomTabs(); this.loadCopyCfg(); this.boot();
    /* P2-12：定时器句柄留存，页面卸载时清理 */
    this._ageTimer = setInterval(() => this.refreshAges(), 60000);
    this._splashTimer = setTimeout(() => { this.splash = false; }, 8000); /* 封面兜底：任何环境 8 秒内必退场 */
  },
  beforeDestroy() {
    clearInterval(this._ageTimer);
    clearTimeout(this._splashTimer);
    clearTimeout(this._ivCloseTimer);
  },
  mounted() {
    window.addEventListener('popstate', () => {
      const wasViewer = this.viewer.open;
      if (wasViewer) { this.viewer.open = false; ivGesture = null; this.ivDragging = false; }
      this._ivHistory = false;
      // 子页（不含首页/命名规则/图片预览）按安卓返回键 → 回首页；其余保持原行为
      if (!wasViewer && this.view !== 'home' && this.view !== 'naming' &&
          !(history.state && history.state.bommatchPage)) {
        this.go('home');
      }
    });
    window.addEventListener('keydown', e => { if (e.key === 'Escape' && this.viewer.open) this.closeImgViewer(); });
  }
});
