// _test_version_cmp.js — license-checker 版本解析与比较回归测试
// 对齐 huiyi ReleaseCheck.ParseVersion / IsNewer 语义（v 前缀、预发布段、严格比较、失败不误判）
const { compareVersions, parseSemver, isValidVersion, formatReleaseNotes } = require('./license-checker');

let pass = 0, fail = 0;
function check(desc, actual, expect) {
  if (actual === expect) { pass++; }
  else { fail++; console.error(`FAIL: ${desc} 期望 ${expect}，实际 ${actual}`); }
}

// ===== compareVersions 用例表 =====
// [v1, v2, 期望]（1 = v1 更新，-1 = v1 更旧，0 = 相等）
const cmpCases = [
  // 基本三段比较
  ['1.4.7', '1.4.7', 0],
  ['1.4.7', '1.4.8', -1],
  ['1.4.8', '1.4.7', 1],
  ['2.0.0', '1.9.9', 1],
  // 缺段补 0
  ['1.2', '1.2.0', 0],
  ['1.2', '1.2.1', -1],
  // v 前缀清洗
  ['v1.4.7', '1.4.7', 0],
  ['V1.4.7', '1.4.7', 0],
  // 预发布段：正式版 > 预发布版
  ['1.4.7-alpha.3', '1.4.7', -1],
  ['1.4.8-alpha.3', '1.4.7', 1],   // 主版本高者胜，预发布不影响
  ['1.4.8-alpha.3', '1.4.8', -1],
  ['1.4.8', '1.4.8-alpha.3', 1],
  // 预发布段逐 identifier 比较
  ['1.4.8-alpha.3', '1.4.8-alpha.3', 0],
  ['1.4.8-alpha.3', '1.4.8-alpha.4', -1],
  ['1.4.8-alpha.10', '1.4.8-alpha.9', 1],  // 数字段按数值比（非字典序）
  ['1.4.8-alpha.3', '1.4.8-beta.1', -1],   // 字母段字典序 alpha < beta
  ['1.4.8-1', '1.4.8-alpha', -1],          // 数字段 < 字母段（semver 规范）
  ['1.4.8-alpha', '1.4.8-1', 1],
  ['1.4.8-alpha', '1.4.8-alpha.1', -1],    // 短段在前
  // 构建段不参与比较
  ['1.4.7-alpha.3+build.5', '1.4.7-alpha.3', 0],
  ['1.4.7+build.9', '1.4.7', 0],
  // 解析失败：失败方视为更旧（保守，防绕过闸门）
  ['', '1.4.7', -1],
  ['1.4.7', '', 1],
  ['abc', '1.4.7', -1],
  ['1.4.7', 'abc', 1],
  ['abc', 'def', 0], // 双双无效视为相等（均不可信，不误判更新）
];
for (const [v1, v2, expect] of cmpCases) {
  check(`compareVersions('${v1}','${v2}')`, compareVersions(v1, v2), expect);
}

// ===== parseSemver 无效输入返回 null =====
for (const bad of ['abc', '1.x.2', '1..2', '1.2.3.4', '1.4.7-', '.1.2', '', null, undefined]) {
  check(`parseSemver('${bad}') 为 null`, parseSemver(bad), null);
}
// 有效输入结构
const sv = parseSemver('v1.4.7-alpha.3');
check('parseSemver v1.4.7-alpha.3 major', sv && sv.major, 1);
check('parseSemver v1.4.7-alpha.3 patch', sv && sv.patch, 7);
check('parseSemver 预发布段数组', JSON.stringify(sv && sv.pre), JSON.stringify(['alpha', 3]));
check('parseSemver 缺段补 0', JSON.stringify(parseSemver('1.2')), JSON.stringify({ major: 1, minor: 2, patch: 0, pre: null }));

// ===== isValidVersion =====
const validCases = [
  ['1.4.7', true], ['1.2', true], ['v1.4.7-alpha.3', true], ['1.4.7-alpha', true],
  ['abc', false], ['1.2.3.4', false], ['', false], ['1.x.2', false],
];
for (const [v, expect] of validCases) {
  check(`isValidVersion('${v}')`, isValidVersion(v), expect);
}

// ===== formatReleaseNotes（T2.3：弹窗多行 notes，D1 原生弹窗） =====
check('formatReleaseNotes 空输入为空串', formatReleaseNotes(''), '');
check('formatReleaseNotes null 为空串', formatReleaseNotes(null), '');
check('formatReleaseNotes markdown 列表转圆点', formatReleaseNotes('- 修复筛选\n- 新增查询'), '• 修复筛选\n• 新增查询');
check('formatReleaseNotes * 列表转圆点', formatReleaseNotes('* 支持大毅换算'), '• 支持大毅换算');
check('formatReleaseNotes 跳过标题与分隔线', formatReleaseNotes('## 更新\n---\n- 修复'), '• 修复');
check('formatReleaseNotes 保留普通文本行', formatReleaseNotes('本次为常规维护版本'), '本次为常规维护版本');
check('formatReleaseNotes 跳过空行', formatReleaseNotes('- a\n\n\n- b'), '• a\n• b');
check('formatReleaseNotes 限 5 条', formatReleaseNotes('- 1\n- 2\n- 3\n- 4\n- 5\n- 6\n- 7'), '• 1\n• 2\n• 3\n• 4\n• 5');
const longLine = 'x'.repeat(80);
check('formatReleaseNotes 60 字截断加省略号', formatReleaseNotes(longLine), 'x'.repeat(60) + '…');
check('formatReleaseNotes CRLF 归一', formatReleaseNotes('- a\r\n- b'), '• a\n• b');

console.log(`\n测试结果: ${pass}/${pass + fail} PASS${fail === 0 ? ' ✓' : '，' + fail + ' FAIL ✗'}`);
process.exit(fail === 0 ? 0 : 1);
