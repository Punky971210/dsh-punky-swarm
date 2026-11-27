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

// 蟛蜞模式日志导出工具（1 个）：log_export
import fs from 'node:fs';
import path from 'node:path';
import { hostOfDeps } from './host-binding.js';
import { TEXT_OUTPUT, sessionOf } from './shared.js'; // 共享辅助直引零依赖 shared.js（不再经 core.js）
import { isSafeId, TERMINAL } from '../state/constants.js';
import { assertNotSentinelSessionArg, authorizeBatchWrite } from '../state/session-authority.js';
import { readCapability } from '../assembly/schema.js';
import { artifactsDirOf as artifactsDirOfAt, resolveWriteTargetIn } from '../state/batch-paths.js';
import * as EVT from '../state/event-types.js';

// 【④ 同名不同物改名】本包装（入参是**引擎根**，内部补 `sessions` 段）与 `lib/state/batch-paths.js`
//   的**路径拼接单点**（入参直接是 `sessionsDir`）曾同名不同参 ⇒ 本处改 `artifactsDirForRoot`
//   （`ForRoot` 入口口径）；两侧各自独立、**禁合并**（旧名与依据见 map.json G4-5）。
function artifactsDirForRoot(root, sessionId, batchId) {
  return artifactsDirOfAt(path.join(root, 'sessions'), sessionId, batchId);
}

function assertSafeRelative(p) {
  if (typeof p !== 'string' || !p.length) throw new Error('invalid writeTo path: ' + p + ' (must be batch-relative)');
  if (path.isAbsolute(p) || /^[A-Za-z]:/.test(p)) throw new Error('invalid writeTo path: ' + p + ' (must be batch-relative, no absolute path)');
  const segs = p.split(/[\\/]+/);
  if (segs.some((s) => s === '' || s === '.' || s === '..')) throw new Error('invalid writeTo path: ' + p + ' (no .. or empty segment)');
  return segs;
}

function summaryOf(e) {
  if (e.type === EVT.EVT_MEMBER_SETTLED) return (e.from ?? '') + ' -> ' + (e.to ?? '') + (e.note ? ' | ' + e.note : '');
  if (e.type === EVT.EVT_LANE_SKIPPED || e.type === EVT.EVT_LANE_NEEDHUMAN) return e.note ?? '';
  if (e.type === EVT.EVT_BATCH_PHASE) return (e.from ?? '') + ' -> ' + (e.to ?? '') + (e.reason ? ' | ' + e.reason : '');
  if (e.type.startsWith('gate.') || e.type.startsWith('worktree.') || e.type === EVT.EVT_BUDGET_REJECTED) {
    const keys = ['lane', 'code', 'missing', 'detail', 'step', 'total', 'chainId', 'gate'];
    const parts = keys.filter((k) => e[k] !== undefined).map((k) => k + '=' + (Array.isArray(e[k]) ? e[k].join(',') : String(e[k])));
    return parts.join(' | ');
  }
  if (e.type.startsWith('asset.') || e.type.startsWith('archive.')) {
    const keys = ['lane', 'target', 'source', 'reason'];
    const parts = keys.filter((k) => e[k] !== undefined).map((k) => k + '=' + String(e[k]));
    return parts.join(' | ');
  }
  const extra = { ...e };
  delete extra.ts; delete extra.type; delete extra.lane;
  const s = JSON.stringify(extra);
  return s.length > 60 ? s.slice(0, 57) + '...' : s;
}

function matchEvent(e, args) {
  if (args.lane && e.lane !== args.lane) return false;
  if (args.type && !String(e.type ?? '').startsWith(args.type)) return false;
  //   **不得**用「把描述改成含边界」来消解此处差异（那会把缺陷合法化）；`e.ts` 不可解析 ⇒ NaN 比较为 false ⇒ 保留（不变）。
  if (args.since && Date.parse(e.ts) <= Date.parse(args.since)) return false;
  return true;
}

function filterDesc(args) {
  const conds = [];
  if (args.lane) conds.push('lane=' + args.lane);
  if (args.type) conds.push('type~' + args.type);
  if (args.since) conds.push('since=' + args.since);
  return conds.length ? conds.join('; ') : '无';
}

function buildReport(batch, sessionId, filtered, args) {
  const lines = [];
  lines.push('# 事件日志导出报告');
  lines.push('');
  lines.push('- 批次: ' + batch.batchId);
  lines.push('- 会话: ' + sessionId);
  lines.push('- phase: ' + batch.phase);
  lines.push('- 事件总数: ' + (batch.events ?? []).length);
  lines.push('- 过滤条件: ' + filterDesc(args));
  lines.push('- 导出时间: ' + new Date().toISOString());
  lines.push('');
  lines.push('## 时间线');
  lines.push('');
  lines.push('| ts | type | lane | 关键字段 |');
  lines.push('|---|---|---|---|');
  for (const e of filtered) {
    lines.push('| ' + e.ts + ' | ' + e.type + ' | ' + (e.lane ?? '-') + ' | ' + summaryOf(e).replace(/\|/g, '\\|') + ' |');
  }
  lines.push('');
  lines.push('## 尾部汇总');
  lines.push('');
  lines.push('### 各 lane 终态计数');
  lines.push('');
  lines.push('| 终态 | 计数 |');
  lines.push('|---|---|');
  for (const st of TERMINAL) {
    const n = Object.values(batch.lanes ?? {}).filter((v) => v === st).length;
    lines.push('| ' + st + ' | ' + n + ' |');
  }
  const gateEvents = filtered.filter((e) => String(e.type).startsWith('gate.'));
  lines.push('');
  lines.push('### 门禁事件清单 (' + gateEvents.length + ')');
  lines.push('');
  for (const e of gateEvents) lines.push('- `' + e.type + '` ' + summaryOf(e));
  const assetEvents = filtered.filter((e) => String(e.type).startsWith('asset.') || String(e.type).startsWith('archive.'));
  lines.push('');
  lines.push('### 资产/归档事件清单 (' + assetEvents.length + ')');
  lines.push('');
  for (const e of assetEvents) lines.push('- `' + e.type + '` ' + summaryOf(e));
  return lines.join('\n');
}

export function createLogTools(ctx, deps) {
  const { defineTool } = hostOfDeps(deps);   // `(ctx, deps)` 形态：宿主符号取 `deps.host`
  const config = deps?.config ?? {};
  if (readCapability(config, 'logs')?.enabled !== true) return [];
  const { root, store, resolveBatchSession } = deps;

  return [
    defineTool({
      name: "log_export",
      description: "导出批次事件日志（读投影；给 writeTo 时按 markdown 报告落盘到引擎产物根）：按 lane/type(前缀)/since 过滤；json 返回结构化事件数组（ts/type 保序），markdown 返回可审计报告（批次头 + 时间线表 + 汇总）。writeTo 为批次内相对路径（防逃逸），落盘是**写操作**（受写族溯源守卫：缺 sourceRunId 即拒）。**成员停摆取证用本工具**：先用 batch_status 的 laneActivity 看哪条 lane 跑得久，再按该 lane 过滤本工具，看最后一条是合法长命令还是已无进展，配合产物根 mtime 复核。三读数齐了才下「卡死」结论；随后 send_message 一次只发一条、等回应再追问（连发会被干预节流守卫拒绝并回带状态摘要——前提是 governance.hook.throttle.enforce 已显式开启；缺省 observe:true / enforce:false 只记录不拒），账本收口改用 member_settle。",
      parameters: {"sourceRunId":{"type":"string","description":"来源 run（缺省取 agent.session.id），缺失即拒"},"batchId":{"type":"string","required":true,"description":"批次 ID"},"session":{"type":"string","description":"批次归属会话（缺省=当前执行会话）"},"lane":{"type":"string","description":"按 lane 过滤"},"type":{"type":"string","description":"按事件 type 过滤（支持前缀匹配）"},"since":{"type":"string","description":"ISO 时间戳，仅返回该时刻之后的事件"},"format":{"type":"string","enum":["json","markdown"],"description":"json 默认 / markdown 可审计报告"},"writeTo":{"type":"string","description":"可选：相对批次产物根的落盘路径（如 audit/event-log.md），仅落引擎产物根"}},
      output: {
        schema: {"type":"object","additionalProperties":false,"properties":{"ok":{"type":"boolean","required":true},"batchId":{"type":"string","required":true},"session":{"type":"string","required":true},"phase":{"type":"string","required":true},"eventCount":{"type":"integer","required":true},"exported":{"type":"integer","required":true},"items":{"type":"array","items":{"type":"object","additionalProperties":true}},"report":{"type":"string"},"writtenTo":{"type":"string"}}},
        render: (_args, value) => TEXT_OUTPUT('log_export: ' + value.exported + '/' + value.eventCount + ' events' + (value.writtenTo ? ' -> ' + value.writtenTo : '')),
      },
      async execute(args, exec) {
        assertNotSentinelSessionArg(args, 'log_export');                          // D-03/RQ-5
        const sessionId = sessionOf(args, exec, resolveBatchSession);
        //   D-01/D-04 站点 9（`format=markdown` + `writeTo` 决定落盘动作）：**落盘分支**要过属主门；
        //   纯读面（json / 不写盘）不动 —— 读投影不构成越权写，且 `batch_status` 等读族的既有语义不在此处改。
        if (args.writeTo) {
          authorizeBatchWrite({ store, sessionId, batchId: args.batchId, exec, where: 'log_export(writeTo)' });
        }
        if (!isSafeId(sessionId)) throw new Error('invalid session: ' + sessionId);
        if (!isSafeId(args.batchId)) throw new Error('invalid batchId: ' + args.batchId);
        if (args.since != null && !Number.isFinite(Date.parse(args.since))) throw new Error('invalid since: ' + args.since + ' (must be ISO timestamp)');
        const batch = store.readBatch(sessionId, args.batchId);
        if (!batch) throw new Error('batch not found: ' + args.batchId);
        const events = batch.events ?? [];
        const filtered = events.filter((e) => matchEvent(e, args));
        const out = { ok: true, batchId: args.batchId, session: sessionId, phase: batch.phase, eventCount: events.length, exported: filtered.length };
        if ((args.format ?? 'json') === 'markdown') {
          out.report = buildReport(batch, sessionId, filtered, args);
          if (args.writeTo) {
            const segs = assertSafeRelative(args.writeTo);
            const artifactsDir = artifactsDirForRoot(root, sessionId, args.batchId);
            const dest = resolveWriteTargetIn(artifactsDir, path.join(artifactsDir, ...segs));
            fs.mkdirSync(path.dirname(dest), { recursive: true });
            //   `O_NOFOLLOW` 语义（Node 跨平台不可用：Windows 无 openat，且 junction 是目录重解析点、不受
            resolveWriteTargetIn(artifactsDir, dest);
            const fd = fs.openSync(dest, 'w');
            try {
              fs.writeFileSync(fd, out.report, 'utf8');
            } finally {
              fs.closeSync(fd);
            }
            out.writtenTo = args.writeTo;
          }
        } else {
          out.items = filtered;
        }
        return out;
      },
    }),
  ];
}
