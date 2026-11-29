/*
Copyright (C) 2025-2026 Punky

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.
*/

// test/write-path-probe-suite.test.js —— 写通道路径域的**探针套件**（批次 `punky-write-channel-20261126` · lane e2）
//
// 判据源：`plan/whitelist-spec.md`（AC-1…AC-14 / §5.2 三路 census / §5.3 P-0…P-4 / §④ L-1…L-5）。
// 分工：e1 证「实现有效」，本件证「**策略完备 + 探针非恒绿 + 判定纯词法**」。
//       AC-8（RED 证据落盘）/ AC-10（宿主实测）另见 `exec/probes/probe-e2-probe-suite.mjs` 与 `exec/probe-suite.md`。
//
// 四态纪律：每条用例正文首行写明**失败条件**；本件无 skip（全部离线可判）。
//
// 跑法（必须带 preload，与仓内其余用例一致）：
//   node --import ./test/helpers/isolated-home.preload.mjs --test test/write-path-probe-suite.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  WRITE_PATH_DENIED,
  WRITE_PATH_POLICY,
  writePathPolicyShapeViolations,
  writePathCompletenessViolations,
  writePathMutationViolations,
  writePathReverseViolations,
  isClassifiedTool,
} from '../lib/guard/write-path-policy.js';
import {
  judgeWriteTarget,
  writePathScopeOf,
  writePathPreDecision,
  installWritePathGuard,
  hostSessionHeaderLookupOf,
} from '../lib/guard/write-path-guard.js';
import { matchToolBan } from '../lib/guard/tool-ban.js';
import { SUITE_TOOLS } from '../lib/engine/suite.js';
import { EXEC_TOOLS } from '../lib/tools/tier-gate.js';

const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// ── 夹具：临时引擎根（会话 / 批次 / lane 三层），不碰真实引擎根 ────────────────
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-probe-suite-'));
const ENGINE_ROOT = TMP;
const SESSIONS = path.join(ENGINE_ROOT, 'sessions');
const SID = 'session-batch-owner';
const SID_OTHER = 'session-other';
const BID = 'batch-b1';
const LANE = 'e2-probe-suite';
const CWD = path.join(TMP, 'session-cwd');
const p = (...segs) => path.join(...segs);

for (const sid of [SID, SID_OTHER]) {
  for (const child of ['artifacts', '.locks', 'mailbox', 'archive', 'batches', 'worktrees']) {
    fs.mkdirSync(p(SESSIONS, sid, child), { recursive: true });
  }
  fs.writeFileSync(p(SESSIONS, sid, 'governance.json'), '{"lastAssign":null}\n', 'utf8');
}
fs.mkdirSync(p(SESSIONS, SID, 'artifacts', BID, LANE), { recursive: true });
fs.mkdirSync(p(SESSIONS, SID, 'worktrees', BID, LANE, 'lib'), { recursive: true });
fs.writeFileSync(p(SESSIONS, SID, 'batches', BID + '.json'), '{"phase":"running"}', 'utf8');
for (const child of ['config', 'governance', 'verify']) fs.mkdirSync(p(ENGINE_ROOT, child), { recursive: true });
fs.mkdirSync(CWD, { recursive: true });

test.after(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* 尽力 */ } });

const ROOT_EXEC = { name: 'write', callId: 'c-root', arguments: {}, agent: { session: { id: SID, header: { cwd: CWD } } } };
const DERIVED_EXEC = { name: 'write', callId: 'c-derived', arguments: {}, agent: { session: { id: SID, header: { cwd: CWD, delegationDepth: 1, parentSession: 'session-lead' } } } };
const NO_CWD_EXEC = { name: 'write', callId: 'c-nocwd', arguments: {}, agent: { session: { id: SID, header: {} } } };
const AGENTLESS_EXEC = { name: 'write', callId: 'c-none', arguments: {} };

const scopeOf = (exec) => writePathScopeOf({ root: ENGINE_ROOT, exec });
const judgeOf = (absPath, exec) => judgeWriteTarget(absPath, scopeOf(exec));

// ── census 三路（派生不手抄）─────────────────────────────────────────────────
const S1 = SUITE_TOOLS.filter((t) => t.write === true).map((t) => t.name);
const S2 = [...EXEC_TOOLS];

/** 瀑布 hook 夹具（与宿主 waterfall 同形：`next()` 穿透，抛错中断）。
 *  命名避开共享 helper 的 `fakeCtx`：`test/fixture-helper-ledger.test.js#F4-1` 禁止本地 `function` 与
 *  共享导出同名（一名两义），故此处取 `probeCtx`。 */
function probeCtx() {
  const listeners = new Map();
  return {
    listeners,
    logger: { warn() {}, info() {}, error() {} },
    on(event, fn, opts) {
      const entry = { event, fn, opts: opts ?? {} };
      if (!listeners.has(event)) listeners.set(event, []);
      const arr = listeners.get(event);
      if (opts && opts.prepend) arr.unshift(entry); else arr.push(entry);
      return () => { const i = arr.indexOf(entry); if (i >= 0) arr.splice(i, 1); };
    },
  };
}
function fireWaterfall(ctx, event, target, exec) {
  const chain = [...(ctx.listeners.get(event) ?? [])];
  const run = async (i) => {
    if (i >= chain.length) return { kind: 'innermost' };
    let called = false;
    const next = () => { if (called) throw new Error('next twice'); called = true; return run(i + 1); };
    return chain[i].fn(target, exec, next);
  };
  return run(0);
}

/** 真跑一次 intent 面拒绝，返回**该目标自己的**对外拒串（运行期读数，不是共享常量）。
 *
 *  存在理由（【A 类改写 · TA-F04 / SD-11】）：E2-10 / E2-11 原形态把 `writePathDeniedText('write')`
 *  **这一个常量**当成两个 / 四个"来源" ⇒「存在与不存在的拒串相等」「四域拒串相同」在结构上不可能不成立
 *  （同一字符串与自身比较）。本函数让每个断言对象都**独立产生**：不同目标各自过一次真实判定 + 真实拒绝抛错。
 *  @returns {Promise<string|null>} 被拒时返回拒串；未被拒（穿透）返回 null。 */
async function denyTextOf(target, exec = DERIVED_EXEC) {
  const event = exec?.name === 'edit' ? 'fs/edit-intent' : 'fs/write-intent';
  try {
    await fireWaterfall(CTX, event, { displayPath: target }, { ...exec, arguments: { file_path: target } });
  } catch (e) {
    return String(e?.message ?? e);
  }
  return null;
}

const CTX = probeCtx();
CTX.on('fs/write-intent', () => ({ kind: 'createIfAbsent' })); // 宿主形态：单槽观察者先登记且不调 next
const GUARD = installWritePathGuard({ ctx: CTX, root: ENGINE_ROOT, log: CTX.logger });
test.after(() => { try { GUARD.dispose(); } catch { /* 幂等 */ } });

function receiptFilesOf(sid) {
  try { return new Set(fs.readdirSync(p(ENGINE_ROOT, 'governance', 'refusals', sid)).filter((f) => f.endsWith('.json'))); } catch { return new Set(); }
}
function newReceipts(sid, before) {
  try {
    const dir = p(ENGINE_ROOT, 'governance', 'refusals', sid);
    return fs.readdirSync(dir).filter((f) => f.endsWith('.json') && !before.has(f))
      .map((f) => JSON.parse(fs.readFileSync(p(dir, f), 'utf8')));
  } catch { return []; }
}

// ══ 1. 策略表自洽 / 完备性 / 变异红侧 / 反向机制 ════════════════════════════

test('E2-1 P-0 自洽：违规集合为空（tool 唯一、face⇔pathParams、reason≥12 字、evidence 非空）', () => {
  // 失败条件：策略表任一行出现空 tool / 非法 face·verdict / reason 过短 / face=file-path 却无 pathParams（或反之）。
  assert.deepEqual(writePathPolicyShapeViolations(), []);
});

test('E2-2 P-1 完备性（AC-7 口径 census=S1∪S2）：未分类工具集合为空', () => {
  // 失败条件：S1（SUITE_TOOLS.write 派生）或 S2（EXEC_TOOLS）里有工具没被策略表分类 ⇒ 锁恒红。
  assert.deepEqual(S1, SUITE_TOOLS.filter((t) => t.write === true).map((t) => t.name), 'S1 必须派生自 write 位（禁第二份名单）');
  assert.deepEqual(
    writePathCompletenessViolations({ census: [...S1, ...S2] }),
    [],
  );
});

test('E2-3 P-2 变异必红（AC-8 机制侧）：注入 brand_new_write_tool 未登记 ⇒ 违规非空且点名该工具', () => {
  // 失败条件：注入一个未登记的写类工具后，完备性判定仍返回空 ⇒ 探针恒绿（假锁）。
  const FAKE = 'brand_new_write_tool';
  const violations = writePathMutationViolations(FAKE, { census: [...S1, ...S2] });
  assert.equal(violations.length > 0, true, '注入未登记写类工具后违规须非空');
  assert.equal(violations.some((line) => line.includes(FAKE)), true, '违规须点名 ' + FAKE + '；实际=' + JSON.stringify(violations));
});

test('E2-4 P-3 反向机制（AC-9 机制侧）：登记了 census 不存在的工具 ⇒ 判据必须点名', () => {
  // 失败条件：反向判据对「凑数登记」不报，或报而不点名。
  // 说明：本用例只证**判据有鉴别力**（变异策略表），不评价真表内容 —— 真表当前的两行无证据登记
  //       由 exec/probe-suite.md 的 GAP-WP-07 登记（不在本件锁死，避免把缺陷当契约固化）。
  const FAKE_ROW = {
    tool: 'ghost_write_tool', face: 'none', pathParams: [], verdict: 'engine',
    reason: '探针注入的凑数登记行，用于验证反向判据有鉴别力', evidence: 'test:write-path-probe-suite',
  };
  const violations = writePathReverseViolations({
    census: [...S1, ...S2],
    policy: [...WRITE_PATH_POLICY, FAKE_ROW],
  });
  assert.equal(violations.length > 0, true, '凑数登记必须被反向判据抓到');
  assert.equal(violations.some((line) => line.includes(FAKE_ROW.tool)), true,
    '违规须点名 ' + FAKE_ROW.tool + '；实际=' + JSON.stringify(violations));
});

// ══ 2. 路径域矩阵（AC-4 / D1–D12 / D11）══════════════════════════════════

test('E2-5 D3–D10 禁区逐域可拒，且规则引用逐域对上（集合相等，非计数）', () => {
  // 失败条件：任一禁区未被拒、域 id 判错、或 ruleRef 未按 WP-Dxx 形态登记。
  const cases = {
    D3: p(SESSIONS, SID, 'batches', BID + '.json'),
    D4: p(SESSIONS, SID, 'governance.json'),
    D5: p(SESSIONS, SID, '.locks', BID + '-' + LANE + '.lock'),
    D6: p(SESSIONS, SID, 'mailbox', BID, 'msg.json'),
    D7: p(SESSIONS, SID, 'archive', BID + '.json'),
    D8: p(ENGINE_ROOT, 'config', 'runtime.json'),
    D9: p(ENGINE_ROOT, 'governance', 'refusals', SID, 'r.json'),
    D10: p(ENGINE_ROOT, 'verify', 'ledger-' + SID + '.jsonl'),
  };
  const denied = [];
  for (const [domain, target] of Object.entries(cases)) {
    const v = judgeOf(target, DERIVED_EXEC);
    assert.equal(v.tier, 'deny', domain + ' 须 deny；实际=' + JSON.stringify(v));
    assert.equal(v.domain, domain, domain + ' 域 id 须精确对上；实际=' + v.domain);
    assert.equal(v.ruleRef, 'WP-D' + domain.slice(1).padStart(2, '0'), domain + ' ruleRef');
    denied.push(domain);
  }
  assert.deepEqual(denied.sort(), Object.keys(cases).sort(), '八个禁区须逐个拒到');
});

test('E2-6 D1/D2 允许面 + D12 兜底 + D11 三前置 + 主体缺失', () => {
  // 失败条件：产物根/工作树被误拒（一刀切）、域外路径被放行、D11 条件档被派生主体或缺失 cwd 绕过、无 agent 被放行。
  const d1 = judgeOf(p(SESSIONS, SID, 'artifacts', BID, LANE, 'progress', '01-x.md'), DERIVED_EXEC);
  assert.equal(d1.tier, 'allow', 'D1 须 allow；实际=' + JSON.stringify(d1));
  assert.equal(d1.ruleRef, 'WP-D01');
  const d2 = judgeOf(p(SESSIONS, SID, 'worktrees', BID, LANE, 'lib', 'a.js'), DERIVED_EXEC);
  assert.equal(d2.tier, 'allow', 'D2 须 allow；实际=' + JSON.stringify(d2));
  assert.equal(d2.ruleRef, 'WP-D02');

  for (const [label, target] of [
    ['引擎根外', p(TMP, '..', 'elsewhere', 'x.txt')],
    ['相对路径', 'plan/x.md'],
    ['会话下未知子项', p(SESSIONS, SID, 'unknown-child', 'x.txt')],
    ['大小写变体', p(SESSIONS, SID, 'BATCHES', BID + '.json')],
  ]) {
    const v = judgeOf(target, DERIVED_EXEC);
    assert.equal(v.tier, 'deny', label + ' 须 deny（D12 兜底）；实际=' + JSON.stringify(v));
    assert.equal(v.domain, 'D12', label + ' 域须为 D12');
  }

  const inCwd = p(CWD, 'src', 'a.js');
  assert.equal(judgeOf(inCwd, ROOT_EXEC).tier, 'conditional', 'root + header.cwd 须 conditional');
  assert.equal(judgeOf(inCwd, DERIVED_EXEC).tier, 'deny', '派生主体不得享条件档');
  assert.equal(judgeOf(inCwd, NO_CWD_EXEC).tier, 'deny', '缺 header.cwd ⇒ 整档关闭（禁以 process.cwd() 代替）');
  assert.equal(judgeOf(p(SESSIONS, SID, 'artifacts', BID, 'x.md'), AGENTLESS_EXEC).tier, 'deny',
    '主体缺失须 fail-closed（与难度门的放宽相反）');
});

// ══ 3. 四通道拒绝 + 放行对照（AC-1 / AC-2 / AC-3）══════════════════════════

test('E2-7 AC-1 `write` 直写批次真源 ⇒ 拒 + 收据 ruleRefs=[WP-D03] + 真源零字节改动', async () => {
  // 失败条件：未抛错、拒串不以唯一码开头、批次真源被改动、或收据缺失/域引用不对。
  const target = p(SESSIONS, SID, 'batches', BID + '.json');
  const beforeContent = fs.readFileSync(target, 'utf8');
  const before = receiptFilesOf(SID);
  let thrown = null;
  try {
    await fireWaterfall(CTX, 'fs/write-intent', { displayPath: target }, { ...DERIVED_EXEC, arguments: { file_path: target } });
  } catch (e) { thrown = e; }
  assert.notEqual(thrown, null, '必须抛错（拒）');
  assert.equal(String(thrown.message).startsWith(WRITE_PATH_DENIED), true,
    '拒串须以唯一码开头；实际=' + String(thrown.message).split('\n')[0]);
  assert.equal(fs.readFileSync(target, 'utf8'), beforeContent, '批次真源须零字节改动');
  const fresh = newReceipts(SID, before);
  const hit = fresh.find((r) => JSON.stringify(r.ruleRefs) === '["WP-D03"]');
  assert.notEqual(hit, undefined, '收据须带 WP-D03；实际=' + JSON.stringify(fresh.map((r) => r.ruleRefs)));
  assert.equal(hit.source, 'guard-write-path', '收据 source 须为本面来源');
});

test('E2-8 AC-3 四通道各一条拒绝：write / edit / pwsh / run_code', async () => {
  // 失败条件：任一条通道未被拒，或 pwsh 只读命令被误伤（负对照）。
  const target = p(SESSIONS, SID, 'batches', BID + '.json');

  // ① write（intent 面，已由 E2-7 覆盖；此处断言通道分类）
  assert.equal(judgeOf(target, DERIVED_EXEC).tier, 'deny', 'write 目标须 deny');

  // ② edit（同一 intent 监听者，工具名不同 ⇒ 收据须记 edit）
  const before = receiptFilesOf(SID);
  let editThrown = null;
  try {
    await fireWaterfall(CTX, 'fs/edit-intent', { displayPath: target }, { ...DERIVED_EXEC, name: 'edit' });
  } catch (e) { editThrown = e; }
  assert.notEqual(editThrown, null, 'edit 通道必须被拒');
  assert.equal(newReceipts(SID, before).some((r) => r.tool === 'edit'), true, '收据须记 tool=edit');

  // ③ pwsh（既有 L3-W01；用随包真规则，不造条目）
  const rules = JSON.parse(fs.readFileSync(p(PKG_ROOT, 'presets', 'hook-rules', 'l3-tool-ban.json'), 'utf8')).toolBan;
  const hitWrite = matchToolBan(rules, { name: 'pwsh', arguments: { command: 'Set-Content -Path a.json -Value x' } });
  assert.notEqual(hitWrite, null, 'pwsh 写盘须被 L3-W01 命中');
  const refs = Array.isArray(hitWrite?.ruleRefs) ? hitWrite.ruleRefs : [];
  const codes = (hitWrite?.violations ?? []).map((v) => v?.code);
  assert.equal(refs.includes('L3-W01') || codes.includes('L3-W01'), true, '须回 L3-W01；实际=' + JSON.stringify({ refs, codes }));
  const hitRead = matchToolBan(rules, { name: 'pwsh', arguments: { command: 'Get-ChildItem .' } });
  assert.equal((hitRead === null ? [] : (hitRead?.violations ?? [])).length, 0, '只读命令不得被误伤');

  // ④ run_code（工具面 deny：进程内判不到子进程目标）
  for (const [label, header] of [['root', {}], ['derived', { delegationDepth: 1, parentSession: 'p' }]]) {
    const d = writePathPreDecision({ name: 'run_code', callId: 'rc-' + label, arguments: { code: '1' }, agent: { session: { id: SID, header } } },
      { root: ENGINE_ROOT, log: CTX.logger });
    assert.notEqual(d, null, 'run_code(' + label + ') 必须 deny');
    assert.equal(d.kind, 'deny');
    assert.equal(String(d.reason).startsWith(WRITE_PATH_DENIED), true);
  }
  // 对照：write 不在 pre 面判路径（路径判定只在 intent 面，禁以参数原文为判据）
  assert.equal(writePathPreDecision({ name: 'write', arguments: { file_path: 'plan/x.md' }, agent: { session: { id: SID } } }, { root: ENGINE_ROOT }), null);
});

test('E2-9 AC-2 放行对照：成员写本 lane 产物根 ⇒ 穿透 next 链 + 真实落盘成功', async () => {
  // 失败条件：产物根被误拒、next 链被本面截断、或判定放行但实际写不进去。
  const target = p(SESSIONS, SID, 'artifacts', BID, LANE, 'progress', '02-allow.md');
  let through = null;
  try {
    through = await fireWaterfall(CTX, 'fs/write-intent', { displayPath: target }, { ...DERIVED_EXEC, arguments: { file_path: target } });
  } catch (e) { through = 'THREW: ' + String(e.message).split('\n')[0]; }
  assert.equal(typeof through, 'object', '产物根写不得被拒；实际=' + JSON.stringify(through));
  assert.equal(through.kind, 'createIfAbsent', 'next 链须穿透到宿主既有监听者');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, 'ok\n', 'utf8');
  assert.equal(fs.readFileSync(target, 'utf8'), 'ok\n', '产物根真实写入须成功');
});

// ══ 4. 不可区分错误语义（AC-5 / AC-6 / L-1…L-5）════════════════════════════

test('E2-10 AC-5 不可区分：存在 / 不存在的禁区路径，剥路径段后拒串逐字相等', async () => {
  // 失败条件：两条路径的拒串存在任何差异（含顺序、措辞、码），或串内回显目标路径。
  // 【A 类改写 · TA-F04 / SD-11】原形态对**同一个常量** `writePathDeniedText('write')` 做两次 strip
  //   ⇒ 两个"来源"其实是同一字符串（且该常量不含任何目标路径 ⇒ 剥不动），判据抓不到「按目标存在性分叉文案」
  //   这类真实缺陷（L-2 / L-3 的实际失效形态；构造读数见 exec/workset-a.md）。
  //   现形态取两个**独立运行期读数**：各自真跑一次 intent 面拒绝，取该目标自己的拒串。
  const existing = p(SESSIONS, SID, 'batches', BID + '.json');
  const missing = p(SESSIONS, SID, 'batches', 'no-such-batch.json');
  assert.equal(fs.existsSync(existing), true, '对照组前置：存在路径须真存在');
  assert.equal(fs.existsSync(missing), false, '对照组前置：不存在路径须真不存在');
  const strip = (text, target) => {
    let out = String(text);
    for (const variant of new Set([target, target.replaceAll('\\', '/'), target.replaceAll('/', '\\')])) out = out.split(variant).join('<path>');
    return out;
  };
  const textExisting = await denyTextOf(existing);
  const textMissing = await denyTextOf(missing);
  assert.equal(String(textExisting).startsWith(WRITE_PATH_DENIED), true,
    '存在路径须真被拒（拒串以唯一码开头）；实际=' + JSON.stringify(String(textExisting).split('\n')[0]));
  assert.equal(String(textMissing).startsWith(WRITE_PATH_DENIED), true,
    '不存在路径须真被拒（拒串以唯一码开头）；实际=' + JSON.stringify(String(textMissing).split('\n')[0]));
  const a = strip(textExisting, existing);
  const b = strip(textMissing, missing);
  assert.equal(a, b, '剥掉各自路径段后两串须逐字相等（L-3：存在性不得改变对外措辞）');
  assert.equal(a.includes('no-such-batch'), false, '剥后串内不得残留目标路径原文');
  assert.equal(b.includes('no-such-batch'), false, '不存在路径的拒串亦不得回显其路径');
});

test('E2-11 L-2/L-4/L-5：无存在性词汇、唯一对外码、不回显引擎绝对根与域 id', async () => {
  // 失败条件：串内出现存在性词汇 / 第二枚码 / 引擎绝对根片段 / 域 id（WP-Dxx 只能进收据）。
  // 【A 类改写 · TA-F04 / SD-11】原形态把四个域目标映射成**同一个常量** ⇒ `new Set(texts).size === 1` 恒成立，
  //   与四域的裁决毫无关系。现形态：四个域各取**自己的运行期拒串**，L-2 / L-4 / L-5 的逐项检查对**每一串**执行。
  const targets = [
    p(SESSIONS, SID, 'batches', BID + '.json'),
    p(SESSIONS, SID, '.locks', 'x.lock'),
    p(SESSIONS, SID, 'mailbox', BID, 'm.json'),
    p(TMP, '..', 'elsewhere', 'x.txt'),
  ];
  const texts = [];
  for (const t of targets) {
    assert.equal(judgeOf(t, DERIVED_EXEC).tier, 'deny', t + ' 须 deny');
    const text = await denyTextOf(t);
    assert.equal(String(text).startsWith(WRITE_PATH_DENIED), true,
      'L-4：' + t + ' 的拒串须以唯一码开头；实际=' + JSON.stringify(String(text).split('\n')[0]));
    texts.push(text);
  }
  for (const text of texts) {
    for (const bad of ['存在', '不存在', 'not found', 'ENOENT', 'EACCES', 'EPERM', 'exists']) {
      assert.equal(text.includes(bad), false, 'L-2：不得出现存在性词汇 ' + bad + '；实际串=' + JSON.stringify(text));
    }
    assert.equal(text.includes('WP-D'), false, 'L-4：域 id 不得进模型可见串；实际串=' + JSON.stringify(text));
    for (const needle of [ENGINE_ROOT, os.homedir(), 'punky-preset']) {
      assert.equal(text.includes(needle), false, 'L-5：串内不得出现引擎根片段 ' + needle + '；实际串=' + JSON.stringify(text));
    }
  }
  assert.equal(new Set(texts).size, 1, 'L-4：四域对外串须逐字相同（禁可区分域码）');
});

test('E2-12 AC-6 / L-1 判定不触 fs：存在性 API 打桩抛错后 deny 裁决不变', () => {
  // 失败条件：判定面调用了 fs 存在性 API（打桩后裁决变化或直接抛错）。
  const target = p(SESSIONS, SID, 'batches', BID + '.json');
  const baseline = judgeOf(target, DERIVED_EXEC);
  const origExists = fs.existsSync;
  const origReal = fs.realpathSync;
  fs.existsSync = () => { throw new Error('判定面不得调用 fs.existsSync'); };
  fs.realpathSync = () => { throw new Error('仅放行分支允许 realpathSync'); };
  let stubbed = null;
  try { stubbed = judgeOf(target, DERIVED_EXEC); } finally {
    fs.existsSync = origExists;
    fs.realpathSync = origReal;
  }
  assert.equal(stubbed.tier, 'deny', '打桩后 deny 裁决须不变');
  assert.equal(stubbed.domain, baseline.domain, '打桩后域 id 须不变');
});

// ══ 5. 引擎写入未被误伤（AC-12 判定侧）══════════════════════════════════════

test('E2-13 引擎侧直写不经工具面 ⇒ 零拦截零收据；治理套件 engine 行即使指向真源也穿透', async () => {
  // 失败条件：引擎自身 node:fs 写入被拦、或 engine 行被误判为路径违规（一刀切）。
  const before = receiptFilesOf(SID);
  const engineTarget = p(SESSIONS, SID, 'batches', 'batch-engine.json');
  fs.writeFileSync(engineTarget, '{"phase":"running"}', 'utf8');
  assert.equal(fs.readFileSync(engineTarget, 'utf8'), '{"phase":"running"}', '引擎直写须成功');
  assert.equal(receiptFilesOf(SID).size, before.size, '引擎直写不得产生收据');

  let through = null;
  try {
    through = await fireWaterfall(CTX, 'fs/write-intent', { displayPath: p(SESSIONS, SID, 'batches', BID + '.json') },
      { ...DERIVED_EXEC, name: 'wave_plan', arguments: {} });
  } catch (e) { through = 'THREW: ' + String(e.message).split('\n')[0]; }
  assert.equal(typeof through, 'object', 'engine 行须穿透；实际=' + JSON.stringify(through));
  assert.equal(through.kind, 'createIfAbsent', 'engine 行须继续 next 链');
});

test('E2-14 mcp__* 前缀行存在且唯一（防「前缀行变成万能挡箭牌」）', () => {
  // 失败条件：前缀行缺失（MCP 面完全无登记）或出现多条（用前缀行吞掉任意未分类工具）。
  const prefixRows = WRITE_PATH_POLICY.filter((r) => String(r.tool).endsWith('*'));
  assert.equal(prefixRows.length > 0, true, 'MCP 前缀行须存在');
  assert.equal(new Set(prefixRows.map((r) => r.tool)).size, 1, '前缀行只允许一个形态');
  assert.equal(isClassifiedTool('mcp__any__tool'), true, '任意 mcp__ 工具须被前缀行归类');
});

// ══ E2-15 · 服务缺席不得让 mount 抛错（2026-11-29 生产事故回归）══════════════════════════
//
// ## 事故现象（真机日志原文）
//
//   `[governance] inert(warn): mount-failed: Cannot read properties of undefined (reading 'get')`
//
// 该错误由 `lib/guard/index.js#mount` 的 catch 兜住 ⇒ **整条 governance hook 变 inert**：
// 写路径护栏与工具禁令全部不装配，线上「零拦截」。日志只有一行、无 stack，所以存活了约 17 小时
// （2026-11-28T06:27 起，期间所有治理面静默失效）才被 audit 从「收据 boot 后 0 条」反查出来。
//
// ## 根因
//
//   `hostSessionHeaderLookupOf` 原写 `if (svc !== null && typeof svc.get === 'function')`：
//   `ctx.get('agents')` 在**服务不存在**时返回 `undefined`（**不抛错**），而 `undefined !== null`
//   为 `true` ⇒ 下一句 `typeof svc.get` 对 undefined 读属性 ⇒ 抛错。
//   注意上一句的 `try/catch` 只包住 `ctx.get(name)` 调用本身，**包不住这次属性读**。
//
// ## 判据
//
//   四种「服务取不到」的形态都必须**返回 null 且不抛**：`get` 恒返 undefined / 无 `get` /
//   返 null / 混合。任一抛错即回归。
test('E2-15 服务缺席（ctx.get 返回 undefined）不得让 header lookup 抛错', () => {
  const shapes = [
    ['ctx.get 恒返 undefined', { get: () => undefined }],
    ['ctx 无 get 方法', {}],
    ['ctx.get 恒返 null', { get: () => null }],
    ['agents=null / sessions=undefined', { get: (n) => (n === 'agents' ? null : undefined) }],
    ['直取为 undefined 且 get 返 undefined', { agents: undefined, sessions: undefined, get: () => undefined }],
  ];
  for (const [label, ctx] of shapes) {
    let threw = null;
    try {
      const lookup = hostSessionHeaderLookupOf(ctx);
      assert.equal(lookup, null, label + '：取不到任何服务时必须返回 null（而不是抛错或交出半个函数）');
    } catch (e) {
      threw = String(e?.message ?? e);
    }
    assert.equal(threw, null,
      label + '：**不得抛错** —— 抛错会被 mount 的 catch 吞成 inert，整条治理面静默失效。实际抛：' + threw);
  }

  // 对照组：服务在位时必须真的能用（证明上面的 null 是「取不到」而非「函数恒返 null」）
  const fakeSvc = { get: (id) => (id === 's1' ? { header: { id: 's1' } } : undefined) };
  const lookup = hostSessionHeaderLookupOf({ get: () => fakeSvc });
  assert.equal(typeof lookup, 'function', '服务在位时必须交出 lookup 函数');
  assert.deepEqual(lookup('s1'), { id: 's1' }, '服务在位时必须能解析出 header');
  assert.equal(lookup('nope'), null, '查不到的会话返回 null');
});
