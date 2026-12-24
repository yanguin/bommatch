const https = require('https');
const fs = require('fs');
const path = require('path');

// Gitee 仓库 version.txt 的 raw 地址（master 分支）
const REMOTE_RAW_URL = 'https://gitee.com/yanguin/bommatch/raw/master/version.txt';
// Gitee API 地址（raw 链接被拦截时的备用方案）
const REMOTE_API_URL = 'https://gitee.com/api/v5/repos/yanguin/bommatch/contents/version.txt?ref=master';

// 本地 version.txt 路径
const LOCAL_VERSION_PATH = path.join(__dirname, 'version.txt');

// 默认使用时长（秒），远程未返回时使用：8小时
const DEFAULT_DURATION = 8 * 60 * 60;

let startTime = null;
let checkTimer = null;
let onExpiredCallback = null;
let currentDuration = DEFAULT_DURATION; // 当前使用时长限制（秒）

/**
 * 解析版本号为结构化对象（对齐 huiyi ReleaseCheck.ParseVersion 的清洗规则）：
 * - 去 v/V 前缀
 * - 截断 `+build` 构建段
 * - 分离 `-pre` 预发布段（按 `.` 拆为 identifier 数组，纯数字段转 number）
 * - 主版本允许 x.y 或 x.y.z（缺段补 0），拒绝 4 段及以上/非数字段
 * @param {string} version - 版本号字符串
 * @returns {{major: number, minor: number, patch: number, pre: Array<number|string>|null}|null} 无效返回 null
 */
function parseSemver(version) {
  if (!version) return null;
  let s = String(version).trim();
  if (s.startsWith('v') || s.startsWith('V')) s = s.slice(1);
  const plusIdx = s.indexOf('+');
  if (plusIdx >= 0) s = s.slice(0, plusIdx); // 构建段不参与比较（semver 规范）
  const dashIdx = s.indexOf('-');
  let pre = null;
  if (dashIdx >= 0) {
    const preStr = s.slice(dashIdx + 1);
    if (!preStr) return null; // '1.4.7-' 空预发布段视为无效
    pre = preStr.split('.').map(x => /^\d+$/.test(x) ? parseInt(x, 10) : x);
    s = s.slice(0, dashIdx);
  }
  const parts = s.split('.');
  if (parts.length < 1 || parts.length > 3) return null;
  const nums = [];
  for (const p of parts) {
    if (!/^\d+$/.test(p)) return null;
    nums.push(parseInt(p, 10));
  }
  while (nums.length < 3) nums.push(0);
  return { major: nums[0], minor: nums[1], patch: nums[2], pre };
}

/**
 * 校验版本号格式（结构化解析：x.y / x.y.z / 带预发布段均有效）
 * @param {string} version - 版本号字符串
 * @returns {boolean}
 */
function isValidVersion(version) {
  return parseSemver(version) !== null;
}

/**
 * 解析 version.txt 内容（支持 JSON 和纯文本格式）
 * JSON 格式：{"version": "1.2.1", "duration": 16200, "enabled": true}
 * 纯文本格式：整行作为版本号
 * @param {string} content - 文件内容
 * @returns {{version: string, duration: number, enabled: boolean, message: string}|null} 解析失败返回 null
 */
function parseVersionFile(content) {
  const text = (content || '').trim();

  // 尝试 JSON 解析
  if (text.startsWith('{')) {
    try {
      const json = JSON.parse(text);
      return {
        version: json.version || '',
        duration: (typeof json.duration === 'number' && json.duration > 0)
          ? json.duration
          : DEFAULT_DURATION,
        enabled: json.enabled !== false, // 默认 true
        message: json.message || ''
      };
    } catch (e) {
      // JSON 解析失败，降级为纯文本
    }
  }

  // 纯文本格式：整行作为版本号
  // 如果内容包含 HTML 标签或多行，说明不是有效的版本文件
  if (text.includes('<') || text.includes('\n')) {
    return null;
  }

  return {
    version: text,
    duration: DEFAULT_DURATION,
    enabled: true,
    message: ''
  };
}

/**
 * 读取本地 version.txt
 * @returns {{version: string, duration: number, enabled: boolean, message: string}}
 */
function readLocalVersion() {
  try {
    const content = fs.readFileSync(LOCAL_VERSION_PATH, 'utf8');
    const parsed = parseVersionFile(content);
    return parsed || { version: '', duration: DEFAULT_DURATION, enabled: true, message: '' };
  } catch (e) {
    return { version: '', duration: DEFAULT_DURATION, enabled: true, message: '' };
  }
}

/**
 * 比较两个语义化版本号（支持预发布段，semver 规范语义）：
 * - 主版本（major.minor.patch）逐段数值比较
 * - 相等时：正式版 > 预发布版（1.4.8-alpha.3 < 1.4.8）
 * - 两个预发布段逐 identifier 比较：数字段按数值、字母段按字典序、数字段 < 字母段、短段在前
 * - 一方解析失败：失败方视为更旧（保守，防绕过闸门）
 * @param {string} v1 - 版本号 A
 * @param {string} v2 - 版本号 B
 * @returns {number} 1 if v1 > v2, -1 if v1 < v2, 0 if equal
 */
function compareVersions(v1, v2) {
  const a = parseSemver(v1);
  const b = parseSemver(v2);
  if (!a && !b) return 0;
  if (!a) return -1;
  if (!b) return 1;
  for (const k of ['major', 'minor', 'patch']) {
    if (a[k] !== b[k]) return a[k] < b[k] ? -1 : 1;
  }
  // 主版本相等：无预发布段的更大
  if (a.pre === null && b.pre === null) return 0;
  if (a.pre === null) return 1;
  if (b.pre === null) return -1;
  for (let i = 0; i < Math.max(a.pre.length, b.pre.length); i++) {
    const x = a.pre[i];
    const y = b.pre[i];
    if (x === undefined) return -1; // 短段在前（1.4.8-alpha < 1.4.8-alpha.1）
    if (y === undefined) return 1;
    const xn = typeof x === 'number';
    const yn = typeof y === 'number';
    if (xn && yn) { if (x !== y) return x < y ? -1 : 1; }
    else if (xn) return -1; // 数字段 < 字母段（semver 规范）
    else if (yn) return 1;
    else if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
}

// 重定向与响应体上限（防止循环 302 / 超大响应耗尽内存）
const MAX_REDIRECTS = 5;
const MAX_RESPONSE_BYTES = 1024 * 1024;

/**
 * HTTPS GET 请求（支持同协议重定向，带 User-Agent；所有异常收敛进 callback）
 * 仅允许 https：重定向落到 http/file 等非 HTTPS 时返回错误而非同步抛出，
 * 使 checkLicense 能继续回落 Gitee API 备用链，不影响应用启动。
 * @param {string} url - 请求地址
 * @param {Function} callback - 回调 (err, data, statusCode)
 * @param {number} [redirectsLeft] - 剩余重定向次数
 */
function httpGet(url, callback, redirectsLeft) {
  const left = typeof redirectsLeft === 'number' ? redirectsLeft : MAX_REDIRECTS;
  let done = false; // 防止超时 destroy 触发的 error 事件导致 callback 二次调用
  const finish = (err, data, status) => {
    if (done) return;
    done = true;
    callback(err, data, status);
  };

  let target;
  try {
    target = new URL(String(url || ''), REMOTE_RAW_URL);
    if (target.protocol !== 'https:') {
      finish(new Error('仅允许 HTTPS 请求: ' + target.protocol), null, null);
      return;
    }
  } catch (e) {
    finish(e, null, null);
    return;
  }

  const options = {
    headers: {
      'User-Agent': 'BOMMatch/1.0 (Electron Desktop App)'
    }
  };

  let req;
  try {
    req = https.get(target.href, options, (res) => {
      // 处理 3xx 重定向（相对 location 基于当前 URL 解析，跳转 ≤5 次且不得降级到非 HTTPS）
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        done = true; // 父请求已移交，避免其后续 error 二次回调
        if (left <= 0) {
          callback(new Error('重定向次数超过 ' + MAX_REDIRECTS + ' 次'), null, null);
          return;
        }
        let next;
        try { next = new URL(res.headers.location, target.href); } catch (e) { callback(e, null, null); return; }
        if (next.protocol !== 'https:') {
          callback(new Error('拒绝非 HTTPS 重定向: ' + next.protocol), null, null);
          return;
        }
        httpGet(next.href, callback, left - 1);
        return;
      }
      let data = '';
      let bytes = 0;
      res.on('data', chunk => {
        bytes += chunk.length;
        if (bytes > MAX_RESPONSE_BYTES) {
          res.destroy();
          finish(new Error('响应体超过 1MB 上限'), null, null);
          return;
        }
        data += chunk;
      });
      res.on('end', () => finish(null, data, res.statusCode));
      res.on('error', err => finish(err, null, null));
    });
  } catch (e) {
    finish(e, null, null);
    return;
  }

  req.on('error', err => finish(err, null, null));
  // 10秒超时
  req.setTimeout(10000, () => {
    req.destroy();
    finish(new Error('timeout'), null, null);
  });
}

/**
 * 从 Gitee API 获取 version.txt 内容（备用方案）
 * API 返回 JSON，content 字段为 base64 编码
 * @param {Function} callback - 回调 (err, content)
 */
function fetchViaApi(callback) {
  httpGet(REMOTE_API_URL, (err, data, statusCode) => {
    if (err || statusCode !== 200) {
      callback(new Error('api failed'), null);
      return;
    }
    try {
      const json = JSON.parse(data);
      if (json.content && json.encoding === 'base64') {
        const content = Buffer.from(json.content, 'base64').toString('utf8');
        callback(null, content);
      } else {
        callback(new Error('invalid api response'), null);
      }
    } catch (e) {
      callback(e, null);
    }
  });
}

/**
 * 检查版本与授权状态（联网请求 gitee version.txt，与本地比对）
 * @returns {Promise<{enabled: boolean, needsUpdate: boolean, message: string, duration: number, localVersion: string, remoteVersion: string}>}
 */
function checkLicense() {
  return new Promise((resolve) => {
    const local = readLocalVersion();

    // 第一步：尝试 raw 链接
    httpGet(REMOTE_RAW_URL, (err, data, statusCode) => {
      const tryParseRemote = (content) => {
        const remote = parseVersionFile(content);

        // 解析失败或版本号无效（可能是 HTML 验证页面）
        if (!remote || !isValidVersion(remote.version)) {
          return null;
        }
        return remote;
      };

      // raw 链接成功且内容有效
      if (!err && statusCode === 200) {
        const remote = tryParseRemote(data);
        if (remote) {
          resolveResult(remote);
          return;
        }
      }

      // 第二步：raw 失败或内容无效，尝试 Gitee API
      fetchViaApi((apiErr, apiContent) => {
        if (!apiErr && apiContent) {
          const remote = tryParseRemote(apiContent);
          if (remote) {
            resolveResult(remote);
            return;
          }
        }

        // 两种方式都失败
        resolve({
          enabled: false,
          needsUpdate: false,
          message: '无法连接到服务器验证版本，请检查网络后重试',
          duration: DEFAULT_DURATION,
          localVersion: local.version,
          remoteVersion: ''
        });
      });
    });

    /**
     * 根据远程版本信息返回结果
     * @param {{version: string, duration: number, enabled: boolean, message: string}} remote
     */
    function resolveResult(remote) {
      // 检查总开关：enabled 为 false 时，所有版本均不可用
      if (!remote.enabled) {
        resolve({
          enabled: false,
          needsUpdate: false,
          message: remote.message || '该软件暂不可使用',
          duration: DEFAULT_DURATION,
          localVersion: local.version,
          remoteVersion: remote.version
        });
        return;
      }

      // 比较版本号：本地版本 < 远程版本 → 需要更新
      if (compareVersions(local.version, remote.version) < 0) {
        resolve({
          enabled: false,
          needsUpdate: true,
          message: `当前版本不是最新的，请更新到最新版本后再使用。\n当前版本：${local.version}\n最新版本：${remote.version}`,
          duration: DEFAULT_DURATION,
          localVersion: local.version,
          remoteVersion: remote.version
        });
        return;
      }

      // 版本通过，正常启动（使用远程返回的使用时长）
      resolve({
        enabled: true,
        needsUpdate: false,
        message: '软件可用',
        duration: remote.duration,
        localVersion: local.version,
        remoteVersion: remote.version
      });
    }
  });
}

/**
 * 开始使用时长计时
 * @param {number} duration - 使用时长限制（秒）
 * @param {Function} onExpired - 过期回调
 */
function startUsageTimer(duration, onExpired) {
  startTime = Date.now();
  onExpiredCallback = onExpired;
  currentDuration = (typeof duration === 'number' && duration > 0) ? duration : DEFAULT_DURATION;

  // 计算检查间隔：时长较短时缩短检查周期（最少5秒，最多60秒）
  const interval = Math.min(60000, Math.max(5000, currentDuration * 1000 / 60));

  checkTimer = setInterval(() => {
    const elapsed = Date.now() - startTime;
    if (elapsed >= currentDuration * 1000) {
      stopUsageTimer();
      if (onExpiredCallback) onExpiredCallback();
    }
  }, interval);
}

/**
 * 停止计时
 */
function stopUsageTimer() {
  if (checkTimer) {
    clearInterval(checkTimer);
    checkTimer = null;
  }
}

/**
 * 获取剩余使用时间（格式化为 时:分:秒）
 */
function getRemainingTimeFormatted() {
  if (!startTime) return '00:00:00';
  const elapsed = Date.now() - startTime;
  const remaining = Math.max(0, currentDuration * 1000 - elapsed);
  const totalSec = Math.floor(remaining / 1000);
  const h = String(Math.floor(totalSec / 3600)).padStart(2, '0');
  const m = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
  const s = String(totalSec % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

/**
 * 格式化 release notes 为弹窗多行文本（对齐方案 T2.3，D1 钦定原生弹窗多行）：
 * - markdown 列表行（"- " / "* "）转 "• " 圆点；其余非空行原样保留
 * - 跳过空行 / 标题行（#）/ 分隔线（---）
 * - 最多 5 条，每条超 60 字截断加 …
 * @param {string} raw - info.releaseNotes 原文（latest.yml 或 release body，markdown）
 * @returns {string} 适合拼进 dialog.message 的多行文本；无有效内容返回 ''
 */
function formatReleaseNotes(raw) {
  const MAX_LINES = 5;
  const MAX_CHARS = 60;
  const lines = String(raw || '')
    .split(/\r?\n/)
    .map(s => s.trim())
    .filter(s => s && !/^#{1,6}\s/.test(s) && s !== '---');
  const out = [];
  for (const line of lines) {
    const text = /^[-*]\s+/.test(line) ? '• ' + line.replace(/^[-*]\s+/, '') : line;
    out.push(text.length > MAX_CHARS ? text.slice(0, MAX_CHARS) + '…' : text);
    if (out.length >= MAX_LINES) break;
  }
  return out.join('\n');
}

module.exports = {
  checkLicense,
  startUsageTimer,
  stopUsageTimer,
  getRemainingTimeFormatted,
  compareVersions,
  parseSemver,
  isValidVersion,
  formatReleaseNotes,
  DEFAULT_DURATION
};
