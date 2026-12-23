/* filter-core.js — 型号筛选共享核心（纯函数，无 electron 依赖）
   2026-12-21 自 main.js（IPC filter-products / filter-products-multi + 输入归一/HTML 清洗）
   与 renderer.js parseAndFill（三级回落解析 + 回填映射）原样搬移，行为零变化。
   桌面：main.js 两处 IPC 委托到 filterProducts / filterProductsMulti；renderer.js 委托到 parseModelText + backfillFormFromSpec。
   移动端：mobile/index.html 经 window.module shim 直引本文件（须在 matcher-core.js 之后载入）。
   任何行为改动必须两端同步回归：node _test_multi_filter.js + _test_dayi.js；移动端 Playwright E2E。 */
(function () {
  // matcher-core 双环境解析：node require 直取；移动端 shim 无 require，用先行载入的 window.MC
  function getMC() {
    if (typeof require === 'function') {
      try { return require('./matcher-core.js'); } catch (e) { /* fallthrough */ }
    }
    if (typeof window !== 'undefined' && window.MC) return window.MC;
    throw new Error('matcher-core 未加载');
  }

  // ===== 原 main.js L581-585：输入归一 =====
  // 产品型号（productName/temperatureCharacteristics/capacityDeviation/voltage）字母 O 数为 0——带 O 的输入本来就永远
  // 匹配不上，转 0 纯增益零误伤；features 字段虽有 O 但全是 HTML 残渣（rgba 色码），不参与匹配。NP0 单独归到 C0G：
  // NP0≡C0G 但库中型号名全写 C0G（0 条 NP0），不归则正确输入也查不到。
  function normalizeModelInput(s) {
    return typeof s === 'string'
      ? s.replace(/O/gi, '0').replace(/NP0/gi, 'C0G')
      : s;
  }

  // ===== 原 main.js L588-600：features 字段 HTML 清洗，提取纯文本顿号分隔 =====
  function cleanFeatures(html) {
    if (!html) return '';
    return String(html)
      .replace(/<\/span>/gi, '、')
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&nbsp;/g, ' ')
      .replace(/[、\s]+/g, '、')
      .replace(/^、|、$/g, '')
      .trim();
  }

  // ===== 原 renderer.js parseAndFill L1646-1672：三级回落解析 =====
  // 微容产品型号（A/T/B/V 开头）→ 他牌 MLCC 型号 → 宽松规格描述；全部失败返回 null
  function parseModelText(text) {
    if (!text || String(text).trim() === '') return null;
    const trimmedText = String(text).trim().toUpperCase();
    const isProductName = /^[ATBV][\dR]{3}[A-Z]\d{4}/.test(trimmedText);
    const MC = getMC();
    let spec = null;
    if (isProductName) spec = MC.parseProductName(text);
    if (!spec) spec = MC.parseOtherBrandMlcc(text);
    if (!spec) spec = MC.parseDescLoose(text);
    return spec;
  }

  // ===== 原 renderer.js parseAndFill L1674-1816：回填映射（语义逐字段一致） =====
  // form 为当前筛选表单（含 series/sizes/temps/deviations 数组等）；返回 { patch, identified, snapshot }：
  //   patch      = 待 Object.assign 到表单的字段补丁（已选集合不重复注入，与桌面「已含则保留」语义一致）
  //   identified = 已识别字段中文名列表（顺序与桌面一致：系列/尺寸/介质/容量/偏差/电压/软端子）
  //   snapshot   = 解析结果摘要（桌面「复制解析结果」口径：0805/X7R/10uF/±10%/25V 式字段串）
  function backfillFormFromSpec(spec, form) {
    const patch = {};
    const identified = [];

    // 1. 系列选择（仅产品型号解析才有；已含则保留现有多选不动）
    if (spec.series) {
      if (!(form.series || []).includes(spec.series)) patch.series = [spec.series];
    }

    // 2. 尺寸代码映射（完整 "inch/mm" 直接用，纯 inch 码经 sizeMap 换算）
    const sizeMap = {
      '0201': '0201/0603M',
      '0402': '0402/1005M',
      '0603': '0603/1608M',
      '0805': '0805/2012M',
      '1206': '1206/3216M',
      '1210': '1210/3225M',
      '2220': '2220/5750M'
    };
    if (spec.size) {
      let sizeLabel = null;
      if (spec.size.includes('/')) sizeLabel = spec.size;
      else sizeLabel = sizeMap[spec.size] || null;
      if (sizeLabel && !(form.sizes || []).includes(sizeLabel)) patch.sizes = [sizeLabel];
    }

    // 3. 温度特性映射
    const tempMap = {
      'C0G': 'C0G', 'X5R': 'X5R', 'X6S': 'X6S', 'X6T': 'X6T', 'X7R': 'X7R',
      'X7S': 'X7S', 'X7T': 'X7T', 'X8G': 'X8G', 'X8L': 'X8L', 'X3H': 'X3H'
    };
    if (spec.temp) {
      const tempLabel = tempMap[spec.temp] || null;
      if (tempLabel && !(form.temps || []).includes(tempLabel)) patch.temps = [tempLabel];
    }

    // 4. 容量值和单位转换（回填固定走精确模式；单位随量级：>=1uF→uF、>=1nF→nF、否则 pF）
    let capDisplay = '';
    if (spec.cap != null) {
      const capPf = spec.cap;
      patch.capacityMode = 'exact';
      if (capPf >= 1e6) { patch.capacityValue = String(capPf / 1e6); patch.capacityUnit = 'uF'; }
      else if (capPf >= 1e3) { patch.capacityValue = String(capPf / 1e3); patch.capacityUnit = 'nF'; }
      else { patch.capacityValue = String(capPf); patch.capacityUnit = 'pF'; }
      capDisplay = patch.capacityValue + patch.capacityUnit;
    }

    // 5. 偏差映射
    const devMap = {
      '±0.05pF': '±0.05pF', '±0.1pF': '±0.1pF', '±0.25pF': '±0.25pF', '±0.5pF': '±0.5pF',
      '±1%': '±1%', '±2%': '±2%', '±5%': '±5%', '±10%': '±10%', '±20%': '±20%'
    };
    if (spec.dev) {
      const devLabel = devMap[spec.dev] || null;
      if (devLabel && !(form.deviations || []).includes(devLabel)) patch.deviations = [devLabel];
    }

    // 6. 电压值（回填固定走精确模式）
    let voltDisplay = '';
    if (spec.volt != null) {
      patch.voltageMode = 'exact';
      patch.voltageValue = String(spec.volt);
      voltDisplay = patch.voltageValue + 'V';
    }

    // 7. 软端子标记（村田 GCJ = 车规软端子）。双向同步：GCJ 开、非 GCJ 关——
    //    防止上次解析 GCJ 后开关残留，把非抗震标准端子型号也按软端子筛（2026-11-17 皇上纠错）
    patch.softTerminal = !!spec.softTermination;

    if (spec.series) identified.push('系列');
    if (spec.size) identified.push('尺寸');
    if (spec.temp) identified.push('介质');
    if (spec.cap != null) identified.push('容量');
    if (spec.dev) identified.push('偏差');
    if (spec.volt != null) identified.push('电压');
    if (spec.softTermination) identified.push('软端子');

    const snapshot = {
      size: spec.size || '',
      temp: spec.temp || '',
      cap: (spec.cap != null) ? capDisplay : '',
      dev: spec.dev || '',
      volt: (spec.volt != null) ? voltDisplay : ''
    };

    return { patch, identified, snapshot };
  }

  // ===== 原 main.js ipcMain.handle('filter-products') L603-844 主体 =====
  // opts: { productNameOnly: bool, maxResults: 默认 2000, onProgress: msg=>void（替代 event.sender.send('filter-progress')） }
  function filterProducts(products, filterForm, opts = {}) {
    try {
      const onProgress = opts.onProgress || null;
      const maxResults = opts.maxResults || 2000;
      const productNameOnly = !!opts.productNameOnly;
      // 输入型号归一：COG（字母O）→ C0G（数字0），精准查询与正常筛选共用
      filterForm = filterForm || {};
      if (filterForm.productName) {
        filterForm.productName = normalizeModelInput(filterForm.productName);
      }
      const list = (products && products.list) || [];

      // 如果 productNameOnly 为 true，只根据 productName 进行筛选
      if (productNameOnly) {
        if (!filterForm.productName || filterForm.productName.trim() === '') {
          return { error: '请输入产品型号' };
        }
        const result = [];
        const productNameLower = filterForm.productName.toLowerCase();
        for (const item of list) {
          if (result.length >= maxResults) {
            if (onProgress) onProgress('已达到最大显示数量 ' + maxResults + '，请添加更多筛选条件');
            break;
          }
          if (item.productName && item.productName.toLowerCase().includes(productNameLower)) {
            result.push({
              productName: item.productName || '',
              series: item.productName ? item.productName[0].toUpperCase() : '',
              features: cleanFeatures(item.features),
              size: item.size || '',
              tempCharacteristics: item.tempCharacteristics || '',
              capacity: item.capacity || '',
              capacityDeviation: item.capacityDeviation || '',
              voltage: item.voltage || '',
              specs: item.specs || []
            });
          }
        }
        return { data: result, maxReached: result.length >= maxResults };
      }

      // 正常筛选流程（根据所有筛选项）
      // 检查是否没有任何筛选条件
      const hasCondition =
        filterForm.productName ||
        (filterForm.series && filterForm.series.length > 0) ||
        (filterForm.sizes && filterForm.sizes.length > 0) ||
        (filterForm.temps && filterForm.temps.length > 0) ||
        filterForm.capacityValue ||
        (filterForm.capacityMode === 'range' && (filterForm.capacityFrom || filterForm.capacityTo)) ||
        (filterForm.deviations && filterForm.deviations.length > 0) ||
        filterForm.voltageValue ||
        (filterForm.voltageMode === 'range' && (filterForm.voltageFrom || filterForm.voltageTo)) ||
        filterForm.rf ||
        filterForm.highPower ||
        filterForm.softTerminal;

      if (!hasCondition) {
        const totalCount = (products && products.total) || (products && products.list ? products.list.length : 0);
        return { error: '请至少设置一个筛选条件,否则会返回全部' + totalCount + '个产品,可能导致卡顿' };
      }

      const result = [];

      // 预处理筛选条件，提高性能
      const productNameLower = filterForm.productName ? filterForm.productName.toLowerCase() : null;
      const selectedSeries = filterForm.series || [];
      const selectedSizes = filterForm.sizes || [];
      const selectedTemps = filterForm.temps || [];
      const selectedDevs = filterForm.deviations || [];

      // 容量数值 → pF 换算（nF/uF 与 pF 共用）
      const capValToPf = (val, unit) => {
        if (unit === 'nF') return val * 1e3;
        if (unit === 'uF') return val * 1e6;
        return val;
      };

      // 容量预处理：exact 精确值 / range 闭区间（边界可留空=开区间）
      let targetPf = null;
      let capFromPf = null;
      let capToPf = null;
      if (filterForm.capacityMode === 'range') {
        const f = parseFloat(filterForm.capacityFrom);
        const t = parseFloat(filterForm.capacityTo);
        if (!isNaN(f)) capFromPf = capValToPf(f, filterForm.capacityUnit);
        // to 端独立单位（旧表单无此字段时回退共用 capacityUnit）
        if (!isNaN(t)) capToPf = capValToPf(t, filterForm.capacityToUnit || filterForm.capacityUnit);
        if (capFromPf !== null && capToPf !== null && capFromPf > capToPf) {
          return { error: '标称容量范围无效：下限（from）大于上限（to）' };
        }
      } else if (filterForm.capacityValue) {
        const inputVal = parseFloat(filterForm.capacityValue);
        if (!isNaN(inputVal)) {
          targetPf = capValToPf(inputVal, filterForm.capacityUnit);
        }
      }

      // 电压预处理：exact 精确值 / range 闭区间（边界可留空=开区间）
      let targetVolt = null;
      let voltFrom = null;
      let voltTo = null;
      if (filterForm.voltageMode === 'range') {
        const f = parseFloat(filterForm.voltageFrom);
        const t = parseFloat(filterForm.voltageTo);
        if (!isNaN(f)) voltFrom = f;
        if (!isNaN(t)) voltTo = t;
        if (voltFrom !== null && voltTo !== null && voltFrom > voltTo) {
          return { error: '额定电压范围无效：下限（from）大于上限（to）' };
        }
      } else if (filterForm.voltageValue) {
        const inputVolt = parseFloat(filterForm.voltageValue);
        if (!isNaN(inputVolt)) {
          targetVolt = inputVolt;
        }
      }

      for (const item of list) {
        if (result.length >= maxResults) {
          if (onProgress) onProgress('已达到最大显示数量 ' + maxResults + '，请添加更多筛选条件');
          break;
        }

        // 产品型号过滤
        if (productNameLower) {
          if (!item.productName || !item.productName.toLowerCase().includes(productNameLower)) {
            continue;
          }
        }

        // 系列过滤
        if (selectedSeries.length > 0) {
          const series = item.productName ? item.productName[0].toUpperCase() : '';
          if (!selectedSeries.includes(series)) continue;
        }

        // 尺寸过滤（按 / 拆、只比第一段 inch 码，精确匹配）
        if (selectedSizes.length > 0) {
          const itemSize = item.size || '';
          const itemInchCode = itemSize.split('/')[0].trim();
          let matched = false;
          for (const selSize of selectedSizes) {
            const inchCode = selSize.split('/')[0].trim();
            if (itemInchCode === inchCode) { matched = true; break; }
          }
          if (!matched) continue;
        }

        // 温度特性过滤
        if (selectedTemps.length > 0) {
          const itemTemp = (item.tempCharacteristics || '').toUpperCase();
          let matched = false;
          for (const selTemp of selectedTemps) {
            if (itemTemp.includes(selTemp.toUpperCase())) { matched = true; break; }
          }
          if (!matched) continue;
        }

        // 标称容量过滤（exact 精确 / range 闭区间，容差 ±0.001pF 兜浮点误差）
        if (targetPf !== null || capFromPf !== null || capToPf !== null) {
          const itemCap = item.capacity || '';
          const m = itemCap.match(/^([0-9.]+)\s*(pF|nF|uF|µF|mF|p|n|u|µ)$/i);
          if (!m) continue;

          let itemPf = parseFloat(m[1]);
          const u = m[2].toLowerCase();
          if (u === 'pf' || u === 'p') itemPf *= 1;
          else if (u === 'nf' || u === 'n') itemPf *= 1e3;
          else if (u === 'uf' || u === 'µf' || u === 'u' || u === 'µ') itemPf *= 1e6;
          else if (u === 'mf') itemPf *= 1e9;

          if (targetPf !== null) {
            if (Math.abs(itemPf - targetPf) > 0.001) continue;
          } else {
            if (capFromPf !== null && itemPf < capFromPf - 0.001) continue;
            if (capToPf !== null && itemPf > capToPf + 0.001) continue;
          }
        }

        // 容量偏差过滤
        if (selectedDevs.length > 0) {
          const itemDev = (item.capacityDeviation || '').replace(/\s+/g, '').replace(/\+\/-/g, '±');
          let matched = false;
          for (const selDev of selectedDevs) {
            const normalizedSelDev = selDev.replace(/\s+/g, '');
            if (itemDev === normalizedSelDev) { matched = true; break; }
          }
          if (!matched) continue;
        }

        // 额定电压过滤（exact 精确 / range 闭区间）
        if (targetVolt !== null || voltFrom !== null || voltTo !== null) {
          const itemVolt = parseFloat(item.voltage);
          if (isNaN(itemVolt)) continue;
          if (targetVolt !== null) {
            if (Math.abs(itemVolt - targetVolt) > 0.001) continue;
          } else {
            if (voltFrom !== null && itemVolt < voltFrom - 0.001) continue;
            if (voltTo !== null && itemVolt > voltTo + 0.001) continue;
          }
        }

        // 产品特点过滤（射频/高功率/软端子）
        if (filterForm.rf || filterForm.highPower || filterForm.softTerminal) {
          const feats = cleanFeatures(item.features);
          if (filterForm.rf && !feats.includes('射频')) continue;
          if (filterForm.highPower && !feats.includes('高功率')) continue;
          if (filterForm.softTerminal && !feats.includes('软端子')) continue;
        }

        // 添加系列字段 + 产品特点 + specs
        result.push({
          productName: item.productName || '',
          series: item.productName ? item.productName[0].toUpperCase() : '',
          features: cleanFeatures(item.features),
          size: item.size || '',
          tempCharacteristics: item.tempCharacteristics || '',
          capacity: item.capacity || '',
          capacityDeviation: item.capacityDeviation || '',
          voltage: item.voltage || '',
          specs: item.specs || []
        });
      }

      return { data: result, maxReached: result.length >= maxResults };
    } catch (err) {
      return { error: err.message };
    }
  }

  // ===== 原 main.js ipcMain.handle('filter-products-multi') L849-1049 主体 =====
  // 多型号顺序查询：一次建索引，按输入顺序返回结果；支持产品型号（精确/模糊）与规格描述（容量锚定）
  function filterProductsMulti(products, names, series, exactOnly) {
    try {
      const MC = getMC();
      const { parseDescLoose } = MC;
      // 入参防御：产品数据
      if (!products || !products.list) {
        return { error: '产品数据未加载' };
      }
      // 入参防御：names 数组
      if (!Array.isArray(names) || names.length === 0) {
        return { error: '请输入产品型号' };
      }
      // 元素校验：剔除非字符串与超长项（单条 > 100 字符）；同时做 COG→C0G 输入归一（精准/模糊/规格匹配共用）
      const validNames = [];
      for (const n of names) {
        if (typeof n === 'string' && n.trim() && n.length <= 100) {
          validNames.push(normalizeModelInput(n.trim()));
        }
      }
      if (validNames.length === 0) {
        return { error: '未识别到有效产品型号' };
      }
      // 保留重复输入（重复粘贴的型号各自成组、各自计数，与用户输入一一对应）
      let truncated = false;
      let finalNames = validNames;
      if (validNames.length > 200) {
        truncated = true;
        finalNames = validNames.slice(0, 200);
      }

      // 系列查询条件：限定产品搜索范围（A/T/B/V），空集 = 不过滤
      const seriesSet = new Set();
      if (Array.isArray(series)) {
        for (const s of series) {
          if (typeof s === 'string' && /^[ATBV]$/.test(s)) seriesSet.add(s);
        }
      }
      const list = seriesSet.size > 0
        ? products.list.filter(item => item.productName && seriesSet.has(item.productName[0].toUpperCase()))
        : products.list;

      // 一次遍历建索引：productName(大写) → item，O(M)
      const indexMap = new Map();
      for (const item of list) {
        if (item.productName && !indexMap.has(item.productName.toUpperCase())) {
          indexMap.set(item.productName.toUpperCase(), item);
        }
      }

      const result = [];
      let matchedInputs = 0;
      let unmatchedInputs = 0;
      const maxResults = 2000; // 防御上限：规格匹配单输入可出多行，重复输入也各自计数
      let maxReached = false;

      // 按 names 顺序遍历（index = inputIndex）
      for (let i = 0; i < finalNames.length; i++) {
        const name = finalNames[i];
        const nameUpper = name.toUpperCase();

        // 先精确匹配（"仅本型号"模式下仅此一步，不做模糊与规格匹配）
        let hit = indexMap.get(nameUpper);

        // 非"仅本型号"模式：未中再模糊匹配（与单型号 parseAndQuery 的 includes 行为一致）
        if (!exactOnly) {
          if (!hit) {
            for (const item of list) {
              if (item.productName && item.productName.toUpperCase().includes(nameUpper)) {
                hit = item;
                break;
              }
            }
          }

          // 仍未命中时，尝试按规格描述匹配（以容量为锚定字段，避免型号误判）
          // 例：CCAP,560pF,±10%,50V,X7R,SMD0402
          if (!hit) {
            const spec = parseDescLoose(name);
            if (spec && spec.cap !== null && spec.cap !== undefined) {
              const specHits = [];
              for (const item of list) {
                // 尺寸（spec.size 为 inch 码，如 0402；item.size 形如 "0402/1005M"）
                if (spec.size) {
                  if ((item.size || '').split('/')[0].trim() !== spec.size) continue;
                }
                // 介质（NP0 已归一为 C0G）
                if (spec.temp) {
                  if (!(item.tempCharacteristics || '').toUpperCase().includes(spec.temp)) continue;
                }
                // 标称容量
                const capM = (item.capacity || '').match(/^([0-9.]+)\s*(pF|nF|uF|µF|mF|p|n|u|µ)$/i);
                if (!capM) continue;
                let itemPf = parseFloat(capM[1]);
                const cu = capM[2].toLowerCase();
                if (cu === 'nf' || cu === 'n') itemPf *= 1e3;
                else if (cu === 'uf' || cu === 'µf' || cu === 'u' || cu === 'µ') itemPf *= 1e6;
                else if (cu === 'mf') itemPf *= 1e9;
                if (Math.abs(itemPf - spec.cap) > 0.001) continue;
                // 额定电压
                if (spec.volt !== null && spec.volt !== undefined) {
                  const itemVolt = parseFloat(item.voltage);
                  if (isNaN(itemVolt) || Math.abs(itemVolt - spec.volt) > 0.001) continue;
                }
                // 容量偏差
                if (spec.dev) {
                  const itemDev = (item.capacityDeviation || '').replace(/\s+/g, '').replace(/\+\/-/g, '±');
                  if (itemDev !== spec.dev) continue;
                }
                specHits.push(item);
              }

              if (specHits.length > 0) {
                matchedInputs++;
                for (const item of specHits) {
                  if (result.length >= maxResults) {
                    maxReached = true;
                    continue;
                  }
                  result.push({
                    inputName: name,
                    inputIndex: i,
                    hitCount: specHits.length,
                    productName: item.productName || '',
                    series: item.productName ? item.productName[0].toUpperCase() : '',
                    features: cleanFeatures(item.features),
                    size: item.size || '',
                    tempCharacteristics: item.tempCharacteristics || '',
                    capacity: item.capacity || '',
                    capacityDeviation: item.capacityDeviation || '',
                    voltage: item.voltage || '',
                    specs: item.specs || []
                  });
                }
                continue;
              }
            }
          }
        }

        // 完全未匹配：也生成占位行，保证每条输入在表格中可见（与统计口径一致）
        if (!hit) {
          unmatchedInputs++;
          if (result.length < maxResults) {
            result.push({
              inputName: name,
              inputIndex: i,
              unmatched: true,
              hitCount: 0,
              productName: '',
              series: '',
              features: '',
              size: '',
              tempCharacteristics: '',
              capacity: '',
              capacityDeviation: '',
              voltage: '',
              specs: []
            });
          }
          continue;
        }

        // 精确/模糊命中：每条输入都生成自己的行（不同输入命中同一产品时重复展示，便于逐行核对）
        matchedInputs++;
        if (result.length >= maxResults) {
          maxReached = true;
          continue;
        }

        result.push({
          inputName: name,
          inputIndex: i,
          hitCount: 1,
          productName: hit.productName || '',
          series: hit.productName ? hit.productName[0].toUpperCase() : '',
          features: cleanFeatures(hit.features),
          size: hit.size || '',
          tempCharacteristics: hit.tempCharacteristics || '',
          capacity: hit.capacity || '',
          capacityDeviation: hit.capacityDeviation || '',
          voltage: hit.voltage || '',
          specs: hit.specs || []
        });
      }

      // data 按输入顺序（inputIndex 升序）自然成立：外层按 names 顺序遍历
      return {
        data: result,
        stats: {
          totalInputs: finalNames.length,
          matchedInputs,
          unmatchedInputs,
          // 产品数排除"暂无匹配"占位行
          productCount: result.filter(r => !r.unmatched).length
        },
        maxReached,
        truncated
      };
    } catch (err) {
      return { error: err.message };
    }
  }

  // ---------- 通用列筛选层（2026-12-22 移动端 5 页统一接入；桌面端亦可复用） ----------
  // 列取值：col 可为字符串键或 { k, t, get } 定义（get 优先，支持派生列如状态/品牌中文/系列多值数组）
  function colRaw(r, col) {
    const c = typeof col === 'string' ? { k: col } : col;
    return c.get ? c.get(r) : r[c.k];
  }
  // 显示值：get 返回数组（系列列多型号）→ 顿号连接
  function colValue(r, col) {
    const v = colRaw(r, col);
    if (Array.isArray(v)) return v.map(x => String(x == null ? '' : x)).join('、');
    return String(v == null ? '' : v);
  }
  // 命中判断：数组派生列任一元素命中即保留（对齐桌面 BOM 系列列拆分语义）
  function colMatch(r, col, set) {
    const v = colRaw(r, col);
    if (Array.isArray(v)) return v.some(x => set.has(String(x == null ? '' : x)));
    return set.has(String(v == null ? '' : v));
  }
  // 多列 AND + 列内多值 OR + 全文搜索 AND。pickedMap: { colKey: [值…] }；cols 为列定义（解析派生列 get，可传 []);
  // searchFn(row) 返回拼接文本，query 为空不筛
  function applyColFilters(rows, pickedMap, cols, searchFn, query) {
    let out = rows;
    const defs = Array.isArray(cols) ? cols : [];
    const findDef = k => { const d = defs.find(c => c.k === k); return d || k; };
    const active = Object.keys(pickedMap || {}).filter(k => (pickedMap[k] || []).length);
    for (const k of active) {
      const set = new Set(pickedMap[k]);
      out = out.filter(r => colMatch(r, findDef(k), set));
    }
    const q = String(query || '').trim().toLowerCase();
    if (q && searchFn) out = out.filter(r => String(searchFn(r) || '').toLowerCase().includes(q));
    return out;
  }
  // 列值清单（含计数）：来自全部行，实时搜索过滤，按出现次数降序，上限 300
  // 2026-12-22 修 P2-8：数组派生列（BOM 系列列 get 返回多型号数组）逐元素展开计数——
  // 原实现把整组型号顿号连接成单一值，值清单看不到单个型号、勾中只能匹配「组合完全相同」的行
  function columnValues(rows, col, search) {
    const map = new Map();
    for (const r of rows) {
      const v = colRaw(r, col);
      if (Array.isArray(v)) {
        if (v.length) for (const x of v) { const k = String(x == null ? '' : x); map.set(k, (map.get(k) || 0) + 1); }
        else map.set('', (map.get('') || 0) + 1);
      } else {
        const k = String(v == null ? '' : v);
        map.set(k, (map.get(k) || 0) + 1);
      }
    }
    const q = String(search || '').trim().toLowerCase();
    return Array.from(map.entries())
      .map(([k, n]) => ({ k, t: k || '(空)', n }))
      .filter(v => !q || v.t.toLowerCase().includes(q))
      .sort((a, b) => b.n - a.n || a.t.localeCompare(b.t))
      .slice(0, 300);
  }

  const api = { normalizeModelInput, cleanFeatures, parseModelText, backfillFormFromSpec, filterProducts, filterProductsMulti, colValue, colMatch, applyColFilters, columnValues };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.filterCore = api;
})();
