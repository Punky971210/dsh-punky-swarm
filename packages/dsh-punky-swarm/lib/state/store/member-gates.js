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
import { createRequire } from 'node:module';
import * as schema from '../../schema.js';
import * as machine from '../machine.js';
import * as EVT from '../event-types.js';
import { humanEvidenceOf } from '../constants.js';
import { findTask } from '../task-utils.js';
import { declaredArtifactsOf } from '../../wave-plan.js';
import { resolveArtifactIn } from '../batch-paths.js';
import { laneHandoffGapPayload } from './events.js';

const RULE_PROPAGATION_MODULE = '../rule-propagation.js';
const MEMORY_STALE_MANIFEST_FILE = 'memory-stale-recommended.json';
const requireOfPackage = createRequire(import.meta.url);
let rulePropagationModule = null;
let rulePropagationLoadError = null;

/** 惰性取 L4 判定器；缺席/异常 ⇒ `{ fn: null, error: <原因> }`（**不抛**，fail-safe）。 */
function rulePropagationEvaluatorOf() {
  if (rulePropagationModule === null && rulePropagationLoadError === null) {
    try {
      rulePropagationModule = requireOfPackage(RULE_PROPAGATION_MODULE);
    } catch (err) {
      rulePropagationLoadError = String((err && err.message) || err);
    }
  }
  const fn = rulePropagationModule && typeof rulePropagationModule.evaluateRulePropagation === 'function'
    ? rulePropagationModule.evaluateRulePropagation
    : null;
  return { fn, error: rulePropagationLoadError };
}

/** 调用 L4 判定器（**唯一调用点**）；返回冻结签名四字段，或 `null`（模块缺席/调用抛错，均不静默）。 */
export function evaluatePropagationOf(batch, rules) {
  const { fn, error } = rulePropagationEvaluatorOf();
  if (!fn) {
    return error
      ? { affected: [], changed: false, version: null, detail: ['rule-propagation unavailable: ' + error] }
      : { affected: [], changed: false, version: null, detail: ['rule-propagation module absent (e2-l4-propagate 未产出/未回拷)'] };
  }
  try {
    return fn({ batch, rules });
  } catch (err) {
    return { affected: [], changed: false, version: null, detail: ['rule-propagation threw: ' + String((err && err.message) || err)] };
  }
}

export function isTerminalPhase(phase) {
  return schema.isBatchTerminal(phase) === true;
}

/** L9：清单落点 = **批次产物根**（`<sessionsDir>/<sessionId>/artifacts/<batchId>/`），**不落工作区根**。 */
export function memoryStaleManifestPathOf(sessionId, batchId, artifactsDirOfFn) {
  const dir = typeof artifactsDirOfFn === 'function'
    ? artifactsDirOfFn(sessionId, batchId)
    : path.join(String(sessionId), 'artifacts', String(batchId));
  return path.join(dir, MEMORY_STALE_MANIFEST_FILE);
}

export function memoryStaleItemsOf(batch) {
  const lanes = (batch && typeof batch.lanes === 'object' && batch.lanes !== null && !Array.isArray(batch.lanes))
    ? batch.lanes : {};
  const items = [];
  for (const [lane, state] of Object.entries(lanes)) {
    if (!schema.isMemberTerminal(state)) continue;
    items.push({
      batchId: batch.batchId ?? null,
      lane,
      state,
      source: 'batch:' + String(batch.batchId ?? '') + '/lane:' + lane,
      action: 'archive',
      reversible: true,
    });
  }
  items.sort((a, b) => (a.lane < b.lane ? -1 : a.lane > b.lane ? 1 : 0));
  return items;
}

export const PREFLIGHT_REPORT_FIELDS = Object.freeze(['knowledge_hits', 'skills_used', 'mcp_used']);

const PREFLIGHT_LINE_RES = Object.freeze({
  knowledge_hits: /^knowledge_hits:[ \t]*(.*)$/m,
  skills_used: /^skills_used:[ \t]*(.*)$/m,
  mcp_used: /^mcp_used:[ \t]*(.*)$/m,
});

/**
 * 取一个字段的**值原文**（首行值 + 缩进续行双读）。
 * @returns {string|null} `null` = 无匹配行（`missing`）；`''` = 行在但值为空（`empty`）
 */
function preflightValueOf(content, lineRe) {
  const m = lineRe.exec(content);
  if (!m) return null;
  const first = String(m[1] ?? '').trim();
  if (first) return first;
  const lines = content.slice(m.index + m[0].length).split('\n');
  const parts = [];
  for (let i = 1; i < lines.length; i += 1) {
    const raw = lines[i];
    if (raw.trim() === '') break;
    if (/^[a-z][a-z0-9_]*:/.test(raw)) break;
    if (!/^(?: {2,}|\t|- )/.test(raw)) break;
    parts.push(raw.trim().replace(/^-\s*/, ''));
  }
  return parts.join(' ').trim();
}

/** 四态判定（**单点**）：`missing` / `empty` / `none-no-reason` / `ok`（仅 `ok` 计入通过）。 */
function preflightStateOf(value) {
  if (value === null) return 'missing';
  if (value === '') return 'empty';
  if (/^none\s*$/.test(value) || /^none:[ \t]*$/.test(value)) return 'none-no-reason';
  return 'ok';
}

/**
 * @param {string} artifactsDir 批次产物根（`artifactsDirOf(sessionId, batchId)`）
 * @param {string[]} paths 相对产物根的声明路径（保序）
 * @returns {{ok:boolean, reason:'fields-missing'|'no-declared-artifacts'|null,
 *   fields:Record<string,string>, missing:string[], artifacts:string[]}}
 */
export function detectPreflightReport(artifactsDir, paths) {
  const fields = {};
  for (const f of PREFLIGHT_REPORT_FIELDS) fields[f] = 'missing';
  const declared = Array.isArray(paths) ? paths : [];
  const artifacts = [];
  const contents = [];
  for (const p of declared) {
    if (typeof p !== 'string' || p.length === 0) continue;
    let abs;
    try { abs = resolveArtifactIn(artifactsDir, p); } catch { continue; }
    let content;
    try {
      const st = fs.statSync(abs);
      if (st.isDirectory() || st.size === 0) continue;
      content = fs.readFileSync(abs, 'utf8');
    } catch { continue; }
    artifacts.push(p);
    contents.push(content);
  }
  if (declared.length === 0) {
    return { ok: true, reason: 'no-declared-artifacts', fields, missing: [], artifacts };
  }
  const missing = [];
  for (const f of PREFLIGHT_REPORT_FIELDS) {
    let value = null;
    for (const content of contents) {
      value = preflightValueOf(content, PREFLIGHT_LINE_RES[f]);
      if (value !== null) break;
    }
    const state = preflightStateOf(value);
    fields[f] = state;
    if (state !== 'ok') missing.push(f);
  }
  return {
    ok: missing.length === 0,
    reason: missing.length === 0 ? null : 'fields-missing',
    fields, missing, artifacts,
  };
}

export function buildMemberGates(cx) {
  const { gates, readBatch, newEvent, emitStateChange, makeContractMissingSink, ratchet, commitBatch, artifactsDirOf, log } = cx;

  function runMergedGateChain(batch, { sessionId, batchId, lane, note, collect, emitContractMissing, checkpointPrimitives = null }) {
  const g = gates.checkExitGate(sessionId, batchId, batch, lane);
  if (g.ok) collect('degrade', g);
  emitContractMissing(g);
  if (!g.ok) {
    batch.events.push(newEvent(EVT.EVT_GATE_EXIT_MISSING, { lane, code: g.code, detail: g.problems ?? g.missing }));
    batch.updatedAt = new Date().toISOString();
    commitBatch(sessionId, batchId, batch);
    throw new Error(g.code + ': ' + (g.problems ?? g.missing).join(', '));
  }
  batch.events.push(newEvent(EVT.EVT_GATE_PASSED, { lane, gate: 'exit' }));
  const tg = gates.checkTargetsGate(sessionId, batchId, batch, lane);
  collect('escape', tg);
  emitContractMissing(tg);
  if (!tg.ok) {
    batch.events.push(newEvent(EVT.EVT_GATE_TARGET_BLOCKED, { lane, code: tg.code, missing: tg.missing ?? [], unchanged: tg.unchanged ?? [] }));
    batch.updatedAt = new Date().toISOString();
    commitBatch(sessionId, batchId, batch);
    throw new Error(tg.code + ': targets 未通过校验（missing=' + (tg.missing ?? []).join(', ') + '; unchanged=' + (tg.unchanged ?? []).join(', ') + '）'
      + '【怎么做】① `missing` 里的 target 须真的落盘（路径按 lane 声明原样，禁写别处同名件）；'
      + '② `unchanged` 表示声明后内容未变 ⇒ 确实改过再结算（或删掉本不该声明的 target 后重建批次）；'
      + '③ 目标不该由本 lane 改 ⇒ 重建批次时从 `targets` 里移出该项（`targets` 建批即固定）。');
  }
  if (tg.declared) {
    batch.events.push(newEvent(EVT.EVT_GATE_TARGET_PASSED, { lane, mode: tg.mode ?? 'mtime', targets: tg.targets ?? [] }));
  }
  const cg = gates.checkCommandGate(sessionId, batchId, batch, lane);
  collect('escape', cg);
  emitContractMissing(cg);
  if (!cg.ok) {
    batch.events.push(newEvent(EVT.EVT_GATE_EXIT_BLOCKED, { lane, code: cg.code, command: cg.command ?? null, exitCode: cg.exitCode ?? null, detail: cg.detail ?? null, escalation: cg.needHumanEscalation === true }));
    if (cg.needHumanEscalation) {
      const evidence = humanEvidenceOf(note);
      if (!evidence) {
        batch.updatedAt = new Date().toISOString();
        commitBatch(sessionId, batchId, batch);
        throw new Error('GATE_NEEDHUMAN_PENDING: 命令 gate 失败（' + cg.code + '）且产物声明 needHuman，merged 须 note 含 human: 证据');
      }
      batch.events.push(newEvent(EVT.EVT_HUMAN_DECISION, { lane, note }));
    } else {
      batch.updatedAt = new Date().toISOString();
      commitBatch(sessionId, batchId, batch);
      throw new Error(cg.code + ': ' + (cg.detail ?? 'command gate failed'));
    }
  } else if (cg.declared) {
    batch.events.push(newEvent(EVT.EVT_GATE_EXIT, { lane, commands: cg.commands ?? [], results: cg.results ?? [], outputTruncated: cg.outputTruncated === true }));
  }
  const nh = gates.checkNeedHumanGate(sessionId, batchId, batch, lane, note);
  collect('escape', nh);
  emitContractMissing(nh);
  if (!nh.ok) {
    batch.events.push(newEvent(EVT.EVT_GATE_NEEDHUMAN_BLOCKED, { lane, code: nh.code, path: nh.path }));
    batch.updatedAt = new Date().toISOString();
    commitBatch(sessionId, batchId, batch);
    throw new Error(nh.code + ': ' + nh.message);
  }
  if (nh.declared) batch.events.push(newEvent(EVT.EVT_HUMAN_DECISION, { lane, note }));
  // ── 空产物门（B-3.a；码 `GATE_SETTLE_EMPTY_OUTPUT`）─────────────────────────────────────────────
  //   坐标（spec §方案·二 的两个**紧邻语句锚点**，不用行号）：前锚点 = 上一条 needHuman 块末句
  //   （`if (nh.declared) …`），后锚点 = 下方「G2 · 结算门」注释块。本处只加一段插桩，**不移动**
  //   任一既有语句 ⇒ 既有六门的判定顺序、码名与文案逐字不变。
  //   门序语义：**needHuman 之后、checkpoints 之前** —— 先暴露「有没有东西 + 有没有说明」，再暴露
  //   「subtask 是否逐项留痕」（三条区分构造见本批 spec §验收标准 A，缺一即无法证明门序）。
  //   门体是纯判定（`state/gates/settle-output.js`），本处负责「落事件 → commitBatch → throw」三件调用方职责；
  //   lane 保持 `review`（本处不写 `batch.lanes[lane]`）。
  const so = gates.checkSettleOutputGate(sessionId, batchId, batch, lane, note);
  if (!so.ok) {
    batch.events.push(newEvent(EVT.EVT_GATE_SETTLE_EMPTY_OUTPUT, {
      lane,
      code: so.code,
      problems: so.problems ?? [],
      declared: so.declared ?? [],
      present: so.present ?? [],
      ...(so.skipped ? { skipped: so.skipped } : {}),
    }));
    batch.updatedAt = new Date().toISOString();
    commitBatch(sessionId, batchId, batch);
    throw new Error(so.code + ': ' + (so.problems ?? []).join('；'));
  }
  // ── G2 · 结算门（spec §R-5 表 G2；码 `GATE_CHECKPOINTS_INCOMPLETE`）──────────────────────────────
  //   门序：**needHuman 之后、settleHandoff 之前**（spec §约束 9：先暴露自身产物面，再暴露交接面）。
  //   本门只判 merged 链（本函数唯一语义）⇒ 判据①「to==='merged'」由调用位置结构性保证。
  //   拒绝后果：落 `gate.checkpoints.incomplete`（含**有序** missing id 数组 + declared 声明面，键集固定四键）
  //   + `commitBatch`，再 throw；lane 保持 `review`（本处不写 `batch.lanes[lane]`）。
  const ck = gates.checkCheckpointsSettleGate(sessionId, batchId, batch, lane, checkpointPrimitives);
  if (!ck.ok) {
    batch.events.push(newEvent(EVT.EVT_GATE_CHECKPOINTS_INCOMPLETE, {
      lane,
      code: ck.code,
      missing: ck.missing ?? [],
      declared: ck.declared ?? [],
    }));
    batch.updatedAt = new Date().toISOString();
    commitBatch(sessionId, batchId, batch);
    throw new Error(ck.code + ': ' + (ck.problems ?? []).join('；'));
  }
  // ── 验收项覆盖反查门（B-J5；码 `GATE_ACCEPTANCE_UNCOVERED`）──────────────────────────────────────
  //   坐标（本批 spec §方案·二 的两个**紧邻语句锚点**，不用行号）：前锚点 = 上一条 checkpoint 门的
  //   `if (!ck.ok) { … throw … }` 块末（块内最后一句是 `throw new Error(ck.code + …)`），后锚点 =
  //   下方 `const shg = gates.checkSettleHandoffGate(…)`。本处只加一段插桩，**不移动**任一既有语句
  //   ⇒ 既有六门（＋E1 的空产物门）的判定顺序、码名与文案逐字不变。
  //   门序语义：**checkpoints 之后、handoff 之前** —— 先判「subtask 是否逐项留痕」，再判「每条验收项
  //   是否被断言接住」（拿未留痕的 subtask 去判接住只会产生与本门无关的噪音），最后才暴露交界面。
  //   与 `GATE_CHECKPOINTS_INCOMPLETE` **正交并列、不合并**：合并会让任一不足被报成另一个码。
  //   门体是纯判定（`state/gates/acceptance-coverage.js`），本处负责「落事件 → commitBatch → throw」；
  //   lane 保持 `review`（本处不写 `batch.lanes[lane]`）。waiver 放行时落 `EVT_ACCEPTANCE_WAIVER` 留痕
  //   （**不是** `EVT_HUMAN_DECISION`：豁免文本不等于真人裁决，见 finding R-3）。
  const acv = gates.checkAcceptanceCoverage(sessionId, batchId, batch, lane, note, checkpointPrimitives);
  if (!acv.ok) {
    batch.events.push(newEvent(EVT.EVT_GATE_ACCEPTANCE_UNCOVERED, {
      lane,
      code: acv.code,
      uncovered: acv.uncovered ?? [],
      covered: acv.covered ?? [],
      acceptance: acv.acceptance ?? [],
      problems: acv.problems ?? [],
      ...((acv.corpusProblems ?? []).length ? { corpusProblems: acv.corpusProblems } : {}),
    }));
    batch.updatedAt = new Date().toISOString();
    commitBatch(sessionId, batchId, batch);
    throw new Error(acv.code + ': ' + (acv.problems ?? []).join('；')
      + '【怎么做】每个 exec 的 `subtasks[].acceptance` 都须有可核覆盖：跑一次对应 `lane_checkpoint({ subtaskId })` 并在 message 里给出可复跑命令与读数；'
      + '确属无法覆盖的验收项 ⇒ 在 settle note 里写 `acceptance-waiver:<理由>` 显式豁免（记独立事件，不等于裁决）。');
  }
  if (typeof acv.waiver === 'string' && acv.waiver.length > 0) {
    // 【finding R-3】验收豁免**不再记 `EVT_HUMAN_DECISION`**：`acceptance-waiver:` 只是 settle note 里
    //   的一行文本（任何 agent 都能写），而 `human.decision` 在审计面的语义是「**真人**裁决了这条 lane」
    //   —— 混记会让一行 AI 文本与真人裁决在事件流上不可区分（同仓 `HUMAN_EVIDENCE_RE` 是更严的先例）。
    //   改记独立类型 `EVT_ACCEPTANCE_WAIVER`，`note` **保留** `acceptance-waiver: ` 前缀（与 `human:` /
    //   `handoff-exception:` 同族的行首标签纪律），并另给 `reason` 便于机械读。
    //   连带影响（登记）：面板 / 客户端的「待裁决 lane」推导只认 `human.decision` ⇒ 豁免不再清除
    //   `lane.needhuman` 的待裁决态 —— 方向正确：**豁免不是裁决**。
    batch.events.push(newEvent(EVT.EVT_ACCEPTANCE_WAIVER, {
      lane,
      note: 'acceptance-waiver: ' + acv.waiver,
      reason: acv.waiver,
    }));
  }
  const shg = gates.checkSettleHandoffGate(sessionId, batchId, batch, lane, note);
  if (shg.legacy === true) {
    batch.events.push(newEvent(EVT.EVT_LANE_HANDOFF_GAP, laneHandoffGapPayload({
      lane, code: 'GATE_HANDOFF_SETTLE_LEGACY_PASSTHROUGH', legacy: true,
      problems: ['本批无 `batch.handoffs` 字段（存量批）⇒ 出口侧交接门放行；本 lane 结算**未**受交接约束（不静默、不砸存量）'],
    })));
  } else if (!shg.ok) {
    batch.events.push(newEvent(EVT.EVT_LANE_HANDOFF_GAP, laneHandoffGapPayload({
      lane, code: shg.code, missing: shg.missing, problems: shg.problems,
    })));
    batch.updatedAt = new Date().toISOString();
    commitBatch(sessionId, batchId, batch);
    throw new Error(shg.code + ': ' + (shg.missing ?? []).join(', ') + (shg.problems?.length ? ' ——' + shg.problems[0] : ''));
  } else if (shg.humanException === true) {
    batch.events.push(newEvent(EVT.EVT_HUMAN_DECISION, { lane, note: 'handoff-exception: ' + String(note ?? '') }));
  }
  const preflightTask = findTask(batch, lane);
  const preflight = detectPreflightReport(
    artifactsDirOf(sessionId, batchId),
    declaredArtifactsOf(preflightTask),
  );
  if (preflight.reason !== null) {
    batch.events.push(newEvent(EVT.EVT_PREFLIGHT_REPORT_MISSING, {
      lane,
      reason: preflight.reason,
      missing: preflight.missing,
      states: preflight.fields,
      artifacts: preflight.artifacts,
      soft: true,
    }));
    try {
      const warnOf = (log && typeof log.warn === 'function') ? log.warn.bind(log) : console.warn;
      warnOf('[dsh-punky-swarm] lane ' + lane + ' merged 放行，但回报三字段不全：'
        + (preflight.missing.length
          ? preflight.missing.map((f) => f + ':' + preflight.fields[f]).join(' ')
          : '（无声明产物，无可核产物 ' + preflight.reason + '）')
        + '（软检查，不阻断；audit 验收会核）');
    } catch { }
  }
  }

  function setPhase(sessionId, batchId, to, { reason = null } = {}) {
    const batch = readBatch(sessionId, batchId);
    if (!batch) throw new Error('batch not found: ' + batchId);
    const emitContractMissing = makeContractMissingSink(() => batch, () => null);
    schema.assertBatchPhase(to);
    const from = batch.phase;
    const reasonStr = typeof reason === 'string' && reason.trim() ? reason.trim() : null;
    const bv = machine.applyBatchTransition(from, to, { rules: ratchet });
    if (!bv.ok) throw new Error('invalid batch phase transition: ' + from + ' -> ' + to);
    if (to === 'complete') {
      const g = gates.checkCompleteGate(batch);
      emitContractMissing(g);
      if (!g.ok) {
        batch.events.push(newEvent(EVT.EVT_GATE_COMPLETE_BLOCKED, { code: g.code, pending: g.pending }));
        batch.updatedAt = new Date().toISOString();
        commitBatch(sessionId, batchId, batch);
        throw new Error(g.code + (g.pending ? ': ' + g.pending.join(', ') : ''));
      }
    }
    batch.phase = to;
    batch.events.push(newEvent(EVT.EVT_BATCH_PHASE, reasonStr ? { from, to, reason: reasonStr } : { from, to }));
    const propagation = evaluatePropagationOf(batch, ratchet);
    let memoryStale = null;
    if (isTerminalPhase(to)) {
      const items = memoryStaleItemsOf(batch);
      const manifestPath = memoryStaleManifestPathOf(sessionId, batchId, artifactsDirOf);
      memoryStale = {
        trigger: to,
        items,
        manifestPath,
        written: false,
        writeError: null,
        propagation,
      };
      try {
        if (typeof artifactsDirOf === 'function') {
          fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
          fs.writeFileSync(manifestPath, JSON.stringify({
            schema: 'punky-memory-stale-recommended@1',
            batchId,
            phase: to,
            generatedAt: new Date().toISOString(),
            manifestPath,
            executor: 'leader',
            reversible: true,
            actionNote: 'action 仅为建议；实际 memory_archive / memory_forget 由 Leader 执行，两者均可逆（不删）',
            items,
            propagation,
          }, null, 2) + '\n', 'utf8');
          memoryStale.written = true;
        } else {
          memoryStale.writeError = 'artifactsDirOf-unavailable';
        }
      } catch (err) {
        memoryStale.writeError = String((err && err.message) || err);
      }
      try {
        batch.events.push(newEvent(EVT.EVT_MEMORY_STALE_RECOMMENDED, {
          phase: to,
          count: items.length,
          lanes: items.map((it) => it.lane),
          manifest: manifestPath,
          manifestWritten: memoryStale.written,
          ...(memoryStale.writeError ? { manifestError: memoryStale.writeError } : {}),
          executor: 'leader',
          reversible: true,
          ...(propagation ? { propagationAffected: propagation.affected, propagationVersion: propagation.version } : {}),
        }));
      } catch { }
    }
    batch.updatedAt = new Date().toISOString();
    commitBatch(sessionId, batchId, batch);
    emitStateChange({ type: 'batch.phase', sessionId, batchId, from, to, ...(reasonStr ? { reason: reasonStr } : {}) });
    // 【批 `punky-slim-boundary-20261201` · lane `e5-b03`】原 `to === 'complete'` 自动归档钩子
    //   （一次归档调用 + `archive.failed` 失败留痕）已删除：用户裁决「会话由宿主管理，
    //   插件引擎不管批次」。`setPhase` 的成败**完全不含**归档面（历史上归档失败也只落事件、不抛），
    //   故删除后 `complete` 迁移的成功条件与改前逐条相同。
    return batch;
  }

  return { runMergedGateChain, setPhase };
}
