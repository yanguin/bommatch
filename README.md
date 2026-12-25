# BOM型号匹配工具

## 项目简介

面向电子元器件 BOM 的国产替代料匹配工具：把「他牌型号 / 物料描述」解析为规格参数，再换算成可替代的国产料号。当前版本 `v1.4.7-alpha.3`（见 `package.json`）。

| 维度 | 说明 |
|---|---|
| 技术栈 | Electron 28 · Vue 2.7.14 · Element UI 2.15.14 · xlsx 0.20.3 · electron-updater 6.3.9 |
| 交付形态 | Windows NSIS 桌面安装包（`dist/`）· 手机 WebView 版（`mobile/`）· Android APK 壳工程（`android/`，WebViewAssetLoader） |
| 共享核心 | `matcher-core.js`（MLCC 解析/匹配）、`matcher-resistor.js`（电阻换算）、`filter-core.js`（筛选纯函数）、`copy-format-core.js`（模板化复制）四份原文件由桌面与移动端同源直引，逻辑零复制 |
| 数据流 | 桌面：Electron 主进程 IPC（`main.js`）读库并执行匹配/筛选 → Vue 渲染层（`renderer.js` + `index.html`）展示；移动端：`mobile/app.js` 经 `window.module` shim 直接加载根目录核心文件 |
| 核心约束 | 微容输出**绝不猜测/拼接料号**（必须真实存在于 22,471 条产品库）；BOM 匹配走「物料描述」，他牌型号解析走「原厂型号」，两条路径互相独立 |

> **新开发者必读**：改动前先读 `PROJECT.md`（目标与硬约束）、`PLAN.md`（流程与里程碑）、`STATUS.md`（当前状态与已知问题），UI 规范见 `DESIGN.md`。项目内对话与代码注释统一使用中文。

## 功能特性

### 🏢 品牌支持
- **wr（微容）** - MLCC多层陶瓷电容产品匹配
- **qm（强茂）** - MOSFET功率器件产品筛选
- **dayi（大毅）** - 电阻型号换算（他牌电阻型号 → 大毅系列型号，无产品库）
- 一键切换，操作便捷

> **品牌只有以上三个。** 型号筛选中的「他牌型号解析」（国巨、村田、华新科等）**不是品牌维度**，
> 只是把别家型号翻译成规格参数（尺寸/介质/容量/偏差/电压），最终一律用于匹配微容产品库。

### 📋 wr - BOM匹配模式
- 选择 BOM 表 Excel 文件进行批量匹配
- **多Sheet支持** - 自动处理Excel中的多个sheet，每个sheet独立处理
- 支持自定义规格描述列名（物料描述、物料规格、PLMTITLE等）
- 按系列筛选（A系列、T系列、B系列、V系列）
- 智能匹配逻辑：
  - **精确匹配优先** - 规格完全一致
  - **忽略偏差匹配** - 规格一致但偏差不同
  - **容差匹配** - 容量在误差范围内
- 匹配结果按系列分列显示（A系列、T系列、B系列、V系列）
- **规格书列** - 每行匹配结果显示对应产品的规格书链接
  - 单个规格书：点击图标直接打开
  - 多个规格书：弹出列表选择打开
- **搜索功能** - 支持按物料描述、匹配状态、匹配型号搜索筛选
- 导出包含原表数据 + 匹配结果（不包含规格书列）

### 🔍 wr - 型号筛选模式
- 按条件筛选 viiyong 产品库
- 支持多维度筛选：
  - 产品型号关键字（支持自动解析填充）
  - 应用场景（A系列、T系列、B系列、V系列）
  - 尺寸代码（11种规格）
  - 温度特性（10种特性）
  - 标称容量（支持pF/nF/uF单位）
  - 容量偏差（9种偏差）
  - 额定电压
- **他牌型号解析** - 输入其他厂家MLCC型号自动解析填充筛选项，最终匹配微容产品：
  - **wr（微容）**：`T106K1206X7T100N2P`（A/T/B/V开头）
  - **gj（国巨）**：`CC0402KRX7R0BB103`（CC开头，AC为车规级）
  - **fh（风华）**：`0603B101K500NT`（4位数字+介质码）
  - **hj（火炬）**：`FCC1206X226K250HT` / `HGC0805R5476M100NSLJ`
  - **ct（村田）**：`GRM32EC72A106KE05L`（GRM）、`GCM155C1H221JA16D`（GCM车规）、`GRT155R71H104KE02D`（GRT车载）、`GCJ188C70J475KE02D`（GCJ高频低阻）、`GJM1555C1H200FB01D`（GJM高频高Q）、`GCQ1555C1H8R2BB01D`（GCQ高Q射频）
  - **ddh（TDK）**：`CGA3E3X7R1H474KT000N`（CGA车规）、`CNA`系列、`C1005X7R1H102K050BA`（C+公制尺寸通用系列）
  - **三星 SAMSUNG**：`CL05B104KB54PNC`（CL开头）
  - **信昌 PDC**：`FK/FM/FS/FR/FE/FV/FJ/FP/MG/MA` 开头
  - **华新科 Walsin**：`MT15B102K500CT`（MT开头）或 `0603B101K500NT`（4位数字+介质码，与风华同格式）
  - **太阳诱电 Taiyo**：`MASR105…`（M+用途码+类型码车规）、`JMK212BC6226MG-T`（通用系列，首字母=电压）、`UMJ325KB7106KMHP`（UMJ车规软端子M系）
  - **京瓷 AVX 车规 K 系**：`KAM31GR71E225KU`（KAM/KAF/KAS/KAE/KGM，村田风格介质/电压码表）
  - **AVX 旧格式**：`06035C104K4Z2A`（4位英制尺寸开头）
  - **京瓷 Kyocera**：`CM/CT/CU/AR` 开头
  - **禾伸堂 HolyStone**：`C + 数字尺寸码`，如 `C0603…`
  - **三环 CCTC**：`TCC0201X6S224K6R3ZTM`（TCC开头）
  - **KEMET**：`C0402C330J5GACTU`（C+英制尺寸开头）
- **规格书列** - 显示每个产品的规格书链接
- 结果搜索和导出Excel

### ⚡ qm - 型号筛选模式
- 批量输入产品型号进行筛选
- 支持多行文本输入（每行一个型号）
- 解析功能 - 自动识别产品型号格式
- 复选框勾选 - 选择需要查询的型号
- 筛选结果显示产品详细参数：
  - 产品型号、封装、极性、配置
  - VDS、VGS、ID、RDS(on)参数
  - Ciss、VGS(th)、Qg等电气参数
- **规格书列** - 显示每个产品的规格书链接
- 导出Excel功能

### 🔧 dayi - 电阻型号换算模式
- 支持**单条输入**与**批量多行输入**（每行一个型号），支持厂家：
  - **国巨 YAGEO**（AC/RC/RT/AF/SR/AR/PE/PA/PU/AH）
  - **KOA**（RK73B/H/G、TLR/TSL/SLN/BLR/PSJ/PSL/PSG）
  - **ROHM**（MCR/TRR/UCR/PMR/PML/PSR/GMR）
  - **VISHAY**（CRCW/RCA/WSL/WSK/WSLT/WSLP/WSLF）
  - **PROSEMI 普森美**（APSRP 合金）
- 自动解析并换算为**大毅对应系列型号**（RMF/RMS/RAS/RLM/RLP/RLS/RHS/EBR/PBR 等），也支持大毅自家型号反解回环
- 阻值按大毅编码规则重新编码（E-24/E-96 分段、EBR 合金 mΩ 专用语义；`R` 在 EBR 表示 mΩ，在 RMF/RLM/RLP 等表示 Ω，两套语义不混用）
- 结果表 8 列（输入/厂家/大毅型号/系列/尺寸/容差/阻值/阻值码），支持表头列筛选；解析告警（功率档缺失、阻值超编码范围、材料码未知、EBR 功率差异等）随结果提示
- **外推提醒**：大毅无产品库，按命名规则外推——包装码除 EBR/RMH=E 外默认 T，系列映射与包装码为规则外推，出货前须人工核对
- 导出Excel功能

### 🛡️ 安全基线（2026-12-23 加固）
- **桌面本地依赖 + 渲染进程降权**：Vue 2 / Element UI / xlsx 全走本地 `node_modules/`，`index.html` 加 CSP，`main.js` 设 `nodeIntegration:false` / `contextIsolation:true` / `sandbox:true`，`core-loader.js` 载入共享核心，`preload.js` 经 `contextBridge` 仅暴露 23 个白名单 IPC 通道；外链与文件定位由主进程校验后执行
- **外链与下载白名单**：桌面与 Android 仅允许 http(s) + `*.viiyong.com`（拒 userinfo 与后缀混淆）；规格书保存名消毒并校验目标目录边界；Android 桥校验调用来源、按扩展名给 MIME、下载 20MB / HTML 2MB / base64 28MB / 参数 256KB 上限，重定向逐跳校验 ≤5 跳
- **数据完整性**：产品库导入损坏自动回落内置库并原子写入（临时文件 + `renameSync`）；授权检查仅 https、跳转 ≤5、响应 ≤1MB；移动端产品库更新仅官方 GitHub 直链、强制安全上下文与 64 位 SHA-256 校验，移除第三方代理

### 🖥️ 应用特性
- **单实例锁** - 应用已在运行时再次启动，自动退出新进程并把已有窗口带到前台
- **四张结果表全量列筛选** - 微容筛选/BOM/强茂/大毅表头漏斗图标，多值勾选 + 实时搜索 + 全选/反选 + 级联联动（选项基于其他列筛完的剩余行统计）
- **应用内产品库管理** - 头部「产品库」按钮，导入新 JSON 库免重装（校验不过拒收），一键恢复默认库
- **检查更新** - 头部「检查更新」按钮手动检查（结果界面内提示）；启动首查 + 每 6 小时自动轮询；新版本后台自动下载完成后弹窗询问重启，点「稍后」退出时静默安装；同一版本只提醒一次
- **复制格式预设** - 「更多」菜单按预设字段组合复制，支持自定义模板/分隔符/规格书链接胶囊，预设可删可恢复

### 📱 移动端（mobile/ + android/）
- **8 屏单页应用** - 首页 / BOM 匹配 / 型号筛选（单型号 + 多型号）/ 大毅换算 / 强茂查询 / 产品库浏览 / 命名规则 / 产品库管理，与桌面共享匹配核心
- **逻辑零复制** - matcher-core / matcher-resistor / filter-core / copy-format-core 经 window shim 直引项目根原文件，桌面移动同源；数字全部运行时实测（22,471 / 604 / 版本号），无写死
- **统一列筛选组件 `<colfilter>`** - 五页共用（型号筛选 / BOM / 大毅 / 强茂 / 产品库），多值勾选 + 跨列 AND + 全文搜索叠加；「选择筛选项」为**下拉点选**——点开菜单全量列出筛选项，点选即切、无需手动输入
- **「特点」筛选项** - 型号筛选与产品库（微容）列筛选以**完整特点组合串**作为可选项，与数据 `features` 字段逐字一致（不拆分单个特点），例如 `AEC-Q200、RoHS、REACH`（5174 条）与 `AEC-Q200、弯曲裂纹、软端子、RoHS、REACH`（160 条）；全库共 6 组组合，勾选 = 整串精确等值匹配、同列多组 OR。强茂库无此字段（0/604）、BOM / 大毅行无此概念，均不挂载
- **共享 UI 组件** - `<chip-select>`（多选/单开关 chips，7 处复用）与 `<status-chips>`（状态 chips，BOM / 大毅二层过滤共用）收敛单源，新增一组 chips 一行标签搞定
- **持久化与联网更新** - 导入库与自定义命名页签存 IndexedDB，重启生效；产品库联网更新走 GitHub Release 资产（版本比对 → 流式下载 → SHA-256 四道校验）。**强茂在线更新当前暂停**（`mobile/app.js` 的 `QM_LIB_UPDATE_PAUSED = true`，仅微容参与在线更新，管理页有暂停提示；恢复时改回 `false` 即可，实现原样保留）
- **BOM 匹配仅文件入口** - 上传 Excel / CSV（与桌面同一严格 `parseDesc` 引擎，支持多 sheet 与自定义描述列名），9 卡统计 + 多 sheet 标签 + 导出 Excel（APK 经 `AndroidBridge.saveFile` 落下载目录）；「开始匹配」固定在页面底部操作条（与型号筛选多型号页同款 `.ffbar` + 64px 占位），未选文件时禁用，匹配完成后底部由结果区「重新输入 / ↓ 导出 Excel」操作条接管；2026-12-23 移除「粘贴文本」模式，避免与型号筛选多型号页功能重复，粘贴单条/多条型号请走型号筛选
- **打包装机** - `node scripts/sync-android-assets.js` 同步 assets（30 文件，四核心）→ gradle assembleDebug → adb install -r（完整环境命令与踩坑见 PLAN.md §2.1 附）；（以下为真机核验历史记录；2026-12-23 起装机边界改为「安装 + 打开无崩溃 + 列待自测清单」，不再截图与代操作）截图存 `mobile/_device_cf_menu.png` / `_device_cf_feature.png`；特点整串版重装（12M）曾核验 6 组整串选项与勾选 `AEC-Q200、弯曲裂纹、软端子、RoHS、REACH` 得 `160/22471 条`。Android 侧 `applicationId=com.viiyong.bommatch`，minSdk 24 / targetSdk 34，debug 签名
- **复制详细信息** - 型号筛选结果选择条提供「复制详细信息（<上次预设>）」「复制产品型号」「格式 ▾」预设菜单（7 个内置预设 + 自定义预设）与「自定义复制格式…」弹窗，与电脑端「更多」菜单同源 `copy-format-core.js`。复制范围为**已勾选行**，字段组合/分隔符/空段省略/推导符 `==》`/规格书链接补全/多行分隔（**换行 `\n` 或 Tab `\t` 贴 Excel**）/风格开关（容值大写、SMD 封装前缀）与电脑端逐字一致；支持字段胶囊增删调序、实时预览、存为预设、删除预设与一键恢复内置预设；上次使用预设沿用同一 localStorage 键 `bommatch_copy_cfg`。**限制**：仅型号筛选页有勾选框的结果行支持（与桌面仅该页有「更多」菜单一致）；勾选/全选/反选只作用于列筛选后可见前 200 条；两端运行环境独立、不跨设备同步；两端均为纯文本 `text/plain`（桌面明确不提供 `text/html`）；APK WebView 剪贴板优先 `navigator.clipboard`，不可用时走 `document.execCommand('copy')` 兜底
- **命名规则图片放大预览** - 点击任意规则图（内置微容 3 张 / 村田 4 张 / 自定义导入图片）进入全屏预览：**点击预览任意位置关闭**（含图片、标题、空白区，右上角「✕」仍可用；单击延时 260ms 判定，双击/拖动/捏合不误关），另支持**双指捏合缩放**（50%~600%）、**单指拖动**、**双击/按钮/滚轮缩放**、「重置」回 100% 居中与安卓返回键关闭。因移动端 viewport 设了 `user-scalable=no`（防止 App 界面误缩放）且 WebView 未开内置缩放，故自建手势查看器；桌面端弹窗的 Ctrl+滚轮缩放与拖动逻辑完全不动
- **卡片「详情」与规格书文件下载** - 型号筛选结果卡片的按钮文案为「详情」（点击打开官网 `/product/<PR-ID>` 详情页，与桌面 `openSpecUrl` 同链路）；「↓ 规格书」批量下载不再 `window.open` 打开预览：APK 经 `AndroidBridge.pickSpecSave` 弹系统文件选择器（单份「另存为」选位置与文件名、多份「选文件夹」），Java 原生解析详情页当日签名 PDF 并写入所选目录（规避 WebView 跨域）；浏览器路径先解析签名 PDF 再走 `a[download]` 触发「另存为」。下载失败如实 toast，不静默打开网页
- **下载进度提示栏** - 「↓ 规格书」下载期间在型号筛选结果区显示实时百分比 + 进度条（解析链接 / 下载 PDF / 写入文件 / 已完成），完成后显示成功或失败结果与可关闭提示；APK 侧 180 秒超时兜底，避免界面卡在「下载中」
- **安卓返回键回首页** - 原因：移动端 SPA 切页不改 WebView 历史，`MainActivity.onBackPressed()` 在 `web.canGoBack()` 为 false 时直接退出活动，导致匹配子页按返回键误退应用。改动：BOM 匹配、型号筛选、强茂查询、大毅换算、产品库浏览与产品库管理等匹配子页进入时压一条 `history.state.bommatchPage` 历史，返回键 `popstate` 回到根状态时统一 `go('home')`，界面按钮回首页时收敛历史；首页、命名规则页与图片全屏预览保持原返回行为（预览仍由返回键优先关闭）；`MainActivity.java` 零改动
- **E2E 基线** - 10 套 Playwright 无头回归（`_verify_mobile_*.js`）共 **243 项** 全绿 + console 0 错误；改移动端必跑全量。结果列表渲染上限 200 条（桌面为 2000 条）

### ✅ 回归测试基线

| 命令 | 覆盖 | 当前基线 |
|---|---|---|
| `node _test_dayi.js` | 大毅电阻解析 + 大毅型号反解回环 | 207 PASS / 0 FAIL |
| `node _test_multi_filter.js` | `filter-core.js` 共享筛选 + main.js IPC 接线断言 + 特点整串组合 + 桶边界/2-gram 顺序回归 | 49 PASS / 0 FAIL |
| `node _test_version_cmp.js` | semver 版本比较 + `formatReleaseNotes` | 57 PASS / 0 FAIL |
| `node _test_range_filter.js` | 容量/电压精确与范围筛选 | 20 PASS / 0 FAIL |
| `node _test_copy_fmt.js` | 复制格式模板、内置预设与桌面/移动端接线 | 23 PASS / 0 FAIL |
| `node _test_cog_norm.js` | 型号字母 O→0、NP0/NPO→C0G 归一 | 14 PASS / 0 FAIL |
| `node _test_avx_ty_auto.js` | AVX 车规 K 系 + 太诱车规 M 系 | 25 PASS / 0 FAIL |
| `node _test_p0_security.js` | 桌面 CSP/本地依赖/23 通道白名单 + Android 桥常量 + Playwright 双加载链 | 38 PASS / 0 FAIL |
| `node _test_p1_security.js` | 路径穿越、外链白名单、损坏回落、原子写入、`httpGet` 重定向、版本比较、哈希闸 | 40 PASS / 0 FAIL |
| `node _verify_gate_order.js` | D12 闸门加载时机（确定性规则 + 会话实证） | 11 PASS / 0 FAIL |
| `node _test_tpl_compile.js` | `index.html` Vue 模板编译 | PASS |
| `node _verify_mobile_*_e2e.js` | 移动端 10 套 Playwright 无头真点击 | 243 项全绿，console 0 |

> 改动 `matcher-core.js` / `matcher-resistor.js` / `filter-core.js` / `copy-format-core.js` 后须跑对应回归；改动安全/权限代码另跑 `_test_p0_security.js` + `_test_p1_security.js`；移动端改动须跑全量 10 套 E2E。详见 PROJECT.md「完成标准」。

### 📖 命名规则悬浮窗
- 右下角圆形悬浮按钮，悬停显示"命名规则"提示
- 点击弹出可滚动的长方形悬浮窗，展示命名规则图片（从上到下排列）
- **Ctrl+滚轮缩放** - 放大/缩小图片内容（50%~300%），悬浮窗大小不变
- **标题栏拖动** - 按住标题栏可拖动悬浮窗到任意位置
- 标题栏显示当前缩放比例，支持一键重置缩放

### 🏷️ 界面版本号显示
- 页面标题「BOM型号匹配工具」右侧以小字显示当前版本号（如 `v1.4.7`）
- 版本号读取自 `package.json` 的 `version` 字段，发布新版本（含热更新）后自动跟随显示，无需手工修改

## 目录结构

```
bommatch/
├── main.js                 # Electron 主进程：IPC 通道、读库、更新、规格书签名解析、外链白名单
├── preload.js              # contextBridge 最小桥：23 个白名单 IPC 通道
├── core-loader.js          # 桌面 window.module shim：本地化载入 xlsx 与五核心模块
├── renderer.js             # 渲染进程：Vue 2 UI 逻辑（BOM/筛选/换算/列筛选/复制格式）
├── index.html              # 桌面主界面（本地 Element UI + CSP + x-template 组件）
├── matcher-core.js         # MLCC 解析与匹配核心（他牌型号 + BOM 描述，桌面/移动直引）
├── matcher-resistor.js     # 电阻型号解析与大毅换算核心（独立模块，桌面/移动直引）
├── filter-core.js          # 型号筛选共享纯函数（桌面 IPC 与移动端同源直引）
├── copy-format-core.js     # 模板化「复制详细信息」共享核心（桌面 renderer 与移动端同源直引）
├── utils.js                # 通用工具
├── license-checker.js      # 授权校验 + semver 版本比较 + formatReleaseNotes
├── version.txt             # 授权检查配置版本（与 package.json 版本无关，勿改）
├── package.json            # 项目配置 + electron-builder 打包配置 build.files（asar 排除清单）
├── package-lock.json       # 依赖锁文件（改版本号时根包两处 version 同步）
│
├── _test_*.js              # 根目录回归测试（dayi/multi_filter/version_cmp/range_filter/copy_fmt/cog_norm/avx_ty_auto/tpl_compile/p0_security/p1_security）
├── _verify_mobile_*_e2e.js # 移动端 10 套 Playwright 无头 E2E 脚本（含复制详细信息、命名规则图片放大、返回键）
├── _verify_gate_order.js   # D12 闸门工具序确定性校验
├── _check_*.js / _verify_*.js # 临时核验/诊断脚本（不打包进 asar）
│
├── docs/                   # 安全审查归档：已修改内容 / 待办事项 / 待办修复方案 / D12 闸门修复方案
├── PROJECT.md              # 项目目标、硬约束、完成标准（修改前必读）
├── PLAN.md                 # 数据维护/构建/代码修改流程、里程碑与待办
├── STATUS.md               # 当前状态、已完成条目、已知问题、下一步
├── DESIGN.md               # UI 设计规范
├── README.md               # 本文件
├── CI阶段2-3实施方案.md     # CI 阶段 2/3 评审方案
├── 手机版样式方案.md / 更新机制演进规划.md / 微容多型号筛选_规划.md # 专题规划
│
├── scripts/                # 数据与构建脚本
│   ├── fetch_full.js       # 爬取全量微容产品（抓新版页面内联 PRODUCTS，约 5s）
│   ├── backup_and_fetch.bat / backup_and_fetch.js / move_to_data.js # 一键备份→爬取→转 Excel→覆盖 data/
│   ├── json_to_xlsx.js     # JSON 转 Excel
│   ├── incremental_update.js / scraper.js / matcher.js # 增量更新与早期命令行工具
│   ├── parse_qiangmao.js   # 解析强茂 xls → qiangmao_products.json
│   ├── gen-product-meta.js # 生成 product-meta.json + 双库副本（移动端联网更新数据源）
│   ├── sync-android-assets.js # 同步 mobile/** + 双库 + 三核心到 android/app/src/main/assets/
│   └── _verify_*.js / _diff_*.js # 数据校验与对比脚本
│
├── data/                   # 数据文件
│   ├── viiyong_products_full.json    # wr 产品库（22,471 条）
│   ├── viiyong_products_full.xlsx    # wr 产品库 Excel
│   ├── qiangmao_products.json        # qm 产品库（604 条）
│   ├── 1~3.png / murata_01~04.png    # 命名规则图（桌面弹窗 + 移动端命名规则页共用）
│   ├── logo.jpg                      # 应用/APK 封面素材
│   ├── HSAE-常用MLCC型号-替代料匹配.xlsx # 965 行实测样本 BOM（解析缺口口径依据）
│   └── archive_*/                    # 历史数据备份（不打包进 asar）
│
├── mobile/                 # 手机端 WebView 版（Vue2 单页，逻辑零复制）
│   ├── index.html          # 8 屏视图 + colfilter / chip-select / status-chips 组件模板
│   ├── app.js              # 移动端状态机、IndexedDB 持久化、联网更新、AndroidBridge
│   ├── vendor/             # vue.min.js、xlsx.full.min.js
│   └── assets/             # logo.jpg、rules/（命名规则 7 张图，APK 离线可用）
│
├── android/                # Android APK 壳工程（WebView + WebViewAssetLoader）
│   ├── app/                # MainActivity、build.gradle、assets/（由 sync-android-assets.js 生成）
│   └── gradle.* / settings.gradle / local.properties
│
├── .github/workflows/release.yml # CI：push tag v* → 版本校验 → 打包 → 资产 → Draft Release
├── release-notes/          # 可选：按 tag 存放 notes（<tag>.md，注入 latest.yml 与 release body）
├── build/                  # 打包配置：icon.ico、installer.nsh（NSIS 安装器脚本）
├── datasheets_panjit/      # 盘石规格书参考 PDF（不打包）
└── dist/                   # 打包输出（不打包进 asar）
```

## 安装与运行

### 最终用户安装
双击安装包 `dist/BOM.Setup.<版本号>.exe`（NSIS 安装器，可选安装目录，自动创建桌面/开始菜单快捷方式）。已安装旧版本时，新版本可通过应用内更新机制或重新运行安装包升级。

### 依赖安装（开发）
```bash
npm install
```

### 开发模式运行
```bash
npm start          # electron .：正常启动桌面应用
npm run dev        # electron . --dev：带开发参数的调试启动
```

> 开发/未打包模式下「检查更新」提示不支持，6h 轮询与 notes 弹窗需安装版生效。

### 打包为 exe
```bash
npm run build:win  # electron-builder --win --publish never，不代跑发布
npm run build      # 通用打包
```

产物位于 `dist/`：
- `BOM.Setup.<版本号>.exe` — NSIS 安装包（交付物）
- `BOM.Setup.<版本号>.exe.blockmap` — 增量更新差分包
- `latest.yml` — electron-updater 版本元数据（含 releaseNotes）
- `win-unpacked/` — 免安装目录版

### 移动端预览与 APK 打包

移动端不能 `file://` 直开（`fetch` 加载核心文件与产品库受限），须经 HTTP 服务：

```bash
python -m http.server 8643
# 浏览器访问 http://127.0.0.1:8643/mobile/index.html
```

打 APK（改动 `mobile/` 或根目录三核心后必须重跑同步脚本；完整 Gradle 环境变量命令与踩坑见 PLAN.md §2.1 附）：

```bash
node scripts/sync-android-assets.js   # 幂等同步 30 个文件到 android/app/src/main/assets/
# 在 android/ 下执行 gradle clean assembleDebug（命令见 PLAN.md §2.1 附）
# 产物：android/app/build/outputs/apk/debug/app-debug.apk
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

装机后只确认 App 打开无崩溃（进程存活、前台、logcat 无 crash），随后列出本次待自测内容清单；不截图、不代为操作手机功能，功能点验由测试者手工完成，功能正确性由回归测试与 E2E 承担。

### 运行回归测试
```bash
node _test_dayi.js            # 大毅电阻 207 PASS
node _test_multi_filter.js    # 共享筛选 49 PASS
node _test_version_cmp.js     # 版本与 notes 57 PASS
node _test_tpl_compile.js     # Vue 模板编译
# 移动端 10 套 E2E（需本机 Playwright/Edge）：
node _verify_mobile_filter_e2e.js
```

## 使用方法

### 1. wr - BOM匹配
1. 在品牌选择器中选择"wr"
2. 选择"BOM匹配"模式
3. 选择BOM表Excel文件（支持多sheet）
4. 设置规格描述列名（如"物料描述"、"物料规格")
5. 选择匹配系列（A系列、T系列、B系列、V系列）
6. 设置容量容差范围（默认0%）
7. 点击"开始匹配"
8. 查看右侧匹配结果（含规格书列）
9. 可使用搜索功能筛选结果
10. 点击"导出Excel"保存结果（不含规格书列）

### 2. wr - 型号筛选
1. 切换到"型号筛选"模式
2. 设置筛选条件（至少选择一个条件）
3. **他牌型号解析**：
   - 输入其他厂家MLCC型号，点击"解析"自动填充筛选项
   - 支持：wr、gj、fh、hj、ct（村田）、ddh（TDK）、三星、信昌、华新科、太阳诱电、AVX、京瓷、禾伸堂、三环、KEMET（见文末格式清单）
   - 解析字段：尺寸、温度特性、容量、偏差、电压
   - 解析结果用于匹配**微容产品库**，他牌型号本身不作为独立品牌
   - gj型号不含标准电压信息，电压字段留空需手动选择
4. 或直接点击"查询"按型号关键字搜索
5. 查看筛选结果（最多显示2000条，含规格书列）
6. 可搜索和导出结果

### 3. dayi - 电阻型号换算
1. 在品牌选择器中选择"dayi"
2. 在文本框输入他牌电阻型号（每行一个）
3. 系统自动解析并换算为大毅对应系列型号
4. 查看结果表（含大毅型号/系列/尺寸/容差/阻值），可列筛选
5. 点击"导出Excel"保存结果

### 4. qm - 型号筛选
1. 在品牌选择器中选择"qm"
2. 在文本框输入产品型号（每行一个）
3. 点击"解析"按钮，系统自动识别型号格式
4. 在解析结果中勾选需要查询的型号
5. 点击"查询"按钮
6. 查看筛选结果（含规格书列）
7. 点击"导出Excel"保存结果

### 5. 应用内产品库管理
1. 点击头部「产品库」按钮
2. 「导入新库（JSON）」选择新库文件：校验通过后立即生效并持久化（重启仍有效），校验不过拒收不动现库
3. 「恢复默认库」一键回滚到内置库

### 6. 检查更新
- 头部「检查更新」按钮：手动检查最新版本，结果在界面内提示（开发/未打包模式下提示不支持）
- 自动更新：启动首查 + 每 6 小时轮询，新版本后台下载完成后弹窗询问，点「稍后」则退出应用时静默安装

### 7. 爬取产品数据（首次使用）
```bash
# 爬取wr数据
cd scripts
node fetch_full.js
node json_to_xlsx.js

# 解析qm数据
node parse_qiangmao.js
```

输出的文件移动到 `data/` 目录即可。

### 8. 更新产品数据

当微容官网数据更新时,可以使用自动备份并重新爬取脚本:

> ⚠ 官网 2026-12-18 改版后 `fetch_full.js` 已重写：改抓新版页面内联 `var PRODUCTS` 数据
> （全量约 5s，旧接口分页 2m11s 已下线）；规格书链接改为详情页路径，打开时换取当日签名 PDF。
> 管线命令与 `backup_and_fetch.bat` 用法不变。

**方法一: 一键更新（推荐）**

直接运行脚本,自动备份旧数据并爬取新数据:
```bash
# Windows系统: 双击运行
scripts\backup_and_fetch.bat

# 或在项目根目录执行
.\scripts\backup_and_fetch.bat
```

**方法二: 手动更新**

分步执行备份、爬取、移动操作:
```bash
# 1. 备份旧数据（可选）
# 手动将 data/ 目录下的 JSON 和 Excel 文件移到备份文件夹

# 2. 爬取新数据
cd scripts
node fetch_full.js
node json_to_xlsx.js

# 3. 移动文件到 data 目录
# 将 scripts/ 目录下生成的文件移到 data/ 目录
```

**备份说明:**
- 自动备份脚本会创建以日期命名的备份文件夹（如 `data/archive_20260806/`）
- 旧数据会自动移动到备份文件夹,方便以后查看
- 备份文件夹保留所有历史版本,如需清理可手动删除

## 使用示例

### 示例 1：BOM 批量匹配（桌面 / 移动端）

在「物料描述」列填入规格文本，选择列名与匹配系列后点「开始匹配」：

| 输入物料描述 | 解析结果 | 匹配行为 |
|---|---|---|
| `CCAP,100nF,±10%,50V,X7R,SMD0402` | 0402 / X7R / 100nF / ±10% / 50V | 精确匹配优先 → 忽略偏差 → 容差匹配 |
| `100nF 10% 50V X7R 0402` | 同上 | 同上（支持自由分隔格式） |
| `CAP 0402 X7R 100nF 50V` | 同上 | 真机实测容差匹配命中 `V104K0402X7R500NBT` 等候选 |

结果表按 A/T/B/V 系列分列显示候选料号 + 规格书链接；导出 Excel 保留原 BOM 全部 sheet 与匹配列，**不含规格书列**。

### 示例 2：他牌型号解析 → 微容替代料

在 wr「型号筛选」单型号框粘贴型号，点「解析」自动回填筛选项，再点「查询」：

| 输入型号 | 解析出的规格 | 备注 |
|---|---|---|
| `CC0402KRX7R0BB103` | 0402 / X7R / 10nF / ±10% | 国巨型号不含标准电压，电压需手选 |
| `MT15B102K500CT` | 0402 / X7R / 1nF / ±10% / 50V | MT 前缀属华新科（非信昌） |
| `TCC0201X6S224K6R3ZTM` | 0201 / X6S / 220nF / ±10% / 6.3V | 三环电压 R 表示小数点（6R3=6.3V） |
| `GRM32EC72A106KE05L` | 1210 / X7S / 10µF / ±10% / 100V | 村田 GRM 通用型 |

解析失败的型号如实返回「未解析」，不臆测拼接；已知缺口见「已知解析缺口」。

### 示例 3：大毅电阻换算与反解

在 dayi 页粘贴他牌型号（每行一个），或输入大毅自家型号反解：

| 输入型号 | 输出大毅型号 | 说明 |
|---|---|---|
| `AC0402JR-071K8L` | `RMF04JT182` | 国巨 0402 / ±5% / 1.8KΩ（E-24 3 位编码） |
| `AC0402FR-0722RL` | `RMF04FT22R0` | 国巨 0402 / ±1% / 22Ω（<100Ω 用 R 补 4 字符） |
| `APSRP25M4F0M30` | `EBR25FER30M` | PROSEMI 2512 / ±1% / 0.3mΩ（EBR 的 R 表示 mΩ） |
| `EBR59FER50M` | `EBR59FER50M` | 大毅反解回环：5930 / ±1% / 0.5mΩ |

### 示例 4：导入自定义微容产品库（JSON）

头部「产品库」→「导入新库（JSON）」，文件格式须满足 `main.js` 的 `validateProductJson` 校验：

```json
{
  "total": 1,
  "list": [
    { "productName": "V104K0402X7R500NBT", "size": "0402/1005M", "tempCharacteristics": "X7R(-55℃~125℃)", "capacity": "100nF", "capacityDeviation": "±10%", "voltage": "50" }
  ]
}
```

校验项：`total` 与 `list.length` 一致、每条含非空 `productName`、无重复料号。不合格拒收且不动现库；「恢复默认库」回滚到内置 22,471 条。导入结果持久化在用户数据目录，重启生效。

### 示例 5：命令行维护与验证

```bash
# 拉取官网最新微容全量库（备份→爬取→转 Excel→覆盖 data/）
scripts\backup_and_fetch.bat

# 生成移动端联网更新资产（product-meta.json + 双库副本）
node scripts/gen-product-meta.js

# 同步移动端资源到 Android 壳工程
node scripts/sync-android-assets.js

# 验证解析/筛选回归
node _test_dayi.js && node _test_multi_filter.js
```

### 示例 6：移动端复制详细信息（与电脑端同格式）

在移动端「型号筛选」页查出结果后：

1. 勾选目标行（或点「全选」/「反选」），选择条显示「已选 N」。
2. 点「复制详细信息（型号/规格）」→ 直接按上次预设复制勾选行，例如：
   `T225K0402X5R100NCT/0402/X5R/2.2uF/±10%/10V`
3. 点「格式 ▾」→ 可选「规格」「规格==》型号」「ERP反查」「ERP全字段」「原描述」「型号/输入型号」与「自定义复制格式…」，选后立即复制并记住该预设。
4. 点「复制产品型号」→ 仅复制勾选行产品型号（多行 `\n` 分隔，暂无匹配行输出「暂无匹配」，与电脑端「复制产品型号」一致）。
5. 自定义格式：在「自定义复制格式…」弹窗点选预设 / 增删调序字段胶囊 / 设分隔符 / 选「换行」或「Tab（贴 Excel）」/ 开关容值大写与 SMD 前缀 / 看实时预览 / 「存为预设」或「复制」。

限制：仅型号筛选页支持；全选/反选只覆盖列筛选后可见前 200 条；两端使用同名 localStorage 键 `bommatch_copy_cfg`，但运行环境独立、不跨设备同步；两端均为纯文本复制（不提供富文本 HTML）。

## 系列说明（wrMLCC）

| 系列 | 应用场景 | 说明 |
|------|---------|------|
| **A系列** | 车载动力总成/安全设备 | 汽车动力、安全相关 |
| **T系列** | 车载信息娱乐/舒适设备 | 汽车娱乐、舒适系统 |
| **B系列** | 工业设备 | 工业自动化、工业控制 |
| **V系列** | 通用设备 | 通用电子设备 |

## 匹配逻辑说明（wr）

### 优先级
1. **精确匹配** - 容量、电压、温度特性、尺寸、偏差完全一致
2. **忽略偏差** - 容量、电压、温度特性、尺寸一致，偏差不同
3. **容差匹配** - 容量在误差范围内，其他规格一致
4. **未匹配** - 无法找到匹配产品
5. **未解析** - 无法解析物料描述

### 物料描述格式
支持多种格式，如：
- `CCAP,100nF,±10%,50V,X7R,SMD0402`
- `100nF 10% 50V X7R 0402`
- `100nF±10% 50V X7R 0402`

### 温度特性归一化
自动处理别名：
- COG/NPO/NP0 → C0G
- X7R/X5R/X6S等保持原样

## 技术栈

- **Electron** - 桌面应用框架
- **Vue.js 2** - 前端框架
- **Element UI** - UI组件库
- **xlsx** - Excel读写库

## 注意事项

1. 确保 `data/viiyong_products_full.json` 和 `data/qiangmao_products.json` 文件存在
2. BOM表必须包含规格描述列（可自定义列名）
3. wr型号筛选至少需要设置一个筛选条件
4. qm筛选需要先输入型号并解析，再勾选查询
5. 规格书链接域名 `https://www.viiyong.com`：官网 2026-12-18 改版后，库内存的是详情页相对路径（`/product/<PR-ID>`），打开/下载时实时换取**当日签名 PDF**（几小时过期，属正常现象）；「复制规格书」导出的是详情页稳定链接
6. 打包前需要在 `build/` 目录放置 `icon.ico` 图标文件
7. 强茂联网更新当前暂停（`QM_LIB_UPDATE_PAUSED = true`），产品库联网更新仅微容生效；强茂在线更新历史实现仅会话内生效、重启回内置库，恢复开关前须知悉此不对称
8. 两条链路说明：真实 GitHub Release 镜像的失败路径未实测（E2E 用本地镜像重定向验证）；移动端规格书下载 APK 走 Java 原生解析详情页→签名 PDF（已实测官网真实详情页 `PR-15197` 返回 `%PDF-1.7` 463,974 字节），浏览器路径受官网 CORS 限制，建议在 APK 内下载
9. 已知库覆盖缺口（桌面移动同源）：V561K0084X5R6R3N1P（008004 超微型）sizeInch 不识别；村田 GRM 16V X7R 100nF 库内 0603 X7R 104 仅 100V 档
10. 安全边界：桌面与 Android 外链、规格书下载仅限 `*.viiyong.com`；移动端产品库更新须在 HTTPS 安全上下文下运行并强制校验 SHA-256，否则拒收（不静默降级）；审查报告 P2×5 + P3-15 已落地，余 P3-13/14/16/17 与验证覆盖边界见 PROJECT.md「已知问题」与 PLAN.md §4.4

## 发布流程（CI 自动打包 + GitHub Releases 热更新）

**主流程（CI 自动化，`.github/workflows/release.yml`）**：

1. 修改 `package.json` 中的 `version`（`package-lock.json` 两处同步，见下方版本号修改位置清单）
2. 准备发布说明 `release-notes/<tag>.md`（可选：随 Release 展示 + 注入包内更新弹窗）
3. 提交并打 tag `v<版本号>`（如 `v1.4.8`）push 到 GitHub
4. CI 自动：tag 与 package.json 版本逐字校验 → `npm ci` → `electron-builder` 打包 → 生成产品数据资产（product-meta.json + 双库副本，移动端联网更新数据源）→ 创建 **Draft Release** 并上传 exe / blockmap / latest.yml / 产品数据资产
5. 在 GitHub 网页验看 Draft Release，手动点 **Publish** 发布（人工闸门；electron-updater 拉不到 Draft，Publish 后客户端才自动检测更新）

> tag 含 `-`（如 alpha）自动标 prerelease：alpha 安装版可见可更新，正式版不受影响。CI 仅用自带 `GITHUB_TOKEN`，无需配置 secret。

**手动备用流程**（CI 不可用时）：

1. 运行 `npm.cmd run build:win` 打包（产物自动命名为 `BOM.Setup.<版本号>.exe`，`latest.yml` 文件名自动对齐）
2. 打开 https://github.com/yanguin/bommatch/releases/new
3. Tag 填 `v<版本号>`，点 **Create new tag on publish**
4. 上传 `dist/` 下的三个文件：`latest.yml`、`BOM.Setup.<版本号>.exe`、`BOM.Setup.<版本号>.exe.blockmap`
5. 点 **Publish release**，客户端重启后自动检测并下载更新（下载完成弹窗"立即重启"安装）

> 注意：上传的资产文件名必须与 `latest.yml` 中的 `path` 一致（构建产物已统一为 `BOM.Setup` 命名，直接拖 `dist/` 原文件即可，不要改名）。

**版本号修改位置清单**（2026-10-23 核查定谳）：

| 位置 | 是否要改 | 说明 |
|---|---|---|
| `package.json` → `version` | ✅ 必改 | **唯一源头**：界面标题 `v x.x.x`、打包产物命名、`latest.yml`、自动更新全部跟随它 |
| `package-lock.json` → 根包两处 `version` | ✅ 同步改 | 与 `package.json` 保持一致；跑一次 `npm.cmd install` 也会自动同步 |
| `version.txt`（JSON） | ❌ 不改 | 这是**授权检查配置版本**（本地与 Gitee 远端比对用），与应用版本无关，两边须一致；擅改会与 Gitee 远端失配 |
| `dist/` 下产物 | ❌ 不改 | 历史构建产物，重新打包后自动生成新版本号命名 |
| `build/*.nsh` | ❌ 不改 | 仅注释提及版本号，无硬编码 |
| `README.md` 更新日志 | ✅ 顺手补 | 在「更新日志」章节追加一行本次版本说明 |

## 更新日志

- **未发布** - 2026-12-23：全项目代码审查 P0×2 + P1×5 安全加固落地（业务接口零变化）——桌面去 unpkg.com 改本地依赖 + CSP + 渲染进程降权（`preload.js` / `core-loader.js` / 23 通道白名单 IPC）；Android JS 桥补来源/URL 白名单、文件名消毒、按扩展名 MIME、大小上限与逐跳重定向校验；外链与下载路径双端限域、损坏导入库回落与原子写入、授权检查仅 https + ≤5 跳 + ≤1MB、移动端逐段版本比较与移除第三方代理并强制 SHA-256。`_test_p0_security.js` 38/38、`_test_p1_security.js` 40/40、10 套 E2E 243 项全绿、`gradle assembleDebug` 成功；D12 闸门条款修订 + `_verify_gate_order.js` 11/11。四文档（PROJECT/PLAN/STATUS/README）同步基线；APK 待重编以纳入 P1 修复
- **未发布** - 2026-12-23：7 个子页左上角返回箭头由文本 `‹` 改为 20×20 SVG（`‹` 为基线排版的引号字形，墨迹在 Noto Sans SC 下比按钮中心偏下 3px，调行高无效；SVG 不参与基线排版，34×34 按钮内上下左右各留白 7px）。`_verify_mobile_back_e2e.js` 35→38、10 套 E2E 243 项全绿，APK 同步重打并覆盖安装（dfd3ecaf），启动无崩溃
- **未发布** - 2026-12-23：BOM 匹配「开始匹配」按钮移至页面底部固定操作条（`.ffbar` + 64px 占位 + 全宽 `.go`，与型号筛选多型号页同款；匹配完成后由结果区「重新输入 / ↓ 导出 Excel」操作条接管底部）。`_verify_mobile_bomfile_e2e.js` 24→28、10 套 E2E 240 项全绿，APK 同步重打并覆盖安装（dfd3ecaf），启动无崩溃；按装机边界不截图、不代操作手机功能
- **未发布** - 2026-12-23：移动端 BOM 匹配移除「粘贴文本」入口，仅保留「选择 Excel / CSV 文件」一种方式（原因：粘贴文本与型号筛选多型号页功能重复）；清理 `bomInputMode`/`bomText`、双模式分支及无 `byLetter` 回退等失效代码，桌面零改动。`_verify_mobile_bomfile_e2e.js` 22→24（新增无粘贴入口/布局断言）、`_verify_mobile_unifilter_e2e.js` BOM 段改走文件上传，10 套 E2E 234→236 项全绿，APK assets 同步重打
- **未发布** - 2026-12-23：安卓返回键处理——原因：SPA 切页不改 WebView 历史，`onBackPressed()` 在 `canGoBack()==false` 时直接退出，匹配子页按返回键误退应用；改动：BOM 匹配、型号筛选、强茂、大毅、产品库与产品库管理等匹配子页按返回键回首页，首页、命名规则页与图片预览保持原行为，Java 侧零改动。新增 `_verify_mobile_back_e2e.js` 35/35，移动端 10 套 E2E 199→234 项全绿，APK assets 同步重打
- **未发布** - 2026-12-23：移动端复制格式补齐与电脑端完全对齐——新增「复制产品型号」与「自定义复制格式…」弹窗（字段胶囊增删调序、分隔符、多行**换行/Tab 分隔**、容值大写/SMD 前缀、实时预览、存为预设/删除/恢复内置预设），全部委托 `copy-format-core.js`；两端均纯文本 `text/plain` 不提供富文本 HTML；`_test_copy_fmt.js` 21→23、`_verify_mobile_copy_e2e.js` 15→32、9 套 E2E 183→199 项全绿，桌面零改动；APK assets 已同步重打，手机随后连上已装机（dfd3ecaf，15:55:51）
- **未发布** - 2026-12-23：修复 APK「↓ 规格书」SAF 选完位置后卡「下载中」——根因 Java `evaluateJavascript` 调 `window.__bommatchSpecSaveCb`，JS 此前只挂实例属性 `_specSaveCb` 导致回调丢失；改为挂 `window` 全局回调并加 180 秒超时兜底，新增实时百分比/进度条提示栏（Java 流式回报解析/下载/写入进度，完成后提示成功或失败）。`_verify_mobile_filter_e2e.js` 21→28 项、9 套 E2E 183 项全绿；APK 重装真机实测保存 463,368 字节 `%PDF-1.7` 到所选文件夹
- **未发布** - 2026-12-23：移动端型号筛选卡片「规格书」按钮改名「详情」（点击仍打开 `/product/<PR-ID>` 详情页）；「↓ 规格书」下载改为**真实文件下载**：APK 经 `AndroidBridge.pickSpecSave` 弹 SAF 保存位置选择器（单份另存为 / 多份选文件夹），Java 原生解析详情页当日签名 PDF 并落盘，去掉 `window.open` 回退；浏览器路径解析签名 PDF 后走 `a[download]`。`_verify_mobile_filter_e2e.js` 18→21 项（新增「详情」文案、无 `window.open`、PDF 下载事件断言），9 套 E2E 176 项全绿；APK 重打 12M 并 adb 重装真机核验通过
- **未发布** - 2026-12-23：命名规则图片全屏预览交互调整为**点击预览任意位置关闭**（含图片本体/标题/空白区，保留右上角「✕」；单击 260ms 延时判定，双击缩放、拖动、捏合不误关）；`_verify_mobile_naming_zoom_e2e.js` 扩至 21/21，移动端 9 套 E2E 173 项全绿；APK 重打并 adb 重装，真机点验图片点击关闭与「✕」关闭均通过
- **未发布** - 2026-12-23：移动端「命名规则」页图片支持点击放大预览（全屏、双指缩放 50%~600%、单指拖动、双击/按钮/滚轮缩放、重置、点空白/返回键关闭）；原因：viewport `user-scalable=no` 禁全局缩放且 WebView 未开内置缩放，原 `.nimg` 仅 `width:100%` 静态展示。桌面端弹窗不受影响；新增 `_verify_mobile_naming_zoom_e2e.js` 16/16，移动端 9 套 E2E 168 项全绿；APK 已同步重打（12M）并 adb 重装，真机点验放大/拖动/返回键关闭通过
- **未发布** - 2026-12-23：移动端列筛选「特点」改为**完整特点组合串**分类（原拆分为单特点分词），选项与数据 `features` 字段逐字一致（6 组组合，如 `AEC-Q200、RoHS、REACH`、`AEC-Q200、弯曲裂纹、软端子、RoHS、REACH`），勾选按整串精确等值匹配；型号筛选页与产品库页同步；`_test_multi_filter.js` 47/47、移动端 8 套 E2E 152 项全绿；APK 重新打包并 adb 重装，真机核验 6 组选项与 160/22471 过滤结果
- **未发布** - 2026-12-23：移动端型号筛选结果新增「复制详细信息」（与电脑端模板化复制同源）——抽出 `copy-format-core.js` 共享核心，桌面 renderer.js 与移动端 app.js 同源委托；选择条加主按钮（按上次预设直接复制）+「格式 ▾」预设菜单（7 个内置预设），复制勾选行、字段/分隔符/空段省略/推导符/规格书链接/多行分隔与电脑端逐字一致，lastId 沿用 `bommatch_copy_cfg`；`sync-android-assets.js` 同步清单扩至四核心；`_test_copy_fmt.js` 21/21 + 新增 `_verify_mobile_copy_e2e.js` 15/15 + 移动端 8 套 E2E 149 项全绿
- **未发布** - 2026-12-23：桌面重新打包（1.4.7-alpha.3）+ asar 瘦身（94M→66M，排除归档/移动端/Android/测试脚本，泄漏 0）+ README 补齐新开发者导览（项目简介与双端共享架构、回归测试基线、目录结构、使用示例、运行与 APK 打包步骤；同步强茂在线更新暂停、大毅外推提醒与未实测链路）；回归 dayi 207/207 + multi 43/43 全绿
- **未发布** - 2026-12-23：移动端列筛选「选择筛选项」由输入过滤改为**下拉点选**（colfilter 组件一处改五页生效，菜单全量列出筛选项点选即切）；型号筛选与产品库（微容）新增「**特点**」筛选项（初版 features 顿号分词数组任一命中，同日改为完整特点组合串，见上条；强茂库无此字段不挂）；同步抽取 `<chip-select>` / `<status-chips>` 共享组件（7 处 chips 模板与 BOM / 大毅状态 chips 收敛单源）；E2E 基线扩至 7 套 134 项全绿；APK 打包装机真机核验通过（下拉交互 + 特点值清单实测截图）
- **未发布** - 2026-12-22：移动端统一列筛选 `<colfilter>` 五页接入（型号筛选 / BOM / 大毅 / 强茂 / 产品库），过滤纯函数走 filter-core.js 与桌面同源；各页原搜索框并入组件「搜索结果」；P1/P2/P3 问题修复（手动同步防丢列、数组派生列逐元素计数等）

- **未发布** - 2026-12-22：打包配置瘦身——asar 排除历史归档（data/archive_*）、android/、mobile/、datasheets_panjit/、根目录杂散 csv/md/测试脚本，安装包体量显著下降；README 补齐目录结构/安装步骤/使用方法/常见问题 FAQ/CI 发布流程
- **未发布** - 2026-12-18：更新机制对齐 huiyi——启动首查 + 每 6 小时轮询 + 头部「检查更新」手动入口（结果界面内提示，移除诊断弹窗临时代码）；新版本每版本只弹窗提醒一次，点「稍后」退出时静默安装；license-checker 版本比较升级为 semver 结构化解析（v 前缀/`-alpha` 预发布段/缺段补 0），`_test_version_cmp.js` 47/47
- **未发布** - 2026-12-18：文档同步——「已知解析缺口」按 2026-12-18 实测重写（215 条旧口径 → **32 条**：TDK 26/华新科 3/KEMET 3，附失败样本与原因）；品牌与功能特性补 dayi 电阻换算、单实例锁、产品库管理；他牌解析清单与格式表补全（三环/KEMET/TDK 通用/AVX 新旧/太诱通用车规/三星/华新科/信昌等，示例全部取自实锚点）；使用方法补大毅操作节；注意事项更新规格书签名链接机制
- **未发布** - 2026-12-18：新增他牌车规型号解析——京瓷 AVX 车规 K 系（KAM/KAF/KAS/KAE/KGM，村田风格介质/电压码表）与太诱车规 M 系（UMJ，家族首字母=电压，→微容 T 系）；DigiKey/官方 PDF 14 条锚点验证，`_test_avx_ty_auto.js` 25/25
- **未发布** - 2026-12-18：微容官网改版适配——爬虫改抽页面内联 PRODUCTS（5s vs 旧接口 2m11s），规格书改「详情页→当日签名 PDF」直开链路；产品库 22477→22471 条（纯下架 6 条 0603/500V/X8R），旧库归档 `data/archive_20261218/`
- **未发布** - 2026-12-10：三环 TCC 电压码支持 R 小数写法（6R3=6.3V），实样本 TCC0201X6S224K6R3ZTM 等不再解析失败
- **未发布** - 2026-12-02：微容单/多型号输入自动归一——输入型号中的字母 O 一律转数字 0 再查（真库实证型号与规格字段 0 处字母 O，纯增益零误伤），NP0/NPO 归到 C0G（微容库一律写 C0G），覆盖精准「仅本型号」/模糊/规格兜底三条路径
- **未发布** - 2026-11-23：单型号筛选页新增「复制解析结果」：解析成功后在厂商提示下显示规格摘要行（尺寸/介质/容值/偏差/电压，空段自动省略），行尾图标一键复制，所见即所复制
- **未发布** - 2026-11-17：村田 GCJ 系列按车规软端子解析（softTermination）；单型号解析回填自动同步「软端子」开关（双向同步，防上次解析 GCJ 后开关残留误筛标准端子料）
- **未发布** - 2026-11-12：命名规则弹窗升级 sheet 页签「微容 | 村田」：村田页展示官方命名图四张（`data/murata_01~04.png`）；matcher-core 新增 `MURATA_SERIES` 全量系列码表（32 系列，仅档案不接解析路由）；附各他牌 Part Numbering 官方底稿链接表
- **v1.4.7-alpha.3** - 修复表头筛选图标不可见 bug（`el-icon-filter` 在 Element UI 2.15.14 中不存在，改为 `el-icon-s-operation`）；四张结果表全量接入表头列筛选：微容筛选表补「产品特点/命中产品数」、BOM 匹配表新增「物料描述/匹配状态/匹配数量/各系列列」、强茂表 12 列、大毅表 8 列
- **v1.4.7** - 「未匹配」显示文案全局改为「暂无匹配」；多型号筛选「产品型号」列头筛选支持筛出暂无匹配占位行
- **v1.4.7-alpha.2** - 应用内「产品库管理」：导入新库免重装，导入校验 + 一键恢复默认库
- **v1.4.7-alpha.1** - 多型号匹配「仅本型号」与「匹配系列」互斥联动
- **v1.4.4** - 页面标题新增版本号显示（跟随 package.json 自动更新）；热更新发布源切换至 GitHub Releases，产物统一命名 `BOM.Setup`
- **v1.2.3** - 新增命名规则悬浮窗：右下角圆形按钮，点击查看命名规则图片，支持Ctrl+滚轮缩放（50%~300%）和标题栏拖动
- **v1.2.2** - 优化数据更新流程：添加自动备份脚本,修复硬编码产品数量问题
- **v1.2.1** - 版本号升级
- **v1.2.0** - 应用 Notion 设计系统，优化界面视觉风格：移除 emoji 和多余图标，替换高饱和度配色为低饱和度方案，调整组件样式与布局，提升整体简洁性与高级感
- **v1.1.2** - 添加安装包版本校验功能，安装时自动比对Gitee最新版本


## 他牌型号解析格式（输入源，非品牌）

> 以下各厂型号只作**输入源**：解析出规格后统一去微容产品库找替代料，不构成独立品牌。
> 完整码表以 `matcher-core.js` 各 `parse*` 函数注释为准，此处仅列主干。

### wr
- 格式：`系列(1) + 容量码(3) + 偏差(1) + 尺寸(4) + 温度特性(3) + 电压码(3)`
- 示例：`T106K1206X7T100N2P` → T系列, 10µF, ±10%, 1206, X7T, 100V
- 特点：A/T/B/V 开头表示应用场景系列
- 偏差码：B=±0.1pF, C=±0.25pF, D=±0.5pF, F=±1%, G=±2%, J=±5%, K=±10%, M=±20%, P=±100%, Z=+80%/-20%

### gj
- 格式：`CC + 尺寸(4) + 偏差(1) + 内部码(1) + 温度特性(3)+电压码(1) + 版本(2) + 容量码(3)`
- 示例：`CC0402KRX7R0BB103` → 0402, X7R, 10nF, ±10%
- 注意：温度特性段为4位整体（如X7R0），型号不含标准电压值

### fh
- 格式：`尺寸(4) + 介质码(1-2) + 容量码(3) + 偏差(1) + 电压码(3)`
- 示例：`0603B101K500NT` → 0603, X7R(B), 100pF, ±10%, 50V
- 介质码：B=X7R, CG=C0G, X=X5R

### hj
- **FCC格式**：`FCC + 尺寸(4) + 介质(1) + 容量码(3) + 偏差(1) + 电压码(3)`
  - 示例：`FCC1206X226K250HT` → 1206, X5R(X), 22µF, ±10%, 25V
- **HGC格式**：`HGC + 尺寸(4) + 介质码(2) + 容量码(3) + 偏差(1) + 电压码(3)`
  - 示例：`HGC0805R5476M100NSLJ` → 0805, X5R(R5), 47µF, ±20%, 10V

### ct
- **GRM 通用型**：`GRM + 尺寸(2) + 厚度(1) + 介质(2) + 电压(2) + 容量码(3) + 偏差(1) + 规格(3) + 包装(1)`
  - 示例：`GRM32EC72A106KE05L` → 1210, X7S(C7), 100V(2A), 10µF, ±10%
  - 示例：`GRM31A5C2J561JW01D` → 1206, C0G(5C), 630V(2J), 560pF, ±5%
- **GCM 车规级**（对应微容 A 系列）：格式同 GRM
  - 示例：`GCM155C1H221JA16D` → 0402, C0G(5C), 50V(1H), 220pF, ±5%
- **GRT 车载信息娱乐/舒适**（对应微容 T 系列）：格式同 GRM
  - 示例：`GRT155R71H104KE02D` → 0402, X7R(R7), 50V(1H), 100nF, ±10%
- **GCJ 高频低阻抗型**：格式同 GRM
  - 示例：`GCJ188C70J475KE02D` → 0603, X7S(C7), 6.3V(0J), 4.7µF, ±10%
- **GJM 高频高 Q 型**（RF 应用）：格式同 GRM
  - 示例：`GJM1555C1H200FB01D` → 0402, C0G(5C), 50V(1H), 20pF, ±1%
  - 示例：`GJM1555C1HR50WB01D` → 0402, C0G(5C), 50V(1H), 0.5pF, ±0.05pF
- 尺寸码：02=01005, 03=0201, 15=0402, 18=0603, 21=0805, 31=1206, 32=1210, 42=1808, 43=1812, 55=2220
- 偏差码（含 GJM 小容量精密码）：W=±0.05pF, B=±0.1pF, C=±0.25pF, D=±0.5pF, F=±1%, G=±2%, J=±5%, K=±10%, M=±20%

### ddh (CGA车规级)
- 格式：`CGA + 尺寸(1) + 厚度(1) + 寿命试压(1) + 温度特性(3) + 电压(2) + 容量码(3) + 偏差(1) + 包装码`
- 示例：`CGA3E3X7R1H474KT000N` → 0603, X7R, 50V(1H), 470nF, ±10%
- 尺寸码：1=0201, 2=0402, 3=0603, 4=0805, 5=1206, 6=1210, 7=1808, 8=1812, 9=2220
- 温度特性：C0G/NP0/X5R/X6S/X7R/X7S/X7T/X8R/X8L

### ddh 通用系列（C + 公制尺寸）
- 格式：`C + 公制尺寸(4) + 温度特性(3) + 电压(2) + 容量码(3) + 偏差(1) + 包装码`
- 示例：`C1005X7R1H102K050BA` → 0402, X7R, 50V(1H), 1nF, ±10%
- 公制尺寸码：1005=0402, 1608=0603, 2012=0805, 3216=1206, 3225=1210

### 三星 SAMSUNG
- `CL` 开头，11 段逐位编码（官方交互式 Part Numbering Guide 见下方底稿表）
- 示例：`CL05B104KB54PNC` → 0201, X7R(B), 100nF, ±10%

### 信昌 PDC
- 前缀：`FK/FM/FS/FR/FE/FV/FJ/FP/MG/MA`（MT 已剥离归华新科）
- 编码按系列各异，详见官方 datasheet

### 华新科 Walsin
- **MT 系列**：`MT + 尺寸码(2) + 介质(1) + 容量码(3) + 偏差(1) + 电压(3) + CT`
  - 示例：`MT15B102K500CT` → 0402, X7R(B), 1nF, ±10%, 50V
- **4位数字格式**：与风华同格式（两家编码一致无法区分，介质码取并集）

### 太阳诱电 Taiyo Yuden
- **车规系列**：`M + 用途码(A/C/B/S) + 类型码(AS/AR/JC/RL)`，示例 `MASR105…`
- **通用/车规 M 系**：`{电压码}M + K(通用)/J(车规软端子) + JIS尺寸(3) + [厚] + 介质(2) + 容量码(3) + 偏差(1) + 后缀`，**家族首字母=电压**（J=6.3V/L=10V/T=25V/U=50V/H=100V）
  - 示例：`JMK212BC6226MG-T` → 0805, X6S, 22µF, ±20%, 6.3V
  - 示例：`UMJ325KB7106KMHP` → 1210, X7R, 10µF, ±10%, 50V（车规软端子）

### 京瓷 AVX
- **车规 K 系**：`K + 系别(2字母) + JIS尺寸(2) + [厚] + 介质(2) + 电压(2) + 容量码(3) + 偏差(1) + 包装`
  - 系别：KAM/KAF/KAS/KAE/KGM（村田风格介质/电压码表：R7=X7R、1E=25V、1H=50V、2A=100V）
  - 示例：`KAM31GR71E225KU` → 1206, X7R, 2.2µF, ±10%, 25V
- **旧格式**：`尺寸(4英制) + 电压(1) + 介质(1) + 容量码(3) + 偏差(1) + 失效率(1) + 端头(1) + 包装(1) + 特殊码(1)`
  - 示例：`06035C104K4Z2A` → 0603, 50V, X7R, 100nF, ±10%

### 京瓷 Kyocera / 禾伸堂 HolyStone
- Kyocera：`CM/CT/CU/AR` 开头
- HolyStone：`C + 英制尺寸(4) + 介质(1) + …`，示例 `C0603…`

### 三环 CCTC
- 格式：`TCC + 尺寸(4) + 介质(2-3) + 容量码(3) + 偏差(1) + 电压(2-3) + 厚度(1) + 包装(1) + 特殊标识`
- 示例：`TCC0201X6S224K6R3ZTM` → 0201, X6S, 220nF, ±10%, 6.3V（电压支持 R 小数写法 6R3=6.3V）
- 示例：`TCC0603X5R226M100CT` → 0603, X5R, 22µF, ±20%, 10V

### KEMET
- 格式：`C + 英制尺寸(4) + 系列(1) + 容量码(3) + 容差(1) + 电压(1) + 介质(1) + A + 端头(1) + 包装`
- 示例：`C0402C330J5GACTU` → 0402, 33pF, ±5%, 50V, C0G

## 他牌命名规则官方底稿（2026-11-12 检索）

> 各厂「Part Numbering / How to Order」官方出处。国巨/三星/KEMET/AVX 均按系列分 PDF，无单张总图，下列入口含完整编码章节；三环/火炬以官网规格书为准。

| 品牌 | 官方底稿 | 说明 |
|------|---------|------|
| 国巨 Yageo | `yageogroup.com` 各系列 datasheet 内 **ORDERING INFORMATION**（如 [X7R 通用系列 V.27](https://yageogroup.com/component-documentation/download/datasheet/CC1206KKX7R7BB475?lang=en)） | 格式 `CC0402JRX7R9BB103`：尺寸/容差/包装/温度/电压/工艺/容量 |
| 三星 Samsung | [product.samsungsem.com](https://product.samsungsem.com/mlcc/basic-search.do) MLCC 页内置**交互式 Part Numbering Guide** | `CL10A106MP8NNNC` 11 段逐位码表，页面直接展开 |
| AVX (Kyocera AVX) | [官方跨参考指南 mlcxref.pdf](https://www.kyocera-avx.com/docs/techinfo/CrossReferenceGuides/mlcxref.pdf)（尾页含 AVX 编码全解）；2022-11 起新全球编码见 `search.kyocera-avx.com` | 旧格式 `08055C104KAT2A`：尺寸/电压/介质/容量/容差/失效率/端头/包装 |
| KEMET | `search.kemet.com/component-edge/download/datasheet/*.pdf` 各系列 datasheet 内 **Ordering Information**（已并入 YAGEO Group） | 格式 `C1210C154KCRACTU`：C+尺寸+系列+容量+容差+电压+介质+失效率+端头+包装 C-Spec |
| 村田 Murata | [官方 FAQ：how to read part numbers](https://www.murata.com/en-eu/support/faqs/capacitor/ceramiccapacitor/part/0001)（G\*\*/K\*\* 等系列逐个挂 Part Numbering PDF） | 系列码全量档案见 `matcher-core.js` `MURATA_SERIES`；命名图四张见 `data/murata_01~04.png`（命名规则弹窗「村田」页签） |
| 三环 CCTC | [cctc.cc 官网 MLCC 页](https://www.cctc.cc/productSecMlcc_en.html?t=tab1)（每条规格可点下官方规格书 PDF） | 格式 `TCC0603X5R226M100CT`：系列+尺寸+介质+容量+容差+电压+厚度+包装+特殊标识 |
| 风华 FH | [china-fenghua.com](https://www.china-fenghua.com) 官网产品页 datasheet 内「型号表示法 How To Order」 | 格式 `0805CG471J500NB`：尺寸+介质+容量+容差+电压+端头+系列+包装 |
| 火炬 Torch | [torch.cn](https://www.torch.cn) 产品页（片式多层瓷介电容器，官方规格书） | 格式 `C0603B104J500NT`：C+尺寸+介质字母+容量+容差+电压+NT 后缀。⚠ 电商第三方解读互有矛盾，以官网规格书定谳 |

## 已知解析缺口

以 `data/HSAE-常用MLCC型号-替代料匹配.xlsx`（965行）实测，以下型号**无法解析**，共 **32 条**（2026-12-18 复测）：

| 厂家 | 失败数 | 样例 | 原因 |
|------|--------|------|------|
| TDK | 26 | `C1608X7R1H104KT000N`、`C2012X5R0J226MT0J0N` | 厚度段为字母形态（`T000`/`T0J0`）或缺尾段（`…KT`），现正则只认 3 位纯数字厚度 |
| 华新科 Walsin | 3 | `RF03N5R0C250CT` | `RF` 高频系列前缀未支持（非 MT/4位数字形态） |
| KEMET | 3 | `C1206C102KGRACAUTO`、`T598D477M2R5ATE006` | `AUTO` 汽车级后缀、`T598` 钽电容系列（非 MLCC）未支持 |

**影响范围**：仅影响「型号筛选」中手动粘贴型号的场景。
**BOM 匹配不受影响** —— BOM 模式解析「物料描述」列（如 `CCAP,100nF,±10%,50V,X7R,SMD0402`），965 行全部解析成功。

> 历史口径备注：2026-09-03 首测时缺口为 215 条（太阳诱电 84 / 华新科 70 / TDK 26 / 三环 16 / 村田 8 / KEMET 7 / AVX 3 / 风华 1）。其后的多轮解析修复（太诱通用系列、华新科 MT/介质码、三环 TCC、村田 GCQ、TDK 通用、AVX/太诱车规等）已将其消化至当前 32 条。

## 常见问题（FAQ）

**Q1：启动后提示产品库缺失 / 匹配全是「未匹配」？**
确认 `data/viiyong_products_full.json`（22471 条）与 `data/qiangmao_products.json`（604 条）存在。安装版若曾导入过新库，可在「产品库」弹窗查看当前来源，或「恢复默认库」回滚。注意「未解析」（描述格式没认出来）与「暂无匹配」（解析成功但库内无对应料）是两种状态，见匹配逻辑说明。

**Q2：规格书打不开 / 链接失效？**
官网 2026-12-18 改版后规格书走**当日签名 URL**（几小时过期，属正常现象）。重新点一次即换取新签名直开 PDF；「复制规格书」导出的是详情页稳定链接。签名 URL 不支持 HEAD 请求（会 403），浏览器直接打开无碍。

**Q3：他牌型号解析失败？**
存在已知解析缺口 32/965（TDK 26 / 华新科 3 / KEMET 3，详见「已知解析缺口」章节），仅影响「型号筛选」手动粘贴型号场景；BOM 匹配走物料描述列不受影响。遵循「宁缺勿错」：解析不出如实返回「未解析」，绝不臆测拼接。

**Q4：BOM 匹配显示「未解析」？**
先检查规格描述列名是否设置正确（支持自定义，如「物料描述」「PLMTITLE」）。BOM 模式用严格解析，中文自由文本（无标准规格要素）解析不出是正确行为；描述格式示例见「物料描述格式」。

**Q5：「检查更新」提示不支持？**
开发/未打包模式（`npm start`）下手动检查不可用，打包安装版才生效。另外 `alpha` 预发布版本仅对已装 alpha 版用户可见，正式版用户不会被推预发布版。

**Q6：安装时 Windows SmartScreen / 杀软报警告？**
安装包未做代码签名，属常见误报，选「仍要运行」即可。如不放心可用 `win-unpacked` 目录版直接运行。

**Q7：强茂产品库数据如何更新？**
随主程序更新；应用内「产品库管理」也可导入新 JSON 库免重装。移动端联网更新当前仅微容生效（强茂在线更新已暂停，见「移动端」节）。

**Q8：手机端如何使用？**
`mobile/` 为 WebView 版（与桌面共享匹配核心），由 `android/` 壳工程打包为 APK；产品库支持应用内联网更新（GitHub Release 资产 + 四道校验）。预览需经 HTTP 服务（如 `python -m http.server 8643` 后访问 `http://127.0.0.1:8643/mobile/index.html`），`file://` 直开 fetch 受限。

## License

MIT