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

import fs from 'node:fs';
import path from 'node:path';
import * as lock from '../lock.js';
import { SAFE_ID, assertLaneId, laneSlug } from '../state/constants.js';
import { runGit } from './git-utils.js';
const RESERVED_LANE = new Set(['_repo', 'orch']);
export const ORCH_BRANCH = 'punky/orch';
const MERGE_WAIT_MS = 60_000;
// ── P-base（批 punky-writedomain-retire-20261130 · lane e2-worktree-base）──────────────────────────
//   缺陷：`_repo` 由 `git init` 造的**空壳独立仓**（空种子提交）⇒ lane worktree 里零仓文件、
//   `countBaseFiles` 恒 0 ⇒ `isolated` 恒 false，而工具仍返 `ok:true`（静默失真：调用方以为隔离生效）。
//   修法（plan §2.3 方案 A）：`_repo` = **主仓基线的共享对象克隆**（`git clone --shared`），
//   lane worktree 从 `_repo` 的 HEAD 切出 ⇒ 真拿到主仓受控文件；主仓写入面保持为零。
export const BASELINE_KIND = Object.freeze({ CLONE_SHARED: 'clone-shared', NONE: 'none' });
const LEGACY_SEED_BRANCH = 'punky/main'; // 旧形态 `git init -b punky/main` 的初始分支（空种子，可弃）

function batchWtRoot(root, sessionId, batchId) { return path.join(root, 'sessions', sessionId, 'worktrees', batchId); }
function mainRepoDir(root, sessionId, batchId) { return path.join(batchWtRoot(root, sessionId, batchId), '_repo'); }
export function orchDirOf(root, sessionId, batchId) { return path.join(batchWtRoot(root, sessionId, batchId), 'orch'); }
// 【D-1·P4】目录名 / 分支名 / 锁文件名必须是**同一把**名字（`laneSlug`，单点在 constants.js）：
//   原先 `path.join(..., laneId)` 对含 `/` 的 lane **不抛错**、把 `exec/impl-a` 静默嵌套成
//   `…/<batch>/exec/impl-a` ⇒ 与 `RESERVED_LANE`（`_repo`/`orch`）以及名为 `exec` 的 lane 抢同一层
//   命名空间（两层目录被当成一条 lane）。现扁平化为 `exec@impl-a`。
//   入参合法性仍由 `validateIds`（工具层唯一入口）负责，本函数保持纯路径构造、不新增抛错面。
export function laneDirOf(root, sessionId, batchId, laneId) { return path.join(batchWtRoot(root, sessionId, batchId), laneSlug(laneId)); }
function mergeLockFile(root, sessionId, batchId) { return path.join(batchWtRoot(root, sessionId, batchId), '.merge.lock'); }
// 【D-1·P5】`punky/<laneId>` 本身对含 `/` 的 lane 是**合法 ref**（`git check-ref-format` VALID），
//   但「目录/锁名/分支名同一把名字」优先：统一 slug ⇒ `punky/exec@impl-a`（亦 VALID）。
export const laneBranch = (laneId) => 'punky/' + laneSlug(laneId);

export function normPath(p) {
  let abs = path.resolve(p);
  try { abs = fs.realpathSync.native(abs); } catch {  }
  return abs.replace(/\\/g, '/').replace(/\/+$/, '');
}

export function validateIds(sessionId, batchId, laneId) {
  if (!SAFE_ID.test(String(sessionId))) throw new Error('invalid sessionId: ' + sessionId);
  if (!SAFE_ID.test(String(batchId))) throw new Error('invalid batchId: ' + batchId);
  // 【D-1】lane 走**独立**语法（允许两段式 `layer/name`，即本仓取 id / 分支 / 目录 / 锁名的现实命名法）：
  //   sessionId / batchId 仍逐字走 `SAFE_ID`（路径组件不得含分隔符）。这是「同一 id 四入口两口径」
  //   收成单一口径的那一刀 —— 此前 `SAFE_ID.test('exec/impl-a')` 为 false ⇒ `lane_checkpoint` 的
  //   `laneDirOf` 链在开工前就抛 `invalid laneId`，结构性不可达。
  assertLaneId(laneId);
  if (RESERVED_LANE.has(laneId)) throw new Error('laneId conflicts with engine layout: ' + laneId);
}

function ensureGitIdentity(repo) {
  const name = runGit(repo, ['config', 'user.name']);
  const email = runGit(repo, ['config', 'user.email']);
  if (!name.ok || !name.stdout) runGit(repo, ['config', 'user.name', 'punky']);
  if (!email.ok || !email.stdout) runGit(repo, ['config', 'user.email', 'punky@localhost']);
}

// ── 基线源解析与 `_repo` 三分支（P-base · plan §2.3）────────────────────────────────

/**
 * 基线源解析（**只认显式入参**；本批 plan 步 1 §1.1 / §1.3）。
 *
 * 来源只有一处：调用方显式传入的 `repoRoot`（绝对路径）。两段式解析保持既有语义：
 *   `repoRoot` → `rev-parse --show-toplevel` 得 top → `rev-parse --git-common-dir` 得 common；
 *   `basename(common) === '.git'` ⇒ 源 = `dirname(common)`（linked worktree 时回到主仓），否则源 = top。
 *
 * 为什么两段：`lane_worktree_create` 成员**也能调**（`suite.js` 里 memberDeny:false）。成员若在某个 lane
 *   worktree 内给出该 worktree 的路径，单用 `--show-toplevel` 会把「那个 lane 的分支 HEAD」错当基线。
 * 为什么禁隐式回落：引擎进程 cwd 与调用方会话毫无关系（宿主是 Desktop 派生的 web 进程）；而宿主执行上下文
 *   里的会话 cwd 同样不可靠 —— 它可能指向一个非 git 目录（静默退化成 `kind='none'`），更坏的是它可能恰指向
 *   **另一个仓**：那时 `kind='clone-shared'` + `isolated=true` 的回执看起来完全正常，错基线不可见。⇒ 不猜。
 *
 * 三种输入形态的回执必须可区分（否则又是「两种答案写在同一个回执上」）：
 *   · 未给（`undefined` / `null`）⇒ 返回 `null`：已知退化，工具层落 1 行 warn + `baseline.kind='none'`；
 *   · 给了但不可用（非字符串 / 空串 / 非绝对路径 / 不存在 / 不在任何 git 仓）⇒ **抛错**：操作者错误须当场知道；
 *   · 给了且可用 ⇒ 返回经 realpath 归一的源仓根。
 * @param {unknown} repoRoot 调用方显式传入的仓根（绝对路径；主仓根或仓内任一目录均可）
 * @returns {string|null} 源仓根（已 realpath 归一）或 null（未给 ⇒ 无可用基线源）
 */
export function resolveBaselineSourceOf(repoRoot) {
  if (repoRoot === undefined || repoRoot === null) return null;
  if (typeof repoRoot !== 'string' || repoRoot.trim().length === 0) {
    throw new Error('repoRoot 无效：期望非空绝对路径字符串，收到 ' + JSON.stringify(repoRoot)
      + '（不传即退化 baseline.kind=none；给了就必须可用）');
  }
  if (!path.isAbsolute(repoRoot)) throw new Error('repoRoot 无效：必须是绝对路径，收到 ' + JSON.stringify(repoRoot));
  let stat = null;
  try { stat = fs.statSync(repoRoot); } catch { stat = null; }
  if (stat === null) throw new Error('repoRoot 不可用：路径不存在 ' + repoRoot);
  if (!stat.isDirectory()) throw new Error('repoRoot 不可用：不是目录 ' + repoRoot);
  const top = runGit(repoRoot, ['rev-parse', '--show-toplevel']);
  if (!top.ok || top.stdout.length === 0) {
    throw new Error('repoRoot 不可用：' + repoRoot + ' 不在任何 git 仓内（git rev-parse --show-toplevel 失败：'
      + (top.stderr || ('exit ' + top.code)) + '）');
  }
  const topDir = normPath(top.stdout);
  const common = runGit(topDir, ['rev-parse', '--git-common-dir']);
  if (!common.ok || common.stdout.length === 0) return topDir;
  const commonDir = normPath(path.resolve(topDir, common.stdout));
  return path.basename(commonDir) === '.git' ? normPath(path.dirname(commonDir)) : topDir;
}

/** alternates 条目（原样未解析）；非 clone-shared 形态 ⇒ 空数组。 */
function alternatesOf(repo) {
  try {
    return fs.readFileSync(path.join(repo, '.git', 'objects', 'info', 'alternates'), 'utf8')
      .split('\n').map((s) => s.trim()).filter(Boolean);
  } catch { return []; }
}

function alternatesHealthyOf(repo, entries) {
  const base = path.join(repo, '.git', 'objects');
  return entries.every((e) => {
    try { return fs.existsSync(path.isAbsolute(e) ? e : path.resolve(base, e)); } catch { return false; }
  });
}

/**
 * `_repo` 在场判据 —— 用 git 自己认不认它。
 * 旧写法 `fs.existsSync(path.join(repo, 'HEAD'))` 只对**裸仓**成立：`git init` 造的是普通仓
 * （HEAD 在 '<repo>/.git/HEAD'）⇒ 该判据恒 false ⇒ 每次调用都 re-init；而 `init -b` 会把 HEAD
 * 重指到 punky/main，对 clone 形态是破坏性动作。
 */
const repoPresentOf = (repo) => fs.existsSync(repo) && runGit(repo, ['rev-parse', '--git-dir']).ok;

/**
 * `_repo` 健康判读（**对象面**是唯一判据）。
 * p0 实测（plan 附录 B · P-6/P-7）：源 objects 被挪走后 `rev-parse HEAD` 与 `ls-files` **仍为真**
 * （refs/index 不碰对象），只有 `cat-file -e HEAD^{tree}` 与 `fsck --connectivity-only` 变假。
 * ⇒ 拿 `ls-files` 当健康检查是**假绿**（AC-WR-10 的反向陷阱）。
 */
function repoHealthOf(repo) {
  const alternates = alternatesOf(repo);
  const objectsOk = runGit(repo, ['cat-file', '-e', 'HEAD^{tree}']).ok;
  const alternatesOk = alternates.length === 0 ? true : alternatesHealthyOf(repo, alternates);
  return { alternates, objectsOk, alternatesOk, healthy: objectsOk && alternatesOk };
}

// 旧空种子分支是否可弃（`commit --allow-empty` 的空种子 = 零文件）
function legacySeedOnly(repo) {
  if (!runGit(repo, ['show-ref', '--verify', '--quiet', 'refs/heads/' + LEGACY_SEED_BRANCH]).ok) return true;
  const tree = runGit(repo, ['ls-tree', '-r', '--name-only', LEGACY_SEED_BRANCH]);
  return tree.ok && tree.stdout.length === 0;
}

/**
 * 会**丢提交**的分支清单（重建的唯一门槛，K-7）：`refs/heads/punky/*` 去掉 orch 与「空种子」分支。
 * 重建只在清单为空时进行；非空 ⇒ fail-closed（静默删数据比报错更坏）。
 */
function blockingBranchesOf(repo) {
  const r = runGit(repo, ['for-each-ref', '--format=%(refname:short)', 'refs/heads/punky/']);
  if (!r.ok) return [];
  return r.stdout.split('\n').map((s) => s.trim()).filter(Boolean)
    .filter((b) => b !== ORCH_BRANCH && !(b === LEGACY_SEED_BRANCH && legacySeedOnly(repo)));
}

/**
 * 造基线仓：有源 ⇒ `git clone --shared`（共享源对象库，不复制对象库）；无源 ⇒ 现状空仓 + 空种子。
 * 三条 flag 各有理由（逐条可核）：
 *   · `--shared`：`_repo` 通过 'objects/info/alternates' 指向源对象库（p0 实测 `_repo/.git` ≈ 0.12 MB）；
 *   · `--no-hardlinks`：不建硬链接（落盘形态可读、可整目录拷走）；
 *   · `--no-checkout`：`_repo` 自己的工作树从不被用（只有 orch / lane worktree 被用）⇒ 不检出，
 *     省掉一份与单 lane 同量级的检出（本机实测 766 文件 / 10.34 MB）。
 */
function createBaselineRepo(repo, source) {
  if (source !== null) {
    const clone = runGit(path.dirname(repo), ['clone', '--shared', '--no-hardlinks', '--no-checkout', source, repo]);
    if (!clone.ok) throw new Error('git clone --shared failed: ' + clone.stderr);
    pruneInheritedPunkyRefs(repo);
    return BASELINE_KIND.CLONE_SHARED;
  }
  fs.mkdirSync(repo, { recursive: true });
  const init = runGit(repo, ['init', '-b', 'punky/main']);
  if (!init.ok) throw new Error('git init failed: ' + init.stderr);
  ensureGitIdentity(repo);
  const seed = runGit(repo, ['commit', '--allow-empty', '-m', 'punky orch seed']);
  if (!seed.ok) throw new Error('seed commit failed: ' + seed.stderr);
  return BASELINE_KIND.NONE;
}

/**
 * 删掉 clone 继承来的 `punky/*` 分支（源仓自己的分支属于源，不属于本批）。
 * 为什么必须删：`ensureOrch` 见 `punky/orch` 在场就**挂载既有分支**（崩溃保全语义）⇒ 源里的陈旧
 * `punky/orch` 会让 lane 基线变成那条旧分支，而不是源 HEAD（「基线 = clone 的 HEAD」就落空）。
 */
function pruneInheritedPunkyRefs(repo) {
  const r = runGit(repo, ['for-each-ref', '--format=%(refname)', 'refs/heads/punky/']);
  if (!r.ok) return;
  const head = runGit(repo, ['symbolic-ref', '--quiet', 'HEAD']);
  const headRef = head.ok ? head.stdout : '';
  for (const ref of r.stdout.split('\n').map((s) => s.trim()).filter(Boolean)) {
    if (ref === headRef) continue; // 源 HEAD 恰落在 punky/* 的极端形态：检出分支不可删
    runGit(repo, ['update-ref', '-d', ref]);
  }
}

/**
 * `_repo` 的基线元数据（输出面 / 事件面 `baseline` 的单一来源；只存元数据，不存文件列表）。
 * `files` 由工具层按 lane worktree 的受控文件数补齐。
 */
function baselineOfRepo(repo) {
  const head = runGit(repo, ['rev-parse', 'HEAD']);
  const alternates = alternatesOf(repo);
  if (alternates.length === 0) return { kind: BASELINE_KIND.NONE, head: head.ok ? head.stdout : null };
  const objectsDir = path.resolve(path.join(repo, '.git', 'objects'), alternates[0]);
  const source = path.basename(path.dirname(objectsDir)) === '.git'
    ? path.dirname(path.dirname(objectsDir))
    : path.dirname(objectsDir);
  return { kind: BASELINE_KIND.CLONE_SHARED, source: normPath(source), head: head.ok ? head.stdout : null };
}

/**
 * `_repo` 保证（三分支幂等；plan §2.3 第 2 点）。
 *   ① 不在场 ⇒ 有基线源克隆（clone-shared）；无源退化 init + 空种子（与今日同形，但输出面标 none）；
 *   ② 在场且对象面健康、且无需升级 ⇒ 复用，零动作；
 *   ③ 在场但对象面坏 / 旧空壳（无 alternates）/ 有源而未基线 ⇒ **仅当无阻塞分支**（K-7）删掉重建；
 *      有阻塞分支 ⇒ fail-closed 抛清晰错误（绝不静默删带 lane 提交的仓）。
 * 「有源但无 alternates 就必须升级」不能省：旧空壳的对象面是**健康**的（空种子提交有效）⇒ 只看
 *   health 会永远复用空壳，lane worktree 永远拿不到主仓文件（= 本缺陷原地复发）。
 * @returns {{repo: string, action: 'cloned'|'init-degraded'|'reused'|'rebuilt', baseline: object}}
 */
export function ensureRepo(root, sessionId, batchId, { baselineSource = null } = {}) {
  const repo = mainRepoDir(root, sessionId, batchId);
  const source = typeof baselineSource === 'string' && baselineSource.length > 0 ? normPath(baselineSource) : null;
  if (!repoPresentOf(repo)) {
    fs.mkdirSync(path.dirname(repo), { recursive: true });
    const kind = createBaselineRepo(repo, source);
    ensureGitIdentity(repo);
    return { repo, action: kind === BASELINE_KIND.NONE ? 'init-degraded' : 'cloned', baseline: baselineOfRepo(repo) };
  }
  const health = repoHealthOf(repo);
  const needsUpgrade = source !== null && health.alternates.length === 0;
  if (health.healthy && !needsUpgrade) {
    ensureGitIdentity(repo);
    return { repo, action: 'reused', baseline: baselineOfRepo(repo) };
  }
  const blocking = blockingBranchesOf(repo);
  if (blocking.length > 0) {
    throw new Error('lane 基线重建被拒：' + repo + ' 内仍有未合并的 lane 分支 [' + blocking.join(', ')
      + ']（重建会吃掉这些提交）。请先人工核查（git -C ' + repo + ' fsck），或把它们 merge 进 '
      + ORCH_BRANCH + ' 后重试；本工具不静默删除带 lane 提交的仓。');
  }
  fs.rmSync(repo, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(repo), { recursive: true });
  const kind = createBaselineRepo(repo, source);
  ensureGitIdentity(repo);
  return { repo, action: 'rebuilt', baseline: baselineOfRepo(repo) };
}

export function listWorktrees(repo) {
  const r = runGit(repo, ['worktree', 'list', '--porcelain']);
  if (!r.ok) return [];
  const paths = [];
  for (const line of r.stdout.split('\n')) {
    if (line.startsWith('worktree ')) paths.push(normPath(line.slice('worktree '.length)));
  }
  return paths;
}

export const countBaseFiles = (dir) => { const r = runGit(dir, ['ls-files']); return r.ok ? r.stdout.split('\n').filter(Boolean).length : 0; };

function removeWorktreeDir(repo, dir) {
  if (listWorktrees(repo).includes(normPath(dir))) {
    runGit(repo, ['worktree', 'remove', '--force', dir]);
  }
  if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  runGit(repo, ['worktree', 'prune']);
}

const WORKTREE_OPS = Object.freeze(['list', 'remove', 'add-branch', 'add-existing-branch', 'show-ref']);
const gitFailureOf = (r) => ({ message: String(r?.stderr ?? '').trim() || ('git exit ' + String(r?.code)), code: r?.code });
function worktreeOpError(op, dir, e) {
  if (!WORKTREE_OPS.includes(op)) throw new Error('unknown worktree op: ' + op + '（合法值：' + WORKTREE_OPS.join('/') + '）');
  const base = String(e?.message ?? e);
  const err = new Error(`${op} failed: ${dir} — ${base}` + (e && 'code' in e ? ` (exit ${e.code})` : ''));
  err.worktreeOp = { op, path: dir, originalMessage: base, gitExit: e && 'code' in e ? e.code : undefined };
  return err;
}

// 集成分支 worktree（幂等）：已注册 → 复用（保留已合并产物）；残留 → 清理重建
// 分支已存在（崩溃残留）→ 挂载既有分支（保全已合并历史），不存在 → -B 新建
export function ensureOrch(root, sessionId, batchId) {
  const repo = mainRepoDir(root, sessionId, batchId);
  const orch = orchDirOf(root, sessionId, batchId);
  if (listWorktrees(repo).includes(normPath(orch))) return { repo, orch };
  removeWorktreeDir(repo, orch);
  const hasBranch = runGit(repo, ['show-ref', '--verify', '--quiet', 'refs/heads/' + ORCH_BRANCH]).ok;
  const args = hasBranch ? ['worktree', 'add', orch, ORCH_BRANCH] : ['worktree', 'add', '-B', ORCH_BRANCH, orch];
  const add = runGit(repo, args);
  if (!add.ok) throw worktreeOpError(hasBranch ? 'add-existing-branch' : 'add-branch', orch, gitFailureOf(add));
  return { repo, orch };
}

// lane worktree 创建（幂等）：已注册 → 复用；残留 → 清理重建
// 分支已存在（上次崩溃/未合并残留）→ 挂载既有分支（checkpoint 保全优先）；
// 全新 → 从 orch HEAD 基线建分支（基线 = orch HEAD）
export function createLaneWorktree(root, sessionId, batchId, laneId) {
  const repo = mainRepoDir(root, sessionId, batchId);
  const dir = laneDirOf(root, sessionId, batchId, laneId);
  const branch = laneBranch(laneId);
  // reason 枚举穷尽本函数三条实际分支（不得留 other/unknown 兜底）：'reused' ← 已注册命中（幂等复用）；
  //   'recreated-after-residual' ← 残留在场（未注册目录 / 既有 lane 分支）后清理重建；'created' ← 全新创建
  if (listWorktrees(repo).includes(normPath(dir))) return { repo, dir, branch, reused: true, reason: 'reused' };
  const residualDir = fs.existsSync(dir); // 残留证据须在清理前取（removeWorktreeDir 会把目录抹掉）
  removeWorktreeDir(repo, dir);
  const hasBranch = runGit(repo, ['show-ref', '--verify', '--quiet', 'refs/heads/' + branch]).ok;
  const args = hasBranch
    ? ['worktree', 'add', dir, branch]
    : ['worktree', 'add', '-b', branch, dir, ORCH_BRANCH];
  const add = runGit(repo, args);
  if (!add.ok) throw worktreeOpError(hasBranch ? 'add-existing-branch' : 'add-branch', dir, gitFailureOf(add));
  return { repo, dir, branch, reused: false, reason: (residualDir || hasBranch) ? 'recreated-after-residual' : 'created' };
}

// checkpoint：git add -A && git commit -m "<batchId>/<laneId>: <message>"；无变更 no-op
// （checkpoint 保全引用）：可选 progress={step,total}——提供时 commit message 内嵌
//   "step <step>/<total> — <message>"（git log 可直接审计进度，对齐 taskswarm STATUS 语义）；
//   不传 progress 保持现状格式（向后兼容，参数语义不变）。
export function doCheckpoint(root, sessionId, batchId, laneId, message, progress) {
  const dir = laneDirOf(root, sessionId, batchId, laneId);
  if (!fs.existsSync(dir) || !fs.existsSync(path.join(dir, '.git'))) {
    return { ok: false, reason: 'lane worktree not found — run lane_worktree_create first', worktree: dir };
  }
  const status = runGit(dir, ['status', '--porcelain']);
  if (!status.ok) throw new Error('git status failed: ' + status.stderr);
  if (!status.stdout) return { ok: true, committed: false, reason: 'no changes (no-op)', worktree: dir };
  const msg = progress
    ? batchId + '/' + laneId + ': step ' + progress.step + '/' + progress.total + ' — ' + message
    : batchId + '/' + laneId + ': ' + message;
  const add = runGit(dir, ['add', '-A']);
  if (!add.ok) throw new Error('git add failed: ' + add.stderr);
  const commit = runGit(dir, ['commit', '-m', msg]);
  if (!commit.ok) throw new Error('git commit failed: ' + commit.stderr);
  const head = runGit(dir, ['rev-parse', 'HEAD']);
  return { ok: true, committed: true, commit: head.ok ? head.stdout : null, worktree: dir, message: msg };
}

// 在途 merge 是否仍在（判定单点）：与 `lib/tools/merge-agent.js:57` 的 `checkInFlightMerge` 同形（`-q` ≡ `--quiet`）。
// **禁**用 `fs.existsSync(path.join(orch, '.git', 'MERGE_HEAD'))`：orch 是 linked worktree，其 `.git` 是**文件**，
// 该路径必不存在 ⇒ 恒判「无在途 merge」的假绿（本批 Q-2 修法的第一条禁令，见 plan/spec.md §4.1 Y-1）。
function staleMergeInFlight(orch) {
  return runGit(orch, ['rev-parse', '-q', '--verify', 'MERGE_HEAD']).ok;
}

// 清理陈旧在途 merge：`merge --abort` 为主，失败回落 `reset --merge`（**禁**升级为 `reset --hard`）。
// 只丢 orch 的**派生视图**（冲突标记 + 索引态）；lane worktree 与 lane 分支提交一律不碰（真现场，可重跑重建视图）。
function clearStaleMerge(orch) {
  const abort = runGit(orch, ['merge', '--abort']);
  if (abort.ok) return { ok: true, via: 'merge --abort' };
  const reset = runGit(orch, ['reset', '--merge']);
  if (reset.ok) return { ok: true, via: 'reset --merge' };
  return {
    ok: false,
    error: [abort.stderr || ('merge --abort exit ' + abort.code), reset.stderr || ('reset --merge exit ' + reset.code)].join(' | '),
  };
}

// merge lane 分支进 orch：串行（merge 队列锁）；成功 → 清理；冲突 → 保留现场 + 文件清单
// 现场保留到哪一刻（本批 Q-2 契约变更，显式声明见 plan/spec.md §4.2）：冲突**返回那一刻** worktree / 分支 /
// 在途 merge 三者全保留（不自动处置）；在途 merge 状态**保留至同批下一次 doMerge 开工前**，届时先
// `merge --abort` 清掉派生视图再合并（否则前一条 lane 的残留会把同批后续本应干净的 lane 毒化成 exit 128）。
export async function doMerge(root, sessionId, batchId, laneId) {
  const { repo, orch } = ensureOrch(root, sessionId, batchId);
  const branch = laneBranch(laneId);
  if (!runGit(repo, ['show-ref', '--verify', '--quiet', 'refs/heads/' + branch]).ok) {
    throw new Error('lane branch not found: ' + branch + '（请先 lane_worktree_create）');
  }
  const lane = laneDirOf(root, sessionId, batchId, laneId);
  const lockPath = mergeLockFile(root, sessionId, batchId);
  const acquired = await lock.acquire(lockPath, { waitMs: MERGE_WAIT_MS });
  if (!acquired.ok) return { ok: false, error: 'merge queue busy（同批次 merge 串行化，等待超时）' };
  try {
    // Y-1/Y-2 陈旧在途 merge 清理（Q-2 修法 · plan/spec.md §4.1）：orch 是**批次共享**的单个集成 worktree，
    //   而上一次真冲突按契约**不在返回前处置现场** ⇒ 其 `MERGE_HEAD` 会存活到同批下一次 merge，届时 git 以
    //   exit 128 拒绝、`--diff-filter=U` 又读到**前一条 lane** 的未合并文件（= 无辜 lane 被判冲突终态）。
    //   位置硬约束：取到 merge 队列锁**之后**、`git merge` **之前**（锁外清理会与并发 merge 抢同一工作树）。
    if (staleMergeInFlight(orch)) {
      const cleared = clearStaleMerge(orch);
      // fail-closed：宁可不合，也绝不把清理失败后的毒化态报成本 lane 的冲突
      if (!cleared.ok) return { ok: false, error: 'stale merge state on orch: ' + cleared.error };
    }
    // 物理单写者：git merge 在 orch worktree 内执行（git 锁即物理单写者，serializedMerge 纪律）
    const m = runGit(orch, ['merge', '--no-edit', branch]);
    // 冲突判据 = **未合并文件在场**，不是 `!m.ok`：exit 128（前驱残留 / 工作树遮挡等**非冲突**失败）与
    //   真冲突（U 清单非空）从此可分，不再同归 `conflict:true`（plan/spec.md §4.1 Y-3）。
    const unmerged = runGit(orch, ['diff', '--name-only', '--diff-filter=U']);
    const files = unmerged.ok ? unmerged.stdout.split('\n').filter(Boolean) : [];
    if (files.length > 0) {
      // 失败保留现场：worktree / 分支 / 在途 merge 状态**在返回时全保留**（不自动处置），返回冲突文件清单；
      //   在途 merge 状态保留至同批下一次 doMerge 开工前（上段 Y-1/Y-2），不会跨批无限期存活。
      return { ok: false, conflict: true, files, stderr: m.stderr };
    }
    if (!m.ok) return { ok: false, conflict: false, error: m.stderr || ('git merge exit ' + m.code) };
    // 成功：清理 worktree + 分支（branch -d 在 orch HEAD 上下文判断已合并）
    if (fs.existsSync(path.join(lane, '.git'))) runGit(repo, ['worktree', 'remove', '--force', lane]);
    runGit(repo, ['worktree', 'prune']);
    const del = runGit(orch, ['branch', '-d', branch]);
    return { ok: true, worktreeCleaned: true, branchDeleted: del.ok, note: del.ok ? '' : 'branch -d: ' + del.stderr };
  } finally {
    lock.release(lockPath, acquired.token);
  }
}
