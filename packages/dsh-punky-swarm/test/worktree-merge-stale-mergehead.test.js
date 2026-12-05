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

// Q-2 回归（批 `punky-audit-fixes-a-20261205` · lane `e1-merge`；判据源 `plan/spec.md` §2.1 / §4.1 / AC-2·AC-3·AC-4）
//
// 缺陷（改前）：`doMerge` 冲突分支返回前**不结束在途 merge** ⇒ `MERGE_HEAD` 残留到同批下一次 merge：
//   ① 后随本应干净的 lane 被 git 以 `exit 128`（"Merging is not possible because you have unmerged files"）拒绝，
//      而 `!m.ok` 被一律归成 `conflict:true` ⇒ 无辜 lane 被判冲突终态；
//   ② 冲突清单读的是 **orch 全局** `diff --name-only --diff-filter=U` ⇒ 把**前一条 lane** 的冲突文件当本条 lane 的清单返回。
//   默认 `mergeAgent.enabled=false`（`lib/assembly/schema.js`）⇒ 缺省路径必然留下 `MERGE_HEAD` ⇒ 一次冲突毒化同批全部后续 lane。
//
// 定型修法（spec §4.1 **Y**）：**保留本次冲突现场**，改在**每次 `doMerge` 开工前**（取到 merge 队列锁之后、`git merge` 之前）
//   检测并清理陈旧在途 merge；冲突判据从 `!m.ok` 收敛为「未合并清单非空」。不变的不变量：冲突**返回那一刻**
//   lane worktree / lane 分支 / orch 在途 merge 三者全保留（故本文件也锁住这条，防将来有人改走 X「返回前 abort」）。
//
// 本文件三条用例对应 spec 的验收项：
//   S1 = AC-2 的 CTRL 半边（前驱干净 → 后随干净；同构对照）
//   S2 = AC-2 的 TREAT 半边（前驱冲突 → 后随 lane 不再被 128 拒、冲突清单不混入前驱文件）+ AC-3 下半面（冲突返回那一刻现场仍在）
//   S3 = AC-4（非冲突 git 失败不得归成 `conflict:true`）
// 现场读数的判定单点：`git -C <orch> rev-parse -q --verify MERGE_HEAD`（与 `lib/tools/merge-agent.js:57` 同形）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createTools } from '../lib/tools/register.js';
import { createStore } from '../lib/state/store.js';
import { assessC } from './helpers/gate-fixture.mjs';
import { withDefaultTeam } from './helpers/skill-paths.mjs';

const EXEC_SESS = { agent: { session: { id: 'sess-wt' } } };

function git(args, { cwd } = {}) {
  try {
    const out = execFileSync('git', args, {
      cwd: cwd ?? process.cwd(),
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    return { ok: true, stdout: String(out ?? '').trim(), stderr: '' };
  } catch (e) {
    return { ok: false, stdout: '', stderr: e?.stderr ? String(e.stderr).trim() : String(e?.message ?? e) };
  }
}

function setup() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-mh-'));
  const store = createStore(root);
  const ctx = { tools: { register: () => {} }, logger: console };
  const { tools } = createTools(ctx, { store, root, config: { capabilities: { worktree: { enabled: true } } } });
  // G1 前置：建批属 C 档动作 ⇒ 建批前先把会话评估为 C（与既有套件同一落盘函数）
  assessC(store, 'sess-wt', { rationale: 'fixture：stale MERGE_HEAD 回归套件建批前置评估（多 lane 治理 ⇒ C 档）' });
  return { root, store, byName: withDefaultTeam(Object.fromEntries(tools.map((t) => [t.name, t]))) };
}

function wtRoot(root, batchId) { return path.join(root, 'sessions', 'sess-wt', 'worktrees', batchId); }
function lanePath(root, batchId, laneId) { return path.join(wtRoot(root, batchId), laneId); }
function orchPath(root, batchId) { return path.join(wtRoot(root, batchId), 'orch'); }
const repoPath = (root, batchId) => path.join(wtRoot(root, batchId), '_repo');
const refExists = (root, batchId, ref) => git(['-C', repoPath(root, batchId), 'show-ref', '--verify', '--quiet', ref]).ok;
// 在途 merge 判定单点（与 lib/tools/merge-agent.js:57 的 checkInFlightMerge 同形）
const mergeHeadOf = (orch) => git(['-C', orch, 'rev-parse', '-q', '--verify', 'MERGE_HEAD']);

// ── S1 CTRL：前驱干净 → 后随干净（同构对照的基线组）──────────────────────────────────
// 论证对象：无在途 merge 的正常序列上，Y-1 判否 ⇒ 零动作（清理逻辑不得改变既有成功路径）。
// 失败条件：本用例在改前也应为绿（它是 S2 的对照），若变红说明改动破坏了正常合并。
test('S1 CTRL 前驱干净 → 后随干净：两条 lane 均 ok:true，全程无在途 merge 残留', async () => {
  const { root, byName } = setup();
  const B = 'b-mh-ctrl';
  const ORCH = orchPath(root, B);
  await byName.wave_plan.execute({ batchId: B, tasks: [{ id: 'la' }, { id: 'lb' }] }, EXEC_SESS);
  await byName.lane_worktree_create.execute({ batchId: B, laneId: 'la' }, EXEC_SESS);
  await byName.lane_worktree_create.execute({ batchId: B, laneId: 'lb' }, EXEC_SESS);

  fs.writeFileSync(path.join(lanePath(root, B, 'la'), 'f.txt'), 'from A');
  await byName.lane_checkpoint.execute({ batchId: B, laneId: 'la', message: 'a' }, EXEC_SESS);
  fs.writeFileSync(path.join(lanePath(root, B, 'lb'), 'g.txt'), 'from B');
  await byName.lane_checkpoint.execute({ batchId: B, laneId: 'lb', message: 'b' }, EXEC_SESS);

  const ma = await byName.lane_worktree_merge.execute({ batchId: B, laneId: 'la' }, EXEC_SESS);
  assert.equal(ma.ok, true, 'CTRL 前驱 la 合并成功: ' + JSON.stringify(ma));
  assert.equal(mergeHeadOf(ORCH).ok, false, 'CTRL 前驱合并后无在途 merge');
  const mb = await byName.lane_worktree_merge.execute({ batchId: B, laneId: 'lb' }, EXEC_SESS);
  assert.equal(mb.ok, true, 'CTRL 后随 lane 在干净前驱上合并成功: ' + JSON.stringify(mb));
  assert.deepEqual(mb.files ?? [], [], 'CTRL 后随 lane 无冲突清单: ' + JSON.stringify(mb.files ?? []));
  assert.equal(fs.readFileSync(path.join(ORCH, 'g.txt'), 'utf8'), 'from B', 'CTRL 后随 lane 产物已并入 orch');
  assert.equal(mergeHeadOf(ORCH).ok, false, 'CTRL 全程无在途 merge 残留（Y-1 判否 ⇒ 零动作）');
});

// ── S2 TREAT：前驱冲突 → 后随 lane 本应干净（核心；改前必红）────────────────────────────
// 序列与 spec §2.1 的设计期探针同构：la（改 f.txt，合入）→ lb（改 f.txt，真冲突）→ lc（只改 g.txt）/ ld（只改 h.txt）。
// 改前读数（本用例在旧实现上的红）：lc 返回 {ok:false, conflict:true, files:['f.txt'], stderr:'error: Merging is not
//   possible because you have unmerged files.'}（exit 128）—— 既被拒，又把 lb 的 f.txt 当成自己的清单。
// 改后读数：lc / ld 均 ok:true 且 files 为空；冲突返回那一刻现场仍全保留（AC-3 下半面）。
// 失败条件（改后）：任一后随 lane 仍被 128 拒 / 其 files 混入 f.txt / 或实现改走 X（返回前 abort）导致
//   「冲突返回时 MERGE_HEAD 仍在」这条断言变红。
test('S2 TREAT 前驱冲突 → 后随 lane 不被 128 拒、冲突清单不混入前驱文件，且冲突返回那一刻现场全保留', async () => {
  const { root, byName } = setup();
  const B = 'b-mh-treat';
  const ORCH = orchPath(root, B);
  await byName.wave_plan.execute({ batchId: B, tasks: [{ id: 'la' }, { id: 'lb' }, { id: 'lc' }, { id: 'ld' }] }, EXEC_SESS);
  for (const laneId of ['la', 'lb', 'lc', 'ld']) {
    await byName.lane_worktree_create.execute({ batchId: B, laneId }, EXEC_SESS);
  }
  // 四条 lane 均从 orch HEAD 切出：la 与 lb 改同一文件（物理冲突），lc / ld 各改自己的文件（本应干净）
  fs.writeFileSync(path.join(lanePath(root, B, 'la'), 'f.txt'), 'from A');
  await byName.lane_checkpoint.execute({ batchId: B, laneId: 'la', message: 'a' }, EXEC_SESS);
  fs.writeFileSync(path.join(lanePath(root, B, 'lb'), 'f.txt'), 'from B');
  await byName.lane_checkpoint.execute({ batchId: B, laneId: 'lb', message: 'b' }, EXEC_SESS);
  fs.writeFileSync(path.join(lanePath(root, B, 'lc'), 'g.txt'), 'from C');
  await byName.lane_checkpoint.execute({ batchId: B, laneId: 'lc', message: 'c' }, EXEC_SESS);
  fs.writeFileSync(path.join(lanePath(root, B, 'ld'), 'h.txt'), 'from D');
  await byName.lane_checkpoint.execute({ batchId: B, laneId: 'ld', message: 'd' }, EXEC_SESS);

  const ma = await byName.lane_worktree_merge.execute({ batchId: B, laneId: 'la' }, EXEC_SESS);
  assert.equal(ma.ok, true, 'TREAT 前驱 la 合并成功: ' + JSON.stringify(ma));

  const mb = await byName.lane_worktree_merge.execute({ batchId: B, laneId: 'lb' }, EXEC_SESS);
  assert.equal(mb.ok, false, 'TREAT lb 为真冲突: ' + JSON.stringify(mb));
  assert.equal(mb.conflict, true, 'TREAT lb 判为冲突: ' + JSON.stringify(mb));
  assert.ok((mb.files ?? []).includes('f.txt'), 'lb 冲突清单含自己改的 f.txt: ' + JSON.stringify(mb.files));

  // AC-3 下半面（不变的不变量）：冲突**返回那一刻** worktree / 分支 / 在途 merge 三者全保留
  assert.equal(fs.existsSync(path.join(lanePath(root, B, 'lb'), '.git')), true, 'lb lane worktree 保留');
  assert.equal(refExists(root, B, 'refs/heads/punky/lb'), true, 'lb lane 分支保留');
  assert.equal(mergeHeadOf(ORCH).ok, true, 'lb 冲突返回后 orch 在途 merge 仍在（MERGE_HEAD 在场 ⇒ 未改走 X）');

  // 核心半边①：后随 lane 只改自己的文件 ⇒ 不得被前驱残留拒绝（改前此处 exit 128）
  const mc = await byName.lane_worktree_merge.execute({ batchId: B, laneId: 'lc' }, EXEC_SESS);
  assert.equal(mc.ok, true, 'lc 合并不得被前驱遗留的在途 merge 拒绝（改前 exit 128）: ' + JSON.stringify(mc));
  // 核心半边②：冲突清单不得混入前驱 lane 的文件
  assert.deepEqual(mc.files ?? [], [], 'lc 冲突清单不得混入前驱 lane 的 f.txt，实测=' + JSON.stringify(mc.files ?? []));
  assert.equal(fs.readFileSync(path.join(ORCH, 'g.txt'), 'utf8'), 'from C', 'lc 产物已并入 orch');
  // 清理只丢 orch 的派生视图：abort 后 orch 回到合并前（lb 的冲突内容从未落进 orch）
  assert.equal(fs.readFileSync(path.join(ORCH, 'f.txt'), 'utf8'), 'from A', 'abort 只回退 orch 派生视图 ⇒ f.txt 回到合并前内容');
  assert.equal(mergeHeadOf(ORCH).ok, false, 'lc 合并完成后无在途 merge 残留');
  // 真来源未动（spec §4.2「不触碰真来源」限定）：lb 的 worktree 与分支仍在，内容仍是自己的
  assert.equal(fs.readFileSync(path.join(lanePath(root, B, 'lb'), 'f.txt'), 'utf8'), 'from B', 'lb lane worktree 内容不受 abort 影响');
  assert.equal(refExists(root, B, 'refs/heads/punky/lb'), true, 'lb lane 分支在清理后仍保留（可重跑 git merge 重建视图）');

  // 清理幂等：再一条后随 lane 仍干净合并且无新残留
  const md = await byName.lane_worktree_merge.execute({ batchId: B, laneId: 'ld' }, EXEC_SESS);
  assert.equal(md.ok, true, 'ld 合并亦不被前驱残留影响: ' + JSON.stringify(md));
  assert.deepEqual(md.files ?? [], [], 'ld 无冲突清单，实测=' + JSON.stringify(md.files ?? []));
  assert.equal(mergeHeadOf(ORCH).ok, false, 'ld 合并完成后仍无在途 merge 残留');
});

// ── S3 AC-4：非冲突的 git 失败不得冒充冲突 ────────────────────────────────────────────
// 构造（可复现、无随机）：orch 侧存在**未跟踪文件** `k.txt`，与本次合并要落地的 `k.txt` 同名 ⇒
//   git 在动索引**之前**就中止（"untracked working tree files would be overwritten by merge"），
//   故未合并清单为空 —— 这正是「`!m.ok` 但无冲突」的形态。
// 改前读数：返回 `{ok:false, conflict:true, files:[], stderr:…}` ⇒ `conflict` 为 true（吞并）。
// 改后读数：`{ok:false, conflict:false, error:…}`，未合并清单保持为空。
// 失败条件（改后）：conflict 仍为 true（判据仍是 `!m.ok`）/ error 缺失 / 构造前提（未合并清单空）不成立。
test('S3 非冲突 git 失败不冒充冲突：ok:false + conflict:false + error 非空（AC-4）', async () => {
  const { root, byName } = setup();
  const B = 'b-mh-nonconflict';
  const ORCH = orchPath(root, B);
  await byName.wave_plan.execute({ batchId: B, tasks: [{ id: 'le' }] }, EXEC_SESS);
  await byName.lane_worktree_create.execute({ batchId: B, laneId: 'le' }, EXEC_SESS);
  fs.writeFileSync(path.join(lanePath(root, B, 'le'), 'k.txt'), 'from E');
  await byName.lane_checkpoint.execute({ batchId: B, laneId: 'le', message: 'e' }, EXEC_SESS);
  // 构造：orch 侧未跟踪的 k.txt 遮挡本次合并
  fs.writeFileSync(path.join(ORCH, 'k.txt'), 'local junk, untracked');
  assert.deepEqual(git(['-C', ORCH, 'diff', '--name-only', '--diff-filter=U']).stdout.split('\n').filter(Boolean), [],
    '构造前提：本构造下未合并清单为空（不是冲突）');

  const r = await byName.lane_worktree_merge.execute({ batchId: B, laneId: 'le' }, EXEC_SESS);
  assert.equal(r.ok, false, '非冲突 git 失败 ⇒ ok:false，实测=' + JSON.stringify(r));
  assert.equal(r.conflict, false, '不得把非冲突 git 失败归成 conflict:true（改前吞并），实测=' + JSON.stringify(r));
  assert.equal(typeof r.error, 'string', 'error 为字符串，实测=' + JSON.stringify(r.error));
  assert.ok(String(r.error).length > 0, 'error 非空并携带 git 原文，实测=' + JSON.stringify(r.error));
  assert.deepEqual(git(['-C', ORCH, 'diff', '--name-only', '--diff-filter=U']).stdout.split('\n').filter(Boolean), [],
    '对照读数：该次失败后仍未合并清单为空');
});
