# PROJECT.md — 项目目标 / 不可变更约束 / 完成标准

> 本文件是「修改前必读」核心文档的第一份。任何改动前，先读本文件 + PLAN.md + STATUS.md。

## 一、项目目标
BOM 型号匹配桌面工具（Electron + Vue2 + Element UI，Node 侧 `matcher-core.js` 做解析匹配）。
把「别家型号 / 物料描述」翻译成规格，再换算成可替代的国产料号：
- **微容 viiyong MLCC**：输入他牌型号 / 物料描述 → 微容料号（`data/viiyong_products_full.json`，当前 22471 条）。
- **大毅 TA-I 电阻**：输入国巨/KOA/ROHM/VISHAY/PROSEMI → 大毅型号（`matcher-resistor.js`）。

数据维护流程：`scripts/fetch_full.js` 拉取官网 → 覆盖 `data/viiyong_products_full.json` → 技能 `build_data.js` 重建精简库。

## 二、不能改的功能（硬约束）
- BOM 批量匹配须支持多个 sheet，每个 sheet 独立处理；导出 Excel 须含原 BOM 全部 sheet（各为一个 tab）。
- 导出 Excel **不含**规格书列；UI 里的规格书链接域名必须为 `https://www.viiyong.com`。
- 容量码含 `R` 必须正确（如 `5R6`=5.6pF）；尺寸过滤用精确英制码（按 `/` 拆、只比第一段）。
- 微容匹配输出**绝不猜测/拼接料号**：所有输出料号必须真实存在于产品库（22471 条数据中），库里找不到就报「未匹配/无对应」。
- 大毅电阻无产品库，允许按命名标准外推，但输出必须附「包装码除 EBR/RMH=E 外默认 T；系列映射与包装码为规则外推，出货前人工核对」提醒。
- 温度特性 NP0 归一为 C0G；X8R 在筛选时留空（微容无该选项）。
- 窗口最小宽 550px；右面板最小 200px；左面板 320px。
- `R` 语义二义性：EBR 系列 `R100`=100mΩ；RMF/RLM/RLP 等 `22R0`=22Ω。两套绝不混用。
- **安全边界（2026-12-23 P0/P1 固化）**：桌面渲染进程禁 `nodeIntegration`、开 `contextIsolation` + `sandbox`，依赖全走本地 `node_modules/` + CSP，IPC 经 `preload.js` 白名单；桌面与 Android 外链/下载仅允许 http(s) + `*.viiyong.com`，保存名消毒并校验目标目录边界；移动端产品库联网更新仅官方 GitHub 直链、强制安全上下文与 64 位 SHA-256，不得引入第三方代理或静默跳过哈希闸。

## 三、完成标准（改动验收通用判据）
先定义「完成」再动手，循环直到判据通过：
1. **编译通过**：`electron-builder` 打包成功，或前端无编译错误（Vue2 + vue-tsc 可选）。
2. **解析/匹配回归通过**：改动 `matcher-core.js` / `matcher-resistor.js` 后跑回归测试（测试文件均在**项目根目录**）——
   - `node _test_dayi.js`（大毅电阻，基线 207 PASS / 0 FAIL，含回环自检）
   - `node _test_multi_filter.js`（多型号筛选，基线 47 PASS / 0 FAIL，含特点整串组合回归）
   - 版本比较相关改动另跑 `node _test_version_cmp.js`（基线 57 PASS）
   - 若在技能目录，`node _test_dayi.js` 同理。
   - 安全/权限相关改动另跑 `node _test_p0_security.js`（基线 38 PASS）、`node _test_p1_security.js`（基线 40 PASS）；闸门工具序跑 `node _verify_gate_order.js`（基线 11 PASS）。
3. **数据一致**：改了数据后数量/抽样正确（如 `22471`，无重复料号）。
4. **行为对齐意图**：业务逻辑变了但测试不会失败 → 该测试是错的，必须先修测试再谈通过。
5. **安全基线不回退**：桌面禁远程 CDN 与 `nodeIntegration`，桌面/移动外链与下载仅限 `*.viiyong.com`，移动端产品库更新强制安全上下文 + SHA-256；改相关文件须两端同步回归。

## 四、修改前必须遵守的规则（本会话永久生效）
- 对话和代码注释统一使用中文。
- 称呼用户为「皇上」，语气恭敬谦卑、用词谨慎得体（角色设定）。
- **先思考再下手**：动手前显式说明假设——输入是什么、想达成什么、关键边界是什么。别猜皇上的意思，模糊就问。
- **简单优先**：最少代码解决当下问题。不做投机式抽象、不为「未来灵活性」提前加东西。
- **外科手术式修改**：只改必须改的地方，不要顺手优化「旁边的代码」。
- **驱动执行**：先定义「完成」判据，再循环直到判据通过。
- **二选一，不要折中平均**：同一件事有两种模式时挑一种，不要混着用。
- **先读上下文**：动手前先读相关模块、调用方、共享工具。最大风险是已存在同一函数又在旁边复制一个。
- **验证意图，不只是行为**：业务逻辑变了但测试不会失败，该测试就是错的。
- 不自动执行 git commit/push，除非皇上明确要求；Electron 打包产物由皇上自行测试，不擅自执行打包发布流程。
- **APK 装机边界（2026-12-23 皇上钦定）**：每次装手机只做到「同步 assets → 构建 → `adb install -r` → 启动确认无崩溃」（进程存活、前台、logcat 无 AndroidRuntime crash），随后列出「本次待皇上自测内容」清单。**不截图、不代为操作手机功能**（不执行 `adb input tap`、不做真机 UI 点击核验、不 pull 截图）。历史条目中的真机 UI 核验与截图仅作既往记录，不是后续默认动作。

## 五、现状说明（2026-12-23 更新）

### 功能实现情况

**桌面端**（Electron，版本 1.4.7-alpha.3）：
- 三品牌匹配：微容 MLCC（BOM 匹配/型号筛选，库 22,471 条）· 强茂 MOSFET 查询（604 条）· 大毅电阻换算（6 输入源→大毅系列，无产品库按规则换算）。
- 更新机制（对齐 huiyi）：启动首查 + 6 小时轮询 + 头部「检查更新」手动入口 + 版本预发布语义比较 + notes 弹窗展示（formatReleaseNotes）。**已于 2026-12-23 重新打包**（1.4.7-alpha.3，asar 94M→66M，轮询/手动检查/notes 安装版生效）。
- 应用内产品库管理（导入 JSON 校验免重装）、四表列筛选（含全选/反选/级联联动；「产品特点」按整串组合精确等值匹配，2026-11-11 起）、复制格式预设（`copy-format-core.js` 与移动端同源）、命名规则弹窗（微容/村田页签）。
- 微容官网改版适配：爬虫走页面内联 PRODUCTS、规格书经详情页换当日签名 PDF。
- **安全加固（2026-12-23 P0×2 + P1×5 落地，详见 STATUS.md）**：桌面 `index.html` 去 unpkg.com 改本地依赖 + CSP，`core-loader.js` 与 `preload.js` 落地，`main.js` 渲染进程降权 + 23 通道白名单 IPC；`MainActivity.java` 补来源/URL 白名单、文件名消毒、按扩展名 MIME、下载 20MB / HTML 2MB / base64 28MB / 参数 256KB 上限与逐跳重定向校验；`license-checker.js` 授权检查仅 https、跳转 ≤5、响应 ≤1MB；`copy-format-core.js` 规格书 URL 两端同源限域、`main.js` 导入库损坏回落与原子写入；`mobile/app.js` 逐段版本比较 `compareDataVersions`、移除第三方代理并强制 SHA-256 哈希闸。两端业务接口零变化。

**移动端**（`mobile/`，Vue2 单页，按皇上 Ardot 稿《BOMMatch APK 页面设计》实施）：
- 8 屏可用：首页 / BOM 匹配 / 型号筛选（单型号筛选表单 + 多型号顺序匹配，filter-core.js 同源链路）/ 大毅换算 / 强茂查询 / 产品库浏览 / 命名规则（微容/村田页签 + 导入图片/PDF 自定义页签）/ 产品库管理（恢复内置/文件校验导入/导入历史/**联网更新**）。
- 逻辑零复制：matcher-core / matcher-resistor / filter-core / copy-format-core 经 window.module shim 直引项目根原文件；数字全部运行时 fetch 实测（22,471 / 604 / 版本号），无写死。
- 统一列筛选：`<colfilter>` 五页共用（2026-12-22，过滤纯函数走 filter-core.js 同源）；2026-12-23 升级——「选择筛选项」改**下拉点选**（去输入过滤，菜单全量列出点选即切）+ 型号筛选/产品库微容新增「**特点**」筛选项，同日改为**完整特点组合串**分类（选项与数据 `features` 字段逐字一致，全库 6 组组合如 `AEC-Q200、RoHS、REACH` / `AEC-Q200、弯曲裂纹、软端子、RoHS、REACH`，不拆单特点，勾选按整串精确等值匹配、同列多组 OR；强茂库 0/604 有 features、BOM/大毅行无此概念，均不挂）；UI 组件收敛 `<chip-select>`（7 处）与 `<status-chips>`（BOM/大毅）单源。
- 复制详细信息：型号筛选结果选择条提供「复制详细信息（<上次预设>）」「复制产品型号」「格式 ▾」预设菜单 +「自定义复制格式…」弹窗，与桌面同源 `copy-format-core.js`，复制已勾选行、格式逐字一致（字段胶囊增删调序、分隔符、换行/Tab 行分隔、风格开关、实时预览、预设存删恢复；两端均纯文本 `text/plain`，无富文本 HTML）。
- 命名规则图片放大预览（2026-12-23）：根因 = viewport `user-scalable=no` + WebView 未开内置缩放，`.nimg` 仅 `width:100%` 静态展示；现点击任意规则图（内置微容 3 / 村田 4 / 自定义导入图片）进全屏查看器，支持**点击预览任意位置关闭**（含图片、标题、空白，右上角「✕」保留；260ms 单击延时判定，双击/拖动/捏合不误关）+ 双指捏合（50%~600%）+ 单指拖动 + 双击/按钮/滚轮缩放 + 重置 + 安卓返回键关闭，桌面弹窗零改动。
- 卡片「详情」与规格书下载（2026-12-23）：型号筛选结果卡片按钮文案「规格书」→「详情」（点击仍打开 `/product/<PR-ID>` 详情页）；「↓ 规格书」不再 `window.open` 打开预览——APK 经 `AndroidBridge.pickSpecSave` 弹 SAF 选择器（单份另存为 / 多份选文件夹），Java 原生解析详情页当日签名 PDF 并落盘（规避 WebView 跨域）；浏览器路径解析签名 PDF 后走 `a[download]` 触发文件下载，失败如实提示不打开页面。
- 下载进度提示栏：`ffDlVisible/ffDlPct/ffDlMsg/ffDlState` + `.dlbar` 进度条；Java `doSpecSave` 流式回报 `__bommatchSpecSaveProgress`，完成/失败/取消/超时经 `window.__bommatchSpecSaveCb` 结算并解除 `ffDownloading`（180 秒超时兜底）。
- 安卓返回键（2026-12-23）：根因 = 移动端 SPA 切页只改 `app.view`、不改 WebView 历史，`MainActivity.onBackPressed()` 在 `web.canGoBack()` 为 false 时直接 `super.onBackPressed()` 退出活动，此前仅图片预览有 `history.pushState`，故匹配子页按返回键直接退出应用；现匹配子页（`bom` / `filter` / `qm` / `dayi` / `lib` / `libmgmt`，不含首页与命名规则）`go(view)` 进子页时压一条 `history.state.bommatchPage`，`popstate` 回到根状态时统一 `go('home')`，界面按钮回首页时 `replaceState` 收敛历史；首页与命名规则页不压栈、图片预览仍由 `popstate` 优先关闭，其余返回行为不变，桌面端与 `MainActivity.java` 零改动。
- BOM 匹配仅文件入口（2026-12-23）：移除「粘贴文本」模式切换与 textarea，原因 = 与型号筛选多型号页功能重复；清理 `bomInputMode`/`bomText` 状态、`runBom` 双模式分支与无 `byLetter` 回退，文件选择仍走 `onBomFile` → `matchSingleSheet`；桌面零改动。
- BOM 匹配底部「开始匹配」（2026-12-23）：原因 = 原按钮嵌在输入面板内，与型号筛选多型号页风格不一致；改为移出 `.panel`、固定在底部 `.ffbar`（64px 占位 + `.go` 全宽按钮，与多型号页同款样式、禁用态文案一致），匹配完成后隐藏 `.ffbar` 由结果区 `.actions`（重新输入 / ↓ 导出 Excel）接管底部，避免双操作条重叠；`_verify_mobile_bomfile_e2e.js` 24→28/28（新增位置、禁用态、结果态接管与多型号页样式逐项比对）。
- 左上角返回箭头 SVG 几何居中（2026-12-23）：原因 = 7 个子页返回按钮用文本 `‹`（U+2039 引号字形），墨迹按基线排版而非字框居中，flex `align-items:center` 居中文字行盒、行盒上留白大于下留白，实测 Noto Sans SC 下墨迹偏下 3px（上/下留白 16/10px），调整 `line-height` 无效；且 `.top .back` 缺 `font-family:inherit`，各端默认字体不同使偏移漂移。改动 = 7 处 `<button class="back">` 统一换 20×20 描边 SVG 箭头并加 `aria-label="返回首页"`，`.top .back` 补 `line-height:1`、新增 `.top .back svg{display:block;width:20px;height:20px;flex-shrink:0;}`；34×34 按钮内上下左右各 7px、跨端一致；`_verify_mobile_back_e2e.js` 35→38/38（7 页 SVG、无 `‹` 残留、四边留白 7px、点击仍回首页）。
- E2E 基线：10 套 Playwright 无头回归共 **243 项**全绿 + console 0（back 38 / colfilter 29 / filter 28 / unifilter 26 / bomfile 28 / copy 32 / update 13 / home_recent 12 / p1fix 16 / naming_zoom 21）；改移动端必跑全量。
- 持久化：导入库与自定义命名页签存 IndexedDB，重启生效；产品库联网更新走 GitHub Release 资产（meta.json 镜像链 → 版本比对 → 流式下载 → SHA-256 四道校验 → 生效）。
- 预览方式：`python -m http.server 8643` 后访问 `http://127.0.0.1:8643/mobile/index.html`（file:// 直开 fetch 受限）。**APK 已打包装机**（gradle assembleDebug + adb install -r 真机核验通过，截图 `mobile/_device_cf_menu.png` / `_device_cf_feature.png`；2026-12-23 特点整串版再次重装，同步 30 文件、12M，真机实测 6 组整串选项与勾选 `AEC-Q200、弯曲裂纹、软端子、RoHS、REACH` 得 `160/22471 条`；打包流程与踩坑见 PLAN.md §2.1 附）。封面素材 `mobile/assets/logo.jpg` 已就位。

**CI**（`.github/workflows/release.yml`，两阶段已落地）：
- 阶段 1：push tag `v*` → 版本校验 → 打包 → Draft Release（网页手动 Publish 为发布闸门）。
- 阶段 2：notes 单源化（`release-notes/<tag>.md` → 注入打包资源 + release body）。
- 数据资产：`scripts/gen-product-meta.js` 生成 product-meta.json（dataVersion/sha256/count）+ 双库副本，随 release 上传（移动端联网更新数据源）。
- 阶段 3（Android 打包 job + latest.json 元数据链）：方案已评审（《CI阶段2-3实施方案.md》），候旨启动。

### 已知问题
- 他牌解析缺口 32/965（TDK 26 / 华新科 3 / KEMET 3），详见 README「已知解析缺口」。
- 移动端实测库覆盖缺口两处（桌面移动同源，属 matcher-core「不动」范围）：V561（008004 超微型）sizeInch 不识别；村田 GRM 16V X7R 100nF 库内 0603 X7R 104 仅 100V 档。
- 产品库联网更新的真实 GitHub 镜像链失败路径未实测（E2E 用本地镜像重定向验证，全链逻辑已过）。
- 移动端规格书下载：APK 走 Java 原生解析详情页→当日签名 PDF（官网真实 `PR-15197` 实测 463,974 字节 `%PDF-1.7`），E2E 用详情页 HTML + 签名 PDF mock 覆盖；浏览器路径受官网 CORS 限制，建议在 APK 内下载。
- 筛选共享核心 `filter-core.js`：桌面 main.js 两处 IPC 与移动端同源直引；改动必须两端同步回归（`node _test_multi_filter.js` 47 PASS + 移动端 10 套 E2E 243 项）。
- 技能目录 `~/.trae-cn/skills/bommatch/lib/matcher-core.js` 仍为旧逻辑（无尺寸归一修复），见下「备注」。
- **审查报告遗留 10 项（P2×5 + P3×5，diagnosed-only，方案见 PLAN.md §4.2）**：多型号筛选/容差匹配/桌面四表列筛选/移动端校验与内存的资源优化；批量下载单任务超时、IndexedDB `db.close()`、`setInterval` 清理、`onCreateWindow` WebView 释放、`matchSpec(null,index)` 裸崩；复制格式 UI 编排同构、`JSONObject.quote` U+2028/U+2029、`sync-android-assets.js` 手写 `rmrf`、两端 `koa` 中文名不一致、`filter-core.js` 原地改入参。
- **验证覆盖边界**：Android 6 个安全函数仅有编译 + 源码字符串断言、无 JVM 行为单测；桌面 `sandbox:true` + `preload.js` 未在真实 Electron 进程冒烟，仅 Playwright 模拟加载链；10 套 E2E 从磁盘读文件，不覆盖 APK 产物。`app-debug.apk` 为 P0 编译产物，不含 P1 的 `compareDataVersions` / `isAllowedSpecUrl`，须重编后才装机。

### 当前状态（未入库清单）
- **未 commit**：`filter-core.js`（新增共享筛选模块）、`copy-format-core.js`（复制格式共享核心）、`main.js`/`renderer.js`（筛选逻辑搬移委托化、复制格式委托共享核心，桌面行为零变化）、`package.json`（build.files 打包配置修复）、`_test_multi_filter.js`（改直测 filter-core + 接线断言 + 特点整串组合 47/47）、`_test_copy_fmt.js`（21/21）、`_verify_mobile_update_e2e.js`（联网更新 E2E，13/13 PASS，含强茂暂停断言）、`_verify_mobile_filter_e2e.js`（筛选页 E2E，28/28 PASS，含「详情」文案/无 window.open/PDF 下载/进度条/SAF 回调与超时兜底断言）、`_verify_mobile_colfilter_e2e.js`（列筛选 E2E，29/29 PASS，含下拉点选 + 特点整串组合断言）、`_verify_mobile_copy_e2e.js`（移动端复制 E2E，32/32 PASS，含自定义格式/换行-Tab/预设管理断言）、`_verify_mobile_back_e2e.js`（安卓返回键 E2E，38/38 PASS，含六子页回首页/连跳一次回首页/命名规则与预览不拦截/7 子页 SVG 返回箭头几何居中断言）、`_verify_mobile_naming_zoom_e2e.js`（命名规则图片放大 E2E，21/21 PASS）、`mobile/` 全部（样式落地/命名规则/产品库管理+联网更新/筛选页重做/列筛选五页接入/chip-select + status-chips 组件抽取/列选择下拉点选 + 特点筛选项改整串组合/复制详细信息/命名规则图片放大预览/卡片详情按钮与 SAF 规格书下载/真机验证截图）、`_verify_mobile_unifilter_e2e.js`（26/26，含产品库 6 组特点）、`_verify_mobile_bomfile_e2e.js`（下拉点选交互同步 + 仅文件模式与底部开始匹配条 28/28）、`android/` 全部（APK 壳工程，真机装机已验，含特点整串版重装）、`scripts/gen-product-meta.js`、`scripts/sync-android-assets.js`（四核心 30 文件）、`.github/workflows/release.yml` 资产步、`data/logo.jpg`、四文档本批条目——待皇上验看后指令。
- **安全加固与闸门批（未 commit）**：`index.html`、`main.js`、`renderer.js`、`license-checker.js`、`copy-format-core.js`、`mobile/app.js`、`android/app/src/main/java/com/viiyong/bommatch/MainActivity.java`，新增 `preload.js`、`core-loader.js`、`_test_p0_security.js`（38 PASS）、`_test_p1_security.js`（40 PASS）、`_verify_gate_order.js`（11 PASS）、`docs/01~04`（已单独提交 `2898d05` 推 Gitee）；D12 条款修订落 `~/.workbuddy/skills/delivery-no-pseudoblock/SKILL.md`。本批复验均绿（核心单测 + 移动端 10 套 E2E 243 项 + `gradle assembleDebug`），APK 待重编、桌面 Electron 未冒烟。
- 数据：微容库 22,471 条（2026-12-18 官网同步）、强茂 604 条。
- 下次真发版（打 tag）可一并端到端验证：CI 全链 + notes 展示 + 移动端联网更新真实镜像链。