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

// 事件序不变量：pre→execute→post→result；本 wiring 不调用 ctx.emit 篡改事件流；
//   难度门禁只可能收紧不可能被本 hook 放行绕过。
//   flag-off 折叠 DENY 无状态副作用；禁 setInterval/禁端点（契约束维持）。
// 【L1 拆分 · 批 punky-guard-split-20261114】原 `./index.js` 桶文件已删除（契约 §S-1.2 #10）：
//   墙内取**具体模块**，跨墙只取 core 的冻结叶子（§S-5.2 PEER_LEAVES），不得再出现桶。
//   四个符号的去向逐条：
//     · `createGovernanceKernel`   → 本墙内 `./kernel.js`（6 原语判定内核随墙搬）
//     · `createRefusalReceipt`     → `../governance/receipt-model.js`（core；A/B/C 三通道共用同一 schema，§P-6）
//     · `primitiveToPreDecision`   → `../governance/decisions.js`（core 叶子；`config.js` 也依赖它 ⇒ 留 core）
//     · `resolveGovernanceConfig`  → `../governance/config.js`（core；`preset-loader.js` 依赖它 ⇒ 留 core）
import { createGovernanceKernel } from './kernel.js';
import { createRefusalReceipt } from '../governance/receipt-model.js';
import { primitiveToPreDecision } from '../governance/decisions.js';
import { resolveGovernanceConfig } from '../governance/config.js';
import { decide as decideAllowlist, canonicalDigest } from './allowlist.js';
import { writeRefusal, patchRefusalAsk } from '../governance/receipt-store.js';
import { readSessionState, setDeferred, setPaused } from './state-store.js';
import { installWritePathGuard, writePathPreDecision } from './write-path-guard.js';
import { expandShellFamilyEntries } from './tool-ban.js';
import { corePort, hasCorePort } from '../core-ports.js';
// 【批 punky-fix-ag-20261129 / AG-02 · 规格 §2.3】装配态读数**唯一**登记点：本工厂的每个返回路径都登记
//   「装配实际返回了什么」，面板只读出口（`lib/panel/api.js`）经 `corePort('guard').assemblyReport()` 读它。
//   纪律：登记的是**句柄本体**，不是另推一份状态（禁第二真源）；本模块不读任何配置文件（配置态 ≠ 装配态）。
import { recordGovernanceAssembly, configSourceOf } from './assembly-state.js';

// 【P0 端口化 · X-3】订阅唯一入口 = `corePort('hooks')`（冻结节序 verify=10 / dispatch=20 / governance=30，
//   契约与 `waterfall` 语义见 `lib/index.js#createHooksPort`）。
//   职责边界（禁跨职责）：本订阅者是三订阅者中**唯一可决策**的一个（`pre` 可返回拒绝决策），
//   `post` 只回填 ask outcome。
//   端口缺席 / 绑的不是本 ctx（无装配夹具直调本工厂）⇒ 回落同一条总线直挂（同一 listener，非同构第二实现）。
function registerHook(ctx, phase, name, listener, order) {
  const port = hasCorePort('hooks') ? corePort('hooks') : null;
  if (port?.owns?.(ctx) === true) {
    return phase === 'pre' ? port.preExecute(name, listener, { order }) : port.postExecute(name, listener, { order });
  }
  return ctx.on(phase === 'pre' ? 'tools/pre-execute' : 'tools/post-execute', listener);
}

const PRESET_OF_RULE_PREFIX = [
  ['L1-', 'l1-sensitive'],
  ['L2-', 'l2-resource'],
  ['L3-', 'l3-tool-ban'],
  ['L5-', 'l5-wait-ban'],
];

function presetOfRuleId(id) {
  if (typeof id !== 'string' || id.length === 0) return null;
  for (const [prefix, presetId] of PRESET_OF_RULE_PREFIX) {
    if (id.startsWith(prefix)) return presetId;
  }
  return null;
}

function ruleRefsText(ruleRefs) {
  if (!Array.isArray(ruleRefs) || ruleRefs.length === 0) return '';
  return ruleRefs
    .map((id) => {
      const presetId = presetOfRuleId(id);
      return presetId === null ? String(id) : `${id}（preset ${presetId}）`;
    })
    .join('、');
}

const GENERIC_DENIAL_OUTCOMES = new Set(['denied-rejected', 'denied-cancelled', 'unavailable', 'denied-no-agent']);

function buildDenialCorrectionText(pending) {
  const cached = pending?.decision;
  if (!cached || cached.primitive !== 'REQUIRE_APPROVAL') {
    throw new Error('cached decision unavailable (primitive=' + (cached?.primitive ?? 'none') + ')');
  }
  const sessionId = pending.sessionId ?? 'cli';
  const receiptId = pending.receiptId ?? '(unknown)';
  const refs = ruleRefsText(cached.ruleRefs);
  const reason = typeof cached.reason === 'string' && cached.reason.length > 0
    ? cached.reason
    : '护栏拦截（违规明细缺失）';
  return (
    `Error: [governance:${cached.primitive} 人工闸拒绝（护栏拦截，宿主泛化拒绝文本补正）] ` +
    (refs.length > 0 ? `命中规则：${refs}；` : '') +
    `${reason}；护栏明细见收据 <root>/governance/refusals/${sessionId}/${receiptId}.json，` +
    '全量规则审阅清单见 presets/hook-rules/README.md（Agent 可按违规 message 修正参数后重发合规调用）'
  );
}

function formatDecision(d) {
  let reason = `[governance:${d.primitive}] ${d.reason}`;
  if (d.primitive === 'NARROW' || (d.primitive === 'DENY' && d.narrowedParams !== undefined)) {
    reason += '；参数修正指引：宿主禁止输入改写，请按收窄指引修正参数后重新发起调用';
  }
  if (d.narrowedParams !== undefined) {
    const clamped = d.narrowedParams?.clamped;
    if (Array.isArray(clamped) && clamped.length > 0) {
      const detail = clamped
        .map((c) => `${c.path}: ${JSON.stringify(c.from)} → ${JSON.stringify(c.to)}`)
        .join('、');
      reason += `；钳制明细：${detail}`;
    }
  }
  const refs = ruleRefsText(d.ruleRefs);
  if (refs.length > 0) reason += `；规则引用：${refs}`;
  return reason;
}

export function installGovernanceHook(ctx, { store, root, config, logger, onRefusal, presetTable, presetBanTable, allowlistScope, resolvedCfg } = {}) {
  const log = logger ?? ctx?.logger ?? null;
  // 【契约 C-6 · 一次解析】装配路径（经 `corePort('guard').mount()`）由 core 解析好 `resolvedCfg` 传入 ⇒
  //   墙内**不再解析第二次**（二次解析会把 `governance.hook.*` 非法配置的 warn 变两条 = 日志悄悄变，V-22 禁止类）。
  //   回落分支的服务对象只有「不经端口的直调」：单测夹具、决策矩阵探针、`npm run` 探针脚本 ——
  //   它们既没有 core 的 `presetTable`（自身装载）也没有 `resolvedCfg`，故此处保留解析，语义逐字不变。
  const cfg = resolvedCfg ?? resolveGovernanceConfig(config?.governance?.hook ?? {}, {
    presetTable,
    presetBanTable,
    warn: (m) => log?.warn?.('[governance] ' + m),
  });
  // 【⑥-2 · 2026-11-08 裁决丙「两套人工闸合并为一个 ask」】allowlist 判据归属本 hook。
  //   为什么必须在这里：`tools.guard()` **只能返回拒绝串**，产不出真正的审批态；
  //   而 `REQUIRE_APPROVAL` 的收据 `ask` 块 + 宿主 `serviceAsk` + 事后回填都长在本 hook 上。
  //   ⇒ allowlist 从工具层（tier-gate）搬到这里，与内核规则**共用同一套 ask 机制**。
  //   作用域不变：只对 `allowlistScope`（= `config.escalation.execTools`，缺省 EXEC_TOOLS）里的
  //   工具生效 —— 沿用原实现「只治理执行型工具」的边界，不扩大到治理工具面。
  const allowlistCfg = Array.isArray(config?.tools?.allowlist) ? config.tools.allowlist : null;
  const allowScope = Array.isArray(allowlistScope) && allowlistScope.length > 0 ? allowlistScope : null;
  // 装配来源（对外读数体的 `configSource` 键）：只标「治理配置来自哪一层」，与装配成败无关（规格 §2.3）。
  const configSource = configSourceOf(config);
  const inert = (reason, level = 'warn') => {
    try {
      const line = '[governance] inert(' + level + '): ' + reason;
      if (level === 'info') { if (typeof log?.info === 'function') log.info(line); else log?.warn?.(line + ' [info-unavailable]'); }
      else log?.warn?.(line);
    } catch {  }
    const handle = { installed: false, inert: true, reason, level, refusals: { count: () => 0 }, dispose() {} };
    recordGovernanceAssembly(handle, { configSource });   // 装配态登记（唯一读出口的数据源）
    return handle;
  };
  if (cfg.enabled !== true) return inert('disabled', 'info');
  if (!root || typeof ctx?.on !== 'function') return inert('ctx.on unavailable');
  // 【shell 工具名族归一 · 批 punky-write-channel-20261126】入场前把 shell 后端条目展开成兄弟条目：
  //   `l3-tool-ban.json` 只登记 `tool:"pwsh"`，而 `bash` / `ops_bash` 在同一后端、同一活体工具面上
  //   可见 ⇒ 换工具名即绕过（p1 G-3）。展开在这里做（**不动 `matchToolBan` 的逐条匹配语义**、
  //   **不动规则表**）—— 两处都各有一条既有结构锁（F-4 / P-1b / R-2），改它们会打红与本事无关的用例。
  //   已显式登记的 (工具名, 行为面) 不展开，故 L5（逐工具登记）行为零变化。
  const kernel = createGovernanceKernel({ ...cfg, toolBan: expandShellFamilyEntries(cfg.toolBan) });
  let refusalCount = 0;
  let refusalCb = typeof onRefusal === 'function' ? onRefusal : null;
  const pendingAsks = new Map();

  const sessionIdOf = (exec) => exec?.agent?.session?.id ?? 'cli';

  // 【写通道鉴权 · 批 punky-write-channel-20261126 · lane e1-authz-impl】路径面判定的**唯一能拿到
  //   解析后绝对路径**的挂点：`fs/{write,edit,delete}-intent`（宿主 `dsh-tool-fs:609/:741/:751/:1524`）。
  //   · 为什么不在 `tools/pre-execute` 判路径：R-1 要求判据是 `ctx.fs.resolve` 之后的绝对路径，
  //     调用参数是相对路径时其解析基可能与宿主分叉 ⇒ 参数断言会变成「看起来在拦」的假面。
  //   · 为什么 `prepend`：宿主既有单槽 intent 监听者（`dsh-fs-observation-policy`）**不调 next()**，
  //     不 prepend 就永远轮不到本监听者。放行时照常 `next()`，不打断既有链路。
  //   · 生命周期跟 hook 句柄：`dispose()` 一并摘除。
  // 【写路径护栏独立开关 · 批 punky-writegate-config-20261130】开关判定放在**调用点**（本函数），
  //   不放 `installWritePathGuard` 函数体内（判据源 §D-2 / C-3）：四个直调该函数的测试文件零改动，
  //   且「装配决策」与「装配实现」职责分离（被调函数仍只回答「装没装上」）。
  //   `cfg` 已来自 `resolvedCfg ?? resolveGovernanceConfig(...)` ⇒ 开关值在这里**必然**是解析后的布尔
  //   （非法值在解析层已回落缺省并 warn，见 `resolveWritePathGuardConfig`）。
  const writePathOn = cfg.writePathGuard?.enabled === true;
  const writePathHandle = writePathOn
    ? installWritePathGuard({ ctx, root, log })
    // 关闭态句柄形状（冻结，判据源 §D-4）：零监听、零开销，`dispose()` 空实现。
    //   ⚠ `disabled: true` 是**有意关闭**的显式标记 —— 没有它，装配态会落 `partial`（面板恒报降级）。
    : { installed: false, disabled: true, missing: [], dispose() {} };
  // 【装配完整性上报 · 规格 §2.1 第 2 点】半装配**不得静默**：写路径护栏没装全 ⇒ 路径面判定不可用
  //   （越界写不会被拦），这一点必须在此刻留一行可诊断 warn，且下方 `installed` 如实转 false。
  //   ⚠ 本 warn 加 `writePathOn &&` 前提：**有意关闭**不是「装了一半」——关闭态改为下方一条 info，
  //   否则一条有效诊断信号会变成常态噪音（判据源 §D-3 warn 面改造）。
  if (writePathOn && writePathHandle.installed !== true) {
    log?.warn?.('[governance] write path guard 半装配（fs/{write,edit,delete}-intent 未全挂上 ⇒ 路径面判定不可用）: '
      + 'missing=' + JSON.stringify(writePathHandle.missing ?? [])
      + ' —— 治理 hook 不得自报 installed:true；排查看 lib/guard/write-path-guard.js 的挂载失败 warn');
  }
  // 【关闭要可见 · C-12】关闭态必须留一条 **info**（不是 warn：有意关闭不是故障），且装配态读数
  //   同步报 `writePath.disabled=true` / `phase:'disabled'` —— 静默离线是安全面最坏的形态。
  if (!writePathOn) {
    log?.info?.('[governance] write path guard disabled by config'
      + '（governance.hook.writePathGuard.enabled=false）—— 越界写不拦，其余治理面（L1/L2/L3/L5）照常');
  }

  const ALLOWLIST_RULE_REF = 'tools.allowlist';

  /** allowlist 判定 → 治理原语（`null` = 不适用/已批准；否则 DENY / REQUIRE_APPROVAL）。 */
  function allowlistDecisionOf(exec) {
    if (allowlistCfg === null) return null;                       // 未配置 ⇒ 整段关闭（旧行为）
    if (allowScope !== null && !allowScope.includes(exec?.name)) return null; // 只治理执行型工具
    const full = exec?.arguments && typeof exec.arguments === 'object' && !Array.isArray(exec.arguments)
      ? exec.arguments : {};
    const business = { ...full };
    delete business.approval;                                     // 控制位不参与摘要（否则永远不匹配）
    const digest = canonicalDigest(business);
    const approval = full.approval && typeof full.approval === 'object' ? full.approval : null;
    if (approval !== null && approval.digest !== digest) {
      return {
        primitive: 'DENY', priority: 4, ruleRefs: [ALLOWLIST_RULE_REF],
        reason: 'approval-args-mismatch: ' + exec.name
          + '（批准票据与本轮参数摘要不一致；票据须等于当前参数的 canonicalDigest，含控制位除外的全部参数）',
      };
    }
    const dec = decideAllowlist({
      toolName: exec.name,
      args: business,
      allowlist: allowlistCfg,
      // 票据与参数同源（digest 相符）才算「已批准」
      facts: { approval: approval !== null && approval.digest === digest },
    });
    if (dec.decision === 'allow') return null;
    if (dec.decision === 'ask') {
      return {
        primitive: 'REQUIRE_APPROVAL', priority: 3, ruleRefs: [ALLOWLIST_RULE_REF],
        reason: dec.reason + '（tools.allowlist 声明该调用需人工批准；批准票据 digest 须为 ' + digest
          + '，与票据同参重发即放行）',
      };
    }
    return { primitive: 'DENY', priority: 4, ruleRefs: [ALLOWLIST_RULE_REF], reason: dec.reason };
  }

  const pre = async (exec, next) => {
    const sessionId = sessionIdOf(exec);
    let st;
    try {
      st = readSessionState(root, sessionId);
    } catch (e) {
      log?.warn?.('[governance] session state read failed (state gate bypassed, kernel still applies): ' + String(e?.message ?? e));
      st = { status: 'idle' };
    }
    if (st.status === 'deferred' || st.status === 'paused') {
      const gatePrimitive = st.status === 'deferred' ? 'DEFER' : 'PAUSE';
      const gateReason = st.status === 'deferred'
        ? `会话处于延后挂起（deferId=${st.deferId}, retryAfterMs=${st.retryAfterMs}, until=${st.until}）：retry-after 窗口内重试被拒（惰性过期自动恢复）`
        : `会话处于暂停（pauseToken=${st.pauseToken}, until=${st.until}）：同会话工具调用被拒（过期自动恢复）`;
      const gateDecision = {
        primitive: gatePrimitive,
        priority: gatePrimitive === 'DEFER' ? 5 : 3,
        reason: gateReason,
        ruleRefs: [],
      };
      const gateReceipt = createRefusalReceipt({
        tool: exec.name,
        callId: exec.callId,
        sessionId,
        decision: gateDecision,
        attemptedParams: exec.arguments,
      });
      if (st.status === 'deferred') {
        gateReceipt.deferMeta = { deferId: st.deferId, retryAfterMs: st.retryAfterMs, until: st.until };
      } else {
        gateReceipt.pauseMeta = { pauseToken: st.pauseToken, until: st.until };
      }
      try {
        writeRefusal(root, gateReceipt);
        refusalCount++;
        try {
          refusalCb?.(gateReceipt);
        } catch (e) {
          log?.warn?.('[governance] refusal bridge callback failed (isolated): ' + String(e?.message ?? e));
        }
      } catch (e) {
        log?.warn?.('[governance] refusal receipt write failed (observer, does not block decision): ' + String(e?.message ?? e));
      }
      return { kind: 'deny', reason: formatDecision(gateDecision) };
    }
    const kernelDecision = kernel.decide({ name: exec.name, arguments: exec.arguments });
    // 【⑥-2 裁决丙】内核放行后再评 allowlist；内核已拒则以内核为准（不叠加两条拒因）。
    const allowDecision = kernelDecision.primitive === 'ALLOW' ? allowlistDecisionOf(exec) : null;
    const d = allowDecision ?? kernelDecision;
    if (d.primitive === 'ALLOW') {
      // 【写通道鉴权】仅 `verdict='deny'` 的策略行在此生效（当前 = `run_code`：PTC 独立进程，
      //   进程内无路径可判，R-4 只允许工具面 deny）。路径类判定一律在 `fs/*-intent` 面（见上方装配）。
      //   ⚠ 本行**同受** `writePathOn` 门控（判据源 §D-3 第 3 条）：否则「关真放」只对 fs 通道成立、
      //   对 `run_code` 不成立 —— 那就成了「只在特定通道上生效的假开关」。
      const writePathDenial = writePathOn ? writePathPreDecision(exec, { root, log }) : null;
      if (writePathDenial !== null) return writePathDenial;
      return next();
    }
    let deferMeta;
    let pauseMeta;
    if (d.primitive === 'DEFER') {
      try {
        deferMeta = setDeferred(root, sessionId, {});
      } catch (e) {
        log?.warn?.('[governance] DEFER state write failed (deny stands): ' + String(e?.message ?? e));
      }
    } else if (d.primitive === 'PAUSE') {
      try {
        pauseMeta = setPaused(root, sessionId);
      } catch (e) {
        log?.warn?.('[governance] PAUSE state write failed (deny stands): ' + String(e?.message ?? e));
      }
    }
    const receipt = createRefusalReceipt({
      tool: exec.name,
      callId: exec.callId,
      sessionId,
      decision: d,
      attemptedParams: exec.arguments,
    });
    if (deferMeta !== undefined) receipt.deferMeta = deferMeta;
    if (pauseMeta !== undefined) receipt.pauseMeta = pauseMeta;
    if (d.primitive === 'REQUIRE_APPROVAL') {
      receipt.ask = { channel: 'host-serviceAsk', initiated: receipt.ts, requestId: exec.callId };
    }
    try {
      writeRefusal(root, receipt);
      refusalCount++;
      try {
        refusalCb?.(receipt);
      } catch (e) {
        log?.warn?.('[governance] refusal bridge callback failed (isolated): ' + String(e?.message ?? e));
      }
      if (receipt.ask !== undefined) {
        pendingAsks.set(exec.callId, {
          receiptId: receipt.receiptId,
          sessionId,
          decision: {
            primitive: d.primitive,
            priority: d.priority,
            reason: d.reason,
            ruleRefs: Array.isArray(d.ruleRefs) ? [...d.ruleRefs] : [],
          },
        });
      }
    } catch (e) {
      log?.warn?.('[governance] refusal receipt write failed (observer, does not block decision): ' + String(e?.message ?? e));
    }
    const mapped = primitiveToPreDecision(d.primitive);
    if (mapped === 'pass') return next();
    let reason = formatDecision(d);
    if (d.primitive === 'DEFER' && deferMeta !== undefined) {
      reason += `；会话延后挂起：deferId=${deferMeta.deferId}，retryAfterMs=${deferMeta.retryAfterMs}，until=${deferMeta.until}（窗口内重试将被拒，惰性过期自动恢复）`;
    } else if (d.primitive === 'PAUSE' && pauseMeta !== undefined) {
      reason += `；会话已暂停：pauseToken=${pauseMeta.pauseToken}，until=${pauseMeta.until}（暂停期间同会话工具调用被拒，过期自动恢复）`;
    }
    return { kind: mapped.kind, reason };
  };

  const inferAskOutcome = (result) => {
    if (result?.isError !== true) return 'allowed-once';
    const msg = [
      typeof result?.error?.message === 'string' ? result.error.message : '',
      (() => {
        const c = result?.content;
        if (typeof c === 'string') return c;
        if (Array.isArray(c)) return c.map((x) => (x && typeof x.text === 'string' ? x.text : '')).join(' ');
        return '';
      })(),
    ].join(' ');
    if (/no agent to route it through/.test(msg)) return 'denied-no-agent';
    if (/user rejected/.test(msg)) return 'denied-rejected';
    if (/was cancelled/.test(msg)) return 'denied-cancelled';
    if (/no approval channel is available/.test(msg)) return 'unavailable';
    return 'denied-no-approval';
  };

  const post = async (exec, result, next) => {
    try {
      const sessionId = sessionIdOf(exec);
      const pending = pendingAsks.get(exec.callId);
      if (pending !== undefined && pending.sessionId === sessionId) {
        pendingAsks.delete(exec.callId);
        const outcome = inferAskOutcome(result);
        if (GENERIC_DENIAL_OUTCOMES.has(outcome)) {
          try {
            patchRefusalAsk(root, sessionId, pending.receiptId, outcome);
            const text = buildDenialCorrectionText(pending);
            return { kind: 'accept', content: [{ type: 'text', text }] };
          } catch (e) {
            log?.warn?.('[governance] ask outcome backfill/correction failed (degraded to pass-through): ' + String(e?.message ?? e));
          }
        } else {
          try {
            patchRefusalAsk(root, sessionId, pending.receiptId, outcome);
          } catch (e) {
            log?.warn?.('[governance] ask outcome patch failed (observer, does not block result): ' + String(e?.message ?? e));
          }
        }
      }
    } catch (e) {
      log?.warn?.('[governance] ask outcome observer failed (does not block result): ' + String(e?.message ?? e));
    }
    return next();
  };

  const disposePre = registerHook(ctx, 'pre', 'governance', pre, 30);
  const disposePost = registerHook(ctx, 'post', 'governance', post, 30);
  let disposed = false;
  // 【`installed` 语义收紧 · 规格 §2.1 第 3 点】`installed` 自本批起 = **治理面整体装配完整**
  //   （`pre`/`post` 挂上 **且** 写路径护栏三事件全挂上）。修前它是**无条件 `true`** ⇒ 半装配对上游不可见
  //   （AG-02 的缺陷本体：写路径护栏完全没挂上，hook 仍自报 installed:true 达 17 小时）。
  //   语义变更已登记：影响面 = 8 个直调 `installGovernanceHook` 的测试文件（规格 C-4，已逐个实核其 ctx
  //   均具备 intent 挂载能力，无需改夹具）。`writePath` 子对象把明细一并交出去，避免调用方二次推断。
  // 【写路径护栏独立开关 · 批 punky-writegate-config-20261130】关闭态**禁谎报**（C-8）：
  //   `installed` 仍是 `writePathHandle.installed === true` ⇒ 关闭时为 `false`（写路径面确实没装），
  //   而「有意关闭」由 `writePath.disabled` 单独承载 —— 二者混同会让关闭态被读成半装配（`partial`）。
  const writePathInstalled = writePathHandle.installed === true;
  const writePathDisabled = writePathHandle.disabled === true;
  const handle = {
    installed: writePathInstalled,
    // `enabled` = 开关值（配置面事实），`disabled` = 关闭态标记（装配面事实）；字段只增，旧键名零改动。
    writePath: {
      enabled: writePathOn,
      installed: writePathInstalled,
      disabled: writePathDisabled,
      missing: [...(writePathHandle.missing ?? [])],
    },
    inert: false,
    refusals: { count: () => refusalCount },
    dispose() {
      if (disposed) return;
      disposed = true;
      pendingAsks.clear();
      refusalCb = null;
      try { writePathHandle.dispose(); } catch { /* 幂等：intent 监听摘除失败不阻断卸载 */ }
      if (typeof disposePre === 'function') disposePre();
      if (typeof disposePost === 'function') disposePost();
    },
  };
  return recordGovernanceAssembly(handle, { configSource });   // 装配态登记，交回同一句柄
}
