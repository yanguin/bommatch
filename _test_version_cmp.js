// _test_version_cmp.js — license-checker 版本解析与比较回归测试
// 对齐 huiyi ReleaseCheck.ParseVersion / IsNewer 语义（v 前缀、预发布段、严格比较、失败不误判）
const { compareVersions, parseSemver, isValidVersion } = require('./license-checker');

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

console.log(`\n测试结果: ${pass}/${pass + fail} PASS${fail === 0 ? ' ✓' : '，' + fail + ' FAIL ✗'}`);
process.exit(fail === 0 ? 0 : 1);
