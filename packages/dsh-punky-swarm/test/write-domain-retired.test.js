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

// test/write-domain-retired.test.js —— 「成员声明写域」**拆除后不变量**（批次
//   `punky-writedomain-retire-20261130` · lane `e1-retire-d13`）。
//
// 判据源：`plan/retire-plan.md` §1.1（撤到什么程度：无模块 / 无读方 / 无入口）+ §1.3②（RET-1…RET-5），
//   验收项 AC-WR-1 / AC-WR-2 / AC-WR-3 / AC-WR-4 / AC-WR-6（行为侧）/ AC-WR-7。
//
// 为什么需要这一件（而不是把原判据改写成「不再放行」）：撤机制 ≠ 关效果。
//   留「字段在、恒不生效」的半残形态，下一任读到字段会以为这是**可用能力**（本仓
//   `verdict:'domain'` 的 `unenforced` 诚实标签就是同一类假面的返工代价）。本件**不验**「D13 行为正确」
//   —— 机制已不存在，验它等于验一个幽灵；本件验**拆干净**：模块不在场、读方零命中、入口零声明、
//   边界没被顺手放宽、残留死键无读方。
//
// 五例与判据的对应（逐条可核，无 skip、每条首行写失败条件）：
//   RET-1 无模块   → AC-WR-1
//   RET-2 无读方   → AC-WR-2（`lib/**` 源件面四个词零命中，**含注释**）
//   RET-3 无入口   → AC-WR-3（参数面）+ AC-WR-4（execute 不落键、参数被忽略）
//   RET-4 不放宽   → AC-WR-7（派生会话写仓内仍 D12；镜像对：D1/D2 仍 allow）
//   RET-5 死键惰性 → AC-WR-6 的行为侧（残留键不改判定 / 声明改写不再被 D-3 拒 / 装配面仍拒 / D-2 仍在）
//
// 跑法（必须带 preload，与仓内其余用例一致）：
//   node --import ./test/helpers/isolated-home.preload.mjs --test test/write-domain-retired.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { judgeWriteTarget, writePathScopeOf, installWritePathGuard } from '../lib/guard/write-path-guard.js';
import { createStore } from '../lib/state/store.js';
import { createTools } from '../lib/tools/register.js';
import { buildWavePlan } from '../lib/wave-plan.js';
import { registerCorePort, unregisterCorePort } from '../lib/core-ports.js';
import { collectSourceFiles } from '../scripts/lib/source-face.mjs';
import { assessC } from './helpers/gate-fixture.mjs';

const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const p = (...segs) => path.join(...segs);

/** 全部临时根在此登记，`test.after` 统一清理（不留台面）。 */
const TMP_ROOTS = [];
const tempRoot = (prefix) => {
  const root = fs.mkdtempSync(p(os.tmpdir(), prefix));
  TMP_ROOTS.push(root);
  return root;
};
test.after(() => {
  for (const root of TMP_ROOTS) { try { fs.rmSync(root, { recursive: true, force: true }); } catch { /* 尽力 */ } }
});

const SESS_ID = 'sess-retired-owner';
const OWNER = SESS_ID;                    // 批归属（Leader）会话
const WORKER = 'sess-retired-worker';     // 成员（派生）会话
const SESS = { agent: { session: { id: SESS_ID } } };

/** 派生（成员）会话 —— `delegationDepth:1` + `parentSession` ⇒ `isChildSession` 为真。 */
const workerExec = (repoCwd) => ({
  name: 'write', callId: 'c-retired-worker', arguments: {},
  agent: { session: { id: WORKER, header: { cwd: repoCwd, delegationDepth: 1, parentSession: OWNER } } },
});

/** 三层合规批（含 audit 层 ⇒ 必须随批带装配声明；与既有建批用例同形，避免被别的门抢答）。 */
const ASSEMBLY = { auditLane: 'a1' };
function threeTier() {
  return [
    { id: 'p1', layer: 'plan', role: 'designer', produce: ['plan/spec.md'], cmd: 'spec' },
    { id: 'e1', layer: 'exec', role: 'coder', consume: ['plan/spec.md'], outputs: ['exec/e1.md'], deps: ['p1'], cmd: 'code' },
    { id: 'a1', layer: 'audit', role: 'supervisor', consume: ['plan/spec.md', 'exec/e1.md'], produce: ['audit/a.md'], deps: ['e1'], cmd: 'accept' },
  ];
}

/** 真 store + 已派发成员：只造本件需要的那一份批真源（D1/D2 的「本批」判据要读它）。 */
function storeWithDispatchedLane(batchId) {
  const root = tempRoot('wd-retired-');
  const store = createStore(root);
  store.createBatch(OWNER, {
    batchId, wavePlan: buildWavePlan({ batchId, tasks: [{ id: 'l1' }] }), phase: 'running',
  });
  store.appendEvent(OWNER, batchId, 'member.dispatch', { lane: 'l1', workerSessionId: WORKER });
  return { root, store, batchFile: p(root, 'sessions', OWNER, 'batches', batchId + '.json') };
}

// ══ 1. 无模块 ═══════════════════════════════════════════════════════════════════

test('RET-1 无模块：D13 的读侧单点文件不在场（不是「保留但不引用」）', () => {
  // 失败条件：`lib/state/write-domain.js` 仍在场 —— 「保留备用」正是被否决的半残形态：
  //   文件在，下一任会把它读成可用能力（判据源 §1.1 第 1 条）。
  const rel = 'lib/state/write-domain.js';
  assert.equal(fs.existsSync(p(PKG_ROOT, rel)), false,
    rel + ' 在撤回后必须**不在场**（存在即半残：留着=留着一条看起来可用的能力面）');
});

// ══ 2. 无读方 ═══════════════════════════════════════════════════════════════════

test('RET-2 无读方：lib 源件面（collectSourceFiles 单点同口径）对四个词零命中', () => {
  // 失败条件：`writeDomain` / `WRITE_DOMAIN` / `write-domain` / `D13` 任一在 `lib/**` 的
  //   `.ts/.js/.mjs` 里出现 —— **注释也算**：注释残留会让下一任以为机制还在（判据源 §1.1 第 2 条）。
  // 扫描面单点：`scripts/lib/source-face.mjs#collectSourceFiles`（与 `check-vocab-counts` 同一口径，
  //   不在这里写第二份排除表：两份面各自漂移正是该单点被上提的原因）。
  const files = collectSourceFiles(PKG_ROOT);
  assert.ok(files.length > 0, '前置：源件面不得为空（空面会让本用例恒真 = 假绿）');
  const patterns = [/writeDomain/, /WRITE_DOMAIN/, /write-domain/, /D13/];
  const hits = [];
  for (const abs of files) {
    const text = fs.readFileSync(abs, 'utf8');
    for (const re of patterns) {
      const m = re.exec(text);
      if (m !== null) hits.push(path.relative(PKG_ROOT, abs).split(path.sep).join('/') + ' :: ' + m[0]);
    }
  }
  assert.deepEqual(hits, [], 'lib 源件面不得残留 D13 任意形态（含注释）；实测命中=' + hits.join(' | '));
});

// ══ 3. 无入口 ═══════════════════════════════════════════════════════════════════

test('RET-3 无入口：wave_plan 参数面无该键，且传了也不落键（参数被忽略而非被解释）', async () => {
  // 失败条件（双侧）：
  //   ① 参数面仍有该键 ⇒ 调用方（含模型）会以为这是一条可用通道；
  //   ② 传了之后批次 JSON 出现该键 ⇒ 参数被「解释」进真源（说明某处仍在落键）。
  const root = tempRoot('wd-retired-entry-');
  const store = createStore(root);
  const logger = { info() {}, debug() {}, error() {}, warn() {} };
  const ctx = { tools: { register() {}, guard() {} }, logger };
  const { tools } = createTools(ctx, { store, root });
  const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
  const wavePlan = byName.wave_plan;
  assert.ok(wavePlan !== undefined && typeof wavePlan.execute === 'function', '前置：wave_plan 工具须在建批面上');

  // ① 参数面（`hasOwnProperty` 直读 + 字面量化两侧都判：只判其一会漏掉嵌套位）
  assert.equal(Object.prototype.hasOwnProperty.call(wavePlan.parameters, 'writeDomain'), false,
    'wave_plan 参数面不得声明 writeDomain（AC-WR-3）');
  assert.equal(JSON.stringify(wavePlan.parameters).includes('writeDomain'), false,
    '参数面（含任意嵌套层）不得出现该键名');

  // ② execute 传该键 ⇒ 忽略
  //    wave_plan 属 C 档动作 ⇒ 先落「已评估为 C」，否则被档位门抢答、拿不到被检面。
  assessC(store, SESS_ID, { rationale: 'fixture：RET-3 建批面（撤 D13 后入参零感知）' });
  const out = await wavePlan.execute({
    batchId: 'b-ret3', tasks: threeTier(), assembly: ASSEMBLY, writeDomain: { roots: ['lib'] },
  }, SESS);
  assert.equal(out.batchId, 'b-ret3', '参数被忽略 ⇒ 建批照常成功');
  const raw = JSON.parse(fs.readFileSync(p(root, 'sessions', SESS_ID, 'batches', 'b-ret3.json'), 'utf8'));
  assert.equal(Object.prototype.hasOwnProperty.call(raw, 'writeDomain'), false,
    '批次真源不得落该键（AC-WR-4：参数不落键、不生效）');
  assert.deepEqual(Object.keys(raw.lanes).sort(), ['a1', 'e1', 'p1'], 'lanes 须正常落盘（未受多余入参影响）');
});

// ══ 4. 不放宽 ═══════════════════════════════════════════════════════════════════

test('RET-4 不放宽：派生会话写仓内仍 D12 deny，且 D1/D2 允许面未被误伤（镜像对）', () => {
  // 失败条件（**双侧**，缺一即失去鉴别力）：
  //   ① 任一条仓内/禁区/仓外路径被 allow ⇒ 撤机制变成了「顺手放宽」（撤的是机制，不是边界）；
  //   ② D1/D2 反而被拒 ⇒ 撤过头（把「成员唯一可达的两条通道」一起删了）。
  // 为什么必须成对：只断言 ① 时「一律拒」也能绿；只断言 ② 时「一律放（D13 换了块牌子）」也能绿。
  const { root } = storeWithDispatchedLane('b-ret4');
  const repo = p(root, 'repo');
  fs.mkdirSync(repo, { recursive: true });
  const scope = writePathScopeOf({ root, exec: workerExec(repo) });
  assert.equal(Object.prototype.hasOwnProperty.call(scope, 'writeDomain'), false,
    'scope 面已无 writeDomain 字段（读方为零的结构证据，AC-WR-2 的结构侧）');

  // ② 允许面（阴性对照）：D1 产物域 / D2 工作树域仍 allow —— 撤回后成员唯一可达的两条通道
  const allowed = [
    ['D1 产物根', p(root, 'sessions', OWNER, 'artifacts', 'b-ret4', 'x.md'), 'D1'],
    ['D2 工作树', p(root, 'sessions', OWNER, 'worktrees', 'b-ret4', 'x.js'), 'D2'],
  ];
  for (const [label, target, domain] of allowed) {
    const v = judgeWriteTarget(target, scope);
    assert.equal(v.tier, 'allow', label + ' 须 allow（撤 D13 后仍成立的唯一通道）；实际=' + JSON.stringify(v));
    assert.equal(v.domain, domain, label + ' 域须 ' + domain + '；实际=' + v.domain);
  }

  // ① 仓内 / 禁区 / 仓外逐条点名
  const cases = [
    ['仓内任一路径', p(repo, 'lib', 'index.js')],
    ['baselines/**', p(repo, 'baselines', 'run-baseline.json')],
    ['.gitignore', p(repo, '.gitignore')],
    ['node_modules/**', p(repo, 'node_modules', 'dep', 'index.js')],
    ['.git/**', p(repo, '.git', 'config')],
    ['仓外绝对路径', p(root, 'elsewhere', 'x.txt')],
    ['仓根 `..` 逃逸', p(repo, '..', 'outside', 'x.txt')],
  ];
  const seen = [];
  for (const [label, target] of cases) {
    const v = judgeWriteTarget(target, scope);
    assert.equal(v.tier, 'deny', label + ' 须 deny（AC-WR-7：撤销不放宽任何既有边界）；实际=' + JSON.stringify(v));
    assert.equal(v.domain, 'D12', label + ' 域须为 D12（既有兜底）；实际=' + v.domain);
    seen.push(label);
  }
  assert.deepEqual(seen, cases.map(([label]) => label), '七条须逐条点名（集合相等，不是「整体一条」）');
});

// ══ 5. 死键惰性 ═════════════════════════════════════════════════════════════════

test('RET-5 死键惰性：注入残留键不退让判定、声明改写不再被 D-3 拒、装配面仍拒、D-2 仍在', () => {
  // 失败条件（四层，任一失败即不通过）：
  //   ① 残留键改变了判定 ⇒ 仍有隐藏读方（「字段在、恒不生效」没做到）；
  //   ② 改写声明的 commit **仍**被 D-3 拒 ⇒ 撤得不干净（冻结没有对象了却还在拦）；
  //   ③ 阴性对照失败：改 `policy` 放宽**不再**被拒 ⇒ 顺手删多了（D-2 是既有边界，必须仍在）；
  //   ④ 装配面：装了护栏 + 批真源里带残留键 + 成员已派发，写仓内**仍**放行 ⇒ 读方没拆干净。
  // 判据诚实边界（自查过）：① 的结构侧天然成立（scope 不再带该字段、guard 不再读批真源），
  //   单靠它在撤前代码上也是绿的（假绿）。真正有鉴别力的是 ②（撤前必抛 D-3）与 ④（撤前 guard
  //   会从真源解析出声明并放行仓内写）—— 这两条在撤前**必红**，故判据有牙。
  const { root, store, batchFile } = storeWithDispatchedLane('b-ret5');
  const repo = p(root, 'repo');
  fs.mkdirSync(repo, { recursive: true });
  const scope = writePathScopeOf({ root, exec: workerExec(repo) });
  const target = p(repo, 'lib', 'index.js');

  // ① 基线（真源里无该键）→ 手改注入残留键 → 判定必须逐字相同
  const before = judgeWriteTarget(target, scope);
  const injected = JSON.parse(fs.readFileSync(batchFile, 'utf8'));
  injected.writeDomain = { roots: ['lib'], declaredAt: new Date().toISOString(), declaredBy: OWNER };
  injected.policy = { allowed: ['a'] };          // 供 ③ 的 D-2 对照（首落不触发 D-2：盘上无 policy）
  fs.writeFileSync(batchFile, JSON.stringify(injected, null, 2), 'utf8');

  const after = judgeWriteTarget(target, scope);
  assert.deepEqual(after, before, '残留键不得改变判定（AC-WR-6 行为侧）');
  assert.equal(after.tier, 'deny', '仓内路径须仍 deny；实际=' + JSON.stringify(after));
  assert.equal(after.domain, 'D12', '域须仍为 D12');

  // ② 声明改写（放宽到 exec）不再被 D-3 拒 —— 撤前此处必抛 `deny-zero-write: … D-3 …`
  const widened = JSON.parse(fs.readFileSync(batchFile, 'utf8'));
  widened.writeDomain = { ...widened.writeDomain, roots: ['exec', 'lib'] };
  widened.events.push({ type: 'lane.checkpoint', ts: new Date().toISOString(), lane: 'l1' });
  let d3 = null;
  try { store.commitBatch(OWNER, 'b-ret5', widened); } catch (e) { d3 = e; }
  assert.equal(d3, null,
    '声明改写不得再被拒（D-3 已随声明撤除）；实际拒因=' + String(d3?.message ?? '').slice(0, 160));
  assert.deepEqual(JSON.parse(fs.readFileSync(batchFile, 'utf8')).writeDomain.roots, ['exec', 'lib'],
    '残留键按普通数据落盘（无写方改写它，属惰性死键）');

  // ③ 阴性对照：D-2 策略单调性仍在 —— 放宽 allowed 必须仍被拒（防「顺手删多了」）
  const loosened = JSON.parse(fs.readFileSync(batchFile, 'utf8'));
  loosened.policy = { allowed: ['a', 'b'] };
  let thrown = null;
  try { store.commitBatch(OWNER, 'b-ret5', loosened); } catch (e) { thrown = e; }
  assert.ok(thrown, 'policy 放宽必须仍被拒（D-2 未被顺手删掉）');
  assert.equal(String(thrown.message).startsWith('deny-zero-write:'), true,
    '拒因前缀须为 deny-zero-write:；实际=' + String(thrown.message).slice(0, 160));
  assert.equal(String(thrown.message).includes('D-2'), true, '须点名 D-2（策略非单调）');

  // ④ 装配面：装好护栏后，**同一份带残留键的真源 + 已派发的成员** ⇒ 写仓内仍 write-path-denied；
  //    阴性对照（同一次装配内）：写 D1 产物域仍放行（证明 ④ 不是「一律拒」的假绿）。
  const listeners = new Map();
  const ctx = {
    on(event, fn, opts) {
      const entry = { event, fn, opts: opts ?? {} };
      if (!listeners.has(event)) listeners.set(event, []);
      const arr = listeners.get(event);
      if (opts && opts.prepend) arr.unshift(entry); else arr.push(entry);
      return () => { const i = arr.indexOf(entry); if (i >= 0) arr.splice(i, 1); };
    },
  };
  registerCorePort('store', { read: store, write: {}, onStateChange: () => () => true });
  let handle = null;
  try {
    handle = installWritePathGuard({ ctx, root, log: { warn() {}, info() {}, error() {}, debug() {} } });
    assert.equal(handle.installed, true, '前置：三个 intent 事件须全挂上');
    const fire = (abs) => {
      const chain = [...(listeners.get('fs/write-intent') ?? [])];
      let passed = false;
      const run = (i) => {
        if (i >= chain.length) return { kind: 'innermost' };
        const next = () => { passed = true; return run(i + 1); };
        return chain[i].fn({ displayPath: abs }, workerExec(repo), next);
      };
      try { run(0); return { ok: true, passed }; } catch (e) { return { ok: false, passed, error: e }; }
    };

    const blocked = fire(target);
    assert.equal(blocked.ok, false, '装配面：成员写仓内必须被拒（残留声明键无读方）');
    assert.equal(String(blocked.error?.message).startsWith('write-path-denied:'), true,
      '拒串须以唯一码开头；实际=' + String(blocked.error?.message).slice(0, 80));
    assert.equal(blocked.passed, false, '被拒时不得穿透 next');

    const allowed = fire(p(root, 'sessions', OWNER, 'artifacts', 'b-ret5', 'x.md'));
    assert.equal(allowed.ok, true, '阴性对照：D1 产物域不得抛错；实际=' + String(allowed.error?.message ?? ''));
    assert.equal(allowed.passed, true, '阴性对照：D1 产物域须穿透 next（真放行，不是「不抛但也不放」）');
  } finally {
    try { handle?.dispose?.(); } catch { /* 幂等 */ }
    unregisterCorePort('store');
  }
});
