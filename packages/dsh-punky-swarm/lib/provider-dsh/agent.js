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

// 设计纲（用户裁定）：引擎只管问适配器要功能；宿主差异全部关在适配层内。
//   ⇒ 本文件是 `ctx.subagents` 的**唯一**合法消费面（引擎侧不得再 `typeof rt.startActivation === 'function'` 自己判形态）。

import { serviceOf, HOST_PORT_QUERY_FAILED, createToolsPort } from './tools-http.js';
// 深度通道的判据 = 契约表读数（严格等于 `false` 语义由 `readoutOf` 单点持有，禁在本文件写真值判断）。
import { contractOf, readoutOf } from '../assembly/provider-caps.js';
// 【ly-impl】D 通道成功判据的第二腿 = 名册反查（复用 provider 自己的名册面，禁第二套探测）。
import { createRosterPort } from './roster.js';

// 插件注入消息的来源标识（provider 边界的唯一盖章点）。
//   `swarm_report` 的 Leader 唤醒消息以 user 角色投递，但语义是插件注入的成员回报、
//   不是用户指令。DSH 把该值原样落为消息的 `source.kind`（`inject` 与本层 `followup`
//   同走一条 inbox 通道；OpenViking 的 `plugin:openviking-memory` 即经此落盘）⇒ 压缩
//   审计等下游消费者可按 kind 区分来源。Weave 侧须在 profile 的
//   `compaction-weave-gate.engine.extraReferenceSourceKinds` 同步登记本值；
//   变更本值 = 破坏既有配置，须同批更新 profile 与测试。
export const SWARM_WAKE_SOURCE_KIND = 'plugin:punky-swarm';

export const HOST_PORT_UNSUPPORTED = 'host-port-unsupported:';

// 「宿主 spec 形态不符」的唯一识别判据：宿主取 `spec.parent` / `spec.request` 时读到 undefined。
//   实测取值（2026-11-16，`dsh-subagent@0.2.2-rc.3`）：`Cannot read properties of undefined (reading 'id')`
//   —— 宿主 `startActivation` 在 `:3024` 直接访问 `spec.parent.id`。
//   只在这一类错误上做**形态回落**；其他错误必须原样上抛（不吞、不改写）。
const SPEC_SHAPE_MISMATCH = /Cannot read properties of undefined \(reading '(?:id|parent|request)'\)/;

// 宿主对成员名的两类拒因（`NameRegistry.reserve`，`app.asar` 实测）：
//   `INVALID_AGENT_NAME` → "agent name <x> is invalid; use 1-32 lower-case letters, …"
//   `DUPLICATE_AGENT_NAME` → "agent name <x> is already used by another subagent you created; choose another name"
//   ⇒ 命中只做「剥 name 重试一次」：**派发不许因成员名失败**（留痕不静默；成员回落到宿主默认 `agent-<序数>`）。
const NAME_REJECTED = /agent name .*(is invalid|is already used)/;

function formOf(rt) {
  if (!rt || typeof rt !== 'object') return null;
  if (typeof rt.startActivation === 'function') return 'activation';
  if (typeof rt.start === 'function') return 'start';
  return null;
}

function subagentChannelOf(rt) {
  const form = formOf(rt);
  if (form !== null) return { available: true, reason: null };
  return { available: false, reason: rt ? 'no-start-entry' : 'runtime-unavailable' };
}

function agentTeamChannelOf(ctx) {
  const toolFace = serviceOf(ctx, 'tools');
  let dUsable = Boolean(toolFace) && typeof toolFace.execute === 'function';
  if (dUsable) {
    try {
      const p = createToolsPort(ctx).probeTool('spawn_teammate');
      if (p && p.state === 'absent' && p.reason !== 'port-unavailable') dUsable = false;
    } catch {  }
  }
  return dUsable
    ? { available: true, reason: null }
    : { available: false, reason: 'port-absent:agentTeam' };
}

export function agentChannelFactsOf(ctx) {
  const subagent = subagentChannelOf(serviceOf(ctx, 'subagents'));
  const agentTeam = agentTeamChannelOf(ctx);
  return { probed: true, subagent, agentTeam };
}

/**
 * @param {object} ctx      宿主上下文（只读 `ctx.subagents`）
 * @param {object} [opts]
 * @param {object} [opts.capabilities] 宿主能力位快照（缺省尝试 `ctx.subagents.capabilities`；取不到按「未知」处理）
 * @param {(args: object) => string|null} [opts.presetFor]
 *        **activation 形态的收窄解析器**：给定 `{ role, toolFace, persona }` 返回 `agentPreset` 名（或 null）。
 *        这是「toolFace/persona 经 preset 生效」的**唯一来源**；解析不到 ⇒ 端口**拒**（`host-port-unsupported:`），
 *        **禁静默当成已收窄**（那正是本批要消灭的「以弱换强」）。
 * @param {'parent'|'caller'} [opts.delivery] activation 的交付策略（缺省 `'parent'`：结果回父会话）
 */
export function createAgentPort(ctx, opts = {}) {
  const rt = serviceOf(ctx, 'subagents');
  const subagentChannel = subagentChannelOf(rt);
  const form = formOf(rt);
  const agentTeamChannel = agentTeamChannelOf(ctx);
  const available = subagentChannel.available === true || agentTeamChannel.available === true;
  const reason = available === true ? null : subagentChannel.reason;
  const caps = opts.capabilities ?? (rt && typeof rt === 'object' ? rt.capabilities : undefined) ?? null;
  const capsKnown = caps !== null && typeof caps === 'object' && Object.keys(caps).length > 0;
  const presetFor = typeof opts.presetFor === 'function' ? opts.presetFor : () => null;
  const delivery = opts.delivery === 'caller' ? 'caller' : 'parent';

  const witnessOf = (ask) => {
    let raw;
    try { raw = presetFor(ask); } catch { raw = null; }
    if (typeof raw === 'string' && raw.length > 0) {
      return { preset: raw, covers: null, hasWitness: false };
    }
    if (raw !== null && typeof raw === 'object' && typeof raw.preset === 'string' && raw.preset.length > 0) {
      const covers = Array.isArray(raw.covers) ? raw.covers : null;
      return { preset: raw.preset, covers, hasWitness: covers !== null };
    }
    return null;
  };

  const needNarrowOf = (ask) => {
    const tf = ask?.toolFace;
    const denyLen = Array.isArray(tf?.deny) ? tf.deny.length : 0;
    const allowLen = Array.isArray(tf?.allow) ? tf.allow.length : 0;
    const hasPersona = typeof ask?.persona === 'string' && ask.persona.length > 0;
    return denyLen > 0 || allowLen > 0 || hasPersona;
  };

  const narrowVia = !subagentChannel.available ? 'none'
    : form === 'start' ? 'request'
      : (witnessOf(undefined)?.hasWitness ? 'preset' : 'none');
  // 深度通道读数：`'unavailable'` 只由「快照已知且 `depthLimit` 严格等于 `false`」产出（判据在契约表内）；
  //   快照缺失 ⇒ `'unknown'` ⇒ 仍走 `request`（宁可用不到，也不要静默丢能力）。`capsKnown` 语义不变。
  const depthVia = subagentChannel.available
    ? (readoutOf(contractOf('depthLimit'), caps) === 'unavailable' ? 'none' : 'request')
    : 'none';

  // 「本次 ask 的收窄是否可核」的**唯一判据实现**：`canNarrow`（写前拒）与 `spawn`（边界兜底）都调它，
  //   两处调用是同一判定的两个时点（写前给可读拒因；边界再核，防调用方绕过 canNarrow）。
  //   ⚠ **见证 ≠ 白名单**（2026-11-10 工具面开放批，S-3 改法②）：`witness = {preset, covers}` 的 `covers`
  //     只表示「该 preset 实际拿到过这些工具」，用于判定「本次 deny 是否与既有覆盖面相交」（相交 ⇒ 拒派，
  //     因为那样的收窄不可核）；它**不构造** `toolFilter`，也**不限制**成员可见的工具面。
  //     实际可见面 = 组合面产出（`cordis.patch.yml` / preset 的 plugins 行）− deny 单据（`SUITE_DENY_TOOLS`
  //     ∪ `config.dispatch.denyTools` ∪ 角色 `deny_derived` 位为 true 时的反推）。
  //     配置项 `config.dispatch.presetCoverage[<id>].tools` 同样只是该见证的**声明位**，不是工具白名单；
  //     `docs/install.md` 里的填法示例值取自 coordinator 的 roleAllow，**不可**当作成员实际工具面读。
  const narrowingDecisionOf = (ask = {}) => {
    if (!available) return { narrowable: false, preset: null, reason: 'ctx.subagents 无可用启动入口' };
    if (!needNarrowOf(ask)) return { narrowable: true, preset: witnessOf(ask)?.preset ?? null, reason: null };
    if (form === 'start') return { narrowable: true, preset: null, reason: null };
    const w = witnessOf(ask);
    if (!w || !w.hasWitness) {
      return { narrowable: false, preset: w?.preset ?? null, reason: '未解析出收窄见证 {preset, covers}' };
    }
    if (!w.covers || w.covers.length === 0) {
      return { narrowable: false, preset: w.preset, reason: '收窄见证声明为空集（空集与任何集交集恒空 ⇒ 判据退化为恒真）' };
    }
    const deny = Array.isArray(ask?.toolFace?.deny) ? ask.toolFace.deny : [];
    if (deny.some((t) => w.covers.includes(t))) {
      return { narrowable: false, preset: w.preset, reason: '本次要禁的工具落在该 preset 已声明的覆盖面内' };
    }
    return { narrowable: true, preset: w.preset, reason: null };
  };

  // 语义（用户裁决）：`push_execute(spec, options?)` = **按 `ExecSpec` 把一个 lane 任务推给一个成员执行**。
  const pickChannelOf = (spec) => {
    const facts = agentChannelFactsOf(ctx);
    const dUsable = facts.agentTeam.available === true;
    const cUsable = facts.subagent.available === true;
    const bound = typeof spec?.session?.id === 'string' && spec.session.id.length > 0;
    if (bound && dUsable) return 'agentTeam';
    if (cUsable) return 'subagent';
    if (dUsable) return 'agentTeam';
    throw new Error(HOST_PORT_UNSUPPORTED + ' push_execute: 无可用通道（subagent / agentTeam 皆不可用）');
  };

  const emptyExecResultOf = () => ({ timedOut: false, exitCode: null, signal: null, writes: [], evidence: [] });

  const pushViaSubagent = async (spec, options) => {
    const spawned = await port.spawn({
      provider: options?.provider,
      label: options?.label ?? spec?.taskPkg?.id,
      name: options?.name,
      prompt: options?.prompt,
      parent: options?.parent,
      signal: options?.signal,
      role: options?.role ?? spec?.member?.title,
      toolFace: options?.toolFace,
      persona: options?.persona,
      maxDepth: options?.maxDepth,
    });
    return {
      ...emptyExecResultOf(),
      ...spawned,
      via: 'subagent',
      run: spawned?.run ?? null,
      sessionId: spawned?.run?.id ?? null,
    };
  };

  const pushViaAgentTeam = async (spec, options) => {
    const toolFace = serviceOf(ctx, 'tools');
    if (!toolFace || typeof toolFace.execute !== 'function') {
      throw new Error(HOST_PORT_UNSUPPORTED + ' push_execute(D): 工具面不可调，无法发起 spawn_teammate');
    }
    const targetName = typeof spec?.targetId === 'string' && spec.targetId.length > 0 ? spec.targetId : null;
    if (!targetName) {
      throw new Error(HOST_PORT_UNSUPPORTED + ' push_execute(D): spec.targetId 缺失（适配器不得自选成员）');
    }
    const args = {
      name: targetName,
      ...(typeof options?.prompt === 'string' ? { prompt: options.prompt } : {}),
      ...(typeof options?.callsign === 'string' ? { callsign: options.callsign } : {}),
    };
    let r = null;
    try {
      // 【宿主契约 · 批式 execute（0.2.2-rc.1 起）】与 `tools-http.js` 的 `invokeTool` 同源：
      //   单 exec 形态在新宿主取 `calls === undefined` ⇒ `toolCalls.map` 原生 TypeError（派发永不成立）。
      //   `signal` 必填（宿主直接读 `signal.aborted`）：优先取调用方 signal，缺省给永不 abort 的控制信号
      //   （team 推送是「发出去即完成」的短动作，无连接级取消面可接）。
      const signal = options?.signal ?? new AbortController().signal;
      const out = await toolFace.execute({
        calls: [{
          id: 'push-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8),
          name: 'spawn_teammate',
          arguments: args,
        }],
        signal,
      });
      r = out && Array.isArray(out.results) ? (out.results[0]?.result ?? null) : out;
    } catch (e) {
      throw new Error(HOST_PORT_QUERY_FAILED + ' push_execute(D) 调用面失败: ' + String(e?.message ?? e));
    }
    if (r && r.isError === true) {
      return { ...emptyExecResultOf(), exitCode: 1, errorCode: 'PUSH_FAILED', errorFamily: 'dispatch',
        via: 'agentTeam', sessionId: null, run: null };
    }
    let sid = null;
    try {
      // 【本批 roster-selfhold-20261121 · S3 接线】身份表随 `opts` 透传 ⇒ 无宿主名册时仍可反查到 worker 会话 id。
      //   两参调用形态零行为变化：`identityIndex` 缺席 ⇒ `available` 仍只看宿主 `listMembers`（C-5）。
      sid = createRosterPort(ctx, options?.agent ?? null, { identityIndex: opts.identityIndex }).sessionOf(targetName);
    } catch { sid = null; }
    if (!sid) {
      return { ...emptyExecResultOf(), errorCode: 'PUSH_UNCONFIRMED', errorFamily: 'dispatch-unconfirmed',
        via: 'agentTeam', sessionId: null, run: null };
    }
    return { ...emptyExecResultOf(), via: 'agentTeam', sessionId: sid, run: null };
  };

  const port = {
    available,
    reason,
    form,
    capsKnown,
    narrowVia,
    toolFaceVia: narrowVia,
    personaVia: narrowVia,
    depthVia,
    canNarrow(ask = {}) {
      return narrowingDecisionOf(ask).narrowable;
    },
    async spawn({ provider, label, name, prompt, parent, signal, role, toolFace, persona, maxDepth, cwd } = {}) {
      if (!available) throw new Error(HOST_PORT_UNSUPPORTED + ' ctx.subagents 无可用启动入口（既无 startActivation 也无 start）');
      if (typeof provider !== 'string' || provider.length === 0) {
        throw new Error(HOST_PORT_UNSUPPORTED + ' spawn 需要 provider（端口不猜 provider）');
      }
      const effectiveSignal = signal ?? new AbortController().signal;
      const promptBlocks = typeof prompt === 'string' ? [{ type: 'text', text: prompt }] : prompt;

      if (form === 'start') {
        const request = {
          label,
          signal: effectiveSignal,
          parent,
          prompt: promptBlocks,
          ...(toolFace !== undefined ? { toolFilter: toolFace } : {}),
          ...(persona !== undefined ? { persona } : {}),
          ...(maxDepth !== undefined && depthVia === 'request' ? { maxDepth } : {}),
        };
        const run = await rt.start(provider, request);
        return { run, form, narrowVia, depthVia, preset: null };
      }

      // 边界兜底：与 `canNarrow` **同一判据**再核一次（防调用方绕过写前拒）
      const narrow = narrowingDecisionOf({ role, toolFace, persona });
      const preset = narrow.preset;
      if (!narrow.narrowable || typeof preset !== 'string' || preset.length === 0) {
        throw new Error(HOST_PORT_UNSUPPORTED + ' startActivation 形态不承载 toolFilter/persona，'
          + '且未能解析出可核收窄的 agentPreset（宿主会按父会话 composition 组子会话 ⇒ worker 拿到未收窄工具面）'
          + ' ⇒ 拒派（不以弱换强）：role=' + String(role ?? '(未声明)')
          + '；成因=' + String(narrow.reason ?? 'preset 缺失'));
      }
      const request = {
        parent,
        prompt: promptBlocks,
        agentPreset: preset,
        ...(cwd !== undefined ? { cwd } : {}),
        ...(maxDepth !== undefined && depthVia === 'request' ? { maxDepth } : {}),
      };
      // 【宿主契约 · 2026-11-16 实测订正】`dsh-subagent@0.2.2-rc.3` 的 `startActivation(spec)` 是**扁平** spec：
      //   宿主自己读顶层 `spec.parent.id`（rc.3 `lib/index.js:3024`）、`spec.maxDepth`（`:3021`），
      //   只把 `{provider, delivery, childId, name}` 之外的键收进 `request`（`:1597`）。
      //   rc.1 时代本适配层传的是**嵌套** `{ provider, label, request, signal, delivery }` ⇒
      //   `spec.parent` 为 undefined ⇒ 宿主读 `.id` 原生抛 TypeError（线上表现：`GATE_DISPATCH_FAILED: …reading 'id'`）。
      //   ⇒ 以**扁平**为主形态；仅当宿主报「形态不符」的读空错时才回落到嵌套（兼容旧 rc）。
      //   注意：扁平化同时修好了 `maxDepth` 被吞的问题（原嵌在 request 内 ⇒ 宿主读到 undefined ⇒ 深度限制静默失效）。
      // 成员名（宿主顶层 `name`，可选）：无 name 时整键不出现 ⇒ 宿主保持默认 `agent-<序数>`（旧行为，零回归）。
      const withName = (spec) => (typeof name === 'string' && name.length > 0 ? { ...spec, name } : spec);
      const flatSpec = withName({ ...request, provider, label, signal: effectiveSignal, delivery });
      const nestedSpec = withName({ provider, label, request, signal: effectiveSignal, delivery });
      let run;
      try {
        run = await rt.startActivation(flatSpec);
      } catch (e) {
        const msg = String(e?.message ?? e);
        if (SPEC_SHAPE_MISMATCH.test(msg)) {
          ctx?.logger?.warn?.('[dsh-punky-swarm] startActivation: 扁平 spec 被拒（'
            + msg + '）⇒ 回落 rc.1 嵌套形态重试一次');
          run = await rt.startActivation(nestedSpec);
        } else if (typeof name === 'string' && name.length > 0 && NAME_REJECTED.test(msg)) {
          // 成员名被宿主拒（非法 / 同父会话重名）⇒ 剥掉 name 重试一次：**派发不许因命名失败**。
          //   留痕不静默；成员回落到宿主默认 `agent-<序数>`（旧行为），不影响任何门禁。
          ctx?.logger?.warn?.('[dsh-punky-swarm] startActivation: 成员名被宿主拒（' + msg + '）'
            + '⇒ 去掉 name 重试一次（成员名回落到宿主默认 agent-<序数>；name=' + JSON.stringify(name) + '）');
          const { name: _dropped, ...withoutName } = flatSpec;
          run = await rt.startActivation(withoutName);
        } else throw e;
      }
      return { run, form, narrowVia, depthVia, preset };
    },

    async cancel(...args) {
      if (typeof rt?.cancel !== 'function') throw new Error(HOST_PORT_UNSUPPORTED + ' ctx.subagents.cancel 不可用');
      const raw = await rt.cancel(...args);
      const OUTCOMES = ['cancelled', 'skipped', 'rejected'];
      if (raw && typeof raw === 'object' && OUTCOMES.includes(raw.outcome)) {
        return typeof raw.reason === 'string' && raw.reason.length > 0
          ? { outcome: raw.outcome, reason: raw.reason }
          : { outcome: raw.outcome };
      }
      if (raw === true) return { outcome: 'cancelled' };
      if (raw === false) return { outcome: 'skipped', reason: 'host-reported-not-cancelled' };
      return { outcome: 'rejected', reason: 'host-return-unrecognized' };
    },

    notifyLeader({ sessionId, message } = {}) {
      const agents = serviceOf(ctx, 'agents');
      if (!agents || typeof agents.get !== 'function') return { delivered: false, reason: 'agent-runtime-unavailable' };
      if (typeof sessionId !== 'string' || sessionId.length === 0) return { delivered: false, reason: 'session-required' };
      let target = null;
      try { target = agents.get(sessionId) ?? null; } catch { return { delivered: false, reason: 'lookup-failed' }; }
      if (!target || typeof target.followup !== 'function') return { delivered: false, reason: 'leader-not-live' };
      // 统一在 provider 边界盖来源标识：其余字段原样透传（宿主契约 `followup(message)` 取 Message 原对象）。
      // [impl-review-fix F-01] `message.source` 只接受**平凡对象**才展开：对字符串/数组做对象展开会产出
      //   字符索引键（`{...'ab'}` ⇒ `{0:'a',1:'b'}`），等于把宿主传来的畸形 source 静默改写成伪结构。
      const baseSource = (message && typeof message === 'object' && !Array.isArray(message)
        && message.source && typeof message.source === 'object' && !Array.isArray(message.source))
        ? message.source
        : {};
      const stamped = message && typeof message === 'object' && !Array.isArray(message)
        ? { ...message, source: { ...baseSource, kind: SWARM_WAKE_SOURCE_KIND } }
        : message;
      try { target.followup(stamped); } catch (e) {
        return { delivered: false, reason: 'deliver-failed: ' + String(e?.message ?? e) };
      }
      return { delivered: true, reason: null };
    },

    async push_execute(spec = {}, options = {}) {
      const via = pickChannelOf(spec);
      return via === 'agentTeam'
        ? await pushViaAgentTeam(spec, options)
        : await pushViaSubagent(spec, options);
    },
  };
  return port;
}
