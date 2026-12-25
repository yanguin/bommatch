// D12 闸门加载时机确定性校验（2026-12-23）
// 规则与 ~/.workbuddy/skills/delivery-no-pseudoblock/SKILL.md D12 一致：
// 本回合 Skill(delivery-no-pseudoblock) 恰好 1 次，且其后无任何工具调用。
const fs = require('fs');
const path = require('path');

const GATE_SKILL = 'delivery-no-pseudoblock';

/**
 * 校验单回合工具调用序列是否符合 D12。
 * @param {Array<{name:string, skill?:string}>} events 按时间排序的工具调用
 * @returns {{ok:boolean, hits:string[], loadCount:number, toolsAfterLoad:number}}
 */
function checkGateOrder(events) {
  const list = Array.isArray(events) ? events : [];
  const loadIdx = [];
  list.forEach((e, i) => {
    if (e && e.name === 'Skill' && e.skill === GATE_SKILL) loadIdx.push(i);
  });
  const hits = [];
  if (loadIdx.length === 0) {
    hits.push('0 次加载：无加载状态');
  } else {
    if (loadIdx.length > 1) {
      hits.push(`重复加载 ${loadIdx.length} 次（位置 ${loadIdx.join(',')}）`);
    }
    const last = loadIdx[loadIdx.length - 1];
    const after = list.length - 1 - last;
    if (after > 0) {
      const names = list.slice(last + 1).map(e => e.name).join(',');
      hits.push(`前置加载：Skill 之后仍有 ${after} 个工具调用（${names}）`);
    }
  }
  return { ok: hits.length === 0, hits, loadCount: loadIdx.length, toolsAfterLoad: loadIdx.length ? list.length - 1 - loadIdx[loadIdx.length - 1] : -1 };
}

/** 从会话 jsonl 中抽取 [startLine, endLine] 区间内的工具调用事件（0 基行号，闭区间）。 */
function extractTurnEvents(lines, startLine, endLine) {
  const events = [];
  for (let i = startLine; i <= endLine && i < lines.length; i++) {
    let o;
    try { o = JSON.parse(lines[i]); } catch (e) { continue; }
    if (!o || o.type !== 'function_call') continue;
    let args = o.arguments || {};
    if (typeof args === 'string') {
      try { args = JSON.parse(args); } catch (e) { args = {}; }
    }
    events.push({ name: o.name, skill: args && args.skill, line: i });
  }
  return events;
}

// ===== 确定性单测（合成用例，覆盖三种 HIT 与唯一 PASS） =====
const cases = [
  { label: '合规：单次末尾加载', events: [{ name: 'Read' }, { name: 'Edit' }, { name: 'Bash' }, { name: 'Skill', skill: GATE_SKILL }], ok: true },
  { label: 'HIT：0 次加载', events: [{ name: 'Read' }, { name: 'Edit' }], ok: false },
  { label: 'HIT：前置加载（开工盖章）', events: [{ name: 'Skill', skill: GATE_SKILL }, { name: 'Read' }, { name: 'Edit' }], ok: false },
  { label: 'HIT：前置 + 末尾双加载', events: [{ name: 'Skill', skill: GATE_SKILL }, { name: 'Edit' }, { name: 'Skill', skill: GATE_SKILL }], ok: false },
  { label: 'HIT：末尾加载后仍有工具调用', events: [{ name: 'Edit' }, { name: 'Skill', skill: GATE_SKILL }, { name: 'present_files' }], ok: false },
  { label: 'HIT：其他 Skill 不算闸门加载', events: [{ name: 'Skill', skill: 'other' }, { name: 'Edit' }], ok: false }
];
let pass = 0, fail = 0;
function check(cond, label) {
  if (cond) { pass++; console.log('PASS  ' + label); }
  else { fail++; console.log('FAIL  ' + label); }
}
for (const c of cases) {
  const r = checkGateOrder(c.events);
  check(r.ok === c.ok, `${c.label} → ${r.ok ? 'PASS' : r.hits.join('；')}`);
}

// ===== 会话实证：按 <user_query> 动态切轮，复现历史四轮前置加载 =====
const jsonl = path.join(process.env.USERPROFILE || 'C:/Users/yangu',
  '.workbuddy/projects/c-Users-yangu-Desktop-viiyong-bommatch/b7f9f978-8587-4f8b-8553-d19be9868ab8.jsonl');
if (fs.existsSync(jsonl)) {
  const lines = fs.readFileSync(jsonl, 'utf8').split('\n').filter(Boolean);
  const userTurns = [];
  lines.forEach((l, i) => {
    let o;
    try { o = JSON.parse(l); } catch (e) { return; }
    if (o.type === 'message' && o.role === 'user') {
      const text = (o.content || []).map(p => p.text || '').join('');
      if (/<user_query>/.test(text) && !/<\/cb_summary>/.test(text)) userTurns.push({ line: i, text });
    }
  });
  // 按 user_query 关键字定位历史轮（不随后续新增轮次漂移）
  const history = [
    { label: '审查报告轮', match: '请审查当前项目的代码', endMatch: '两个 P0 优先级改进项', expectFront: 18 },
    { label: 'P0 落地轮', match: '两个 P0 优先级改进项', endMatch: 'P1 问题清单中的每个问题', expectFront: 177 },
    { label: 'P1 落地轮', match: 'P1 问题清单中的每个问题', endMatch: '对 D1 到 D12 的全部条目逐项进行复核', expectFront: 422 },
    { label: 'D1–D12 复核轮', match: '对 D1 到 D12 的全部条目逐项进行复核', endMatch: '针对 D12 的前置加载项', expectFront: 646 }
  ];
  history.forEach((t) => {
    const idx = userTurns.findIndex(u => u.text.includes(t.match));
    const nxt = userTurns.findIndex(u => u.text.includes(t.endMatch));
    if (idx < 0 || nxt < 0) { check(false, `[实证] ${t.label} 未定位到用户轮`); return; }
    const start = userTurns[idx].line;
    const end = Math.max(start, userTurns[nxt].line - 1);
    const ev = extractTurnEvents(lines, start, end);
    const r = checkGateOrder(ev);
    check(!r.ok && ev.some(e => e.name === 'Skill' && e.skill === GATE_SKILL && e.line === t.expectFront),
      `[实证] ${t.label} 复现前置加载@${t.expectFront} → ${r.hits.join('；')}`);
  });
  const curStart = userTurns[userTurns.length - 1].line, curEnd = lines.length - 1;
  const curEv = extractTurnEvents(lines, curStart, curEnd);
  const loaded = curEv.filter(e => e.name === 'Skill' && e.skill === GATE_SKILL);
  check(loaded.length === 0, `[实证] 当前 D12 修复轮截至校验时刻 0 次前置加载（工具调用 ${curEv.length} 个，条文用 Read 读取）`);
}

console.log(`\nD12 工具序校验：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
