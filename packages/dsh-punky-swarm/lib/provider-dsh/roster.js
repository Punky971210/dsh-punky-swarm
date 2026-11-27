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

// 归属（J6 / R-2 三层职责）：宿主服务名只允许出现在**本目录**；引擎只向适配层要「名册功能」，
//   不得知道宿主服务叫什么、以何形态取到。
//   · `read()`          → 成员清单，**仅用于与内建职位名表对账**，不得作为在册权威
//    （宿主名册只用于身份读端；引擎侧不再维护任何席位登记表）
//   · `identityRows()`  → 引擎自持身份行（批 `roster-selfhold-20261121` · 判据 `plan/spec.md` §S3）。
//    **两种语义在此分开是硬约束（C-3 / P4）**：`read()` 只回**宿主名册行**（角色名语义，供
//    `wave_plan` 的 `reconcileRoster` 对账与 handoff 身份面）；身份行（`name` = 会话 id、
//    `handle` = 对外句柄 `punky-swarm:<batchId>:<lane>`、`title` = 宿主可读名 `agent-N`，**仅供内部反查**）
//    一律走 `identityRows()`。把身份行并进 `read()` 会让每次建批都发 `WARN_ROSTER_UNKNOWN`。
import { resolveIdentity } from '../bridge/identity-index.js'; // 零 I/O 纯函数模块（只做名字→身份解析，不读宿主）
import { serviceOf } from './tools-http.js';

export const ROSTER_QUERY_FAILED = 'roster-query-failed:';

const nameOfRow = (row) => (row && typeof row === 'object')
  ? (typeof row.name === 'string' ? row.name : (typeof row.target === 'string' ? row.target : null))
  : null;
const idOfRow = (row) => (row && typeof row === 'object')
  ? (typeof row.id === 'string' ? row.id : (typeof row.sessionId === 'string' ? row.sessionId : null))
  : null;

/**
 * @param {object} ctx   插件上下文（**只在本文件被用来取宿主服务**）
 * @param {object} [agent] 查询凭据（宿主 `listMembers(agent)` 要求「live Team member 的 agent」）
 * @param {{identityIndex?: Map}} [deps] 身份表（**可选**，批 `roster-selfhold-20261121` §S3）：
 *   缺省 / 非 Map ⇒ 行为与改造前**逐字一致**（C-5：既有 10 个调用点零漂移）。
 * @returns {{available:boolean, read:Function, identityRows:Function, sessionOf:Function}}
 */
export function createRosterPort(ctx, agent, deps = {}) {
  const svc = serviceOf(ctx, 'agentTeams');
  // `hostAvailable` = **宿主名册能力位**（保留原判据，但不再是 `available` 的唯一来源）。
  const hostAvailable = Boolean(svc) && typeof svc.listMembers === 'function';
  // `identityAvailable` = 引擎自持身份表在位。
  const identityIndex = deps && deps.identityIndex instanceof Map ? deps.identityIndex : null;
  // `available` 语义 = **能力位**（「身份/名册面在不在」），不再等价于「宿主方法在不在」（S3）。
  //   ⇒ 空表是新常态：能力在 ≠ 行在，不得因「没有行」回落成不可用。
  const available = hostAvailable || identityIndex !== null;

  const rowsOf = () => {
    const rows = svc.listMembers(agent);
    return Array.isArray(rows) ? rows : [];
  };

  return {
    available,

    // ── 名册语义（**冻结**，C-3）：只回宿主名册行；无宿主面 ⇒ `[]`（可判定降级，不抛宿主原生错）──
    read() {
      if (!hostAvailable) return [];
      let rows;
      try { rows = rowsOf(); } catch (e) {
        throw new Error(ROSTER_QUERY_FAILED + ' ' + String(e?.message ?? e));
      }
      return rows.map((row) => ({
        name: nameOfRow(row) ?? '',
        ...(idOfRow(row) ? { id: idOfRow(row) } : {}),
        ...(row && typeof row === 'object' && typeof row.role === 'string' ? { role: row.role } : {}),
        ...(row && typeof row === 'object' && typeof row.status === 'string' ? { status: row.status } : {}),
      }));
    },

    // ── 身份语义（新增面，S3）：投影为 `[{name, id, handle?, title?, lane?, batchId?}]`；缺省 ⇒ `[]` ──
    //   只读投影、零 I/O；`id` 是**键**（worker 宿主会话 id），`name` 是行里的上游会话 id（常规与键同值）。
    //   【r1 · 对外标识】`handle` = 成员**对外**的稳定标识（`punky-swarm:<batchId>:<lane>`），由
    //     `identityEntryOf` 单点派生；名册视图以它为标识。`title`（`agent-N`）**仅供内部反查**
    //     （`resolveIdentity` ③ 档键），随行带出只为让调用方能对上宿主投影 —— 不得当成员标识展示。
    identityRows() {
      if (!identityIndex) return [];
      const out = [];
      for (const [workerSessionId, row] of identityIndex) {
        const r = row && typeof row === 'object' ? row : {};
        out.push({
          name: typeof r.name === 'string' && r.name.length > 0 ? r.name : workerSessionId,
          id: workerSessionId,
          ...(typeof r.handle === 'string' && r.handle.length > 0 ? { handle: r.handle } : {}),
          ...(typeof r.title === 'string' && r.title.length > 0 ? { title: r.title } : {}),
          ...(typeof r.lane === 'string' && r.lane.length > 0 ? { lane: r.lane } : {}),
          ...(typeof r.batchId === 'string' && r.batchId.length > 0 ? { batchId: r.batchId } : {}),
        });
      }
      return out;
    },

    // ── 反查（S3）：**身份优先**（命中即返回，不触宿主、不抛）→ 宿主面在则走原反查 → `null` ──
    sessionOf(name) {
      if (typeof name !== 'string' || name.length === 0) return null;
      if (identityIndex) {
        // 【AG-06】`resolveIdentity` 的第三参 `warn` 必须接上（缺口的原形态就是「两处生产调用点都不传」
        //   ⇒ 同名多行的「取插入序最后一条」只在单测里跑过，生产静默取一条）。
        //   接的是留痕 sink 而非控制流：`ctx.logger.warn` 缺席/抛错一律吞掉 ——
        //   **留痕失败不得改变裁决**（仓内守卫纪律），反查结果不得因日志通道坏掉而变化。
        const ident = resolveIdentity(identityIndex, name, (m) => {
          try { ctx?.logger?.warn?.(m); } catch { /* 留痕失败不得改变裁决 */ }
        });
        if (ident) return ident.workerSessionId;
      }
      if (!hostAvailable) return null;
      let rows;
      try { rows = rowsOf(); } catch (e) {
        throw new Error(ROSTER_QUERY_FAILED + ' ' + String(e?.message ?? e));
      }
      for (const row of rows) {
        if (nameOfRow(row) !== name) continue;
        const id = idOfRow(row);
        if (id) return id;
      }
      return null;
    },
  };
}
