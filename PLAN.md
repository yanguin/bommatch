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
4. 启动验证：`am start -n com.viiyong.bommatch/.MainActivity` → `pidof com.viiyong.bommatch` 存活 + `dumpsys activity activities | grep topResumedActivity` 前台 + logcat AndroidRuntime:E 无 crash。
   - **盲触坑**：adb input tap 坐标按截图比例换算（512×1080 截图 → 1200×2670 实机，×2.34375 / ×2.4722）；`keyevent 4` 在 back stack 空时会直接退出 App，重拉用 `am start`。
   - **Git Bash 路径坑**：`adb shell "uiautomator dump /sdcard/window.xml"` 须加 `MSYS_NO_PATHCONV=1`，否则 `/sdcard/...` 被转成 WorkBuddy 安装目录路径；`adb pull` 目标用 Windows 绝对路径。
   - **真机 UI 核验（2026-12-23 特点整串版）**：产品库 → 微容 MLCC → 筛选 → 列下拉点「特点」→ 值清单 6 组完整特点组合串带计数；勾选 `AEC-Q200、弯曲裂纹、软端子、RoHS、REACH` 得 `160/22471 条`，与库内计数一致。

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
| 2026-12-23 | APK 打包装机（gradle + adb install）真机核验：下拉交互 + 特点值清单实测通过；同日特点整串版再次重装（30 文件 / 12M，真机 6 组整串选项 + 160/22471 条） | **未 commit**；装机已验 |
| 2026-12-23 | 移动端型号筛选结果新增「复制详细信息」（`copy-format-core.js` 共享核心，桌面/移动同源） | **未 commit** |
| 2026-12-23 | 列筛选「特点」改为完整特点组合串分类（6 组组合、整串精确等值）；`_test_multi_filter.js` 47/47、8 套 E2E 152 项全绿 | **未 commit** |

### 4.2 待办事项与时间安排

| # | 待办 | 触发条件 / 时间 | 验收 |
|---|---|---|---|
| 1 | 移动端多批改动验看后 commit 推双远端（12-21 样式/管理页/联网更新 + 12-22 列筛选五页 + 12-23 组件重构/下拉点选/复制详细信息/特点整串组合/APK 两次装机截图） | 皇上过目预览后指令 | commit 入库、双远端 ls-remote 对齐 |
| 2 | 下次真发版端到端验证（一次验三样）：CI 全链 / notes 弹窗展示 / 移动端联网更新真实镜像链 | 皇上改 version + 打 tag 时 | Draft Release 产物齐全（含 product-meta.json）；alpha 安装版收 notes；手机端「检查并更新」真实走通 |
| 3 | ~~桌面端重新打包（吃到更新机制 + notes）~~ → **已完成（2026-12-23）**：1.4.7-alpha.3 重打包 + asar 94M→66M | 已完成 | 安装版 6h 轮询/手动检查/notes 生效 ✅ |
| 4 | CI 阶段 3：Android 打包 job + latest.json 元数据链 + 客户端更新模块（约 9~12 人日，方案见《CI阶段2-3实施方案.md》） | 候皇上圣裁启动 | 按 §4.3 流程分 T3.1~T3.5 推进 |
| 5 | ~~手机端 APK 打包~~ → **已完成（2026-12-23 提前落地）**：本地 gradle 壳工程打包 + adb 装机真机核验 8 屏可用（流程见 §2.1 附）；CI 阶段 3 的正式发布链（latest.json 元数据 + 客户端更新模块）仍按原计划推进 | 已完成 | 真机 8 屏跑通 ✅（联网更新仍待 CI 阶段 3） |

### 4.3 执行步骤（沿用既有流程）

- 数据维护照旧走 §一（官网改版后流程：`node scripts/fetch_full.js` 抽内联 PRODUCTS，5s 全量）。
- 代码改动照旧走 §三；移动端改动验收 = `node --check mobile/app.js` + 全量 8 套 Playwright 无头真点击（**152 项**，console 0 错误，基线见 README「回归测试基线」）。
- 移动端新增联动的改动须知：`applyWr` 是产品数据唯一入口（首页徽章/管理页/BOM/筛选/浏览共享），动数据链路必须回归「导入→重建索引→BOM 命中→刷新持久化」四步。
- 如需核对官网下架规格，对比 `git show HEAD:data/viiyong_products_full.json` 与现版 diff。