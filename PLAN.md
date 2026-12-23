# PLAN.md — 执行步骤 / 每步验收

> 每个阶段完成后：先验证结果，再更新 STATUS.md。开启新对话前先读 PROJECT.md + PLAN.md + STATUS.md。

## 一、数据维护流程（已完成，记录标准步骤）
1. 拉取官网全量数据（输出到 `scripts/viiyong_products_full.json`）：
   ```bash
   node scripts/fetch_full.js
   ```
   - **验收**：日志尾部打印 `总数 N, 共 N 条`；`N` 为官网当前总数（2026-12-18 时为 22471）。
2. 覆盖正式数据：
   ```bash
   node -e "require('fs').copyFileSync('scripts/viiyong_products_full.json','data/viiyong_products_full.json')"
   ```
   - **验收**：`node -e "const d=require('./data/viiyong_products_full.json');console.log(d.total,d.list.length)"` 数量一致、无重复料号。
3. 更新数据前**先归档旧数据**到 `data/archive_YYYYMMDD/`（当前约定归档文件 `viiyong_products_full.json`），旧版本可从 git HEAD 提取。
4. 重建技能精简库（仓库外 `~/.trae-cn/skills/bommatch`）：
   ```bash
   cd ~/.trae-cn/skills/bommatch
   node scripts/build_data.js "c:/Users/yangu/Desktop/viiyong/bommatch/data/viiyong_products_full.json" "~/.trae-cn/skills/bommatch/data/viiyong_products.json"
   ```
   - **验收**：重建条数与 full 一致；抽样匹配正常。
5. 插件改动（`backup_and_fetch.js` / `move_to_data.js` / `.bat`）：按需微调，改前确认不影响现有流程。

## 二、构建流程（皇上自行执行，我不代跑打包）
- 首次/依赖变更后：`npm install`
- Windows 安装包：`npm run build:win`（electron-builder，产物在 `dist/`）
- 本机调试运行（不打包）：`npm run dev`
- 通用打包：`npm run build`
- **验收**：安装包出现在 `dist/`，本机可安装运行，能正确加载最新 `data/viiyong_products_full.json`（22471 条）。
- **安全基线验收（2026-12-23 P0/P1 落地后）**：`node _test_p0_security.js`（38 PASS）+ `node _test_p1_security.js`（40 PASS）+ `node _test_tpl_compile.js`；桌面启动确认 0 远程请求、`preload.js` 23 通道白名单生效。改 `index.html` / `main.js` / `preload.js` / `core-loader.js` / `copy-format-core.js` / `license-checker.js` 后必跑。

### 2.1 附：Android APK 打包装机流程（2026-12-23 已验证，AI 可代跑）
1. 同步 assets：`node scripts/sync-android-assets.js`（**验收**：30 文件同步完成；核心清单四件 `matcher-core` / `matcher-resistor` / `filter-core` / `copy-format-core`，mobile/ 或根共享 js 改动后必须重跑）。
2. gradle 构建（在 `android/` 下，**完整环境命令照抄**）：
   ```bash
   env -i PATH="/c/Users/yangu/android-tools/gradle-8.9/bin:/c/Users/yangu/android-tools/jdk-17.0.21.1+2/bin:/usr/bin:/c/WINDOWS/system32:/c/WINDOWS" \
     JAVA_HOME="C:\Users\yangu\android-tools\jdk-17.0.21.1+2" \
     ANDROID_HOME="C:\Users\yangu\android-tools\android-sdk" \
     USERPROFILE="C:\Users\yangu" TEMP="C:\Users\yangu\AppData\Local\Temp" TMP="C:\Users\yangu\AppData\Local\Temp" \
     JAVA_TOOL_OPTIONS="-Djava.io.tmpdir=C:\Users\yangu\AppData\Local\Temp" \
     gradle clean assembleDebug
   ```
   - **验收**：`BUILD SUCCESSFUL`，产物 `android/app/build/outputs/apk/debug/app-debug.apk`（10.6~12M；2026-12-23 特点整串版 12M，该次直接设 `JAVA_HOME` + `ANDROID_HOME` 调 gradle 亦成功，`env -i` 完整命令仍为稳妥基线）。
   - **三坑必记**：① PATH 须含 Git Bash `/usr/bin`（否则 gradle 启动脚本 uname/xargs not found）；② TEMP/TMP 必须设为用户临时目录（否则 gradle temp 落 C:\WINDOWS 报 AccessDeniedException）；③ Java 侧不读 TEMP 环境变量，须 `JAVA_TOOL_OPTIONS=-Djava.io.tmpdir=...` 强制（mergeDebugJavaResource 任务报 C:\WINDOWS\tempdir_* AccessDenied 即此坑）。
3. 装机：`~/android-tools/android-sdk/platform-tools/adb.exe -s dfd3ecaf install -r app-debug.apk`。
4. 启动验证（**装机终点，2026-12-23 皇上钦定**）：`am start -n com.viiyong.bommatch/.MainActivity` → `pidof com.viiyong.bommatch` 存活 + `dumpsys activity activities | grep topResumedActivity` 前台 + logcat AndroidRuntime:E 无 crash。确认打开无崩溃后即停，向皇上列出「本次待自测内容」清单，由皇上手工点验；**不截图、不代操作手机功能**（不 `adb input tap`、不跑真机 UI 点击核验、不 pull 截图）。功能正确性由 Playwright E2E 与回归测试承担。
   - **以下仅作历史踩坑记录（2026-12-23 及以前），非后续默认动作**：
     - 盲触坑：adb input tap 坐标按截图比例换算（512×1080 截图 → 1200×2670 实机，×2.34375 / ×2.4722）；`keyevent 4` 在 back stack 空时会直接退出 App，重拉用 `am start`。
     - Git Bash 路径坑：`adb shell "uiautomator dump /sdcard/window.xml"` 须加 `MSYS_NO_PATHCONV=1`，否则 `/sdcard/...` 被转成 WorkBuddy 安装目录路径；`adb pull` 目标用 Windows 绝对路径。
     - 真机 UI 核验（特点整串版）：产品库 → 微容 MLCC → 筛选 → 列下拉点「特点」→ 值清单 6 组完整特点组合串带计数；勾选 `AEC-Q200、弯曲裂纹、软端子、RoHS、REACH` 得 `160/22471 条`，与库内计数一致。

## 三、代码修改流程
1. 读 PROJECT.md + PLAN.md + STATUS.md，读相关模块、调用方、共享工具。
2. 说明假设（输入/目标/边界），定义「完成」判据。
3. 外科手术式最小改动；同一件事两种模式时只挑一种。
4. 跑对应回归测试（见 PROJECT.md「完成标准」）。
5. 验证通过后更新 STATUS.md；开启新对话先读这 3 个文件。

## 四、当前阶段（2026-12-23 更新）

### 4.1 已完成里程碑（详情见 STATUS.md 对应条目）

| 时间 | 里程碑 | 状态 |
|---|---|---|
| 2026-12-18 | 更新机制对齐 huiyi（6h 轮询/手动检查/预发布比较/notes 弹窗） | 已 commit `2ba5bca`，未打包 |
| 2026-12-18 | 官网改版适配（爬虫重写 + 签名 PDF 链路，库 22,471 条） | 已 commit |
| 2026-12-21 | CI 阶段 1：桌面发布流水线（release.yml，Draft 人工闸门） | 已 commit `7e8774b` |
| 2026-12-21 | CI 阶段 2：notes 单源化（注入打包资源 + 弹窗展示） | 已 commit `3136989` |
| 2026-12-21 | 移动端 mobile/ 落地：6 屏样式 → 命名规则页 → 产品库管理页 | **未 commit** |
| 2026-12-21 | 移动端产品库联网更新（release 资产 + SHA-256 四道校验） | **未 commit**；真实镜像链失败路径待实测 |
| 2026-12-22 | 移动端统一列筛选 `<colfilter>` 五页接入（filter-core 同源，搜索框并入） | **未 commit** |
| 2026-12-23 | 移动端筛选组件重构：`<chip-select>`（7 处）+ `<status-chips>`（BOM/大毅）抽取单源 | **未 commit** |
| 2026-12-23 | 列筛选「选择筛选项」改下拉点选 + 型号筛选/产品库新增「特点」筛选项（初版分词，同日改整串组合） | **未 commit** |
| 2026-12-23 | 左上角返回箭头由文本 `‹` 改 SVG 几何居中（原因 = `‹` 按基线排版，墨迹中心在 Noto Sans SC 下偏下 3px，行高调整无效）；7 个子页统一换 20×20 SVG + `.top .back` 补 `line-height:1`；`_verify_mobile_back_e2e.js` 35→38、10 套 E2E 243 项全绿，APK 同步重打并装机 dfd3ecaf，启动无崩溃 | **未 commit** |
| 2026-12-23 | BOM 匹配「开始匹配」按钮移至页面底部固定 `.ffbar`（原因 = 与型号筛选多型号页风格不一致；64px 占位 + `.go` 全宽按钮同款，匹配后由 `.actions` 接管底部）；`_verify_mobile_bomfile_e2e.js` 28/28、10 套 E2E 240 项全绿；APK 同步重打并 `adb install -r` 装机 dfd3ecaf，启动无崩溃 | **未 commit** |
| 2026-12-23 | APK 打包装机（gradle + adb install）真机核验：下拉交互 + 特点值清单实测通过；同日特点整串版再次重装（30 文件 / 12M，真机 6 组整串选项 + 160/22471 条） | **未 commit**；装机已验 |
| 2026-12-23 | 移动端型号筛选结果新增「复制详细信息」（`copy-format-core.js` 共享核心，桌面/移动同源） | **未 commit** |
| 2026-12-23 | 列筛选「特点」改为完整特点组合串分类（6 组组合、整串精确等值）；`_test_multi_filter.js` 47/47、8 套 E2E 152 项全绿 | **未 commit** |
| 2026-12-23 | 移动端「命名规则」图片点击放大全屏预览（双指缩放/拖动/双击/按钮/重置/返回键关闭；同日改点击预览任意位置关闭，保留「✕」）；`_verify_mobile_naming_zoom_e2e.js` 21/21、9 套 E2E 173 项全绿；APK 两次重打 12M 并 adb 重装，真机核验通过 | **未 commit** |
| 2026-12-23 | 移动端复制格式与电脑端完全对齐：新增「复制产品型号」与「自定义复制格式…」弹窗（字段胶囊增删调序/分隔符/换行-Tab 行分隔/风格开关/实时预览/预设存删恢复），同源 `copy-format-core.js`，两端均纯文本 `text/plain`；`_test_copy_fmt.js` 23/23、`_verify_mobile_copy_e2e.js` 32/32、9 套 E2E 199 项全绿；桌面零改动，APK assets 同步重打；手机随后连上已装机（dfd3ecaf，15:55:51） | **未 commit** |
| 2026-12-23 | 移动端 BOM 匹配移除「粘贴文本」入口（原因 = 与型号筛选多型号页功能重复），仅保留「选择文件」，清理 `bomInputMode`/`bomText` 与双模式分支；`_verify_mobile_bomfile_e2e.js` 24/24、10 套 E2E 236 项全绿，APK assets 同步重打（16:30 `adb install -r` 已装机 dfd3ecaf） | **未 commit** |
| 2026-12-23 | 安卓返回键：原因 = SPA 切页不改 WebView 历史，`onBackPressed()` 在 `canGoBack()==false` 时直接退出，子页按返回键误退应用；改动 = 匹配子页（bom/filter/qm/dayi/lib/libmgmt）`go(view)` 压 `bommatchPage` 历史 + `popstate` 回首页 + 界面按钮回首页 `replaceState` 收敛，首页/命名规则/图片预览保持原行为，`MainActivity.java` 零改动；`_verify_mobile_back_e2e.js` 35/35、10 套 E2E 234 项全绿，APK assets 同步重打（16:30 `adb install -r` 已装机 dfd3ecaf） | **未 commit** |
| 2026-12-23 | 移动端型号筛选卡片「规格书」→「详情」；「↓ 规格书」改真实文件下载（APK SAF 选保存位置 + Java 原生解析签名 PDF 落盘；浏览器 a[download]），去 `window.open` 回退；同日修 SAF 选完卡「下载中」：回调挂 `window.__bommatchSpecSaveCb` + 180s 超时兜底 + 实时进度条提示栏；`_verify_mobile_filter_e2e.js` 28/28、9 套 E2E 183 项全绿；APK 同步重打 12M 并 adb 重装，真机保存 463,368 字节 `%PDF-1.7` 到所选目录 | **未 commit** |
| 2026-12-23 | 审查报告 P0×2 落地：桌面去 unpkg.com（本地依赖 + CSP + `core-loader.js` + `preload.js` + `nodeIntegration:false/contextIsolation:true/sandbox:true` + 23 通道白名单 IPC）；Android `MainActivity.java` 补来源/URL 白名单、文件名消毒、按扩展名 MIME、20MB/2MB/28MB/256KB 上限与逐跳重定向校验。`_test_p0_security.js` 38/38、`gradle assembleDebug` 22s 成功 | **未 commit**、未装机 |
| 2026-12-23 | 审查报告 P1×5 落地：外链与下载路径校验（`sanitizeSaveName`/`isAllowedSpecUrl`/`compareDataVersions` 见下）、损坏导入库回落 + 原子写入、授权检查仅 https + ≤5 跳 + ≤1MB、逐段版本比较、去第三方代理 + 强制 SHA-256。`_test_p1_security.js` 40/40、10 套 E2E 243 项全绿 | **未 commit**、APK 未重编 |
| 2026-12-23 | D12 闸门前置加载修复：`SKILL.md` D12 改三条确定性判据 + `_verify_gate_order.js` 11/11；归档四份文档 `docs/01~04` 提交 `2898d05` 推 Gitee（GitHub 网络不可达） | 已 commit `2898d05`；业务源码未 commit |

### 4.2 待办事项与时间安排

| # | 待办 | 触发条件 / 时间 | 验收 |
|---|---|---|---|
| 1 | 移动端多批改动验看后 commit 推双远端（12-21 样式/管理页/联网更新 + 12-22 列筛选五页 + 12-23 组件重构/下拉点选/复制详细信息/特点整串组合/命名规则图片放大/卡片详情与 SAF 规格书下载/APK 装机截图） | 皇上过目预览后指令 | commit 入库、双远端 ls-remote 对齐 |
| 2 | 下次真发版端到端验证（一次验三样）：CI 全链 / notes 弹窗展示 / 移动端联网更新真实镜像链 | 皇上改 version + 打 tag 时 | Draft Release 产物齐全（含 product-meta.json）；alpha 安装版收 notes；手机端「检查并更新」真实走通 |
| 3 | ~~桌面端重新打包（吃到更新机制 + notes）~~ → **已完成（2026-12-23）**：1.4.7-alpha.3 重打包 + asar 94M→66M | 已完成 | 安装版 6h 轮询/手动检查/notes 生效 ✅ |
| 4 | CI 阶段 3：Android 打包 job + latest.json 元数据链 + 客户端更新模块（约 9~12 人日，方案见《CI阶段2-3实施方案.md》） | 候皇上圣裁启动 | 按 §4.3 流程分 T3.1~T3.5 推进 |
| 5 | ~~手机端 APK 打包~~ → **已完成（2026-12-23 提前落地）**：本地 gradle 壳工程打包 + adb 装机真机核验 8 屏可用（流程见 §2.1 附）；CI 阶段 3 的正式发布链（latest.json 元数据 + 客户端更新模块）仍按原计划推进 | 已完成 | 真机 8 屏跑通 ✅（联网更新仍待 CI 阶段 3） |
| 6 | 重编 APK（T-2）：`src/main/assets` 已同步 30 文件，但现有 `app-debug.apk` 为 P0 编译产物，不含 P1 的 `compareDataVersions` / `isAllowedSpecUrl` | 立即，装机前必做 | zip 核验两标识符存在 + 按 §2.1 附构建并启动无崩溃 |
| 7 | 审查报告遗留 P2×5 + P3×5 共 10 项（方案见 §4.4） | 按 P2-12 → P2-8/9 → P3-16/17 顺序排期 | 各项验收见 §4.4；改共享核心须两端同步回归 |
| 8 | 补验证覆盖：Java 安全函数 JVM 行为单测（T-4）、桌面 Electron 真实启动冒烟（T-5）、TaskList #9 关单（T-1） | 与 P2/P3 同批，不混 P0/P1 | 单测全绿 + Electron 0 远程请求/0 console 错误 + TaskList 9/9 |

### 4.3 执行步骤（沿用既有流程）

- 数据维护照旧走 §一（官网改版后流程：`node scripts/fetch_full.js` 抽内联 PRODUCTS，5s 全量）。
- 代码改动照旧走 §三；移动端改动验收 = `node --check mobile/app.js` + 全量 10 套 Playwright 无头真点击（**243 项**，console 0 错误，基线见 README「回归测试基线」）。
- 移动端新增联动的改动须知：`applyWr` 是产品数据唯一入口（首页徽章/管理页/BOM/筛选/浏览共享），动数据链路必须回归「导入→重建索引→BOM 命中→刷新持久化」四步。
- 如需核对官网下架规格，对比 `git show HEAD:data/viiyong_products_full.json` 与现版 diff。
- 安全相关改动验收 = `node _test_p0_security.js` + `node _test_p1_security.js` + `node _verify_gate_order.js` + 全量移动端 10 套 E2E（**243 项**，console 0）；权限白名单与下载路径须写成显式纯函数并配确定性单测。

### 4.4 审查报告遗留待办与修复方案（2026-12-23，未实施）

P0×2、P1×5 已落地（见 STATUS.md）；以下 10 项为 `diagnosed-only`，按实证优先级排列。原则：外科手术式最小改动；动共享核心须两端同步回归。

| 编号 | 位置与根因 | 修复方案 | 验收判据 |
|---|---|---|---|
| P2-8 | `filter-core.js:439-520` 多型号筛选每条未命中输入全量扫 22,471 条，200 条约 450 万次扫描 | 一次预处理 `upperName`/`capacityPf`，按规格字段建桶索引，仅未命中项走全量兜底 | `_test_multi_filter.js` 47 PASS + 同机前后耗时对比显著下降 |
| P2-9 | `matcher-core.js:2010-2090,2159-2198` 容差匹配每条 BOM 行遍历索引键做 `split('|')`/`parseFloat` | `buildIndex` 预存数值字段并按 `(volt,size,temp)` 建二级 Map | BOM 结果逐字节不变；965 行样本结果一致 |
| P2-10 | `renderer.js:685-700,714-737,784-795,818-826` 桌面四表列筛选 computed 级联重复全表遍历 | 单趟累加各列选项，避免每列各跑一次 `applyColFiltersExcluding` + `buildColFilterOptions` | 四表结果与列选项集合不变；遍历次数由约 18 次降为 1 次 |
| P2-11 | `mobile/app.js:503,1127,1250-1271,1288` 导入/更新只校验前 10 条、`onBomFile` 每次重建索引、`fetchFirst` 峰值约 100MB | 改全量校验（对齐桌面 `main.js:449-457`）；无系列筛选复用 `matchIndex`；减中间副本 | 10 套 E2E 243 项全绿；任意位置损坏样本均被拒 |
| P2-12 | `main.js:764-825` 批量无单任务超时；`mobile/app.js:1090-1243,1569` IndexedDB 不 `db.close()`、`setInterval` 无清理；`MainActivity.java:117-132` 新建 WebView 未释放；`matcher-core.js:2010` `matchSpec(null,index)` 裸崩 | 逐任务超时与 sender 销毁检查；`db.close()` 与卸载清理；释放 WebView；加 null 守卫 | 超时/销毁不中断整批；无句柄泄漏；`matchSpec(null,index)` 返回明确错误 |
| P3-13 | `renderer.js:1350-1456` vs `mobile/app.js:710-780` 复制格式 UI 编排同构（底层已共享 `copy-format-core.js`） | 评估抽共享方法层；若交互差异大于收益则保留现状并标注「有意不做抽象」 | 两端复制文本逐字一致（`_test_copy_fmt.js` 23 + `_verify_mobile_copy_e2e.js` 32） |
| P3-14 | `MainActivity.java:225-244` `JSONObject.quote` 不转义 U+2028/U+2029 | 统一 `JSON.stringify` 序列化参数 | U+2028/U+2029 与引号样本无 JS 语法错误 |
| P3-15 | `scripts/sync-android-assets.js:11-24` 手写 `rmrf`（`main.js:39` `enableRemoteModule` 已随 P0-1 删除） | 换 `fs.rmSync(...,{recursive:true,force:true})` | 同步 30 文件结果一致 |
| P3-16 | `renderer.js:15` `koa:'兴亚'` vs `mobile/app.js:1011` `koa:'KOA'` | 抽共享品牌中文名常量或统一口径 | 两端品牌下拉文案一致，10 套 E2E 无回归 |
| P3-17 | `filter-core.js:154-158` 纯函数原地改 `filterForm.productName` | 返回新表单副本 `Object.assign({}, filterForm, {productName:...})` | 入参不被修改；`_test_multi_filter.js` 47 PASS |

**闭环事项**：① T-2 重编 APK（见 §4.2 待办 6）；② T-1 关 TaskList #9；③ T-4 Java 安全函数抽纯函数加 JVM 行为单测；④ T-5 桌面 Electron 真实启动冒烟；⑤ T-6 技能加载器缓存已实证消除（Skill 加载返回含新 D12 条文）；⑥ T-7 Git 推送：`origin`（Gitee）可达，`github` 远端网络不可达（schannel 502 / CONNECT 502 / 低速超时）；⑦ T-8 装机按本章 §2.1 附第 4 步边界执行，不截图、不代操作手机功能。