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

## 三、完成标准（改动验收通用判据）
先定义「完成」再动手，循环直到判据通过：
1. **编译通过**：`electron-builder` 打包成功，或前端无编译错误（Vue2 + vue-tsc 可选）。
2. **解析/匹配回归通过**：改动 `matcher-core.js` / `matcher-resistor.js` 后跑回归测试（测试文件均在**项目根目录**）——
   - `node _test_dayi.js`（大毅电阻，基线 207 PASS / 0 FAIL，含回环自检）
   - `node _test_multi_filter.js`（多型号筛选，基线 47 PASS / 0 FAIL，含特点整串组合回归）
   - 版本比较相关改动另跑 `node _test_version_cmp.js`（基线 57 PASS）
   - 若在技能目录，`node _test_dayi.js` 同理。
3. **数据一致**：改了数据后数量/抽样正确（如 `22471`，无重复料号）。
4. **行为对齐意图**：业务逻辑变了但测试不会失败 → 该测试是错的，必须先修测试再谈通过。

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

## 五、现状说明（2026-12-23 更新）

### 功能实现情况

**桌面端**（Electron，版本 1.4.7-alpha.3）：
- 三品牌匹配：微容 MLCC（BOM 匹配/型号筛选，库 22,471 条）· 强茂 MOSFET 查询（604 条）· 大毅电阻换算（6 输入源→大毅系列，无产品库按规则换算）。
- 更新机制（对齐 huiyi）：启动首查 + 6 小时轮询 + 头部「检查更新」手动入口 + 版本预发布语义比较 + notes 弹窗展示（formatReleaseNotes）。**已于 2026-12-23 重新打包**（1.4.7-alpha.3，asar 94M→66M，轮询/手动检查/notes 安装版生效）。
- 应用内产品库管理（导入 JSON 校验免重装）、四表列筛选（含全选/反选/级联联动；「产品特点」按整串组合精确等值匹配，2026-11-11 起）、复制格式预设（`copy-format-core.js` 与移动端同源）、命名规则弹窗（微容/村田页签）。
- 微容官网改版适配：爬虫走页面内联 PRODUCTS、规格书经详情页换当日签名 PDF。

**移动端**（`mobile/`，Vue2 单页，按皇上 Ardot 稿《BOMMatch APK 页面设计》实施）：
- 8 屏可用：首页 / BOM 匹配 / 型号筛选（单型号筛选表单 + 多型号顺序匹配，filter-core.js 同源链路）/ 大毅换算 / 强茂查询 / 产品库浏览 / 命名规则（微容/村田页签 + 导入图片/PDF 自定义页签）/ 产品库管理（恢复内置/文件校验导入/导入历史/**联网更新**）。
- 逻辑零复制：matcher-core / matcher-resistor / filter-core / copy-format-core 经 window.module shim 直引项目根原文件；数字全部运行时 fetch 实测（22,471 / 604 / 版本号），无写死。
- 统一列筛选：`<colfilter>` 五页共用（2026-12-22，过滤纯函数走 filter-core.js 同源）；2026-12-23 升级——「选择筛选项」改**下拉点选**（去输入过滤，菜单全量列出点选即切）+ 型号筛选/产品库微容新增「**特点**」筛选项，同日改为**完整特点组合串**分类（选项与数据 `features` 字段逐字一致，全库 6 组组合如 `AEC-Q200、RoHS、REACH` / `AEC-Q200、弯曲裂纹、软端子、RoHS、REACH`，不拆单特点，勾选按整串精确等值匹配、同列多组 OR；强茂库 0/604 有 features、BOM/大毅行无此概念，均不挂）；UI 组件收敛 `<chip-select>`（7 处）与 `<status-chips>`（BOM/大毅）单源。
- 复制详细信息：型号筛选结果选择条提供「复制详细信息（<上次预设>）」+「格式 ▾」预设菜单，与桌面同源 `copy-format-core.js`，复制已勾选行、格式逐字一致。
- E2E 基线：8 套 Playwright 无头回归共 **152 项**全绿 + console 0（colfilter 29 / filter 18 / unifilter 26 / bomfile 22 / copy 15 / update 13 / home_recent 13 / p1fix 16）；改移动端必跑全量。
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
- 移动端规格书批量下载的真实 viiyong.com 链路（CORS / 当日签名防盗链）未实测：失败自动回退浏览器打开，逻辑已过 mock PDF E2E。
- 筛选共享核心 `filter-core.js`：桌面 main.js 两处 IPC 与移动端同源直引；改动必须两端同步回归（`node _test_multi_filter.js` 47 PASS + 移动端 8 套 E2E 152 项）。
- 技能目录 `~/.trae-cn/skills/bommatch/lib/matcher-core.js` 仍为旧逻辑（无尺寸归一修复），见下「备注」。

### 当前状态（未入库清单）
- **未 commit**：`filter-core.js`（新增共享筛选模块）、`copy-format-core.js`（复制格式共享核心）、`main.js`/`renderer.js`（筛选逻辑搬移委托化、复制格式委托共享核心，桌面行为零变化）、`package.json`（build.files 打包配置修复）、`_test_multi_filter.js`（改直测 filter-core + 接线断言 + 特点整串组合 47/47）、`_test_copy_fmt.js`（21/21）、`_verify_mobile_update_e2e.js`（联网更新 E2E，13/13 PASS，含强茂暂停断言）、`_verify_mobile_filter_e2e.js`（筛选页 E2E，18/18 PASS）、`_verify_mobile_colfilter_e2e.js`（列筛选 E2E，29/29 PASS，含下拉点选 + 特点整串组合断言）、`_verify_mobile_copy_e2e.js`（移动端复制 E2E，15/15 PASS）、`mobile/` 全部（样式落地/命名规则/产品库管理+联网更新/筛选页重做/列筛选五页接入/chip-select + status-chips 组件抽取/列选择下拉点选 + 特点筛选项改整串组合/复制详细信息/真机验证截图）、`_verify_mobile_unifilter_e2e.js`（26/26，含产品库 6 组特点）、`_verify_mobile_bomfile_e2e.js`（下拉点选交互同步）、`android/` 全部（APK 壳工程，真机装机已验，含特点整串版重装）、`scripts/gen-product-meta.js`、`scripts/sync-android-assets.js`（四核心 30 文件）、`.github/workflows/release.yml` 资产步、`data/logo.jpg`、四文档本批条目——待皇上验看后指令。
- 数据：微容库 22,471 条（2026-12-18 官网同步）、强茂 604 条。
- 下次真发版（打 tag）可一并端到端验证：CI 全链 + notes 展示 + 移动端联网更新真实镜像链。