/* copy-format-core.js — 模板化「复制详细信息」共享核心（纯函数，无 electron 依赖）
   2026-12-23 自 renderer.js 模板引擎原样搬移，行为零变化。
   桌面：renderer.js 的 COPY_FIELD_DEFS / COPY_BUILT_IN_PRESETS / getCopyFieldVal / fillCopyTemplate / copyWithCfg 委托本模块。
   移动端：mobile/index.html 经 window.module shim 直引本文件，型号筛选结果页「复制详细信息」同源。
   任何行为改动必须两端同步回归：node _test_copy_fmt.js + 移动端复制 E2E。 */
(function () {
  // 模板 = 字段胶囊序列（tokens）+ 分隔符（sep）+ 风格开关；tokens 中 'ARROW' 表示推导符「==》」
  // 字段定义：id → 标签（取值逻辑见 getCopyFieldVal）
  const COPY_FIELD_DEFS = [
    { id: 'ccap',  label: '类别码' },
    { id: 'model', label: '产品型号' },
    { id: 'input', label: '输入型号' },
    { id: 'cap',   label: '容值' },
    { id: 'tol',   label: '精度' },
    { id: 'volt',  label: '电压' },
    { id: 'temp',  label: '介质' },
    { id: 'size',  label: '封装' },
    { id: 'spec',  label: '规格书链接' }
  ];

  // 内置预设（example 供菜单悬停提示；ERP 系列预设自带大写容值 + SMD 封装前缀风格）
  const COPY_BUILT_IN_PRESETS = [
    { id: 'modelSpec',  name: '型号/规格',     sep: '/', capUpper: false, sizeSmd: false, tokens: ['model', 'size', 'temp', 'cap', 'tol', 'volt'], example: 'T225K0402X5R100NCT/0402/X5R/2.2uF/±10%/10V' },
    { id: 'spec',       name: '规格',          sep: '/', capUpper: false, sizeSmd: false, tokens: ['size', 'temp', 'cap', 'tol', 'volt'], example: '0402/X5R/2.2uF/±10%/10V' },
    { id: 'spec2model', name: '规格==》型号',  sep: '/', capUpper: false, sizeSmd: false, tokens: ['size', 'temp', 'cap', 'tol', 'volt', 'ARROW', 'model'], example: '0402/X5R/2.2uF/±10%/10V==》T225K0402X5R100NCT' },
    { id: 'erpLookup',  name: 'ERP反查',       sep: ',', capUpper: true,  sizeSmd: true,  tokens: ['ccap', 'cap', 'tol', 'volt', 'temp', 'size', 'ARROW', 'model'], example: 'CCAP,2.2UF,±10%,10V,X5R,SMD0402==》T225K0402X5R100NCT' },
    { id: 'erpFull',    name: 'ERP全字段',     sep: ',', capUpper: true,  sizeSmd: true,  tokens: ['ccap', 'cap', 'tol', 'volt', 'temp', 'size', 'model'], example: 'CCAP,2.2UF,±10%,10V,X5R,SMD0402,T225K0402X5R100NCT' },
    { id: 'origDesc',   name: '原描述',        sep: ',', capUpper: true,  sizeSmd: true,  tokens: ['ccap', 'cap', 'tol', 'volt', 'temp', 'size'], example: 'CCAP,2.2UF,±10%,10V,X5R,SMD0402' },
    { id: 'modelInput', name: '型号/输入型号', sep: '/', capUpper: false, sizeSmd: false, tokens: ['model', 'input'], example: 'T225K0402X5R100NCT/输入的原型号' }
  ];

  // 规格书外链白名单（与桌面 main.js isAllowedExternalUrl / Android isAllowedUrl 同口径）
  function isAllowedSpecUrl(url) {
    try {
      const u = new URL(String(url || ''));
      if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
      const host = u.hostname.toLowerCase();
      return host === 'viiyong.com' || host === 'www.viiyong.com' || host.endsWith('.viiyong.com');
    } catch (e) {
      return false;
    }
  }

  // 补全规格书 URL（FileUrl 是站内相对路径，补 viiyong.com 域名）；非官网链接返回空串
  function specFullUrl(url) {
    const s = String(url || '');
    if (isAllowedSpecUrl(s)) return s;
    if (/^\/(?!\/)/.test(s) && !s.includes('..') && !/[\u0000-\u001f]/.test(s)) {
      return 'https://www.viiyong.com' + s;
    }
    return '';
  }

  // 单字段取值（r=结果行，cfg=格式配置）。空值一律返回 ''，由模板填充时自动省略
  function getCopyFieldVal(id, row, cfg) {
    switch (id) {
      case 'ccap':  return 'CCAP';
      case 'model': return row.productName || (row.unmatched ? '暂无匹配' : '');
      case 'input': return row.inputName || '';
      case 'cap': {
        const v = row.capacity || '';
        return cfg && cfg.capUpper ? v.toUpperCase() : v;
      }
      case 'tol':   return row.capacityDeviation || '';
      case 'volt':  return (row.voltage !== undefined && row.voltage !== null && row.voltage !== '') ? row.voltage + 'V' : '';
      case 'temp':  return String(row.tempCharacteristics || '').split('(')[0];
      case 'size': {
        const v = String(row.size || '').split('/')[0];
        return (cfg && cfg.sizeSmd && v) ? 'SMD' + v : v;
      }
      case 'spec': {
        // 规格书链接：域名补全后按分隔符连接（多份规格书一行内全给）；无规格书返回空（自动省略）
        return (row.specs || [])
          .map(s => s && s.FileUrl ? specFullUrl(s.FileUrl) : '')
          .filter(Boolean)
          .join(cfg.sep);
      }
      default: return '';
    }
  }

  // 模板填充：相邻字段间用 sep 连接；'ARROW' 输出「==》」且两侧不加 sep；空段自动省略；
  // 字段为空导致推导符悬空时（行尾/行首）清理掉
  function fillCopyTemplate(cfg, row) {
    const groups = [];
    let group = [];
    const flush = () => {
      const s = group.filter(v => v !== '').join(cfg.sep);
      if (s) groups.push(s);
      group = [];
    };
    for (const t of cfg.tokens) {
      if (t === 'ARROW') { flush(); groups.push('ARROW'); }
      else group.push(getCopyFieldVal(t, row, cfg));
    }
    flush();
    let line = '';
    groups.forEach((g, i) => {
      if (g === 'ARROW') { line += '==》'; return; }
      if (line && line.slice(-3) !== '==》') line += cfg.sep;
      line += g;
    });
    return line.replace(/==》$/, '').replace(/^==》/, '');
  }

  // 按 id 查预设（内置 + 自定义）
  function findCopyPreset(id, customPresets) {
    return COPY_BUILT_IN_PRESETS.find(p => p.id === id) ||
           (customPresets || []).find(p => p.id === id) || null;
  }

  // 按预设把多行结果行填充为剪贴板文本；多行按 rowSep 分隔（t=Tab 可直贴 Excel 自动分列）
  function copyRowsText(cfg, rows) {
    const rowSep = cfg.rowSep === 't' ? '\t' : '\n';
    const lines = (rows || []).map(r => fillCopyTemplate(cfg, r)).filter(Boolean);
    const unmatched = (rows || []).filter(r => r && r.unmatched).length;
    return { text: lines.join(rowSep), lines: lines, unmatched: unmatched, rowSep: rowSep };
  }

  // 用户复制格式配置的 localStorage 读写（lastId=上次使用的预设；custom=自定义预设；hiddenBuiltIn=被删除的内置预设 id）
  function loadCopyCfg(storage) {
    try { return JSON.parse(storage.getItem('bommatch_copy_cfg')) || {}; } catch (e) { return {}; }
  }
  function saveCopyCfg(storage, lastId, custom, hiddenBuiltIn) {
    storage.setItem('bommatch_copy_cfg', JSON.stringify({ lastId: lastId, custom: custom, hiddenBuiltIn: hiddenBuiltIn || [] }));
  }

  const api = {
    COPY_FIELD_DEFS, COPY_BUILT_IN_PRESETS, specFullUrl, isAllowedSpecUrl,
    getCopyFieldVal, fillCopyTemplate, findCopyPreset, copyRowsText,
    loadCopyCfg, saveCopyCfg
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.copyFormatCore = api;
})();
