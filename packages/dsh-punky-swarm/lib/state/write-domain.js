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

// @ts-check

// 成员写域声明（member write domain declaration）—— **读侧与校验侧的唯一单点**。
//
// 判据源：批次 `punky-guard-writeface-20261129` 的 `plan/scope.md`
//   §二·2.1（唯一计算点与改动落点）/ §二·2.2 方案 A（批内声明相对根，Leader 已裁）/ §K-5 / §AC-4 / §AC-5。
//
// ── 权限面（本文件最重要的边界，Leader 2026-11-29 裁决）───────────────────────────────
//   **声明字段的读方与批次真源的写方是两个权限面，不得因为开放了声明就顺带开放真源写。**
//   本模块**只导出读与校验**：无 fs 写、无 store 写、无副作用。批次真源的写方仍然只有
//   `lib/state/store/**`（建批 `createBatch` 落声明，`assertBatchWriteAllowed` 冻结声明不可变更），
//   而那条路径由治理工具面（`wave_plan` 等）触达 —— 成员会话的工具面既无 `wave_plan`、也不可经
//   fs 写批次真源（D3 禁区，逐条见 `write-path-guard.js#SESSION_DENY_CHILDREN`）⇒ 自我提权不可达。
//   ⇒ 本模块被 `lib/guard/**`（读）与 `lib/state/store/**`（建批落盘 + 冻结）共用，口径同源。
//
// ── 为什么声明放批次真源（方案 A）─────────────────────────────────────────────────────
//   本仓治理真源 = 批次黑板；可写域是**批次属性**，声明在那里最自然，且端口面已具备
//   `listAllBatches` / `readBatch`（`lib/index.js#STORE_PORT_READ_NAMES`）⇒ 无需新增 IO 能力。
//   缺省（无 `writeDomain` 键）= 空 ⇒ 判定行为逐字不变（零感知，AC-4b）。
//
// ── 形态（批次 JSON）──────────────────────────────────────────────────────────────────
//   "writeDomain": { "roots": ["exec/patched-workset-x"], "declaredAt": "<ISO>", "declaredBy": "<sessionId>" }
//   `roots` 一律**仓相对、POSIX 分隔、无 `.`/`..`/空段**；绝对路径与盘符形态在建批期即拒。
import path from 'node:path';

/** 批次真源里的声明键名（唯一）。 */
export const WRITE_DOMAIN_DECL_KEY = 'writeDomain';

/** 建批期**禁止**作声明根的一级目录（K-5 与 ① 的 `SCRIPT_ALLOW_DIRS` 互斥 + 硬边界前置）。 */
export const WRITE_DOMAIN_DECL_FORBIDDEN_TOP = Object.freeze([
  'scripts',      // ① 的 SCRIPT_ALLOW_DIRS：脚本白名单 ≠ 可写区（K-5 互斥）
  'test',         // 同上：允许脚本落在这里，不等于成员可写测试目录
  'node_modules', // 依赖目录：不得成为成员可写区
  'baselines',    // Leader 单写者（AC-5 第一条硬边界，建批期就拒，免得声明出来必然被拒）
  '.git',         // 版本库内部面（hooks/config ⇒ 代码执行向量）
]);

/** 判定期**静态硬拒**的一级目录（零 IO 常量表，命中即 D12）。 */
export const WRITE_DOMAIN_HARD_DENY_TOP = Object.freeze(['baselines']);

/** 判定期静态硬拒：**任一层级**出现即拒的目录名。 */
export const WRITE_DOMAIN_HARD_DENY_SEGMENT = Object.freeze(['node_modules', '.git']);

/** 判定期静态硬拒：**文件名**命中即拒（仓根与任意层级同判，宁严不宽）。 */
export const WRITE_DOMAIN_HARD_DENY_BASENAME = Object.freeze(['.gitignore']);

/**
 * 空声明（缺省态的**同一冻结实例**）。
 * 为什么用同一实例：调用方 `scope.writeDomain` 缺省时不必新建对象，也让「缺省 ⇒ 零感知」
 * 在严格相等上可判（`scope.writeDomain === EMPTY_WRITE_DOMAIN`）。
 */
export const EMPTY_WRITE_DOMAIN = Object.freeze({
  batchId: null,
  roots: /** @type {readonly string[]} */ (Object.freeze([])),
});

/** 仓相对路径的段拆解（POSIX 与 Windows 分隔统一；不触 fs）。 */
function repoRelSegmentsOf(rel) {
  if (typeof rel !== 'string') return null;
  const trimmed = rel.replace(/^[.]\//, '');
  const segs = trimmed.split(/[\\/]+/).filter((s) => s.length > 0);
  return segs;
}

/**
 * 校验并归一化**一条**声明根（仓相对）。
 *
 * 为什么这里要当场拒「绝对路径 / `..` / `.` / 空段」：声明是**持久化数据**，读方在运行期不该
 * 重新解释歧义形态。把歧义挡在建批期，读方就只需处理已归一化的 POSIX 相对串。
 * @param {unknown} raw
 * @returns {{root: string|null, violation: string|null}}
 */
export function normalizeWriteDomainRoot(raw) {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    return { root: null, violation: '声明根须为非空字符串' };
  }
  const text = raw.trim();
  // 绝对路径三形（POSIX / 盘符 / UNC）——任一即拒，不做「相对化」猜测
  if (path.isAbsolute(text) || /^[A-Za-z]:[\\/]/.test(text) || /^[\\/]/.test(text)) {
    return { root: null, violation: '声明根不得是绝对路径: ' + text };
  }
  if (text.includes('..')) return { root: null, violation: '声明根不得含 `..`: ' + text };
  const segs = repoRelSegmentsOf(text);
  if (segs === null || segs.length === 0) return { root: null, violation: '声明根归一后为空: ' + text };
  if (segs.some((s) => s === '.')) return { root: null, violation: '声明根含 `.` 段: ' + text };
  const top = segs[0].toLowerCase();
  if (WRITE_DOMAIN_DECL_FORBIDDEN_TOP.includes(top)) {
    return { root: null, violation: '声明根不得落在 ' + segs[0] + '/（K-5 互斥 / 硬边界）: ' + text };
  }
  return { root: segs.join('/'), violation: null };
}

/**
 * 归一化建批期声明（**拒即全拒**：任一条违规 ⇒ `decl = null`）。
 *
 * 为什么「拒即全拒」而不是「丢坏留好」：建批期是唯一能报错的时点；此处放行一部分会让调用方
 * 以为「声明生效了」，而运行期少一条根的表现是**拒绝写**（比放行安全，但属静默降级）。
 * 建批期必须响亮失败。
 * @param {unknown} input `string[]` | `{roots?: unknown}` | null
 * @param {{declaredAt?: string|null, declaredBy?: string|null}} [meta]
 * @returns {{decl: {roots: string[], declaredAt: string|null, declaredBy: string|null}|null, violations: string[]}}
 */
export function normalizeWriteDomainDecl(input, { declaredAt = null, declaredBy = null } = {}) {
  const rawRoots = Array.isArray(input)
    ? input
    : (input !== null && typeof input === 'object' && Array.isArray(/** @type {any} */ (input).roots)
      ? /** @type {any} */ (input).roots
      : null);
  if (rawRoots === null) {
    if (input === null || input === undefined) return { decl: null, violations: [] };
    return { decl: null, violations: ['writeDomain 形态非法：须为字符串数组或 { roots: string[] }'] };
  }
  const violations = [];
  const roots = [];
  for (let i = 0; i < rawRoots.length; i += 1) {
    const { root, violation } = normalizeWriteDomainRoot(rawRoots[i]);
    if (violation !== null) { violations.push('writeDomain.roots[' + i + '] ' + violation); continue; }
    if (!roots.includes(/** @type {string} */ (root))) roots.push(/** @type {string} */ (root));
  }
  if (violations.length > 0) return { decl: null, violations };
  if (roots.length === 0) return { decl: null, violations: [] };
  roots.sort();
  return { decl: { roots, declaredAt, declaredBy }, violations: [] };
}

/**
 * 读一个批次真源的声明（**读侧唯一入口**，永不抛、永不写）。
 *
 * 读侧纪律：逐条重新校验（持久化数据不得被信任），违规条目**逐条丢弃**而不是整体抛错 ——
 * 读方在写路径判定里，抛错会变成 fail-closed 的全局拒绝（误伤本批全部写入），丢弃只收紧
 * 该条根的放行面。这也是「读方不承担校验职责」的落地：真校验在建批期。
 * @param {any} batch 批次真源对象
 * @returns {{batchId: string|null, roots: readonly string[]}}
 */
export function writeDomainOfBatch(batch) {
  const batchId = typeof batch?.batchId === 'string' && batch.batchId.length > 0 ? batch.batchId : null;
  const raw = batch?.[WRITE_DOMAIN_DECL_KEY];
  const rawRoots = Array.isArray(raw) ? raw : (Array.isArray(raw?.roots) ? raw.roots : []);
  if (rawRoots.length === 0) return { batchId, roots: EMPTY_WRITE_DOMAIN.roots };
  const roots = [];
  for (const candidate of rawRoots) {
    const { root } = normalizeWriteDomainRoot(candidate);
    if (root !== null && !roots.includes(root)) roots.push(root);
  }
  roots.sort();
  return { batchId, roots: Object.freeze(roots) };
}

/**
 * 判定期静态硬拒表（**零 IO / 纯词法**）。
 *
 * 为什么先于「声明根包含」判定：声明根可以被写得比我想要的更宽（例如整仓 `exec`），
 * 而 `baselines/**` / `node_modules/**` / `.git/**` / `.gitignore` 属**不可让渡**的边界
 * —— 它们必须在任何声明下都被拒，不能靠「声明根不会这么写」的口头约定（AC-5 / K-6）。
 * @param {string} relToRepo 目标相对仓根的路径（`path.relative(sessionCwd, abs)`）
 * @returns {string|null} 命中理由；未命中 ⇒ null
 */
export function writeDomainTargetViolationOf(relToRepo) {
  const segs = repoRelSegmentsOf(relToRepo);
  if (segs === null || segs.length === 0) return '仓根本身不得作为可写目标（须为声明根之下的具体路径）';
  const top = segs[0].toLowerCase();
  if (WRITE_DOMAIN_HARD_DENY_TOP.includes(top)) return '`' + segs[0] + '/**` 属 Leader 单写者，不可写';
  for (const seg of segs) {
    if (WRITE_DOMAIN_HARD_DENY_SEGMENT.includes(seg.toLowerCase())) return '`' + seg + '/**` 不在可写域内';
  }
  const base = segs[segs.length - 1].toLowerCase();
  if (WRITE_DOMAIN_HARD_DENY_BASENAME.includes(base)) return '`' + segs[segs.length - 1] + '` 不在可写域内';
  return null;
}
