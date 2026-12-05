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

// 成员 / lane 工具面（自 `lib/tools/core.js` **原样搬移**）：lane_claim / lane_release / member_settle /
import { toolSpec } from './spec.js';
import { TEXT_OUTPUT, sessionOf } from './shared.js';
import { assertModeActive, assertMemberActionTierC, readLiveConfig, lockPath, ownerOfExec } from './tier-gate.js';
import { assertNotSentinelSessionArg, authorizeBatchWrite } from '../state/session-authority.js';
import { dispatchBindingDecision } from '../verify/binding.js';
import * as lock from '../lock.js';
import * as EVT from '../state/event-types.js';
import { lockHolderDigestOf, laneLockClaimPayload, laneLockReleasePayload } from '../state/store/events.js';
import { TERMINAL_MEMBER_STATES, SETTABLE_MEMBER_STATES } from '../schema.js';
import {
  dispatchLaneCore,
} from '../engine/dispatch.js';
// 【批 `punky-checkpoint-enforce-20261112` · lane `e2-gate`】A1：exec + subtasks 方言的 lane 派发前自动建 worktree。
//   失败**告警不拒派**（spec §R-5 A1 / §X-6：拒态会让非 git 宿主完全不可派）；且调用点在
//   `dispatchLaneCore` 之前 ⇒ 天然早于 `store.setMember(running)`，无状态可回滚。
import { maybeAutoCreateWorktree } from '../engine/dispatch-autoworktree.js';

export function buildLaneTools(cx) {
  const { ctx, deps, store, root } = cx;
  const { resolveBatchSession } = deps ?? {};
  return [
    toolSpec({
      name: "lane_claim",
      description: "以 O_EXCL 单写者锁认领 lane（同一批次同一 lane 同时只允许一个写者）。冲突先拒，可 wait 或 force 接管；锁按会话隔离。",
      parameters: {sourceRunId:{"type":"string","description":"来源 run（缺省取 agent.session.id），缺失即拒"},"batchId":{"type":"string","required":true},"lane":{"type":"string","required":true,"description":"任务 ID"},"waitMs":{"type":"integer","description":"等待毫秒（默认 0 = 直接冲突返回）"},"force":{"type":"boolean","description":"force 接管（默认 false）"},"session":{"type":"string","description":"批次归属会话（缺省=当前执行会话）"}},
      output: {
        schema: {"type":"object","additionalProperties":false,"properties":{"ok":{"type":"boolean","required":true},"token":{"type":"string"},"conflict":{"type":"boolean"},"reason":{"type":"string"},"lockPath":{"type":"string"}}},
        render: (_args, value) => value.ok ? TEXT_OUTPUT('lane claimed') : TEXT_OUTPUT('lane conflict'),
      },
      async execute(args, exec) {
        assertModeActive(deps, exec, 'lane 锁认领（lane_claim）'); // 模式门（E 阶段）：非生效模式不得落锁（零治理写入），先于取锁
        assertNotSentinelSessionArg(args, 'lane_claim');                          // D-03/RQ-5
        const sessionId = sessionOf(args, exec, resolveBatchSession);
        //   D-01/D-04：加锁是**写盘**动作（`lock.acquire` 先 mkdir 再 open），故属主门必须在取锁之前。
        authorizeBatchWrite({ store, sessionId, batchId: args.batchId, exec, where: 'lane_claim' });
        //   （接管了他人的单写者锁），生产路径必须留一行日志，否则「接管可审计」只存在于返回载荷里。
        const warn = (m) => { try { ctx?.logger?.warn?.(m); } catch {  } };
        const r = await lock.acquire(lockPath(root, sessionId, args.batchId, args.lane), { waitMs: args.waitMs ?? 0, force: args.force === true, warn });
        if (!r.ok) {
          const reason = (typeof r.reason === 'string' && r.reason) ? r.reason : 'lane locked';
          return { ok: false, conflict: true, reason };
        }
        // 锁事件**旁挂**（方案 C · C-3/C-4）：修前 `lane_claim` 成功分支一个事件都不落 ⇒
        //   「谁在什么时候占了哪把锁」在事件日志里查不出来。append 失败**不得**让认领失败、
        //   也不得改返回体（`{ok:true, token}` 键集从 `assertModeActive` 起就冻结）。
        //   载荷只给 holder 摘要（sha256 前 12 位），**禁 token 明文**。
        try {
          store.appendEvent(sessionId, args.batchId, EVT.EVT_LANE_LOCK_CLAIM, laneLockClaimPayload({
            lane: args.lane, batchId: args.batchId,
            force: args.force === true, waitMs: args.waitMs ?? 0, holder: lockHolderDigestOf(r.token),
          }));
        } catch { /* 旁挂：事件失败不阻塞取锁主路径 */ }
        return { ok: true, token: r.token };
      },
    }),
    toolSpec({
      name: "lane_release",
      description: "释放 lane 锁（须持 token，不匹配即拒）；锁按会话隔离。",
      parameters: {sourceRunId:{"type":"string","description":"来源 run（缺省取 agent.session.id），缺失即拒"},"batchId":{"type":"string","required":true},"lane":{"type":"string","required":true},"token":{"type":"string","required":true},"session":{"type":"string","description":"批次归属会话（缺省=当前执行会话）"}},
      output: {
        schema: {"type":"object","additionalProperties":false,"properties":{"ok":{"type":"boolean","required":true},"reason":{"type":"string"}}},
        render: (_args, value) => value.ok ? TEXT_OUTPUT('lane released') : TEXT_OUTPUT('release failed: ' + (value.reason ?? '')),
      },
      async execute(args, exec) {
        assertModeActive(deps, exec, 'lane 锁释放（lane_release）');
        assertNotSentinelSessionArg(args, 'lane_release');                        // D-03/RQ-5
        const sessionId = sessionOf(args, exec, resolveBatchSession);
        authorizeBatchWrite({ store, sessionId, batchId: args.batchId, exec, where: 'lane_release' }); // D-01
        // 【2026-12-05 接线（审核批 e4b-F10 / e5 侧同源）】`release` 的 `warn` 是「锁残骸不可解析」分支的
        //   **唯一诊断出口**（返回体只有 `{ok:false, reason:'lock-unparseable'}`，无消息；见 lib/lock.js 的
        //   `REASON_UNPARSEABLE` 分支）。`lane_claim`（`:56`）早已传 `warn`，`lane_release` 却没传 ⇒ 同一对
        //   取/放锁操作里，取锁能留痕、放锁的残骸诊断被静默丢弃。此处补齐，口径与 `lane_claim` 逐字一致。
        const warn = (m) => { try { ctx?.logger?.warn?.(m); } catch {  } };
        const r = lock.release(lockPath(root, sessionId, args.batchId, args.lane), args.token, { warn });
        // 释放成功才落事件（失败分支的拒态与返回体**逐字不变**；`lib/lock.js` 零改动）。
        // 旁挂口径同 `lane_claim`：append 失败不改返回体、不让释放失败。
        if (r && r.ok === true) {
          try {
            store.appendEvent(sessionId, args.batchId, EVT.EVT_LANE_LOCK_RELEASE, laneLockReleasePayload({
              lane: args.lane, batchId: args.batchId, holder: lockHolderDigestOf(args.token),
            }));
          } catch { /* 旁挂：事件失败不阻塞释放主路径 */ }
        }
        return r;
      },
    }),
    toolSpec({
      name: "member_settle",
      description: "成员结算：running->review->merged/failed/skipped/conflict，限该批 owner。**结算即表态（产品契约）**：`note` 必填 —— 用一句话说清本次结论/交付（改了什么、验了什么、结论是什么），只留元数据（**实质必留**：改了什么 / 验了什么 / 结论）、不复制正文（不搬产物正文原文）；零信息值（ok / done）等同未表态，门链 `GATE_SETTLE_EMPTY_OUTPUT` 亦会拒 merged。merged 前验 Tier3（plan 契约、exec outputs、audit produce、targets 落盘）；audit lane 产物含独立行 needHuman: true 时 merged 的 note 须带 human:<裁决人>:<时间>:<结论>，缺则拒 GATE_NEEDHUMAN_PENDING（conflict 驳回不强制）；exec 层可声明 gate: <命令>（exit 0 通过）。audit lane 不自动结算 ⇒ 先 member_set_status(review) 再调本工具。abort 批 danglingLanes 属预期残留。失败必带 GATE_* 码。注意 settle(failed) 只表示账本收口，**不代表成员已停**（本模式不引入 interrupt_agent）。",
      parameters: {sourceRunId:{"type":"string","description":"来源 run（缺省取 agent.session.id），缺失即拒"},"batchId":{"type":"string","required":true},"lane":{"type":"string","required":true},"status":{"type":"string","required":true,"enum":TERMINAL_MEMBER_STATES},"note":{"type":"string","required":true,"description":"结算表态（**必填**，产品契约「结算即表态」）：一句话说清本次结论/交付 —— 改了什么、验了什么、结论是什么；只留元数据（**实质必留**：改了什么 / 验了什么 / 结论），不复制正文（不搬产物正文原文）。零信息值（ok / done / 见上）等同未表态"},"session":{"type":"string","description":"批次归属会话（缺省=当前执行会话）"}},
      output: {
        schema: {"type":"object","additionalProperties":false,"properties":{"batchId":{"type":"string","required":true},"lane":{"type":"string","required":true},"status":{"type":"string","required":true},"settled":{"type":"boolean","required":true}}},
        render: (_args, value) => TEXT_OUTPUT('member ' + value.lane + ' settled -> ' + value.status),
      },
      async execute(args, exec) {
        assertNotSentinelSessionArg(args, 'member_settle');                       // D-03/RQ-5
        const sessionId = sessionOf(args, exec, resolveBatchSession);
        assertMemberActionTierC(store, sessionId, exec, 'member', { batchId: args.batchId }, deps);
        //   D-01/D-04 站点：结算是最强写面（终态不可逆）⇒ 属主门先于任何读-判-写。
        authorizeBatchWrite({ store, sessionId, batchId: args.batchId, exec, where: 'member_settle(' + args.lane + ')' });
        const bindingOfSettle = dispatchBindingDecision({
          batch: store.readBatch(sessionId, args.batchId),
          lane: args.lane,
          caller: exec?.agent?.session?.id ?? null,
          where: 'member_settle(lane=' + args.lane + ')',
        });
        if (!bindingOfSettle.ok) throw new Error(bindingOfSettle.reason);
        // 状态推进与「批是否收口」解耦：**结算旁挂失败不得阻塞状态推进**。
        const before = store.readBatch(sessionId, args.batchId);
        if (before && before.lanes && before.lanes[args.lane] === args.status) {
          // 幂等：同态重复结算 ⇒ 零写（不重复落事件、不抖动相位）
          return { batchId: args.batchId, lane: args.lane, status: args.status, settled: true };
        }
        const settledBatch = store.setMember(sessionId, args.batchId, args.lane, args.status, args.note ?? null);
        let settled = false;
        try { settled = store.batchSettled(settledBatch) !== false; } catch { settled = false; }
        return { batchId: args.batchId, lane: args.lane, status: settledBatch.lanes[args.lane], settled };
      },
    }),
  ];
}

export function buildDispatchTools(cx) {
  const { ctx, deps, store, root } = cx;
  const { resolveBatchSession } = deps ?? {};
  return [
    toolSpec({
      name: "lane_dispatch",
      description: '集群派发：为 lane 发一次性句柄 + 置 running + 引擎自派 worker；门禁同 member_set_status(running)（限 owner，exec 需 consume 齐备）。自派按次收窄成员工具面并写 member.dispatch；能力位 fail-closed：provider 不支持 toolFilter/depthLimit 或为 startActivation 形态 ⇒ 拒派（mode=rejected、code=GATE_DISPATCH_CAPABILITY_UNAVAILABLE），打在状态变更之前。仅当 ctx.subagents 不可取、或服务在位但两入口皆不可调用 ⇒ 降级为「仅发句柄」（spawned:false + 成因）。句柄 TTL 30 分钟。',
      parameters: {sourceRunId:{"type":"string","description":"来源 run（缺省取 agent.session.id），缺失即拒"},"batchId":{"type":"string","required":true},"lane":{"type":"string","required":true},"session":{"type":"string","description":"批次归属会话（缺省=当前执行会话）"},"prompt":{"type":"string","description":"Leader 补充的任务要点（可选）：接在引擎「角色/契约/纪律」骨架之后"},"exempt":{"type":"object","additionalProperties":false,"description":"longrun 豁免：type=ai-render|large-download|dep-install|none（档位 8/6/4/4）；multiplier [1,100]；stalled 缺省 true","properties":{"type":{"type":"string","required":true,"enum":["ai-render","large-download","dep-install","none"]},"multiplier":{"type":"number"},"stalled":{"type":"boolean"}}}},
      output: {
        schema: {"type":"object","additionalProperties":false,"properties":{"batchId":{"type":"string","required":true},"lane":{"type":"string","required":true},"status":{"type":"string","required":true},"token":{"type":"string"},"firstLine":{"type":"string"},"ttlMs":{"type":"number"},"spawned":{"type":"boolean","required":true},"workerSessionId":{"type":"string"},"spawnNote":{"type":"string"},"mode":{"type":"string","enum":["degraded","rejected"],"description":"结局面：degraded=派了但无法保证｜rejected=主动拒派（收窄不可核）；成功路径 spawned:true 不产本字段"},"code":{"type":"string","description":"拒码，仅 mode==='rejected' 时给（GATE_DISPATCH_CAPABILITY_UNAVAILABLE）"},"unconfirmed":{"type":"boolean","description":"派发已尝试但无法确认（不可确认 ≠ 失败）"},"reason":{"type":"string","description":"机器可判短码；spawnNote=长文供人读"}}},
        render: (_args, value) => TEXT_OUTPUT('lane ' + value.lane + ' dispatched'
          + (value.mode === 'rejected'
            ? '（拒派：' + String(value.spawnNote ?? '') + '）'
            : value.spawned
              ? '（引擎自派：worker=' + String(value.workerSessionId) + '）'
              : '（仅发句柄：' + String(value.spawnNote ?? '') + '）')
          + '\n' + value.firstLine),
      },
      async execute(args, exec) {
        assertNotSentinelSessionArg(args, 'lane_dispatch');                       // D-03/RQ-5
        const sessionId = sessionOf(args, exec, resolveBatchSession);
        assertMemberActionTierC(store, sessionId, exec, 'member', { batchId: args.batchId }, deps);
        //   D-01/D-04（`exempt.type` 长跑档位 + 派发即写成员状态）：属主门先于派发。
        authorizeBatchWrite({ store, sessionId, batchId: args.batchId, exec, where: 'lane_dispatch(' + args.lane + ')' });
        // ── A1 · 自动建 lane worktree（spec §R-5 A1）────────────────────────────────────────────
        //   前置：`store.readBatch` 之后、`dispatchLaneCore`（其内部 `setMember(running)`）之前。
        //   触发面与单点 git 实现全在 `maybeAutoCreateWorktree` 内（本处只做取 task + 传上下文）；
        //   返回面恒 `{attempted, ok}` 且本函数**恒不抛** ⇒ 失败不改变派发准入（告警级，非拒态）。
        const autoCtx = store.readBatch(sessionId, args.batchId);
        const autoTask = (Array.isArray(autoCtx?.wavePlan) ? autoCtx.wavePlan : [])
          .flatMap((w) => (Array.isArray(w?.tasks) ? w.tasks : []))
          .find((t) => t && t.id === args.lane) ?? null;
        maybeAutoCreateWorktree({
          root, sessionId, batchId: args.batchId, lane: args.lane,
          laneTask: autoTask, batch: autoCtx, store, logger: ctx?.logger ?? null,
        });
        return await dispatchLaneCore({
          ctx, store, root, liveConfig: readLiveConfig(deps), exec, sessionId,
          dispatchIndex: deps?.dispatchIndex,
          // 【本批 roster-selfhold-20261121 · S3 接线⑤】身份表透传到派发核心：
          //   缺这行则 `dispatchLaneCore` 的 `identityIndex` 恒 undefined ⇒ `agent.js:217` 身份优先恒失效（AG-2）。
          identityIndex: deps?.identityIndex,
          batchId: args.batchId, lane: args.lane,
          leaderPrompt: args.prompt ?? '', exempt: args.exempt,
        });
      },
    }),
  ];
}

export function buildMemberStatusTools(cx) {
  const { deps, store } = cx;
  const { resolveBatchSession } = deps ?? {};
  return [
    //   （不得反向修：把 `idle` 做成可设 = 动迁移表语义，属另一批）。
    toolSpec({
      name: "member_set_status",
      description: '成员状态操作（非终态）：pending->running（派发）、running->review（提交评审）、idle->running（恢复重派）；闭集不含 idle（该态只能经恢复/回收单点进入）。限该批 owner。running 可带 exempt。终态结算用 member_settle。',
      parameters: {sourceRunId:{"type":"string","description":"来源 run（缺省取 agent.session.id），缺失即拒"},"batchId":{"type":"string","required":true},"lane":{"type":"string","required":true},"status":{"type":"string","required":true,"enum":SETTABLE_MEMBER_STATES,"description":"目标成员态（闭集不含 idle：该态只能经恢复/回收单点进入，设置必被状态机拒）"},"session":{"type":"string","description":"批次归属会话（缺省=当前执行会话）"},"exempt":{"type":"object","additionalProperties":false,"description":"longrun 豁免（仅 status=running 可带）：type=ai-render|large-download|dep-install|none（档位 8/6/4/4）；multiplier [1,100]；stalled 缺省 true","properties":{"type":{"type":"string","required":true,"enum":["ai-render","large-download","dep-install","none"]},"multiplier":{"type":"number"},"stalled":{"type":"boolean"}}}},
      output: {
        schema: {"type":"object","additionalProperties":false,"properties":{"batchId":{"type":"string","required":true},"lane":{"type":"string","required":true},"status":{"type":"string","required":true},"settled":{"type":"boolean","required":true}}},
        render: (_args, value) => TEXT_OUTPUT('member ' + value.lane + ' status -> ' + value.status),
      },
      async execute(args, exec) {
        assertNotSentinelSessionArg(args, 'member_set_status');                   // D-03/RQ-5
        const sessionId = sessionOf(args, exec, resolveBatchSession);
        assertMemberActionTierC(store, sessionId, exec, 'member', { batchId: args.batchId }, deps);
        //   D-01/D-04 站点 5/6/7（`status` 状态机 / `exempt.type` 长跑档位）：属主门先于任何状态写。
        authorizeBatchWrite({ store, sessionId, batchId: args.batchId, exec, where: 'member_set_status(' + String(args.status) + ')' });
        //   **不再做容量准入**（高并发不得被限流），`running` 迁移一律照常放行；本文件对该符号**零引用**。
        const b = store.setMember(sessionId, args.batchId, args.lane, args.status, null, args.exempt, ownerOfExec(exec));
        return { batchId: args.batchId, lane: args.lane, status: b.lanes[args.lane], settled: store.batchSettled(b) };
      },
    }),
  ];
}