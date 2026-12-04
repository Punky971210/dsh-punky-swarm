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

import { toolSpec } from './spec.js';
import { TEXT_OUTPUT, sessionOf } from './shared.js';
import * as EVT from '../state/event-types.js';
import { presenceJudge, declaredKindOf } from '../state/gates.js';
import { resolveArtifactIn } from '../state/batch-paths.js';
import { normalizeCheckpoints } from '../wave-plan.js';
import * as lock from '../lock.js';
import { lockPath, readLiveConfig } from './tier-gate.js';
import { handoffCallerIdentityOf } from './host-surface.js';
import { dispatchBindingDecision } from '../verify/binding.js';
import { readCapability } from '../assembly/schema.js';
import { applyInjectionBudget } from '../comms/inject-budget.js';
import { laneHandoffGapPayload } from '../state/store.js';
import { assertionVerdictOf, HANDOFF_ASSERTION_WARN_CODE } from './handoff-assert-guard.js';
import { assertionEntryOf, assertionTextOf } from '../state/assertion-entry.js';
import { lockHolderDigestOf, laneLockBorrowPayload } from '../state/store/events.js';
import { HANDOFF_ASSERTION_STRICT_SINCE } from '../state/constants.js';

function budgetAssertionsOf(assertions, thresholds) {
  const omissions = [];
  if (!Array.isArray(assertions) || assertions.length === 0) return { assertions, omissions };
  // 归一**先于**预算：`comms/inject-budget.js:104` 对非字符串**原样返回**（不报错、不截断）⇒
  // 直接把 `{claim, verify}` 交进去会让预算路径静默失效（omissions 恒 0，是「看起来没事」的假绿）。
  const perItem = assertions.map((a) => {
    const r = applyInjectionBudget(assertionTextOf(a), { surface: 'handoff.assertion', thresholds, kind: 'perItem' });
    omissions.push(...r.omissions);
    return r.text;
  });
  const joined = perItem.join(' | ');
  const block = applyInjectionBudget(joined, { surface: 'handoff.assertions', thresholds, kind: 'perBlock' });
  omissions.push(...block.omissions);
  if (block.omissions.length === 0) return { assertions: perItem, omissions };
  const piece = block.text.split(' | ');
  return { assertions: piece.length > 0 ? piece : perItem, omissions };
}

/**
 * subtask 产物展示读数（G4=C ＋ H2=A：**只展示、不校验**）。
 *
 * 取源与判据（三处单一事实源，均不自写第二份）：
 *   · 声明面：`normalizeCheckpoints`（= `subtasks` 的**唯一归一实现**，与 `resume.js#declaredSubtasksOf`
 *     同一单点）⇒ `id` / `outputs` 的归一语义与建批、渲染、门禁三面**同源**；本函数不做任何二次归一。
 *   · 方言面：判据是「**该 lane 的 `subtasks` 键在场**」（与 `dialectOfLane` 的 lane 分支同一判据）。
 *     ⚠ 此处**不调** `dialectOfLane`：它的回落分支判的是**批级**方言（批内任一 lane 有键即为新方言），
 *     而本字段的需求是「**本 lane** 是否声明了 subtasks」—— 混合方言批里未声明的 lane 必须**缺席该键**
 *     （任务契约③：禁返回 `[]` 冒充「已声明 0 项」）。
 *   · 在场面：逐件复用 `resolveArtifactIn` + `presenceJudge`（与 `handoff_view` 的 artifactViews 同一对
 *     判据函数）⇒ `presenceJudge` 内部**逐件 `fs.statSync`** ＋ 批次产物根包含性判定，
 *     故 `present` 反映磁盘事实，**不由 `outputs.length` 反推**。
 *
 * ⚠ 只读契约：不写 store、不落事件、不进任何门禁判据；**更不接入 `handoff_submit` 的 artifacts 校验**
 *   （H2=A：交接提交的在场判据与错误码 `GATE_HANDOFF_ARTIFACT_MISSING` 逐字不变）。
 * @param {object|null} laneTask 已从同一份 `taskById` 索引取出的 lane 任务对象
 * @param {string} dir 批次产物根
 * @returns {Array<{id: string, outputs: string[], present: boolean[]}>|null} 未声明 ⇒ `null`（调用方据此**不写键**）
 */
function subtaskOutputViewsOf(laneTask, dir) {
  if (!laneTask || !('subtasks' in laneTask)) return null;
  const items = normalizeCheckpoints(laneTask.subtasks)?.items ?? [];
  return items.map((it) => {
    const outputs = Array.isArray(it.outputs) ? it.outputs : [];
    const present = outputs.map((p) => {
      let abs = null;
      try { abs = resolveArtifactIn(dir, p); } catch { abs = null; }
      const v = presenceJudge({
        mode: 'runtime',
        declared: [p],
        declaredKind: declaredKindOf(p),
        abs,
        artifactsRoot: dir,
      });
      return v.ok === true;
    });
    return { id: it.id, outputs, present };
  });
}

/**
 * 交接断言守卫（写侧 fail-closed）：命中即按**批龄**切两态。
 *
 *  · 批龄晚于 `HANDOFF_ASSERTION_STRICT_SINCE` ⇒ 先落一条 `lane.handoff.gap`（code = 判据码）再抛（零写入）；
 *  · 否则（存量批 / 缺 `createdAt`）⇒ 只落一条 `lane.handoff.gap`（code = `WARN_HANDOFF_ASSERTION_SUSPECT`），
 *    提交照常成功、返回体逐字不变（存量批回放不被打断）。
 *
 * 与读侧 `budgetAssertionsOf` 的关系：那条路径超限**切段放行**（降级、永不抛），本函数**只拒** ——
 * 两者不得混读。同一份超长断言下两条路径结论相反，正是本判据「不是既有预算路径换皮」的可核证据。
 *
 * 阈值来源：调用方传入的装配能力位读数（`capabilities.injectBudget`）——本文件不内联阈值。
 *
 * @returns {null|Error} `null` = 放行（含告警态）；`Error` = 调用方须 throw（拒态，已先落 gap 事件）
 */
function assertionGuardRejectionOf({ store, sessionId, batchId, batch, to, assertions, thresholds }) {
  const verdict = assertionVerdictOf(assertions, thresholds);
  if (verdict.ok) return null;
  const problems = verdict.problems.map((p) => '#' + p.index + ' ' + p.bytes + 'B ' + p.reason);
  const strict = (typeof batch.createdAt === 'string' ? batch.createdAt : '') > HANDOFF_ASSERTION_STRICT_SINCE;
  if (!strict) {
    store.appendEvent(sessionId, batchId, EVT.EVT_LANE_HANDOFF_GAP, laneHandoffGapPayload({
      lane: to, code: HANDOFF_ASSERTION_WARN_CODE, problems,
    }));
    return null;
  }
  store.appendEvent(sessionId, batchId, EVT.EVT_LANE_HANDOFF_GAP, laneHandoffGapPayload({
    lane: to, code: verdict.code, problems,
  }));
  return new Error(verdict.code + ': 交接断言不满足写入契约（' + problems.join('; ') + '）'
    + '——当时阈值读数 perItemBytes=' + thresholds.perItemBytes + 'B / perBlockBytes=' + thresholds.perBlockBytes + 'B'
    + '（来源 capabilities.injectBudget）。断言只写下游可核的事实、不搬正文；'
    + '正文请落产物文件后以路径引用（读侧 handoff_view 的预算降级不能替代本契约）。');
}

/**
 * 把显式借来的下游锁写进**交接真源** `batch.handoffs[to][*].contract.lockBorrow`（方案 C 的 C-2）。
 *
 * 为什么单独一次 commit 而不是并进 `recordHandoff`：借锁发生在交接真源已落盘**之后**（方案 C 的分支结构），
 *   且「锁拿不到」不得反向把已成功的交接报成失败。并进去会逼出一个「先借锁后写盘」的倒序，失败时还得回滚锁。
 * 为什么这次 commit 不会被写前守卫拒：`state/store.js#assertHandoffsIntegrity` 的签名只覆盖
 *   「`to\0from\0status`」三元组（`:394-407`），`contract.lockBorrow` 不在签名内 ⇒ 不需要额外的
 *   `lane.handoff` 留痕（那会让「借锁」看起来像第二次交接）。本函数只改 `contract`，不动 `status`。
 *
 * @throws {Error} 批不在场 / 该入边记录不在场（调用方按旁挂处理，不阻塞主返回体）
 */
function writeLockBorrowIntoHandoffRecord(store, sessionId, batchId, from, to, lockBorrow) {
  const batch = store.readBatch(sessionId, batchId);
  if (!batch) throw new Error('batch not found: ' + batchId);
  const map = (batch.handoffs && typeof batch.handoffs === 'object' && !Array.isArray(batch.handoffs)) ? batch.handoffs : null;
  const list = map && Array.isArray(map[to]) ? map[to] : null;
  const rec = list ? (list.find((r) => r && r.from === from) ?? null) : null;
  if (!rec) throw new Error('handoff record not found: ' + from + '->' + to);
  const contract = (rec.contract && typeof rec.contract === 'object' && !Array.isArray(rec.contract))
    ? rec.contract
    : { consumedFrom: from, assertions: [] };
  rec.contract = { ...contract, lockBorrow };
  batch.updatedAt = new Date().toISOString();
  store.commitBatch(sessionId, batchId, batch);
}

export function buildHandoffTools(cx) {
  const { ctx, store, root, deps = {} } = cx;
  const { resolveBatchSession } = deps;
  return [
    toolSpec({
          name: "handoff_submit",
      description: "交接门：提交上游→下游交接（原子写 batch.handoffs + 事件 lane.handoff），是 DAG 下游开工的硬前提。入参 from（上游 lane）/to（下游 lane，须有建批期 deps 声明）/artifacts（相对批次产物根，逐个须在场，缺则拒并回显缺口）/assertions（非空）。提交成功即写入交接真源；from 侧锁**保持 held-by-token**（本工具不代持、不释放 —— 须持 token 经 lane_release 释放）；to 侧锁**缺省不取**（只回 hint，不静默占锁）；要取须显式传 borrowToLock:true，成功则 {token, holder, ts} 落交接记录 contract.lockBorrow 并落 lane.lock.handoff-borrow 事件（仍不代持释放）。同一入边已 submitted 时重交须显式 overwrite:true，否则拒 GATE_HANDOFF_OVERWRITE_UNDECLARED。失败必带 GATE_* 码（码表见 references/discipline.md），缺口同时落 lane.handoff.gap。断言只写下游可核事实、不搬正文；疑似正文（代码围栏 / 多行 / 超 perItemBytes 额度）新批拒 GATE_HANDOFF_ASSERTION_TOO_LONG 或 GATE_HANDOFF_ASSERTION_EMBEDDED_BODY，存量批只落 WARN_HANDOFF_ASSERTION_SUSPECT 告警；对象形态断言（{claim, verify}）的 verify 须命中「文件:行」或「命令 ⇒ 期望读数」，新批拒 GATE_HANDOFF_ASSERTION_UNVERIFIABLE（存量批只告警）。",
      parameters: {sourceRunId:{"type":"string","description":"来源 run（缺省取 agent.session.id），缺失即拒"},"batchId":{"type":"string","required":true,"description":"批次 ID"},"from":{"type":"string","required":true,"description":"上游 lane id（该批内）"},"to":{"type":"string","required":true,"description":"下游 lane id（须有建批期 deps 声明）"},"artifacts":{"type":"array","required":true,"items":{"type":"string"},"description":"交付产物路径（相对批次产物根；逐个须在场）"},"assertions":{"type":"array","required":true,"description":"下游可核断言（非空）。两种形态：① 字符串；② 对象 {claim: string, verify: string} —— 对象形态的 verify 必须含「文件:行」（如 lib/lock.js:117）或「命令 ⇒ 期望读数」（如 node --test … ⇒ 54 pass），否则新批拒 GATE_HANDOFF_ASSERTION_UNVERIFIABLE（存量批只落 WARN）；形态判定与归一在 lib/state/assertion-entry.js 单点，元素级无内容者被丢弃后按「空断言」拒"},"borrowToLock":{"type":"boolean","description":"显式借锁（缺省 false）：未传 ⇒ **不取下游锁**，只回 hint；传 true ⇒ 才 acquire 下游空闲锁，成功后把 {token, holder, ts} 写进交接记录 contract.lockBorrow 并落 lane.lock.handoff-borrow 事件。本工具**不代持释放**（释放仍须持 token 调 lane_release）"},"overwrite":{"type":"boolean","description":"该入边已 submitted 时重交须显式 true，否则拒 GATE_HANDOFF_OVERWRITE_UNDECLARED（缺省 false 即旧调用零破坏）"},"officialTaskId":{"type":"string","description":"官方任务板 task id（未启用：仅自填回填位，引擎不写不校验）"},"session":{"type":"string","description":"批次归属会话（缺省=当前执行会话）"}},
      output: {
        schema: {"type":"object","additionalProperties":false,"properties":{"ok":{"type":"boolean","required":true},"code":{"type":"string"},"from":{"type":"string"},"to":{"type":"string"},"artifacts":{"type":"array","items":{"type":"string"}},"assertions":{"type":"array","items":{"type":"string"}},"overwrite":{"type":"boolean"},"previousAssertions":{"type":"array","items":{"type":"string"}},"missing":{"type":"array","items":{"type":"string"}},"problems":{"type":"array","items":{"type":"string"}},"lockTransfer":{"type":"object","additionalProperties":true}}},
        render: (_args, value) => value.ok
          ? TEXT_OUTPUT('handoff submitted: ' + value.from + ' -> ' + value.to + ' (' + (value.artifacts ?? []).length + ' artifacts, ' + (value.assertions ?? []).length + ' assertions)')
          : TEXT_OUTPUT('handoff rejected [' + value.code + ']: ' + (value.missing ?? []).join(', ')),
      },
      async execute(args, exec) {
        const sessionId = sessionOf(args, exec, resolveBatchSession);
        const b = store.readBatch(sessionId, args.batchId);
        if (!b) throw new Error('batch not found: ' + args.batchId);
        const artifacts = Array.isArray(args.artifacts) ? args.artifacts.filter((p) => typeof p === 'string' && p.trim().length > 0) : [];
        // 三处过滤点之一（另外两处：`state/store/handoff.js` 的真源写入、`state/gates/helpers.js` 的结算侧）。
        // 形态判定只经 `state/assertion-entry.js`：`{claim, verify}` 对象必须放行，否则工具入参阶段就被滤空。
        const assertions = Array.isArray(args.assertions)
          ? args.assertions.filter((a) => (typeof a === 'string' ? a.trim().length > 0 : assertionEntryOf(a) !== null))
          : [];
        const dir = store.artifactsDirOf(sessionId, args.batchId);
        const missingArtifacts = artifacts.filter((p) => {
          let abs = null;
          try { abs = resolveArtifactIn(dir, p); } catch { return true; }
          const v = presenceJudge({
            mode: 'runtime',
            declared: [p],
            declaredKind: declaredKindOf(p),
            abs,
            artifactsRoot: dir,
          });
          return !v.ok;
        });
        let rOverwrite = false;
        let rPreviousAssertions = [];
        if (missingArtifacts.length === 0) {
          const callerIdentity = handoffCallerIdentityOf(ctx, exec, args);
          const binding = dispatchBindingDecision({
            batch: b,
            lane: args.from,
            caller: callerIdentity.sessionId,
            where: 'handoff_submit(from=' + args.from + ')',
          });
          if (!binding.ok) throw new Error(binding.reason);
          // 写侧断言守卫排**末位**：既有三类拒态（batch 不存在 → 产物不在场 → 绑定失败）的先后与文案不变。
          const rejection = assertionGuardRejectionOf({
            store, sessionId, batchId: args.batchId, batch: b, to: args.to, assertions,
            thresholds: readCapability(readLiveConfig(deps), 'injectBudget'),
          });
          if (rejection) throw rejection;
          const r = store.recordHandoff(sessionId, args.batchId, {
            from: args.from, to: args.to, artifacts, assertions,
            overwrite: args.overwrite === true,
            caller: { ...callerIdentity, from: args.from },
            ...(typeof args.officialTaskId === 'string' && args.officialTaskId ? { officialTaskId: args.officialTaskId } : {}),
          });
          if (!r.ok) throw new Error(r.code + ': ' + (r.problems ?? []).join('; ') + (r.missing?.length ? '（缺口：' + r.missing.join(', ') + '）' : ''));
          rOverwrite = r.overwrite === true;
          rPreviousAssertions = Array.isArray(r.previousAssertions) ? r.previousAssertions : [];
        } else {
          store.appendEvent(sessionId, args.batchId, EVT.EVT_LANE_HANDOFF_GAP, laneHandoffGapPayload({
            lane: args.to, code: 'GATE_HANDOFF_ARTIFACT_MISSING', missing: missingArtifacts,
            problems: missingArtifacts.map((p) => '交接产物不在场：' + p),
          }));
          throw new Error('GATE_HANDOFF_ARTIFACT_MISSING: 交接产物不在场（' + missingArtifacts.join(', ')
            + '）——请先落盘产物（批次产物根：' + dir + '）再提交交接。'
            + '（口径：本码 = **缺产物**；`GATE_HANDOFF_MISSING` 现专指**缺边**——入边未声明/未提交。）');
        }
        //   交接（真源写入）已成功落盘，不应被锁状态反向报成失败（否则「已落盘、调用方以为失败 ⇒ 重试」）。
        const lockTransfer = {};
        const fromLockPath = lockPath(root, sessionId, args.batchId, args.from);
        const toLockPath = lockPath(root, sessionId, args.batchId, args.to);
        try {
          if (lock.isLocked(fromLockPath)) {
            lockTransfer.fromRelease = 'held-by-token（需持有 token 经 lane_release 释放：本工具不发凭据，避免代持）';
          } else lockTransfer.fromRelease = 'no-lock';
        } catch (e) { lockTransfer.fromRelease = 'probe-failed: ' + String(e?.message ?? e); }
        // ── 下游锁：**分支显式二选一**（方案 C）──────────────────────────────────────────────────────
        //   修前：无条件取锁（waitMs:0）⇒ 缺省即静默占锁，且取锁返回的 token 出了作用域就丢
        //   （只留一个布尔结论字面量）⇒「谁持有这把锁、谁能释放」在事件面完全不可见。
        //   现口径：`toAcquire` ∈ {not-taken, borrowed, already-held, conflict, probe-failed: …}（闭集，无布尔字面量）。
        //     ① 缺省（未传 `borrowToLock:true`）⇒ **不调用 acquire**，只探测 + 回 hint（零锁事件）；
        //     ② 显式借锁 ⇒ 才 acquire；成功则把 `{token, holder, ts}` 写进交接真源 `contract.lockBorrow` 并回显，
        //        同时落一条 `lane.lock.handoff-borrow`（载荷只给 holder 摘要）。
        //   借锁**不代持释放**：释放仍须持 token 调 `lane_release`（与 from 侧同口径）。
        try {
          if (lock.isLocked(toLockPath)) {
            lockTransfer.toAcquire = 'already-held';
          } else if (args.borrowToLock !== true) {
            lockTransfer.toAcquire = 'not-taken';
            lockTransfer.hint = '下游锁空闲，但本工具**缺省不取锁**（交接不静默占锁，也不代持）。'
              + '如需把 to 侧锁一并借入本次交接，请显式传 borrowToLock:true；'
              + '否则请由下游自己调 lane_claim 取锁。';
          } else {
            const acq = await lock.acquire(toLockPath, { waitMs: 0 });
            if (acq.ok) {
              lockTransfer.toAcquire = 'borrowed';
              const lockBorrow = { token: acq.token, holder: lockHolderDigestOf(acq.token), ts: new Date().toISOString() };
              lockTransfer.lockBorrow = { token: lockBorrow.token, holder: lockBorrow.holder, ts: lockBorrow.ts };
              // 真源写入旁挂：锁已拿到但记录没写上时，**不得**把已成功的交接反向报成失败（C-5 口径同源）。
              try {
                writeLockBorrowIntoHandoffRecord(store, sessionId, args.batchId, args.from, args.to, lockBorrow);
              } catch (e) {
                lockTransfer.lockBorrowRecord = 'probe-failed: ' + String(e?.message ?? e);
              }
              try {
                store.appendEvent(sessionId, args.batchId, EVT.EVT_LANE_LOCK_BORROW,
                  laneLockBorrowPayload({ from: args.from, to: args.to, batchId: args.batchId, holder: lockBorrow.holder }));
              } catch { /* 旁挂：事件 append 失败不得让 handoff_submit 失败，返回体逐字不变 */ }
            } else lockTransfer.toAcquire = 'conflict';
          }
        } catch (e) { lockTransfer.toAcquire = 'probe-failed: ' + String(e?.message ?? e); }
        // 返回体里的 `assertions` 统一给**可读字符串**（output schema 的 items 是 string；真源仍是对象形态，
        //   逐字保留 claim/verify —— 见 AC-A-1 的「`contract.assertions[0]` 为对象」判据）。
        return {
          ok: true, code: 'HANDOFF_OK', from: args.from, to: args.to, artifacts,
          assertions: assertions.map(assertionTextOf),
          overwrite: rOverwrite,
          previousAssertions: (Array.isArray(rPreviousAssertions) ? rPreviousAssertions : []).map(assertionTextOf),
          missing: [], problems: [], lockTransfer,
        };
      },
    }),
    toolSpec({
          name: "handoff_view",
      description: "交接门（只读）：列出该 lane 的已声明入边（deps ∪ 经 handoff_accept 接受的入边），与 entry/出口门同源。每条回显上游 lane、状态（submitted/pending）、来源 source（deps/accept）、交付产物绝对路径 + 是否可读、上游 assertions；另给上游 produce∪outputs 清单。blocking 与 pending 分列。**存量批回 `legacy:true` 表示门放行**（不是缺陷、不需补交）。零写入。",
      parameters: {"batchId":{"type":"string","required":true,"description":"批次 ID"},"lane":{"type":"string","required":true,"description":"下游 lane id"},"session":{"type":"string","description":"批次归属会话（缺省=当前执行会话）"}},
      output: {
        schema: {"type":"object","additionalProperties":false,"properties":{"batchId":{"type":"string","required":true},"lane":{"type":"string","required":true},"legacy":{"type":"boolean"},"ready":{"type":"boolean","required":true},"deps":{"type":"array","items":{"type":"string"}},"edges":{"type":"array","items":{"type":"object","additionalProperties":true}},"pending":{"type":"array","items":{"type":"string"}},"blocking":{"type":"array","items":{"type":"string"}},"omissions":{"type":"array","items":{"type":"object","additionalProperties":true}},"subtaskOutputs":{"type":"array","items":{"type":"object","additionalProperties":false,"properties":{"id":{"type":"string"},"outputs":{"type":"array","items":{"type":"string"}},"present":{"type":"array","items":{"type":"boolean"}}}}}}},
        render: (_args, value) => {
          const lines = ['handoff ' + value.lane + ': ' + (value.ready ? 'READY' : 'BLOCKED')
            + ' (edges=' + (value.edges ?? []).length + (value.legacy ? ', legacy-batch' : '') + ')'];
          for (const e of value.edges ?? []) {
            lines.push('  ' + e.from + ' → ' + e.status + '  [source=' + (e.source ?? 'deps') + ']');
            const arts = e.artifacts ?? [];
            lines.push('    artifacts: ' + (arts.length
              ? arts.map((a) => String(a.path) + (a.readable ? ' (readable)' : ' (MISSING)')).join(', ')
              : '（空）'));
            const asrt = e.assertions ?? [];
            // 回显面**必须先归一**：对象元素直接 `join` 会退化成 `[object Object]`（AC-A-5 的读数判据）。
            lines.push('    assertions: ' + (asrt.length ? asrt.map(assertionTextOf).join(' | ') : '（空）'));
          }
          // subtask 产物展示行（G4=C：让下游在交接视图里看得见本 lane 声明的产物面）。
          //   键缺席 ⇒ 整行不渲染（未声明 subtasks 的 lane 保持既有回执逐字不变）。
          if (Array.isArray(value.subtaskOutputs)) {
            const rows = value.subtaskOutputs.map((s) => {
              const outs = s.outputs ?? [];
              const flags = s.present ?? [];
              const body = outs.length
                ? outs.map((p, i) => String(p) + (flags[i] === true ? ' (ok)' : ' (MISSING)')).join(', ')
                : '（未声明 outputs）';
              return String(s.id) + ' → ' + body;
            });
            lines.push('  subtask 产物: ' + (rows.length ? rows.join(' | ') : '（已声明 0 项）'));
          }
          if ((value.pending ?? []).length) lines.push('  pending: ' + value.pending.join(', '));
          if ((value.blocking ?? []).length) lines.push('  缺口: ' + value.blocking.join(', '));
          for (const o of value.omissions ?? []) {
            lines.push('  omitted: ' + o.surface + ' ' + o.omittedBytes + 'B (kept ' + o.keptBytes + 'B)');
          }
          return TEXT_OUTPUT(lines.join('\n'));
        },
      },
      async execute(args, exec) {
        const sessionId = sessionOf(args, exec, resolveBatchSession);
        const b = store.readBatch(sessionId, args.batchId);
        if (!b) throw new Error('batch not found: ' + args.batchId);
        const map = (b.handoffs && typeof b.handoffs === 'object' && !Array.isArray(b.handoffs)) ? b.handoffs : null;
        const legacy = map === null;
        const dir = store.artifactsDirOf(sessionId, args.batchId);
        // 一次建表：deps 读取与逐边上游查找共用同一份索引（原实现三处全扫 wavePlan ⇒ O(E·T)）
        const taskById = new Map();
        for (const w of b.wavePlan ?? []) for (const t of w.tasks ?? []) if (t && typeof t.id === 'string') taskById.set(t.id, t);
        const laneTask = taskById.get(args.lane) ?? null;
        // subtask 产物展示读数（G4=C ＋ H2=A：只展示、不校验）。未声明 ⇒ `null` ⇒ 返回体**不写该键**。
        const subtaskOutputs = subtaskOutputViewsOf(laneTask, dir);
        // 本 lane 的上游 lane id 列表。变量名**不得**叫 `deps`：`buildHandoffTools(cx)` 的形参里已有
        //   `deps`（宿主注入面），`execute` 内再 `const deps = …` 会把它遮蔽到函数结束 ⇒ 下方
        //   `readLiveConfig(deps)` 实际拿到的是**lane id 数组**（`deps.readConfig` / `deps.config` 全 undefined
        //   ⇒ 静默退化为「读不到活配置」）⇒ 关掉 `injectBudget` 后两侧读数是两套。见本批 finding `§七 F3`。
        //   回归用例：`test/handoff-assert-capability.test.js` 的 C-4（同一 runtime 覆盖下，行级读数必须与
        //   活配置一致，而不是退回装配期冻结值）。
        const upstreamDeps = laneTask && Array.isArray(laneTask.deps) ? laneTask.deps : [];
        const declared = store.declaredInboundEdgesOf(b, args.lane, laneTask);
        const sourceOf = new Map((declared.sources ?? []).map((s) => [s.from, s.source]));
        const edges = declared.edges.map((from) => {
          const t = taskById.get(from) ?? null;
          const upstreamDeclared = t ? [...(Array.isArray(t.produce) ? t.produce : []), ...(Array.isArray(t.outputs) ? t.outputs : [])] : [];
          const rec = (map && Array.isArray(map[args.lane])) ? map[args.lane].find((r) => r && r.from === from) ?? null : null;
          // 缺口清单**只由门禁函数给出**（同一函数实例）：视图自拼会与门禁漂移 —— 曾漏 `contract.consumedFrom`
          const vr = store.handoffRecordVerdict(sessionId, args.batchId, laneTask?.layer ?? null, rec, from, args.lane);
          // 产物在场判定与 entry 门**同判据**（同一解析规则 + 同一「文件且非空」语义）——下游据此判断**能不能稳定取件**
          const arts = (rec && Array.isArray(rec.artifacts)) ? rec.artifacts : [];
          const artifactViews = arts.map((p) => {
            let abs = null;
            try { abs = resolveArtifactIn(dir, p); } catch { abs = null; }
            const v = presenceJudge({
              mode: 'runtime',
              declared: [p],
              declaredKind: declaredKindOf(p),
              abs,
              artifactsRoot: dir,
            });
            return { path: p, abs, readable: v.ok };
          });
          const s = rec ? String(rec.status ?? 'pending') : 'undeclared';
          return {
            from, to: args.lane, status: s,
            source: sourceOf.get(from) ?? null,
            artifacts: artifactViews,
            assertions: (rec && rec.contract && Array.isArray(rec.contract.assertions)) ? rec.contract.assertions : [],
            consumedFrom: (rec && rec.contract) ? (rec.contract.consumedFrom ?? null) : null,
            officialTaskId: rec ? (rec.officialTaskId ?? null) : null,
            upstreamDeclared,
            gap: vr.missing,
          };
        });
        const blocking = edges.flatMap((e) => e.gap);
        const pending = edges.filter((e) => e.status !== 'submitted').map((e) => e.from + '->' + args.lane);
        const ready = legacy ? true : blocking.length === 0;
        // 读热快照（与 dispatch/query 同源）：装配期 `cx.config` 是冻结值 ⇒ runtime.json 改预算后本工具不生效
        const injectCfg = readCapability(readLiveConfig(deps), 'injectBudget');
        if (injectCfg?.enabled === true) {
          const omissions = [];
          for (const e of edges) {
            const bud = budgetAssertionsOf(e.assertions, injectCfg);
            e.assertions = bud.assertions;
            omissions.push(...bud.omissions);
          }
          return { batchId: args.batchId, lane: args.lane, legacy, ready, deps: upstreamDeps, edges, pending, blocking, omissions, ...(subtaskOutputs === null ? {} : { subtaskOutputs }) };
        }
        return { batchId: args.batchId, lane: args.lane, legacy, ready, deps: upstreamDeps, edges, pending, blocking, omissions: [], ...(subtaskOutputs === null ? {} : { subtaskOutputs }) };
      },
    }),
    //   结构性拿不到声明位（它恒落声明序末尾，不可能成为既有下游的 `deps`）⇒ 其产物进不了既有 audit lane
    //   「放宽校验」相反：**净收紧**（补一条声明 ⇒ `from` 多一条**必须交**的义务，缺交即转红）。
    toolSpec({
      name: "handoff_accept",
      description: "交接门（受限反向声明）：下游 lane 接受批运行中追加的后置 lane 作为入边（写方=消费方），在下游入边表 batch.handoffs[to] 补一条 pending 声明；声明存在则 from 必须交，缺交即拒并落 lane.handoff.gap。不写 deps、不改拓扑真源。入参 from（须为 plan.mutated.added[] 内的后置 lane）/to（须已声明且 layer=audit）/reason/author。拒绝均零写入：层/序号/存量批/终态不符或幂等。成功落 plan.mutated。失败必带 GATE_* 码。",
      parameters: {sourceRunId:{"type":"string","description":"来源 run（缺省取 agent.session.id），缺失即拒"},"batchId":{"type":"string","required":true,"description":"批次 ID"},"from":{"type":"string","required":true,"description":"上游 lane id（必须是 plan.mutated.added[] 内的后置 lane）"},"to":{"type":"string","required":true,"description":"下游 lane id（须已声明且 layer=audit）"},"reason":{"type":"string","description":"声明理由（落 plan.mutated.reason）"},"author":{"type":"string","description":"声明作者（落 plan.mutated.author；缺省取调用方）"},"session":{"type":"string","description":"批次归属会话（缺省=当前执行会话）"}},
      output: {
        schema: {"type":"object","additionalProperties":false,"properties":{"ok":{"type":"boolean","required":true},"code":{"type":"string","required":true},"idempotent":{"type":"boolean"},"from":{"type":"string"},"to":{"type":"string"},"revision":{"type":"number"},"record":{"type":"object","additionalProperties":true},"rejected":{"type":"string"}}},
        render: (_args, value) => value.ok
          ? TEXT_OUTPUT('handoff accepted [' + value.code + ']: ' + value.from + ' -> ' + value.to
            + ' (planRevision=' + (value.idempotent ? value.revision : (Number(value.revision) - 1) + '->' + value.revision)
            + (value.idempotent ? ', idempotent: 该边已声明 ⇒ 零写入' : '') + ')')
          : TEXT_OUTPUT('handoff accept rejected [' + value.code + ']: ' + (value.rejected ?? '')),
      },
      async execute(args, exec) {
        const sessionId = sessionOf(args, exec, resolveBatchSession);
        const b = store.readBatch(sessionId, args.batchId);
        if (!b) throw new Error('batch not found: ' + args.batchId);
        const author = (typeof args.author === 'string' && args.author.trim().length)
          ? args.author.trim()
          : (handoffCallerIdentityOf(ctx, exec, args).sessionId ?? null);
        let r;
        try {
          r = store.recordHandoffAccept(sessionId, args.batchId, {
            from: args.from, to: args.to, reason: args.reason ?? null, author,
          });
        } catch (e) {
          const msg = String(e?.message ?? e);
          const gate = /^(GATE_[A-Z0-9_]+)/.exec(msg);
          throw Object.assign(new Error(msg), {
            ok: false, code: gate ? gate[1] : 'HANDOFF_ACCEPT_REJECTED', from: args.from, to: args.to, rejected: msg,
          });
        }
        return {
          ok: true,
          code: 'HANDOFF_ACCEPT_OK',
          idempotent: r.idempotent === true,
          from: r.from, to: r.to, revision: r.revision, record: r.record ?? null,
        };
      },
    }),
  ];
}