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

// worktree 四工具单测：
// T1 创建：worktree 目录存在 / punky/<laneId> 分支存在 / 基线=orch HEAD / 重复创建幂等 / 身份兜底
// T2 checkpoint：提交出现（git log 可查）/ 无变更 no-op（不产生空提交）
// T3 合并：成功 → 产物入 orch + worktree/分支清理；冲突 → 保留现场 + 冲突文件清单（不自动解决）
// T4 串行化：merge 队列锁等待（同批次 merge 串行）+ 与 lane_claim 并存（worktree 场景 lane_claim 仍锁批次状态写）
// T5 git 依赖：git 不可用 → 工具返回清晰错误不挂起；enabled=false → 该组四件不注册（总数面权威 = test/tools.test.js 冻结名单派生）
// T6 progress checkpoint：事件含 step/total + commit message 内嵌 "step N/total"（git log 可查）；向后兼容
// T7 lane_checkpoint_status：只读查询 checkpoint 历史 + latest；不依赖 git（git 不可用也可查）
// T8 L5 可判定：reason 枚举穷尽三分支（created/reused/recreated-after-residual）+ isolated/baseFiles 单一判定位
//    + output.schema 同步声明（RED：ok:true + reused:true + baseFiles===0 不得被判为隔离生效）
// T10 P-base 基线可得（plan AC-WR-10 的上半面）：显式 repoRoot ⇒ baseline=clone-shared + lane 受控文件集 = 源 HEAD 受控文件集；
//    缺省（不给 repoRoot）⇒ baseline.kind='none' + 恰 1 行点名 repoRoot 的 warn（不静默）。改前对照：同一夹具打在 d96ab99 上 ⇒ 0 / absent / false。
// T11 步 1 显式错值 fail-closed（本批 plan 步 1 §1.3 / AC-BD-3）：相对路径 / 非 git 目录 ⇒ 抛错；对照：不给 repoRoot ⇒ 不抛（读数在 T10 后半段）。
// 备注：本文件在 git 可用环境运行（git 是本能力硬依赖）；
//       引擎状态根内布局 <root>/sessions/<sessionId>/worktrees/<batchId>/{_repo,orch,<laneId>}
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createTools } from '../lib/tools/register.js';
import { createStore } from '../lib/state/store.js';
import * as lock from '../lib/lock.js';
import { assessC } from './helpers/gate-fixture.mjs';
import { withDefaultTeam } from './helpers/skill-paths.mjs';
import { assertOutputConforms, outputSchemaOf } from './helpers/schema-conformance.mjs';

// 【P1 同步】`team` 现为必填且必须解析到资产 ⇒ 本套件（建批是手段、被检面是 worktree 工具）统一补 software-team。

const EXEC_SESS = { agent: { session: { id: 'sess-wt' } } };

function git(args, { cwd } = {}) {
  try {
    const out = execFileSync('git', args, {
      cwd: cwd ?? process.cwd(),
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    return { ok: true, stdout: String(out ?? '').trim() };
  } catch (e) {
    return { ok: false, stderr: e?.stderr ? String(e.stderr).trim() : String(e?.message ?? e) };
  }
}

function setup(extraConfig = {}, logger = console) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-wt-'));
  const store = createStore(root);
  const registered = [];
  const ctx = { tools: { register: (t) => registered.push(t) }, logger };
  const { tools } = createTools(ctx, {
    store, root,
    config: { capabilities: { worktree: { enabled: true } }, ...extraConfig },
  });
  // G1 前置（新门禁）：`wave_plan` / `member_*` 属 C 档动作 ⇒ 本套件建批前先把会话评估为 C
  //   （否则在真正的被判面之前就被 GATE_BATCH_REQUIRES_C 拦下）；走 assign_check 的同一落盘函数。
  assessC(store, 'sess-wt', { rationale: 'fixture：worktree 套件建批前置评估（多 lane 治理 ⇒ C 档）' });
  return { root, store, byName: withDefaultTeam(Object.fromEntries(tools.map((t) => [t.name, t]))), registered };
}

function wtRoot(root, batchId) { return path.join(root, 'sessions', 'sess-wt', 'worktrees', batchId); }
function lanePath(root, batchId, laneId) { return path.join(wtRoot(root, batchId), laneId); }
function orchPath(root, batchId) { return path.join(wtRoot(root, batchId), 'orch'); }
const repoPath = (root, batchId) => path.join(wtRoot(root, batchId), '_repo');
const refExists = (root, batchId, ref) => git(['-C', repoPath(root, batchId), 'show-ref', '--verify', '--quiet', ref]).ok;

test('T0 P1-01 缺省默认开：无配置时 worktree 四工具注册；显式 enabled=false 不注册（**计数一律派生，禁字面量**）', () => {
  // 【R-1/T-10 · 2026-10-09 批 `engine-techdebt-cleanup-r2-20261008`】原「工具总数 27」叙事与
  //   原「工具总数断言（length 字面量）」已删：缺省注册集总数面的**唯一权威** = `test/tools.test.js` 的冻结名单
  //   `TOOL_NAMES`（精确集合断言 + 差集诊断）；本处只留**局部事实**断言（四工具已注册）。
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-wt-off-'));
  const store = createStore(root);
  const { tools } = createTools({ tools: { register: () => {} }, logger: console }, { store, root });
  const names = tools.map((t) => t.name);
  for (const n of ['lane_worktree_create', 'lane_worktree_merge', 'lane_checkpoint', 'lane_checkpoint_status']) {
    assert.ok(names.includes(n), '缺省默认开：' + n + ' 应注册');
  }
  // 显式关（验收显式关态）：capabilities.worktree.enabled=false → **恰**少 worktree 四件
  const WT_TOOLS = ['lane_worktree_create', 'lane_worktree_merge', 'lane_checkpoint', 'lane_checkpoint_status'];
  const { tools: t2 } = createTools({ tools: { register: () => {} }, logger: console }, { store, root, config: { capabilities: { worktree: { enabled: false } } } });
  // 【R-1/T-10】原 `assert.equal(t2.length, 25)` 为字面量 ⇒ 改为**派生差值**（关 worktree ⇒ 恰少 WT_TOOLS 四件）
  assert.equal(t2.length, tools.length - WT_TOOLS.length, '关 worktree ⇒ 恰少 WT_TOOLS 四件（派生自默认面，零字面量）');
  assert.equal(t2.some((t) => t.name === 'lane_worktree_create' || t.name === 'lane_worktree_merge' || t.name === 'lane_checkpoint' || t.name === 'lane_checkpoint_status'), false);
});

test('T1 创建：worktree 目录/分支存在、基线=orch HEAD、幂等复用', async () => {
  const { root, byName } = setup();
  await byName.wave_plan.execute({ batchId: 'b-wt1', tasks: [{ id: 'l1' }, { id: 'l2' }] }, EXEC_SESS);
  const r = await byName.lane_worktree_create.execute({ batchId: 'b-wt1', laneId: 'l1' }, EXEC_SESS);
  assert.equal(r.ok, true);
  const lane = lanePath(root, 'b-wt1', 'l1');
  const orch = orchPath(root, 'b-wt1');
  assert.equal(fs.existsSync(path.join(lane, '.git')), true, 'lane worktree 目录存在');
  assert.equal(fs.existsSync(path.join(orch, '.git')), true, 'orch worktree 目录存在');
  assert.equal(refExists(root, 'b-wt1', 'refs/heads/punky/l1'), true, 'punky/l1 分支存在');
  assert.equal(refExists(root, 'b-wt1', 'refs/heads/punky/orch'), true, 'punky/orch 分支存在');
  // 基线 = orch HEAD（git rev-parse 一致）
  const laneHead = git(['-C', lane, 'rev-parse', 'HEAD']);
  const orchHead = git(['-C', orch, 'rev-parse', 'HEAD']);
  assert.equal(laneHead.ok, true);
  assert.equal(laneHead.stdout, orchHead.stdout);
  assert.equal(r.base, orchHead.stdout);
  // 【L5 可判定】三新字段：reason 枚举穷尽分支 / isolated 单一判定位 / baseFiles 基线受控文件数
  assert.equal(r.reason, 'created', '全新创建（无残留证据）⇒ created');
  assert.equal(typeof r.isolated, 'boolean', 'isolated 为 boolean');
  assert.equal(Number.isInteger(r.baseFiles), true, 'baseFiles 为整数');
  // 幂等：重复创建复用同一 worktree
  const r2 = await byName.lane_worktree_create.execute({ batchId: 'b-wt1', laneId: 'l1' }, EXEC_SESS);
  assert.equal(r2.ok, true);
  assert.equal(r2.reused, true);
  assert.equal(r2.reason, 'reused', '已注册命中 ⇒ reused');
  assert.equal(r2.worktree, r.worktree);
});

test('T2 checkpoint：无变更 no-op；写文件后提交出现且 git log 可查', async () => {
  const { root, byName } = setup();
  await byName.wave_plan.execute({ batchId: 'b-wt2', tasks: [{ id: 'l1' }] }, EXEC_SESS);
  await byName.lane_worktree_create.execute({ batchId: 'b-wt2', laneId: 'l1' }, EXEC_SESS);
  const lane = lanePath(root, 'b-wt2', 'l1');
  // 无变更 → no-op（不产生空提交）
  const nop = await byName.lane_checkpoint.execute({ batchId: 'b-wt2', laneId: 'l1', message: 'nothing' }, EXEC_SESS);
  assert.equal(nop.ok, true);
  assert.equal(nop.committed, false);
  // 写文件 → checkpoint 提交
  fs.writeFileSync(path.join(lane, 'a.txt'), 'hello checkpoint');
  const c = await byName.lane_checkpoint.execute({ batchId: 'b-wt2', laneId: 'l1', message: 'step 1' }, EXEC_SESS);
  assert.equal(c.ok, true);
  assert.equal(c.committed, true);
  assert.ok(c.commit, 'commit hash 返回');
  const log = git(['-C', lane, 'log', '--oneline', '-5']);
  assert.ok(log.stdout.includes('b-wt2/l1: step 1'), 'checkpoint 提交消息含 batchId/laneId，git log: ' + log.stdout);
  // 内容保全：提交内容可抢救（git show 可读）
  const show = git(['-C', lane, 'show', c.commit + ':a.txt']);
  assert.equal(show.stdout, 'hello checkpoint');
});

test('T3 合并成功：产物入 orch + worktree/分支清理', async () => {
  const { root, byName } = setup();
  await byName.wave_plan.execute({ batchId: 'b-wt3', tasks: [{ id: 'l1' }] }, EXEC_SESS);
  await byName.lane_worktree_create.execute({ batchId: 'b-wt3', laneId: 'l1' }, EXEC_SESS);
  const lane = lanePath(root, 'b-wt3', 'l1');
  fs.writeFileSync(path.join(lane, 'impl.js'), 'export const x = 1;');
  await byName.lane_checkpoint.execute({ batchId: 'b-wt3', laneId: 'l1', message: 'impl' }, EXEC_SESS);
  const m = await byName.lane_worktree_merge.execute({ batchId: 'b-wt3', laneId: 'l1' }, EXEC_SESS);
  assert.equal(m.ok, true);
  assert.equal(m.worktreeCleaned, true);
  // 产物出现在 orch
  assert.equal(fs.existsSync(path.join(orchPath(root, 'b-wt3'), 'impl.js')), true, 'lane 产物并入 orch');
  assert.equal(fs.readFileSync(path.join(orchPath(root, 'b-wt3'), 'impl.js'), 'utf8'), 'export const x = 1;');
  // worktree 清理 + 分支删除
  assert.equal(fs.existsSync(path.join(lane, '.git')), false, 'lane worktree 已清理');
  assert.equal(refExists(root, 'b-wt3', 'refs/heads/punky/l1'), false, 'lane 分支已删除');
  assert.equal(m.branchDeleted, true);
});

test('T3 冲突：保留现场 + 返回冲突文件清单（不自动解决）', async () => {
  const { root, byName } = setup();
  await byName.wave_plan.execute({ batchId: 'b-wt3c', tasks: [{ id: 'la' }, { id: 'lb' }] }, EXEC_SESS);
  await byName.lane_worktree_create.execute({ batchId: 'b-wt3c', laneId: 'la' }, EXEC_SESS);
  await byName.lane_worktree_create.execute({ batchId: 'b-wt3c', laneId: 'lb' }, EXEC_SESS);
  // 两 lane 各自修改同一文件（并行写同一仓库 → 物理冲突）
  fs.writeFileSync(path.join(lanePath(root, 'b-wt3c', 'la'), 'shared.txt'), 'from A');
  await byName.lane_checkpoint.execute({ batchId: 'b-wt3c', laneId: 'la', message: 'a' }, EXEC_SESS);
  fs.writeFileSync(path.join(lanePath(root, 'b-wt3c', 'lb'), 'shared.txt'), 'from B');
  await byName.lane_checkpoint.execute({ batchId: 'b-wt3c', laneId: 'lb', message: 'b' }, EXEC_SESS);
  const ma = await byName.lane_worktree_merge.execute({ batchId: 'b-wt3c', laneId: 'la' }, EXEC_SESS);
  assert.equal(ma.ok, true);
  const mb = await byName.lane_worktree_merge.execute({ batchId: 'b-wt3c', laneId: 'lb' }, EXEC_SESS);
  assert.equal(mb.ok, false);
  assert.equal(mb.conflict, true);
  assert.ok((mb.files ?? []).includes('shared.txt'), '冲突文件清单含 shared.txt: ' + JSON.stringify(mb.files));
  // 现场保留：worktree / 分支 / 在途 merge 状态
  assert.equal(fs.existsSync(path.join(lanePath(root, 'b-wt3c', 'lb'), '.git')), true, 'lane worktree 保留');
  assert.equal(refExists(root, 'b-wt3c', 'refs/heads/punky/lb'), true, 'lane 分支保留');
  const st = git(['-C', orchPath(root, 'b-wt3c'), 'status', '--porcelain']);
  assert.ok(st.stdout.split('\n').some((l) => /\b(UU|AA|AU|UA)\b/.test(l)), 'orch 在途 merge 状态保留: ' + st.stdout);
});

test('T4 串行化：merge 队列锁等待 + 与 lane_claim 并存', async () => {
  const { root, byName } = setup();
  await byName.wave_plan.execute({ batchId: 'b-wt4', tasks: [{ id: 'l1' }] }, EXEC_SESS);
  await byName.lane_worktree_create.execute({ batchId: 'b-wt4', laneId: 'l1' }, EXEC_SESS);
  // 与 lane_claim 并存：worktree 场景下 lane_claim 仍锁批次状态写
  const claim = await byName.lane_claim.execute({ batchId: 'b-wt4', lane: 'l1' }, EXEC_SESS);
  assert.equal(claim.ok, true);
  assert.equal((await byName.lane_claim.execute({ batchId: 'b-wt4', lane: 'l1' }, EXEC_SESS)).ok, false, 'lane_claim 冲突仍生效');
  assert.equal((await byName.lane_release.execute({ batchId: 'b-wt4', lane: 'l1', token: claim.token }, EXEC_SESS)).ok, true);
  // 串行化：先持有 merge 队列锁 → merge 等待 → 释放后串行完成（无 git 锁错误）
  const lockPath = path.join(wtRoot(root, 'b-wt4'), '.merge.lock');
  const held = await lock.acquire(lockPath, { waitMs: 0 });
  assert.equal(held.ok, true);
  fs.writeFileSync(path.join(lanePath(root, 'b-wt4', 'l1'), 'f.txt'), 'x');
  await byName.lane_checkpoint.execute({ batchId: 'b-wt4', laneId: 'l1', message: 'x' }, EXEC_SESS);
  const pending = byName.lane_worktree_merge.execute({ batchId: 'b-wt4', laneId: 'l1' }, EXEC_SESS);
  // 【TA-F13 · 派生等待】原状 = 「到点（固定毫秒）后释放队列锁」（换机/慢机易 flaky；断言对象本不是耗时）。
  //   改为**状态驱动释放**，并写明本用例的显式前提：
  //     · **断言对象 = 串行化结果 `m.ok`（不是耗时）** —— 本用例证明的是「merge 只能排队、释放后完成」；
  //     · 释放时机不再由固定延迟决定，而由「锁仍被持有期间 merge **不得**完成」这一状态读数驱动：
  //       让出一次事件循环（`setImmediate`，无毫秒数）⇒ 断 merge 未完成 ⇒ 现场复核队列锁仍被持有 ⇒ 释放。
  let mergeSettled = false;
  pending.then(() => { mergeSettled = true; }, () => { mergeSettled = true; });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(mergeSettled, false, '队列锁未被释放前 merge 不得完成（否则等于绕过串行化）');
  const contender = await lock.acquire(lockPath, { waitMs: 0 });
  assert.equal(contender.ok, false, '前提：队列锁仍被本用例持有 ⇒ merge 只能等待（断言对象是串行化结果，不是耗时）');
  lock.release(lockPath, held.token);
  const m = await pending;
  assert.equal(m.ok, true, 'merge 等待队列锁后串行完成: ' + JSON.stringify(m));
  assert.equal(fs.existsSync(path.join(orchPath(root, 'b-wt4'), 'f.txt')), true);
});

test('T5 git 依赖：git 不可用 → create 清晰报错不挂起；checkpoint 降级留痕（B1/V-23，不再 fake no-op）', async () => {
  const { store, byName } = setup();
  await byName.wave_plan.execute({ batchId: 'b-wt5', tasks: [{ id: 'l1' }] }, EXEC_SESS);
  const prev = process.env.DSH_GIT_BIN;
  process.env.DSH_GIT_BIN = 'git-definitely-not-installed-xyz';
  try {
    const r = await byName.lane_worktree_create.execute({ batchId: 'b-wt5', laneId: 'l1' }, EXEC_SESS);
    assert.equal(r.ok, false);
    assert.ok(r.error && r.error.includes('git'), '清晰错误含 git 提示: ' + (r.error ?? ''));
    // B1/V-23（裁决 Q3=A）：强制对象是留痕不是 git ⇒ git 不可用不再当失败，落 `worktree.checkpoint`（commit=null）照算完成。
    const c = await byName.lane_checkpoint.execute({ batchId: 'b-wt5', laneId: 'l1', message: 'x' }, EXEC_SESS);
    assert.deepEqual({ ok: c.ok, committed: c.committed, commit: c.commit, mode: c.mode }, { ok: true, committed: false, commit: null, mode: 'no-git' }, '实测=' + JSON.stringify(c));
    assert.deepEqual((store.readBatch('sess-wt', 'b-wt5')?.events ?? []).filter((e) => e.type === 'worktree.checkpoint' && e.lane === 'l1').map((e) => e.commit), [null], '须落恰 1 条 commit:null 事件');
  } finally {
    if (prev === undefined) delete process.env.DSH_GIT_BIN; else process.env.DSH_GIT_BIN = prev;
  }
});

test('T6 B2 progress checkpoint：事件含 step/total + commit message 内嵌 "step N/total"；向后兼容', async () => {
  const { root, store, byName } = setup();
  await byName.wave_plan.execute({ batchId: 'b-wt6', tasks: [{ id: 'l1' }] }, EXEC_SESS);
  await byName.lane_worktree_create.execute({ batchId: 'b-wt6', laneId: 'l1' }, EXEC_SESS);
  const lane = lanePath(root, 'b-wt6', 'l1');
  // 带 progress：事件含 step/total + commit message 内嵌 "step 1/3"（git log 可查）
  fs.writeFileSync(path.join(lane, 'a.txt'), 'step one');
  const c = await byName.lane_checkpoint.execute({ batchId: 'b-wt6', laneId: 'l1', message: 'done a', progress: { step: 1, total: 3 } }, EXEC_SESS);
  assert.equal(c.ok, true);
  assert.equal(c.committed, true);
  assert.ok(c.commit, 'commit hash 返回');
  const log = git(['-C', lane, 'log', '--oneline', '-5']);
  assert.ok(log.stdout.includes('step 1/3'), 'commit message 内嵌 step 1/3，git log: ' + log.stdout);
  let batch = store.readBatch('sess-wt', 'b-wt6');
  let ev = batch.events.find((e) => e.type === 'worktree.checkpoint' && e.lane === 'l1');
  assert.equal(ev.step, 1, '事件 step');
  assert.equal(ev.total, 3, '事件 total');
  // 向后兼容：不传 progress → 事件无 step/total、commit message 保持现状格式
  fs.writeFileSync(path.join(lane, 'b.txt'), 'plain');
  const c2 = await byName.lane_checkpoint.execute({ batchId: 'b-wt6', laneId: 'l1', message: 'plain' }, EXEC_SESS);
  assert.equal(c2.committed, true);
  batch = store.readBatch('sess-wt', 'b-wt6');
  const evs = batch.events.filter((e) => e.type === 'worktree.checkpoint' && e.lane === 'l1');
  assert.equal(evs.length, 2);
  const ev2 = evs[1];
  assert.equal(ev2.step, undefined, '无 progress → 事件无 step');
  assert.equal(ev2.total, undefined, '无 progress → 事件无 total');
  assert.equal(ev2.message.includes('step'), false, '无 progress → commit message 无 step 段: ' + ev2.message);
  // 非法 progress fail-closed（【批 `punky-engine-pure-spec`】原「双层」在本批收成**引擎层单层**：
  //   旧形态下 `step:1.5` 由宿主 `defineTool` 的 `progress.step:{type:'integer'}` 参数校验以
  //   `invalid arguments: "step" must be an integer` 前置拒；e1 之后本源直调纯 spec 的裸处理器
  //   ⇒ 落到执行层 `Number.isInteger` 守卫（`lib/tools/lane-worktree-tools.js`）抛 `invalid progress`。
  //   判据意图不变：**任何非法 progress 都必须 fail-closed**（越界与类型错都不得静默放行）。
  //   宿主参数面那道门由 F-1 `suite_selfcheck` 的 `schema-compile` 承接（`lane_checkpoint` 抽样）。
  await assert.rejects(() => byName.lane_checkpoint.execute({ batchId: 'b-wt6', laneId: 'l1', message: 'x', progress: { step: 0, total: 3 } }, EXEC_SESS), /invalid progress/);
  await assert.rejects(() => byName.lane_checkpoint.execute({ batchId: 'b-wt6', laneId: 'l1', message: 'x', progress: { step: 4, total: 3 } }, EXEC_SESS), /invalid progress/);
  await assert.rejects(() => byName.lane_checkpoint.execute({ batchId: 'b-wt6', laneId: 'l1', message: 'x', progress: { step: 1.5, total: 3 } }, EXEC_SESS), /invalid progress/);
});

test('T7 B2 lane_checkpoint_status：只读查询 checkpoint 历史 + latest；不依赖 git', async () => {
  const { root, store, byName } = setup();
  await byName.wave_plan.execute({ batchId: 'b-wt7', tasks: [{ id: 'l1' }] }, EXEC_SESS);
  // 未建 worktree 也可查（事件流驱动，零 git 依赖）：空历史 + latest=null + worktree 字段缺席
  let st = await byName.lane_checkpoint_status.execute({ batchId: 'b-wt7', laneId: 'l1' }, EXEC_SESS);
  assert.equal(st.ok, true);
  assert.deepEqual(st.checkpoints, []);
  assert.equal(st.latest, null);
  assert.equal(st.branch, 'punky/l1');
  assert.equal(st.worktree, undefined, 'worktree 未建 → 字段缺席');
  // 建 worktree + 两次 checkpoint（一次带 progress、一次不带）→ 历史与 latest 正确
  await byName.lane_worktree_create.execute({ batchId: 'b-wt7', laneId: 'l1' }, EXEC_SESS);
  const lane = lanePath(root, 'b-wt7', 'l1');
  fs.writeFileSync(path.join(lane, 'a.txt'), 'v1');
  await byName.lane_checkpoint.execute({ batchId: 'b-wt7', laneId: 'l1', message: 'plain first' }, EXEC_SESS);
  fs.writeFileSync(path.join(lane, 'b.txt'), 'v2');
  await byName.lane_checkpoint.execute({ batchId: 'b-wt7', laneId: 'l1', message: 'progressed', progress: { step: 2, total: 5 } }, EXEC_SESS);
  st = await byName.lane_checkpoint_status.execute({ batchId: 'b-wt7', laneId: 'l1' }, EXEC_SESS);
  assert.equal(st.ok, true);
  assert.equal(st.checkpoints.length, 2);
  assert.equal(st.checkpoints[0].message, 'b-wt7/l1: plain first');
  assert.equal(st.checkpoints[0].step, undefined, '无 progress 的 checkpoint 无 step');
  assert.equal(st.checkpoints[1].message, 'b-wt7/l1: step 2/5 — progressed');
  assert.equal(st.checkpoints[1].step, 2);
  assert.equal(st.checkpoints[1].total, 5);
  assert.ok(st.checkpoints[0].commit && st.checkpoints[0].ts, 'commit/ts 在事件内');
  assert.deepEqual(st.latest, { step: 2, total: 5 }, 'latest = 最近一次携带 progress 的 checkpoint');
  assert.ok(st.worktree && st.worktree.replace(/\\/g, '/').includes('b-wt7/l1'), 'worktree 已建 → 目录存在性探测返回: ' + st.worktree);
  // git 不可用仍可查（只读，零 git 调用）
  const prev = process.env.DSH_GIT_BIN;
  process.env.DSH_GIT_BIN = 'git-definitely-not-installed-xyz';
  try {
    const s2 = await byName.lane_checkpoint_status.execute({ batchId: 'b-wt7', laneId: 'l1' }, EXEC_SESS);
    assert.equal(s2.ok, true);
    assert.equal(s2.checkpoints.length, 2);
    assert.deepEqual(s2.latest, { step: 2, total: 5 });
  } finally {
    if (prev === undefined) delete process.env.DSH_GIT_BIN; else process.env.DSH_GIT_BIN = prev;
  }
  // 未知 lane / 未知批次 → 清晰错误
  await assert.rejects(() => byName.lane_checkpoint_status.execute({ batchId: 'b-wt7', laneId: 'nope' }, EXEC_SESS), /unknown lane/);
  await assert.rejects(() => byName.lane_checkpoint_status.execute({ batchId: 'b-wt7-nope', laneId: 'l1' }, EXEC_SESS), /batch not found/);
});

// ── T8 L5 隔离结果可判定（RED：**创建成功 ≠ 隔离生效**）────────────────────────────
// 冻结判据：`isolated = (baseFiles > 0) && worktree 注册命中`。当前空 seed 形态（lane 基线 = `_repo` 的
//   空种子提交）⇒ `baseFiles` 恒 0 ⇒ `isolated` 恒 false —— 这是**正确读数**，本套件要证的正是它。
// 三件套核验的锚点 = `_repo`：这些 worktree 注册在 `_repo` 内（真项目仓视角只有主工作树一行 ⇒ 用真仓作
//   锚点会恒判「未创建」）。本用例只取「注册命中」这一半锚定面，故经 `repoPath()` 直问 `_repo`。
test('T8 L5 可判定：reason 枚举穷尽三分支 + isolated/baseFiles 单一判定位 + schema 同步声明（RED-5）', async () => {
  const { root, byName } = setup();
  const tool = byName.lane_worktree_create;

  // ① schema 同步声明（`additionalProperties:false` 下漏声明 ⇒ 宿主判 invalid output **假失败** ⇒
  //    写入已成功却报失败 ⇒ 调用方重试 ⇒ 重复建树）
  const schema = outputSchemaOf(tool);
  assert.ok(schema, 'lane_worktree_create 须暴露 output.schema');
  assert.equal(schema.additionalProperties, false, '前提：schema 为 additionalProperties:false');
  assert.deepEqual(schema.properties.reason.enum, ['created', 'reused', 'recreated-after-residual'],
    'reason 枚举闭集（无 other/unknown 兜底）');
  assert.equal(schema.properties.isolated.type, 'boolean');
  assert.equal(schema.properties.baseFiles.type, 'integer');

  await byName.wave_plan.execute({ batchId: 'b-wt8', tasks: [{ id: 'l1' }, { id: 'l2' }, { id: 'l3' }] }, EXEC_SESS);

  // ② 全新创建（无任何残留证据）⇒ reason='created'
  const r1 = await tool.execute({ batchId: 'b-wt8', laneId: 'l1' }, EXEC_SESS);
  assert.equal(r1.reason, 'created');
  assert.equal(r1.reused, false);
  assert.equal(r1.baseFiles, 0, '空 seed 形态：基线受控文件数 = 0（可达反例，现成）');
  assert.equal(r1.isolated, false, '空 seed ⇒ 隔离未生效');
  assertOutputConforms(tool, r1, 'created 分支返回值');

  // ③ 幂等复用 ⇒ reason='reused'；RED-5：`ok:true + reused:true + baseFiles===0` 仍**不得**判为隔离生效
  const r2 = await tool.execute({ batchId: 'b-wt8', laneId: 'l1' }, EXEC_SESS);
  assert.equal(r2.ok, true);
  assert.equal(r2.reused, true);
  assert.equal(r2.reason, 'reused');
  assert.equal(r2.baseFiles, 0);
  assert.equal(r2.isolated, false, 'RED-5：「创建成功」不得被判为隔离生效');
  assertOutputConforms(tool, r2, 'reused 分支返回值');

  // ④ 残留后重建（lane 分支留存 = 崩溃/未合并残留）⇒ reason='recreated-after-residual'
  await tool.execute({ batchId: 'b-wt8', laneId: 'l2' }, EXEC_SESS);
  fs.rmSync(lanePath(root, 'b-wt8', 'l2'), { recursive: true, force: true }); // 注册与目录同时抹掉
  assert.equal(git(['-C', repoPath(root, 'b-wt8'), 'worktree', 'prune']).ok, true, '构造：清注册');
  assert.equal(refExists(root, 'b-wt8', 'refs/heads/punky/l2'), true, '构造前提：残留 lane 分支仍在');
  const r3 = await tool.execute({ batchId: 'b-wt8', laneId: 'l2' }, EXEC_SESS);
  assert.equal(r3.reason, 'recreated-after-residual', '残留分支在场 ⇒ 清理重建（挂载既有分支）');
  assertOutputConforms(tool, r3, 'recreated-after-residual 分支返回值');

  // ⑤ 残留孤儿目录（未注册但目录在场）⇒ 同属残留重建分支（枚举穷尽：不存在第四值）
  fs.mkdirSync(lanePath(root, 'b-wt8', 'l3'), { recursive: true });
  const r4 = await tool.execute({ batchId: 'b-wt8', laneId: 'l3' }, EXEC_SESS);
  assert.equal(r4.reason, 'recreated-after-residual', '孤儿残留目录 ⇒ 清理重建');
  for (const v of [r1, r2, r3, r4]) {
    assert.ok(schema.properties.reason.enum.includes(v.reason), 'reason 取值恒落在枚举闭集内：' + v.reason);
  }
});

// ── T9 A2 早退不丢断点指针（无 lane worktree 形态）──────────────────────────────────────
// 【批 `punky-quality-a-20261106` · lane `e2-lane`】缺陷：`lane_checkpoint` 原 `if (!r.ok) return r;`
//   早于 laneProgress 写入块 ⇒ 无 worktree 批（leader-direct 形态）里断点指针**永不落盘**，
//   崩溃后新 worker 无从跳过已完成步骤（`lane_checkpoint_status` 恒 latest=none ⇒ 重复劳动）。
// 修法（spec A2 选乙：早退前先落 progress）：早退分支**只**补指针，**不落** `total_mismatch` /
//   `over_budget` —— 两条事件的语义前提是「确有 checkpoint」，无提交时落即假留痕，而误报会训练
//   成员忽略警示（`lib/state/resume.js:184`「比不报更有害」）⇒ 它们仍绑定提交成功路径。
// 本用例证四件：① 无 worktree + 带 progress ⇒ 指针落盘（**改前此断言为红**）② 事件面零新增
//   ③ 不带 progress ⇒ 不虚增 ④ lane 已终态 ⇒ 不补写。
test('T9 A2 早退不丢断点指针：无 worktree 时 laneProgress 仍落盘 / 降级留痕恰 1 条（commit:null）且无误导事件 / 无 progress 不虚增 / 终态不补写', async () => {
  const { root, store, byName } = setup();
  const lpOf = (batchId, laneId) => store.readBatch('sess-wt', batchId)?.laneProgress?.[laneId];
  const eventTypesOf = (batchId) => (store.readBatch('sess-wt', batchId)?.events ?? []).map((e) => e.type);

  // ① 正例：无 worktree + 带 progress ⇒ 指针已落；B1/V-21 后 `ok` 变 true（降级留痕算完成），指针仍走同一单点
  await byName.wave_plan.execute({ batchId: 'b-wt9', tasks: [{ id: 'l1' }] }, EXEC_SESS);
  assert.equal(fs.existsSync(lanePath(root, 'b-wt9', 'l1')), false, '构造前提：本批**不**建 lane worktree');
  const r1 = await byName.lane_checkpoint.execute(
    { batchId: 'b-wt9', laneId: 'l1', message: 'early-exit', progress: { step: 1, total: 3 } }, EXEC_SESS);
  assert.deepEqual({ ok: r1.ok, committed: r1.committed, commit: r1.commit, mode: r1.mode }, { ok: true, committed: false, commit: null, mode: 'no-worktree' }, '无 worktree ⇒ 降级留痕，实测=' + JSON.stringify(r1));
  assert.ok(String(r1.reason ?? '').includes('worktree'), '降级理由仍指向 lane worktree，实测=' + JSON.stringify(r1.reason));
  const lp1 = lpOf('b-wt9', 'l1');
  assert.ok(lp1, '早退前必须补写断点指针（改前此处 laneProgress 为 undefined ⇒ 本断言即红）');
  assert.deepEqual({ step: lp1.step, total: lp1.total, status: lp1.status }, { step: 1, total: 3, status: 'running' }, '断点指针载荷 = progress + status:running，实测=' + JSON.stringify(lp1));
  assert.equal(typeof lp1.updatedAt, 'string', '指针带 updatedAt（laneProgressWrite 补齐）');

  // ② 事件面：B1 后**恰 1 条**降级事件（commit:null + mode），但不落 total_mismatch / over-budget（语义前提是「确有提交」）
  const ev9 = eventTypesOf('b-wt9');
  assert.deepEqual((store.readBatch('sess-wt', 'b-wt9')?.events ?? []).filter((e) => e.type === 'worktree.checkpoint').map((e) => [e.commit, e.mode]),
    [[null, 'no-worktree']], '降级留痕须落恰 1 条 worktree.checkpoint 且 commit:null + mode：实测事件=' + JSON.stringify(ev9));
  assert.deepEqual(ev9.filter((t) => t === 'lane.over-budget' || t === 'lane.checkpoint.total_mismatch'), [],
    '早退分支不得落 total_mismatch / over-budget（误报比不报更有害）：实测事件=' + JSON.stringify(ev9));

  // ③ 反例：无 worktree + **不带** progress ⇒ laneProgress 不得凭空出现
  await byName.wave_plan.execute({ batchId: 'b-wt9b', tasks: [{ id: 'l1' }] }, EXEC_SESS);
  const r2 = await byName.lane_checkpoint.execute({ batchId: 'b-wt9b', laneId: 'l1', message: 'no-progress' }, EXEC_SESS);
  assert.equal(r2.ok, true);
  assert.equal(lpOf('b-wt9b', 'l1'), undefined, '不传 progress ⇒ 断点指针不得凭空虚增');

  // ④ 终态守卫：lane 已终态（skipped）⇒ 不补写（防指针与成员态语义打架）
  await byName.wave_plan.execute({ batchId: 'b-wt9c', tasks: [{ id: 'l1' }] }, EXEC_SESS);
  store.setMember('sess-wt', 'b-wt9c', 'l1', 'skipped');
  const r3 = await byName.lane_checkpoint.execute(
    { batchId: 'b-wt9c', laneId: 'l1', message: 'terminal', progress: { step: 2, total: 3 } }, EXEC_SESS);
  assert.equal(r3.ok, true);
  assert.equal(lpOf('b-wt9c', 'l1'), undefined, 'lane 已终态 ⇒ 不补写指针（成员态是终态的单一事实源）');
});

// ── T10 P-base 基线可得（plan AC-WR-10 的上半面）────────────────────────────────────────
// 论证对象：有基线源时 `_repo` = 主仓基线的**共享对象克隆**，lane worktree 真拿到源 HEAD 的受控文件。
// 判据只用**映射关系**（受控文件集相等 / 内容 blob 相等 / alternates 指向源），不写数量字面量（K-8）。
// 改前对照（同一夹具打在 d96ab99 的 `lane-worktree-ops.js` 上）：baseFiles=0 / 无 alternates / isolated=false。
// 【本批修改】基线源由「宿主会话头 cwd」改为「显式 repoRoot 入参」⇒ 本用例的两次 create 调用都显式给 repoRoot。
//   失败条件（改后）：不给 repoRoot 也拿到 clone-shared（即回落仍在）、或给了 repoRoot 读数仍为 none。
test('T10 P-base 基线：显式 repoRoot ⇒ baseline=clone-shared + lane 受控文件集 = 源 HEAD 受控文件集 + 内容同源；缺省 ⇒ none + 恰 1 行点名 repoRoot 的 warn', async () => {
  const { root, byName } = setup();
  const tool = byName.lane_worktree_create;
  const norm = (p) => { let q; try { q = fs.realpathSync.native(p); } catch { q = path.resolve(p); } return q.replace(/\\/g, '/').replace(/\/+$/, ''); };

  // 源仓 = 「主仓」替身：两文件（含子目录），一次提交
  const src = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-src-'));
  assert.equal(git(['init', '-b', 'main'], { cwd: src }).ok, true, '构造源仓');
  git(['config', 'user.name', 'fixture'], { cwd: src });
  git(['config', 'user.email', 'fixture@localhost'], { cwd: src });
  fs.writeFileSync(path.join(src, 'a.txt'), 'baseline A\n');
  fs.mkdirSync(path.join(src, 'sub'), { recursive: true });
  fs.writeFileSync(path.join(src, 'sub', 'b.txt'), 'baseline B\n');
  assert.equal(git(['add', '-A'], { cwd: src }).ok, true, '构造：git add');
  assert.equal(git(['commit', '-m', 'baseline'], { cwd: src }).ok, true, '构造：git commit');
  const srcFiles = git(['-C', src, 'ls-files']).stdout.split('\n').filter(Boolean);
  const srcHead = git(['-C', src, 'rev-parse', 'HEAD']).stdout;
  // 基线源不再取自会话头：会话上下文只提供 session id（sess-wt）；仓根一律走显式 repoRoot 入参。
  const SRC_SESS = EXEC_SESS;

  await byName.wave_plan.execute({ batchId: 'b-wt10', tasks: [{ id: 'l1' }] }, SRC_SESS);
  const r = await tool.execute({ batchId: 'b-wt10', laneId: 'l1', repoRoot: src }, SRC_SESS);
  assertOutputConforms(tool, r, 'T10 有源分支返回值');
  assert.equal(r.ok, true);
  assert.equal(r.baseline.kind, 'clone-shared', '有基线源 ⇒ kind=clone-shared');
  assert.equal(r.baseline.source, norm(src), '基线源 = 显式 repoRoot 解析出的仓根（会话头已不再是来源）');
  assert.equal(r.baseline.head, srcHead, '基线 = 源 HEAD');
  assert.equal(r.baseFiles, srcFiles.length, 'baseFiles = 源 HEAD 受控文件数（映射关系，非数量字面量）');
  assert.equal(r.baseline.files, srcFiles.length);
  assert.equal(r.isolated, true, '有基线 ⇒ 隔离真生效（改前恒 false）');

  const lane = lanePath(root, 'b-wt10', 'l1');
  const laneFiles = git(['-C', lane, 'ls-files']).stdout.split('\n').filter(Boolean);
  assert.deepEqual([...laneFiles].sort(), [...srcFiles].sort(), 'lane 受控文件集 = 源 HEAD 受控文件集');
  for (const rel of srcFiles) {
    // 内容同源：用 git 自身的 blob 口径比（不受 autocrlf 影响）
    assert.equal(git(['-C', lane, 'hash-object', rel]).stdout, git(['-C', src, 'rev-parse', 'HEAD:' + rel]).stdout,
      '抽验内容同源（blob sha 相等）: ' + rel);
  }
  // 共享对象库（不复制对象库）：alternates 在场并指向源
  const altFile = path.join(repoPath(root, 'b-wt10'), '.git', 'objects', 'info', 'alternates');
  assert.equal(fs.existsSync(altFile), true, 'clone-shared 必须留 alternates（共享对象库，不复制）');
  assert.equal(norm(fs.readFileSync(altFile, 'utf8').trim()), norm(path.join(src, '.git', 'objects')), 'alternates 指向源对象库');

  // 幂等：第二次调用复用同一 worktree（不重建、不重克隆）
  const r2 = await tool.execute({ batchId: 'b-wt10', laneId: 'l1', repoRoot: src }, SRC_SESS);
  assert.equal(r2.reused, true);
  assert.equal(r2.baseline.kind, 'clone-shared');
  assert.equal(r2.baseFiles, srcFiles.length);

  // 无源对照（**独立批 + 不给 repoRoot**）：显式标 none、读数诚实、告警恰 1 行且点名 repoRoot（AC-BD-2 对照组）
  const warns = [];
  const none = setup({}, { ...console, warn: (m) => warns.push(String(m)) });
  await none.byName.wave_plan.execute({ batchId: 'b-wt10b', tasks: [{ id: 'l1' }] }, EXEC_SESS);
  const r3 = await none.byName.lane_worktree_create.execute({ batchId: 'b-wt10b', laneId: 'l1' }, EXEC_SESS);
  assertOutputConforms(none.byName.lane_worktree_create, r3, 'T10 无源分支返回值');
  assert.equal(r3.ok, true, '无源不拒派：与今日同形（ok:true），但读数诚实标注');
  assert.equal(r3.baseline.kind, 'none', '无基线源 ⇒ 显式 none（不再静默）');
  assert.equal(r3.baseFiles, 0);
  assert.equal(r3.isolated, false);
  assert.equal(warns.filter((m) => m.includes('baseline.kind=none')).length, 1, '无源恰 1 行 warn，实测 warns=' + JSON.stringify(warns));
  assert.equal(warns.filter((m) => m.includes('repoRoot')).length, 1, '无源恰 1 行 warn 且点名 repoRoot（不给 = 已知退化，必须可见），实测 warns=' + JSON.stringify(warns));
});

// ── T11 步 1 显式错值 fail-closed（本批 plan 步 1 §1.3 / AC-BD-3）──────────────────────────────
// 论证对象：`repoRoot` **给了就必须可用** —— 不可用时抛错，不得静默退化成 `baseline.kind='none'`。
//   两档不可混：不传 = 已知退化（T10 后半段：ok:true + kind=none + 1 行 warn）；给错 = 操作者错误（当场抛）。
// 失败条件（改前必红）：改前的实现没有 `repoRoot` 入参 ⇒ 两个错值都被忽略 ⇒ 不抛且返回 kind=none ⇒ 本用例红。
// 失败条件（改后）：任一错值被放过（抛改退化为 none）、或抛错路径留下半成品 `_repo`、或不给 repoRoot 反而抛。
test('T11 步 1 显式 repoRoot 错值 fail-closed：非绝对路径 / 非 git 目录 ⇒ 抛错（不退化成 none），且不给 repoRoot 时不抛', async () => {
  const { root, byName } = setup();
  const tool = byName.lane_worktree_create;
  await byName.wave_plan.execute({ batchId: 'b-wt11', tasks: [{ id: 'l1' }] }, EXEC_SESS);

  // ① 相对路径（非绝对）⇒ 抛
  await assert.rejects(() => tool.execute({ batchId: 'b-wt11', laneId: 'l1', repoRoot: 'relative/not/abs' }, EXEC_SESS),
    /repoRoot 无效：必须是绝对路径/, '相对路径 ⇒ 抛（不退化）');

  // ② 绝对路径但不在任何 git 仓 ⇒ 抛，且错误串点名传入的路径
  const nonRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-nonrepo-'));
  try {
    await assert.rejects(() => tool.execute({ batchId: 'b-wt11', laneId: 'l1', repoRoot: nonRepo }, EXEC_SESS),
      (e) => String(e?.message ?? '').includes('不在任何 git 仓内') && String(e?.message ?? '').includes(nonRepo),
      '非 git 目录 ⇒ 抛且点名传入路径');
  } finally {
    fs.rmSync(nonRepo, { recursive: true, force: true });
  }

  // ③ fail-closed 发生在任何建仓动作之前：两次抛错后 `_repo` 仍不在场（不留半成品）
  assert.equal(fs.existsSync(wtRoot(root, 'b-wt11')), false, '抛错路径不得留下半成品 _repo/工作树');

  // ④ 对照：不给 repoRoot ⇒ 不抛（已知退化路径，读数在 T10 后半段）
  const ok = await tool.execute({ batchId: 'b-wt11', laneId: 'l1' }, EXEC_SESS);
  assert.equal(ok.ok, true, '不给 repoRoot ⇒ 不抛（已知退化，非操作者错误）');
  assert.equal(ok.baseline.kind, 'none', '缺省 ⇒ 显式 none，实测=' + JSON.stringify(ok.baseline));
});
