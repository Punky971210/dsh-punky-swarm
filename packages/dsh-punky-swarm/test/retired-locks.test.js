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

// test/retired-locks.test.js —— **absence 锁合并件**（批 `punky-slim-exec-20261201` · lane `e6-absencelock` · 条目 D-08）。
//
// 合并自四份，各自原守什么（逐组标注，便于按组追溯）：
//   G1 ← `test/write-domain-retired.test.js`（原 301 行 · 5 例 RET-1..RET-5）
//        「成员声明写域（D13）」**拆除后不变量**：无模块 / 无读方 / 无入口 / 不放宽 / 死键惰性。
//        原判据源 `plan/retire-plan.md` §1.1 + §1.3②（RET-1…RET-5），验收项 AC-WR-1/2/3/4/6/7。
//   G2 ← `test/retired-codes-lock.test.js`（原 115 行 · 1 例）
//        **退役码登记锁**：C 类 35 码在 `lib/**` 零字面量命中（含注释），取代散布在
//        gate-lite-batch2 / concurrency-gate / governance / writing-team-asset 四处的手写「已删零命中」变体。
//   G3 ← `test/prune-verify.test.js`（原 105 行 · 1 例）
//        **未接线导出删除核对**：17 个被删符号在 `lib/**` 零引用（含各自所属文件内，零容忍）。
//        （原 18 条；1 条随所属文件整模块删除而移出，见 G5 —— 那条删后恒真，留着只是假覆盖。）
//   G4 ← `test/verify-mount.test.js` 的 **A2.5 段**（原 ~9 行 · 1 例）
//        **退役面守卫**：裁决侧模块（`lib/verify/gate.js`）不得回流、selector 只留两个纯函数、注册表/冻结器面不得回流。
//        ⚠ `verify-mount.test.js` 只摘 A2.5，其 A2.1–A2.4 与其余用例**一字不动**（守活面仍在该文件）。
//
// 为什么合并：四者的内核同为「读源码 + 正则 + 零命中」，维护点 4 份 → 1 份（−3）。
// **为什么必须逐条搬运、不得因「长得像」并条**：这四份是**结构型判据**（防某能力回生），没有任何实现变更
//   会让它们变红 —— 正因如此，漏搬一条也**不会被任何测试发现**。故按「源文件 + 原断言主体」分组保留，
//   禁止把「正则相似」当作「同一件事」合并；四份各自连的是不同历史批、不同符号名、不同扫描面语义。
//   G1 走 `scripts/lib/source-face.mjs#collectSourceFiles` 单点口径；G2/G3 走各自的 `libSources`（`.js/.ts`、
//   排除 `*.d.ts` / `node_modules` / `.tsbuild`，两者口径逐字相同故共用一份实现，见下方 helper 注释）。
//
// 跑法：`node --test test/retired-locks.test.js`
//   （G1 的 RET-3/RET-4/RET-5 涉及装配与 store，仓内统一不带 preload 也能跑；如需与其余用例完全同参，
//    可前挂 `--import ./test/helpers/isolated-home.preload.mjs`。）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { judgeWriteTarget, writePathScopeOf, installWritePathGuard } from '../lib/guard/write-path-guard.js';
import { createStore } from '../lib/state/store.js';
import { createTools } from '../lib/tools/register.js';
import { buildWavePlan, ROLE_WHITELIST } from '../lib/wave-plan.js';
// 【G5 · e3-p07c】盲审登记面单点：P-07c 删掉的是示例模块，登记面留在 `lib/assembly/schema.js` —— 本组钉它在役。
import { BLIND_REVIEW_ROLES, BLIND_REVIEW_TEMPLATE_KEYS } from '../lib/assembly/schema.js';
import { registerCorePort, unregisterCorePort } from '../lib/core-ports.js';
import * as selector from '../lib/verify/selector.js';
import { collectSourceFiles } from '../scripts/lib/source-face.mjs';
import { assessC } from './helpers/gate-fixture.mjs';

/** 包根（**基于本文件位置**派生，不依赖 cwd —— 原 `retired-codes-lock.test.js` / `prune-verify.test.js`
 *  各自记过同一坑：cwd=仓库根时 `lib` 解析成 `D:\dsh\Punky-plugin-onto\lib` ⇒ ENOENT 假红）。 */
const PKG_ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');

const p = (...segs) => path.join(...segs);

/** `lib/**` 扫描面 —— **G2 与 G3 共用**。
 *  原两件各写一份、逐字相同（`.js/.ts` 收，排 `*.d.ts` / `node_modules` / `.tsbuild`），合并后只留一份实现。
 *  这属「同一口径的实现去重」，不涉及断言合并：两组的**名单与断言各自独立**，互不影响。 */
function libSources(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === 'node_modules' || e.name === '.tsbuild') continue;
      libSources(p, out);
    } else if (/\.(js|ts)$/.test(e.name) && !/\.d\.ts$/.test(e.name)) {
      out.push(p);
    }
  }
  return out;
}

/** 全部临时根在此登记，`test.after` 统一清理（不留台面；原 `write-domain-retired.test.js` 的机制，现对本文件全局生效）。 */
const TMP_ROOTS = [];
const tempRoot = (prefix) => {
  const root = fs.mkdtempSync(p(os.tmpdir(), prefix));
  TMP_ROOTS.push(root);
  return root;
};
test.after(() => {
  for (const root of TMP_ROOTS) { try { fs.rmSync(root, { recursive: true, force: true }); } catch { /* 尽力 */ } }
});

// ═══════════════════════════════════════════════════════════════════════════════
// G1 · 源自 `test/write-domain-retired.test.js`（301 行 · RET-1..RET-5）
//   「成员声明写域」**拆除后不变量**。为什么需要这一组（而不是把原判据改写成「不再放行」）：
//   撤机制 ≠ 关效果。留「字段在、恒不生效」的半残形态，下一任读到字段会以为这是**可用能力**
//   （本仓 `verdict:'domain'` 的 `unenforced` 诚实标签就是同一类假面的返工代价）。本组**不验**「D13 行为正确」
//   —— 机制已不存在，验它等于验一个幽灵；本组验**拆干净**：模块不在场、读方零命中、入口零声明、
//   边界没被顺手放宽、残留死键无读方。
//
//   五例与判据的对应（逐条可核，无 skip、每条首行写失败条件）：
//     RET-1 无模块   → AC-WR-1
//     RET-2 无读方   → AC-WR-2（`lib/**` 源件面四个词零命中，**含注释**）
//     RET-3 无入口   → AC-WR-3（参数面）+ AC-WR-4（execute 不落键、参数被忽略）
//     RET-4 不放宽   → AC-WR-7（派生会话写仓内仍 D12；镜像对：D1/D2 仍 allow）
//     RET-5 死键惰性 → AC-WR-6 的行为侧（残留键不改判定 / 声明改写不再被 D-3 拒 / 装配面仍拒 / D-2 仍在）
// ═══════════════════════════════════════════════════════════════════════════════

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

/** 真 store + 已派发成员：只造本组需要的那一份批真源（D1/D2 的「本批」判据要读它）。 */
function storeWithDispatchedLane(batchId) {
  const root = tempRoot('wd-retired-');
  const store = createStore(root);
  store.createBatch(OWNER, {
    batchId, wavePlan: buildWavePlan({ batchId, tasks: [{ id: 'l1' }] }), phase: 'running',
  });
  store.appendEvent(OWNER, batchId, 'member.dispatch', { lane: 'l1', workerSessionId: WORKER });
  return { root, store, batchFile: p(root, 'sessions', OWNER, 'batches', batchId + '.json') };
}

// ══ G1 · 1. 无模块 ═══════════════════════════════════════════════════════════════

test('RET-1 无模块：D13 的读侧单点文件不在场（不是「保留但不引用」）', () => {
  // 失败条件：`lib/state/write-domain.js` 仍在场 —— 「保留备用」正是被否决的半残形态：
  //   文件在，下一任会把它读成可用能力（判据源 §1.1 第 1 条）。
  const rel = 'lib/state/write-domain.js';
  assert.equal(fs.existsSync(p(PKG_ROOT, rel)), false,
    rel + ' 在撤回后必须**不在场**（存在即半残：留着=留着一条看起来可用的能力面）');
});

// ══ G1 · 2. 无读方 ═══════════════════════════════════════════════════════════════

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

// ══ G1 · 3. 无入口 ═══════════════════════════════════════════════════════════════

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

// ══ G1 · 4. 不放宽 ═══════════════════════════════════════════════════════════════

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

// ══ G1 · 5. 死键惰性 ═════════════════════════════════════════════════════════════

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

// ═══════════════════════════════════════════════════════════════════════════════
// G2 · 源自 `test/retired-codes-lock.test.js`（115 行 · 1 例）
//   **退役码登记锁**（N2 收口 · G3 合并，2026-09-22；2026-09-27 补登 GATE_SKILL_MISSING + teamsRoot 两码；
//     2026-09-27 批 3 补登 team-asset 全族 19 项 ⇒ 11 + 19 = 30；
//     2026-09-28 批 4 补登「团队资产解析」事件码 1 项 ⇒ 30 + 1 = **31**；
//     2026-11-08 Manager 整层删除补登 3 项（专属告警 / 在册缺口事件 / 拉起事件）⇒ 现 **35**）：
//     数据源 = docs/gate-code-classification-2026-09-22.md C 类（码已退役、无任何拒态来源）。
//     单表遍历断言 lib/** 零字面量命中 —— 取代此前散布在 gate-lite-batch2 / concurrency-gate /
//     governance / writing-team-asset 四处的手写「已删零命中」变体（激进删除批 2，用户裁定）。
//     ⚠ 新增退役码时：在 contracts/事件表删除成员后，把码加入本清单即可获得全仓防回生覆盖。
//   ⚠ 本清单是**外部读者的数据源**（不只是一条测试）：
//     · `test/hygiene-comment-literals.test.js` 只读解析本文件里的 RETIRED_CODES 数组块（唯一真源，判据 D-10）；
//     · `test/accept-pack2-vocabulary.test.js` 亦只读解析同一个数组块（AC-pack2-7）。
//     两者都用「定位 RETIRED_CODES 声明起点 → 取其后最近一处数组闭合」的方式切片，故：
//     ① 本文件内**不得出现第二处**能命中该定位锚的文本（**注释里也不行** —— 注释中的锚会把切片挪到注释上，
//        得到空码表；空表在 `codes.length > 0` 守卫处红，在只做集合运算的读者处则**静默假绿**）；
//     ② 数组块自身的字面形态（声明行 + 单引号字面量行 + 闭合）不得改写。
// ═══════════════════════════════════════════════════════════════════════════════

const RETIRED_CODES = [
  'GATE_SWARM_UNBOUND_REPORT', // gate-lite 第一批 · E②（Q-G2：身份门整条移除，成员回报 best-effort）
  'GATE_SUBAGENT_OUTSIDE_LANES', // gate-lite 第二批 · B（官方 profile disable 宿主派发工具）
  'GATE_CONCURRENCY_EXCEEDED', // Q-B 取消并发闸（高并发不得限流）
  'GATE_MANAGER_TERMINAL', // gate-lite 第二批 · A（Manager 在册判定改官方 roster 承抽）
  'GATE_MANAGER_PHASE_INVALID', // 同上
  'GATE_MANAGER_AGENT_ID_REQUIRED', // 同上（空 agentId ⇒ 不写记录、不抛错）
  'GATE_TEAM_ASSET_MISSING', // team-asset 解析前置化（装配前缀来源切换）
  'GATE_MANAGER_MISSING', // 收口告警删（2026-09-22 用户裁定：roster_gap 已承担在册缺口留痕；legacy 字段面退役）
  'GATE_SKILL_MISSING', // 【2026-09-27 补登】用户裁「技能 recommend 不再设门禁」⇒ 码已从引擎彻底移除（提交 b8380a8）
  // 【2026-09-27 补登 · 本批】依据用户裁决「team 降为可选标签（内容宽松）⇒ 相关门禁做退役处理」
  //   （覆盖性快照 reports/decision-team-optional-and-gate-retire-20260927.md §三 A 级「立即可退役」）：
  'GATE_TEAMS_ROOT_INVALID', // teamsRoot 词法/防逃逸拒态退役——原 `assert` 出口改「纯判定返回值」（`teamsRootLexicalProblem`），判据逐字保留、不再抛
  'GATE_TEAMS_ROOT_ASSET_NOT_FOUND', // teamsRoot 资产查找拒态退役——未接线函数 `assertTeamsRootAsset` 与本码同批删除（无 import/调用/测试引用）
  // ── 【2026-09-27 补登 · 批 3 `retire-team-chain-20260927` / lane `exec-delete-assets`】team-asset **全族退役** ──
  //   事由：用户 2026-09-27 裁决「team 类引擎内资产全部退役」；本批 D-5 = 「码面随本体删除 ⇒ **全部入退役锁**；
  //   锁前置 = `lib/**` **零字面量（含注释）**」。前置**已实测达成**（`lib/**` 110 件，排除 `*.d.ts`，逐码 0 命中；
  //   自扫原始输出见 `exec/delete-assets.md` §三）。本体删除 = `lib/assembly/team-asset.js`（装载器 + 码族）。
  //   · 码 **13 个**（原 `TEAM_ASSET_CODES` 全表）——其中 6 个（MISSING_FIELD / FIELD_NOT_ALLOWED / BAD_TYPE /
  //     SKILLS_MISMATCH / LAYER_UNKNOWN / REWORK_INVALID）亦曾被 `lib/assembly/chain.js` 的链校验复用
  //     （判据源 B-2 实测 59 处）：**链校验码族与资产码族同值同族**（`CHAIN_CODES` 逐字等于同名码值）
  //     ⇒ 不另立前缀、不重复登记；
  'TEAM_ASSET_NOT_FOUND',
  'TEAM_ASSET_BAD_JSON',
  'TEAM_ASSET_BAD_TYPE',
  'TEAM_ASSET_MISSING_FIELD',
  'TEAM_ASSET_FIELD_NOT_ALLOWED',
  'TEAM_ASSET_ENTRY_REQUIRE_UNKNOWN',
  'TEAM_ASSET_CONSUME_FIELD_NOT_ALLOWED',
  'TEAM_ASSET_CONTRACT_EMPTY',
  'TEAM_ASSET_CONTRACT_LEGACY',
  'TEAM_ASSET_LAYER_UNKNOWN',
  'TEAM_ASSET_ROLE_LEXICAL',
  'TEAM_ASSET_SKILLS_MISMATCH',
  'TEAM_ASSET_REWORK_INVALID',
  //   · 码族**本体定义项 4 个**（非码的标识符：码表 / 严重级表 / 资产目录名 / 资产文件名白名单）——
  //     判据源 A-10「登记范围 = `TEAM_ASSET_*` **全族**」⇒ 随本体删除者同入锁，防「族回生」；
  'TEAM_ASSET_CODES',
  'TEAM_ASSET_SEVERITY',
  'TEAM_ASSET_DIR',
  'TEAM_ASSET_FILENAMES',
  //   · 已删子族的**前缀**（原「牵头角色悬空」`TEAM_ASSET_LEAD_*` 码族，2026-09-26 `onto-engine-slim` 批删除；
  //     本批补登：锁前缀 = 锁全族，且当前 `lib/**` 零命中）；
  'TEAM_ASSET_LEAD_',
  //   · `teamsRoot` **留痕码**（判决源 A-10 明列于登记范围）：用户裁决 D-3「`teamsRoot` 参数一并退役」
  //     ⇒ 该码在 wave 3 已无发射点、`lib/**` 归零（实测 hits=0）；
  'TEAMS_ROOT_IGNORED',
  //   · 【2026-09-28 补登 · 批 4 `cleanup-tail-20260927` / lane `exec-cleanup-lib`】**事件码 1 个**：
  //     「团队资产解析」事件（常量 `EVT_BATCH_TEAM_ASSET_RESOLVED`）的**码值** —— 其发射点随批 3 删除后，
  //     该常量成为「定义在、零发射点」的死常量；本批按 Q-2 红线「要么接线、要么标废」**删净**
  //     其常量本体与全部读端（面板分类器 / locale 键 `event.phase.team` / 事件类型联合成员）⇒ 码面入锁防回生。
  'batch.team-asset.resolved', 'GATE_DISPATCH_CAPABILITY_MISSING', // 后者 = W4 `codename` 改名退役（MISSING→UNAVAILABLE，不可逆；同批零字面量已实测；锁面排 *.d.ts ⇒ 锁外行靠 census 清单）
  //   · 【2026-11-08 补登 · Manager 角色整层删除】三码：专属告警码（`manager` 已摘出 `VALID_ROLES`
  //     ⇒ 改走通用 `GATE_ROLE_INVALID`）+ 建批期在册缺口事件 + 拉起事件。三者在 `lib/**` 已实测零命中。
  'GATE_ROLE_MANAGER_AS_LANE', 'gate.manager_roster_gap', 'batch.manager.raised',
];

test('退役码登记锁：C 类 ' + RETIRED_CODES.length + ' 码在 lib/** 零字面量命中（防回生；散布锁已合并至此）', () => {
  const sources = libSources(join(PKG_ROOT, 'lib'));
  assert.ok(sources.length > 100, 'lib 源文件扫描面异常（应 >100 件）：' + sources.length);
  for (const code of RETIRED_CODES) {
    for (const f of sources) {
      const t = readFileSync(f, 'utf8');
      assert.ok(!t.includes(code), code + ' 已退役，不得出现在 ' + f + '（含注释——防 grep 误判活码）');
    }
  }
});

// ═══════════════════════════════════════════════════════════════════════════════
// G3 · 源自 `test/prune-verify.test.js`（105 行 · 1 例）
//   批 3 · 未接线导出删除辅助（N2/C1 激进档，docs/c1-wiring-audit-2026-09-22.md）：
//     枚举 lib 内指定符号的**残留引用**（供删除后核对清零；机器底稿，非行为测试）。
//
//   ⚠ **名实锚（AD-03，原批加锚）**：本组 **≠ 清理逻辑校验**。「prune」在此处 = 「从代码里剪掉未接线导出」，
//     与 `lib/auditlog/sink.js` 的「按天龄/按总量删旧审计分卷」是**同形异义**：
//       · `pruneByTotal` 的行为覆盖在 `test/auditlog-sinkfid.test.js:164`（直调）＋ `:326-360`（断言）；
//       · `pruneByAge`（`lib/auditlog/sink-retention.js` 的定义；生产调用在 `lib/auditlog/sink-write.js` / `lib/auditlog/sink.js`）**全仓零行为覆盖**（e2 K4 实测：
//         阉成 `return 0` 后相关 4 件 37/37 全绿）⇒ 真覆盖缺口，登记下一批 `punky-auditlog-prune-coverage`。
// ═══════════════════════════════════════════════════════════════════════════════

const PRUNED = [
  ['lib/engine/dispatch.js', 'parseLabel'],
  ['lib/bridge/lane-handle.js', 'sweepExpiredHandles'],
  ['lib/guard/state-store.js', 'clearSessionState'],
  // 【判读更正（2026-09-22；2026-10-23 批 punky-logfix-20261023 二次更正）】
  //   DEFAULT_ESCALATION_WINDOW_MS（escalation.js 同文件默认参数消费，生产在役）与
  //   auditlogStats（**探针真依赖**：test/auditlog-mount.test.js 解构导入并在多场景断言）已从删除清单移出并恢复。
  //   ⚠ 原句把「只算当日主卷路径」的那个 sink 导出与 auditlogStats 并列称「probe 依赖」= 失实：
  //     探针从未导入它（全仓零调用）；该导出已按 L-13（Q-21b）删除，**不属于「恢复」面**。
  //   此处**刻意不复写**该被删符号名 —— 批级判据要求它在 `lib/` 与 `test/` 零命中，复写即自相矛盾。
  ['lib/acps/registry-client.js', 'decryptEabCredential'],
  ['lib/acps/registry-client.js', 'API_BASE_PATH'],
  ['lib/acps/registry-client.js', 'ATR_BASE_PATH'],
  ['lib/acps/discovery-client.js', 'flattenAgentSkills'],
  ['lib/aip/agent-descriptor.js', 'ACS_REQUIRED_FIELDS'],
  ['lib/aip/agent-descriptor.js', 'ACS_SKILL_REQUIRED_FIELDS'],
  ['lib/aip/identity.js', 'isEntityAic'],
  // 【2026-12-01 · 批 `punky-slim-retire-20261201` · lane `e3-p07c` · DK-6】原条目
  //   ['lib/assembly/audit-blind-review.js', 'BLIND_REVIEW_ORDER'] **已移出**：所属文件随 P-07c 整模块删除，
  //   本件对「锚点文件不在场」的条目按 `existsSync` 过滤（`outOfScan` 同款）⇒ 零命中断言退化为**恒真**。
  //   覆盖面改由下方 **G5** 承接（比原条目更宽：模块不得回流 + 盲审登记面仍在役）。
  ['lib/state/lane-exempt.js', 'DEFAULT_THRESHOLD_MULTIPLIER'],
  ['lib/state/machine.js', 'RATCHET_RULES'],
  ['lib/wave-plan.js', 'MANAGER_PLANS'],
  ['lib/schema.js', 'assertMemberTransition'],
  ['lib/schema.js', 'assertBatchTransition'],
  ['lib/artifact-types.js', 'artifactTypeOf'],
  ['lib/artifact-types.js', 'typesOfLayer'],
];

test('批 3 删除核对：被删符号在 lib/** 零引用（导出与残留一并清除，**含所属文件内**）', () => {
  const sources = libSources(join(PKG_ROOT, 'lib'));
  // 阳性前置（防「空名单 / 空扫描面」把本件退化成恒真）
  assert.equal(sources.length > 0, true, '扫描面为空 ⇒ 本件恒真（lib 路径变了？）');
  assert.equal(PRUNED.length > 0, true, '名单为空 ⇒ 本件恒真');
  assert.deepEqual(
    PRUNED.filter((e) => !Array.isArray(e) || e.length !== 2 || typeof e[0] !== 'string' || typeof e[1] !== 'string').map(String),
    [], '每个条目必须是 [文件, 符号] 二元组（结构坏了 ⇒ 该条目不可判）',
  );
  // 必含：条目所属文件**在场**者必须落在扫描面内 —— 否则扫描器漏树时该条目恒绿
  const scannedRel = sources.map((p) => p.replace(/\\/g, '/'));
  const outOfScan = [...new Set(
    PRUNED.map(([f]) => f).filter((f) => existsSync(join(PKG_ROOT, f)))
      .filter((f) => !scannedRel.some((p) => p.endsWith('/' + f))),
  )];
  assert.deepEqual(outOfScan, [], '条目所属文件在场却不在扫描面内（扫描器漏树 ⇒ 条目恒绿）：' + JSON.stringify(outOfScan));

  const residue = [];
  for (const [file, sym] of PRUNED) {
    for (const f of sources) {
      const t = readFileSync(f, 'utf8');
      const hits = t.split(sym).length - 1;
      // 【原批改造 F08】原式对**条目所属文件**放宽 1 次出现（`? 1 : 0`）⇒ 符号在其原文件被重新导出（回生）仍绿，
      //   这是本件唯一的「改宽失效」口子。改为**零容忍**（所属文件同样不许出现）：实测 18 项在全 lib
      //   （含各自文件）本就 0 命中 ⇒ 收紧不改读数、只堵口子。
      if (hits > 0) residue.push(sym + ' @ ' + f.replace(/\\/g, '/') + ' ×' + hits);
    }
  }
  assert.deepEqual(residue, [], '被删符号仍有 lib 引用（含所属文件内）：\n' + residue.join('\n'));
});

// ═══════════════════════════════════════════════════════════════════════════════
// G4 · 源自 `test/verify-mount.test.js` 的 A2.5 段（~9 行 · 1 例）
//   **退役面守卫**：裁决侧模块与注册表不再回流。
//   ⚠ 该文件 A2.1–A2.4（证据捕获面守活面）与 `resolveVerifyConfig 边界`、`A2.1 显式 DI`
//     两个用例**仍留在 `test/verify-mount.test.js`，一字未动**。
//   `selector` 命名空间导入随本段一并迁来（原文件中它是 A2.5 的唯一使用者）。
// ═══════════════════════════════════════════════════════════════════════════════

test('A2.5 退役面守卫：裁决侧模块不得回流，selector 只留规范化与哈希', () => {
  const gateFile = new URL('../lib/verify/gate.js', import.meta.url);
  assert.equal(fs.existsSync(gateFile), false, 'lib/verify/gate.js 已退役（接线属功能立项，不在重构范围）');
  const REQUIRED_SELECTOR_EXPORTS = ['canonicalizeArgs', 'stableHash'];
  const missingSelectorExports = REQUIRED_SELECTOR_EXPORTS.filter((n) => !(n in selector));
  assert.deepEqual(missingSelectorExports, [], 'selector 必须仍导出两个纯函数：缺 ' + JSON.stringify(missingSelectorExports));
  assert.deepEqual(Object.keys(selector).filter((n) => /regist|freez/i.test(n)), [],
    '注册表/冻结器面不得回流（退役面命名守卫）');
});

// ═══════════════════════════════════════════════════════════════════════════════
// G5 · 【2026-12-01 · 批 `punky-slim-retire-20261201` · lane `e3-p07c`】盲审骨架退役面守卫
//   删除面 = 盲审骨架模块（158 行）+ 其测试件（172 行），合计 330 行。
//   **删掉的是盲审的唯一可执行示例，不是盲审能力本身**：登记面仍在 `lib/assembly/schema.js`
//     （`BLIND_REVIEW_ROLES` / `BLIND_REVIEW_TEMPLATE_KEYS` 定义 + 视图 3 完整性校验）与
//     `lib/wave-plan.js`（`ROLE_EXTENSIONS` / `ROLE_WHITELIST`）⇒ 本组两面都钉：
//     ① 示例不得回流（模块文件不在场）；② 能力登记面不得被后续清理误删。
//   来源：原 G3 条目 `['lib/assembly/audit-blind-review.js', 'BLIND_REVIEW_ORDER']` 已移出 `PRUNED` ——
//     所属文件删除后该条目恒真（扫描与 `outOfScan` 都按 `existsSync` 过滤锚点文件），留着只是假覆盖。
//   判据形态（**存在性，不拦新增**，对齐用户裁定 T-2）：断言三角色 / 六模板键**各自在场**，不断言集合等值
//     ⇒ 新增第 4 个盲审角色不会误红；删掉任一在役角色或模板键才红。
// ═══════════════════════════════════════════════════════════════════════════════

test('P-07c 盲审骨架退役面守卫：模块不得回流 + 盲审登记面仍在役', () => {
  assert.equal(existsSync(join(PKG_ROOT, 'lib/assembly/audit-blind-review.js')), false,
    '盲审骨架模块已整模块删除（P-07c）；重建须显式立项——设计结构登记见批次产物 exec/p07c.md');
  const missingRoles = ['audit-panelist', 'audit-aggregate', 'audit-critic'].filter((r) => !BLIND_REVIEW_ROLES.includes(r));
  assert.deepEqual(missingRoles, [], '盲审角色集登记面（lib/assembly/schema.js）不得缺角色：缺 ' + JSON.stringify(missingRoles));
  const REQUIRED_TEMPLATE_KEYS = ['bundle', 'panelist', 'aggregate', 'critic', 'checklist', 'config'];
  const missingKeys = REQUIRED_TEMPLATE_KEYS.filter((k) => !BLIND_REVIEW_TEMPLATE_KEYS.includes(k));
  assert.deepEqual(missingKeys, [], '六模板键登记面（规格钉死面）不得缺键：缺 ' + JSON.stringify(missingKeys));
  const outsideWhitelist = ['audit-panelist', 'audit-aggregate', 'audit-critic'].filter((r) => !ROLE_WHITELIST.has(r));
  assert.deepEqual(outsideWhitelist, [], '盲审角色须仍在 wave_plan 角色白名单内：缺 ' + JSON.stringify(outsideWhitelist));
});

// ═══════════════════════════════════════════════════════════════════════════════
// G6 · 【2026-12-02 · 批 `punky-audit-fix-20261202` · lane `e3-locks`】退役件回生锁（缺口 BL-4）
//   缺口形态：上面三处「模块不得回流」断言各锁一件（`lib/state/write-domain.js` :151 · `lib/verify/gate.js`
//     :518 · `lib/assembly/audit-blind-review.js` :540），**都不覆盖**下列 13 件 ⇒ 这 13 件此前零回生锁：
//     文件被谁「补回」，全仓没有任何一条判据会红。
//   **为什么不能挂到 G3 的 `PRUNED`（:447）**：:464-467 已自述该表的判据面对「锚点文件不在场」的条目
//     按「文件是否在场」过滤 ⇒ 已删文件的条目**零命中恒真**，挂上去只是假覆盖（本仓已记录的退化口）。
//     故本组按 G5 形态直接断**文件在场性**：真值断言，不依赖任何扫描面、也不依赖条目是否命中。
//   形态四件：① 清单 = 名单与探针的**唯一**真源（路径 / 原批次 / 退役面 / 在场性探针，四元同行）；
//     ② 逐条 absence 断言（遍历清单，一表一件；红时文案点名路径、原批次与重建立项口径）；
//     ③ 阴性对照 = 一个**在役**模块断言在场（防「路径拼错 ⇒ 13 条一起恒绿」）；
//     ④ 行结构守卫（清单行坏 ⇒ 该件不可判）；单结构设计下**不存在**「表格加了条目、断言没跟上」的漂移方向。
//   **重建口径**（写进失败文案）：这些模块的重建属**功能立项**（新批次 + 独立规格 + 用户裁决）；
//     不得以「补回文件」或「先留着备用」形式回生 —— 文件在、无人引用，正是下一任会读成「可用能力」的半残形态。
// ═══════════════════════════════════════════════════════════════════════════════

/** 13 件退役模块清单 —— 名单与探针的唯一真源：`[相对包根路径, 删它的批次, 退役面, 在场性探针]`。
 *  探针写成行内闭包而非另立一份断言清单：单结构 ⇒ 加条目不会「忘了配断言」；第 4 元缺失或不是函数
 *  由下面行结构守卫当场判红（不静默降级成零覆盖）。探针用 `join(PKG_ROOT, '<rel>')` 字面拼绝对路径，
 *  **不走任何目录扫描面**（这正是本组与 `PRUNED` 的分界：扫描面对已删文件零命中，恒真）。
 *  路径逐字取自 `plan/fix-spec.md` §`e3-locks`（禁改路径、禁拆条、禁并条）；
 *  「原批次」逐件按删除提交核过（`git log --diff-filter=D --format='%h %s' -- <path>`）：
 *    · `punky-slim-retire-20261201`（ba528a6 · P-07a / P-07b / P-07c 三族）
 *    · `punky-slim-boundary-20261201`（e535bcc · P11 discovery / B03 archive）
 *    · `punky-slim-exec-20261201`（688aa51 · D-02 三个空壳模块） */
const RETIRED_MODULES = [
  ['lib/engine/radius.js', 'punky-slim-retire-20261201', 'P-07a 半径计数器', () => existsSync(join(PKG_ROOT, 'lib/engine/radius.js'))],
  ['lib/guard/denial.js', 'punky-slim-retire-20261201', 'P-07a 拒态模块族', () => existsSync(join(PKG_ROOT, 'lib/guard/denial.js'))],
  ['lib/state/receipt.js', 'punky-slim-retire-20261201', 'P-07b 幂等收据', () => existsSync(join(PKG_ROOT, 'lib/state/receipt.js'))],
  ['lib/state/liveness.js', 'punky-slim-retire-20261201', 'P-07b 存活判定', () => existsSync(join(PKG_ROOT, 'lib/state/liveness.js'))],
  ['lib/state/contract.js', 'punky-slim-retire-20261201', 'P-07b 契约版本链', () => existsSync(join(PKG_ROOT, 'lib/state/contract.js'))],
  ['lib/assembly/audit-blind-review.js', 'punky-slim-retire-20261201', 'P-07c 盲审骨架示例', () => existsSync(join(PKG_ROOT, 'lib/assembly/audit-blind-review.js'))],
  ['lib/state/archive.js', 'punky-slim-boundary-20261201', 'B03 complete 后自动归档', () => existsSync(join(PKG_ROOT, 'lib/state/archive.js'))],
  ['lib/panel/discovery/service.js', 'punky-slim-boundary-20261201', 'P11 ADP discovery 服务', () => existsSync(join(PKG_ROOT, 'lib/panel/discovery/service.js'))],
  ['lib/panel/discovery/filter.js', 'punky-slim-boundary-20261201', 'P11 ADP discovery 过滤', () => existsSync(join(PKG_ROOT, 'lib/panel/discovery/filter.js'))],
  ['lib/panel/discovery/schema.js', 'punky-slim-boundary-20261201', 'P11 ADP discovery 形状', () => existsSync(join(PKG_ROOT, 'lib/panel/discovery/schema.js'))],
  ['lib/guard/types.js', 'punky-slim-exec-20261201', 'D-02 空壳模块（仅许可证头 + 空导出）', () => existsSync(join(PKG_ROOT, 'lib/guard/types.js'))],
  ['lib/state/gates/cx.js', 'punky-slim-exec-20261201', 'D-02 空壳模块（仅许可证头 + 空导出）', () => existsSync(join(PKG_ROOT, 'lib/state/gates/cx.js'))],
  ['lib/types/contracts.js', 'punky-slim-exec-20261201', 'D-02 空壳模块（仅许可证头 + 空导出）', () => existsSync(join(PKG_ROOT, 'lib/types/contracts.js'))],
];

/** 阴性对照：一个**在役**模块（`lib/state/gates.js:52` 直接 import ⇒ 它不在场时引擎根本起不来）。
 *  它承担「路径解析面没坏」的校准：`PKG_ROOT` 或拆分方式写错时它先红，13 条 absence 才不可能是假绿。 */
const LIVE_CONTROL = 'lib/state/vocabulary.js';

/** 统一失败文案：路径 / 原批次 / 退役面 / 重建口径（BL-4 要求「红的时候能定位」）。 */
function absentMsg(rel, batch, why) {
  return rel + ' 已整模块退役（原批次 ' + batch + '：' + why + '）——**重建须显式立项**'
    + '（新批次 + 独立规格 + 用户裁决）；不得以「补回文件」或「先留着备用」形式回生。';
}

test('BL-4 退役件回生锁：13 件退役模块逐条不在场（表驱动 + 阴性对照）', () => {
  // 失败条件：清单里任一路径重新在场 ⇒ 该件已回生。
  // 阳性前置：清单不得为空（空表 = 本件恒真，等于没有这条锁）。
  assert.equal(RETIRED_MODULES.length > 0, true, '退役清单为空 ⇒ 本件恒真（BL-4 锁面丢失）');

  // 行结构守卫：四元齐备且第 4 元是函数 —— 坏行会静默零覆盖，故先判结构再断言
  const malformed = RETIRED_MODULES
    .filter((row) => !Array.isArray(row) || row.length !== 4 || typeof row[0] !== 'string'
      || typeof row[1] !== 'string' || typeof row[2] !== 'string' || typeof row[3] !== 'function')
    .map((row) => String(Array.isArray(row) ? row[0] : row));
  assert.deepEqual(malformed, [], '清单行须为 [路径, 原批次, 退役面, 探针]（坏行 ⇒ 该件不可判）：' + JSON.stringify(malformed));

  // ① 逐条 absence（一条一件；文案由本行派生 ⇒ 红时报出路径、原批次与重建立项口径）
  for (const [rel, batch, why, probe] of RETIRED_MODULES) {
    assert.equal(probe(), false, absentMsg(rel, batch, why));
  }

  // ② 阴性对照（在役件必须**在场**）：校准 `join(PKG_ROOT, …)` 这条路径解析面 ——
  //    它会因 `PKG_ROOT` / 拆分写错而先红，故上面 13 条「不在场」不可能是路径拼错导致的假绿。
  assert.equal(existsSync(join(PKG_ROOT, LIVE_CONTROL)), true,
    LIVE_CONTROL + ' 须在场（阴性对照：路径解析零坏）；它不在场说明 PKG_ROOT 或路径写法错了，'
    + '上面 13 条 absence 读数一并作废（需重核，不得读成「退役件更干净」）');
});
