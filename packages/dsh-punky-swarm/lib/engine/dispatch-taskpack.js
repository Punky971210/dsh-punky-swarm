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

// 派发面 · 任务包组装：`composeWorkerPrompt` 及其角色指引段落。

import fs from 'node:fs';
import { SUITE_DENY_TOOLS } from './suite.js';
import { applyInjectionBudget } from '../comms/inject-budget.js';
import { resumeClauseFor } from '../wave-plan.js';
import { renderRoleText, roleCorpusRoot, resolveRoleRef, listOf } from './dispatch-role.js';
import { labelOf } from './dispatch-bind.js';
import { renderCheckpointsBlock, renderPreflightBlock, CP_SUPERSEDED_LINE } from './dispatch-preflight.js';
import { renderArchContext } from './arch-context.js';
import { dialectOfLane } from '../state/resume.js';
import { SUBTASKS_DIALECT } from '../state/constants.js';
// 【批 `layer-guidance-impl-20261208` · lane `impl` · b2-corpus】层级指引**单点**取件。
//   为什么用 namespace import 而不是具名解构：AC-6b 要求本文件内该单点函数名**只出现一次**
//   （`grep -c` ⇒ 1，禁同件内重复调用/二次实现）；namespace 形态让「import 行」不含该名字，
//   于是那一次调用就是唯一一处，判据可机读。定义点恒在 `lib/engine/guidance.js`（AC-6a）。
import * as layerGuidanceModule from './guidance.js';

/**
 * 任务包入参**单点组装**（批 `punky-taskpack-cohesion-20261113`）。
 *
 * 为什么要有它：`composeWorkerPrompt` 的入参有 14 项来自 lane 黑板（cmd/layer/契约/产物/
 * checkpoints/subtasks/context/preflight/targets/resume/…），原先由**两个生产入口各自手抄一遍**：
 *   · 入口 A = `lib/engine/dispatch-core.js`（引擎自派）
 *   · 入口 B = `lib/tools/query-tools.js` 的 `taskpack_for`（人工取件）
 * 手抄面已经三次翻车（`team` 误绑定、`subtasks` 漏传、`checkpointDialect` 漏传），每次都会让
 * 「同一 lane 两档任务包不一致」。本函数把「lane 黑板 → composeWorkerPrompt 入参」的映射收敛成
 * **唯一一份**，两个入口只负责传**入口特有**的四项（firstLine / leaderPrompt / artifactsRoot /
 * injectBudget）与已解析的 role。
 *
 * 方言仍走单点：`dialectOfLane(batch, lane)`（与 G1/G2 门同源）；`batch` 缺省为 null 时回落
 * `null`（`composeWorkerPrompt` 内既有兼容三元兜底，仅供单测/直调老调用方）。
 *
 * @param {object} input
 * @param {string} input.batchId
 * @param {string} input.lane
 * @param {object|null} [input.laneTask] 该 lane 的 wavePlan task（黑板真源）
 * @param {object|null} [input.batch]    已读批次（方言判决用；禁为方言再读一次批文件）
 * @param {string|null} [input.sessionId] 批归属会话（渲染「批归属会话」行）
 * @param {object|null} [input.roleData] 已解析的 role（入口自行解析，两档解析口径各自负责）
 * @param {string|null} [input.role]     未解析时的 role 引用（直调老调用方）
 * @param {string|undefined} [input.firstLine] 自派档的首行（取件档为 undefined）
 * @param {string} [input.leaderPrompt]
 * @param {string|undefined} [input.artifactsRoot]
 * @param {object|null} [input.injectBudget]
 * @param {object|null} [input.logger]
 * @param {string[]|null} [input.outEdges] 本 lane 的**实际出边**（下游 lane id 清单，由两个生产入口
 *   各自用同一单点 `store.downstreamLanesOf(batch, lane)` 取得后传入；缺省 `null` 仅供单测/直调老调用方）
 * @returns {object} 可直接展开进 `composeWorkerPrompt(...)` 的入参对象
 */
export function taskpackInputOf({
  batchId, lane, laneTask = null, batch = null, sessionId = null,
  roleData = null, role = null,
  firstLine = undefined, leaderPrompt = '', artifactsRoot = undefined,
  injectBudget = null, logger = null,
  // 【批 `layer-guidance-impl-20261208` · b2-corpus】层级指引的**结果回传位**：
  //   · `onLayerGuidance`：内核侧要拿本次的版本/字节数写 `guidance.channel.selected`，但**只有一处**
  //     可以调用单点（AC-6b）⇒ 用回调把结果交出去，而不是让 dispatch-core 自己再算一遍。
  //   ⚠ 它不是第二真源：单点仍是 `lib/engine/guidance.js`；层级段**恒内联**进任务包（兜底永不失败，AC-6d 两入口逐字同源）。
  onLayerGuidance = null,
  // 【批 `gate-info-align-20261208` · lane `engine-fix` · D-1-②】出边清单**入参位**。
  //   为什么放在入参而不是在本函数内自算：出边真源是 `lib/state/gates/helpers.js#downstreamLanesOf`
  //   （经 `state/store.js` 透出），本文件在 engine 层、不持有 store；两个入口都持有同一实例 ⇒
  //   它们各传一次是「同一实现、同一实例」，不是第二份判据。
  //   ⚠ 缺省 `null` **只为单测 / 直调老调用方**零破坏（渲染为「本 lane 无出边」）；两个生产入口
  //   必须显式传值 —— 由 `test/taskpack-single-source.test.js` 的入口结构锁与 V-13 两档同源用例守。
  outEdges = null,
} = {}) {
  const t = laneTask ?? {};
  return {
    batchId, lane,
    cmd: t.cmd,
    layer: t.layer,
    role: roleData ?? role,
    consume: t.consume ?? [],
    produce: t.produce ?? [],
    outputs: t.outputs ?? [],
    outEdges: Array.isArray(outEdges) ? outEdges : [],
    firstLine,
    leaderPrompt,
    artifactsRoot,
    batchSessionId: sessionId,
    singleArtifactWrite: t.singleArtifactWrite === true,
    injectBudget,
    archContext: renderArchContext({ targets: t.targets ?? null }),
    preflight: t.preflight ?? null,
    context: t.context ?? null,
    // 【批 `intent-scope-impl-20261212` · lane `e2-readends` · R-3 ①】声明面两键（`intent` / `scope`）。
    //   为什么必须在这里加：本函数是「lane 黑板 → `composeWorkerPrompt` 入参」的**唯一**映射表，且它是
    //   **固定键映射**（白名单，无 `...t` 展开）⇒ 漏加则正文永远拿不到这两个字段，而 `fields` 有值，
    //   形成「有声明、无读者」的半真状态（正是本 change 要消灭的失败形态）。
    //   取值口径 `?? null`：上游 `buildWavePlan` 归一化后**恒写**两键（未声明 ⇒ `null`），这里再兜一层
    //   `undefined ⇒ null`，只为单测 / 直调老调用方（laneTask 里没这两键）不把 `undefined` 渲染进正文。
    intent: t.intent ?? null,
    scope: t.scope ?? null,
    checkpoints: t.checkpoints ?? null,
    subtasks: t.subtasks ?? null,
    // 层级指引：团队追加源的 team 名 = lane 级 `team` → 批次 `team`（自由标签；目录不存在即无追加）。
    layerTeam: t.team ?? batch?.team ?? null,
    onLayerGuidance,
    //   方言：与门（G1/G2）同一份判决函数；batch 缺省 ⇒ null ⇒ composeWorkerPrompt 内兼容三元兜底。
    checkpointDialect: batch ? dialectOfLane(batch, lane) : null,
    resume: t.resume === true,
    logger,
  };
}

/**
 * 角色三段渲染（**单点导出面**；AC-1c 要求本文件存在该具名函数声明）。
 *
 * 【批 `layer-guidance-impl-20261208` · b2-corpus】**实现体**下沉到 `lib/engine/dispatch-role.js#renderRoleText`，
 *   本函数只作一行委托。理由（不是风格）：层级指引单点 `guidance.js` 的 `collectGuidance` 需要复用**同一份**
 *   角色渲染器（禁第二份实现），而那会与「taskpack → guidance」形成 **ESM 环**——仓内门禁
 *   `A1-P2-01 / AC-8`（全仓 SCC 数 = 0）当场判红。下沉到零内部依赖的 `dispatch-role.js` 后：
 *   `guidance → dispatch-role`、`taskpack → guidance + dispatch-role` ⇒ **无环**，且渲染仍只有一份实现。
 *   本函数的**形态与签名**逐字保留（RO-16 的签名身份断言、RO-17 的行为断言均照旧）。
 * @param {object|null} roleData 已解析的 role 对象
 * @returns {string} 三段文本（不含前后空行）
 */
export function renderRoleGuide(roleData) {
  return renderRoleText(roleData);
}

function appendRoleSections(L, roleData) {
  L.push('');
  L.push(...renderRoleGuide(roleData).split('\n'));
}

function roleCellOf(roleRef, roleData) {
  const bare = (typeof roleRef === 'string' && roleRef.trim())
    ? roleRef.trim()
    : String(roleData?.id ?? roleData?.title ?? '-');
  return roleData?.title ? '`' + bare + '`（' + roleData.title + '）' : '`' + bare + '`';
}

export function memberDispatchBudgetKeyOf(injectBudget) {
  return injectBudget?.enabled === false ? { budgetEnabled: false } : {};
}

/**
 * 「意图与写域」段正文（批 `intent-scope-impl-20261212` · lane `e2-readends` · R-3 ②）。
 *
 * 为什么需要它：成员**真正读到**的是 `composeWorkerPrompt` 生成的正文（`text`），而 `taskpack_for` 的
 *   `fields` 只是「结构化核对用」⇒ 只加 `fields` 等于成员看不到声明（「有声明、无读者」）。
 *   本函数把 lane 黑板上**已落盘**的两字段（上游 `buildWavePlan` 归一化后恒写，未声明为 `null`）
 *   渲染成成员可读的「要做什么 ＋ 可写哪」，正文段与 `fields` 因此同源同值。
 *
 * 渲染口径（逐条对应 spec §R-3）：
 *   · `intent` 非空 ⇒ 一行「意图」，输出落盘值原文（禁改写、禁加前缀 —— 验收要「原文在场」）；
 *   · `scope.writes` 非空 ⇒ 一行「写域」，逐条 `code span`（条目已是归一化形态，如 `a/b/**`）；
 *   · 两者皆空 ⇒ 返回空串 ⇒ 调用方整段不渲染（spec：「仅当两字段至少一个非空时渲染」）。
 *   为什么**不**渲染 `scope.reads`：R-3 的主判据只承诺「`intent` 原文 ＋ `scope.writes` 归一化条目」，
 *   且 reads 在引擎内无消费方（R-7 的 audit 读端同样只读 `scope.writes`）⇒ 不扩面。
 *
 * @param {string|null} intent 落盘意图声明
 * @param {{writes?: string[]}|null} scope 落盘写域对象
 * @returns {string} 段正文（不含标题、不含前后空行；空串 ⇒ 不渲染）
 */
// 【批 `sdflow-review-intent-scope-20261212d` · C-3 / C-19】声明面是**作者自由文本**，渲染进正文前必须
//   **单行化**：`intent` 若含换行后跟 `## 伪造段`，原样拼接会让该行成为与引擎注入的 `## 红线` / `## 纪律`
//   **同层的顶层标题** ⇒ 成员可能被伪段落引导（代码审 CR-10 注入面；m1-base 探针 P3 实测正文标题行 10→11）。
//   同一处补 `intent` 的**长度上限**（C-19 = proposal 的开放问题 Q-B 逾期项）：**存储层保留原文**（不丢信息），
//   **渲染层截断**（防超长意图挤占 `cmd` / `context` 的 total 预算）。`scope.writes` 条目同法折叠换行 ——
//   否则条目的换行会打断 `code span` 的反引号配对。
const INTENT_RENDER_MAX = 300;
const oneLineOf = (s) => s.replace(/\s*[\r\n]+\s*/g, ' ');
function renderIntentScopeText(intent, scope) {
  const raw = typeof intent === 'string' ? intent.trim() : '';
  const intentText = oneLineOf(raw);
  const writes = Array.isArray(scope?.writes)
    ? scope.writes.filter((w) => typeof w === 'string' && w.trim() !== '')
    : [];
  const lines = [];
  if (intentText !== '') {
    const shown = intentText.length > INTENT_RENDER_MAX ? intentText.slice(0, INTENT_RENDER_MAX) + '…' : intentText;
    lines.push('- **意图**：' + shown);
  }
  if (writes.length > 0) lines.push('- **写域**：' + writes.map((w) => '`' + oneLineOf(w.trim()) + '`').join('、'));
  return lines.join('\n');
}

export function composeWorkerPrompt({
  batchId, lane, cmd, layer, role, consume = [], produce = [], outputs = [], firstLine, leaderPrompt = '', artifactsRoot,
  batchSessionId,
  singleArtifactWrite = false,
  roleRoot, roleTeam,
  checkpoints = null,
  // 【批 `punky-checkpoint-enforce-20261112` · lane e1-schema】`subtasks`（checkpoint 强制面）。
  //   ⚠ 两处调用方（`dispatch-core.js` 自派档 / `query-tools.js` 取件档）**各只透传本参数一行**，
  //     方言回落与「subtasks 优先」判据**只在本函数决定一次**（spec §R-4「单侧决定」）——
  //     否则同一 lane 在两档的任务包会不一致（V-13）。
  subtasks = null,
  // 【批 `gate-info-align-20261208` · lane `engine-fix` · D-1-②】`outEdges` = 本 lane 的**实际出边**清单
  //   （下游 lane id 数组）。与原「全部出边（含聚合 audit lane）」散文的根本区别：这里是**实算值**，
  //   取值来自出边单点 `downstreamLanesOf`（与结算门 `checkSettleHandoffGate` 同一实现/同一实例）。
  //   缺省 `[]` 仅供单测 / 直调老调用方（渲染「本 lane 无出边」）；两个生产入口经 `taskpackInputOf`
  //   恒传显式值（`test/taskpack-single-source.test.js` ② 结构锁 + V-13 两档同源用例）。
  outEdges = [],
  // 【批 `punky-ckpt-followup-20261112` · lane e1-impl · s1】lane 级方言（由两个生产入口各自
  //   用**已读到的** batch 调 `dialectOfLane(batch, lane)` 算好传入）。本函数**不再自判方言**：
  //   判据只剩 `lib/state/resume.js` 一份（门与渲染同源，G-04 分叉收口）。
  //   缺省 `null` 仅为**单测/直调老调用方**（`lib/engine/dispatch.js` 对外导出本函数）零破坏；
  //   生产两入口必须显式传值（`test/dispatch-prompt-compose` 与 V-4 的四行锁）。
  checkpointDialect = null,
  context = null,
  // 【批 `intent-scope-impl-20261212` · lane `e2-readends` · R-3】声明面两入参（两个生产入口经
  //   `taskpackInputOf` 透传；缺省 `null` 仅供单测 / 直调老调用方 ⇒ 两字段皆空 ⇒ 该段不渲染，零破坏）。
  intent = null,
  scope = null,
  resume = false,
  injectBudget = null,
  archContext = null,
  preflight = null,
  logger = null,
  // 【批 `layer-guidance-impl-20261208` · b2-corpus】层级指引两入参（两个生产入口经 `taskpackInputOf` 透传）。
  layerTeam = null,
  onLayerGuidance = null,
}) {
  const roleData = resolveRoleRef(role, { root: roleRoot ?? roleCorpusRoot(), team: roleTeam });
  const budgeted = injectBudget?.enabled === true;
  // 【b2-corpus】层级指引：**本文件唯一一次**调用单点（AC-6b）。缺语料 / 层值非法 ⇒ `{ empty: true }`
  //   且**不拒派**（AC-3f：指引是增强面）；告警只走 logger，不打断任务包组装。
  const layerGuidance = layerGuidanceModule.layerGuidanceOf(layer, {
    team: layerTeam,
    root: roleRoot ?? roleCorpusRoot(),
    warn: (message) => {
      try { logger?.warn?.(message); } catch { /* 告警面零副作用 */ }
    },
  });
  if (typeof onLayerGuidance === 'function') {
    try { onLayerGuidance(layerGuidance); } catch { /* 回调面零副作用 */ }
  }
  // 预算（R7）：**只**在 `injectBudget.enabled === true` 时施 perBlock 层；关闭 ⇒ 原样全量（AC-9b）。
  const layerGuidanceBudget = !budgeted || layerGuidance.empty
    ? layerGuidance.text
    : applyInjectionBudget(layerGuidance.text, {
      surface: 'taskpack.layerGuidance',
      thresholds: injectBudget,
      kind: 'perBlock',
    }).text;
  const cmdBudget = budgeted
    ? applyInjectionBudget(String(cmd ?? '（未声明 cmd）'), { surface: 'taskpack.cmd', thresholds: injectBudget, kind: 'perItem' }).text
    : cmd;
  const leaderPromptBudget = budgeted
    ? applyInjectionBudget(leaderPrompt, { surface: 'taskpack.leaderPrompt', thresholds: injectBudget, kind: 'perItem' }).text
    : leaderPrompt;
  const archContextBudget = budgeted && typeof archContext === 'string' && archContext.length > 0
    ? applyInjectionBudget(archContext, { surface: 'taskpack.archContext', thresholds: injectBudget, kind: 'perItem' }).text
    : archContext;
  const L = [];
  L.push(firstLine);
  L.push('');
  L.push('# 任务包（引擎自派 · ' + labelOf(batchId, lane) + '）');
  L.push('- **lane**：`' + lane + '`｜**层**：`' + (layer ?? '-') + '`｜**角色**：' + roleCellOf(role, roleData));
  L.push('- **目标**：' + String(cmdBudget ?? '（未声明 cmd）'));
  if (consume.length) L.push('- **消费件**：' + consume.map((p) => '`' + p + '`').join('、'));
  if (produce.length) L.push('- **产出面**：' + produce.map((p) => '`' + p + '`').join('、'));
  if (outputs.length) L.push('- **产物**：' + outputs.map((p) => '`' + p + '`').join('、'));
  if (artifactsRoot) L.push('- **批次产物根**：`' + artifactsRoot + '`（产物落此处，勿落工作区根）');
  if (typeof batchSessionId === 'string' && batchSessionId.length > 0) {
    L.push('- **批归属会话**：`' + batchSessionId + '`——**调用治理工具（`lane_checkpoint` / `handoff_submit` / `mailbox_*` / '
      + '`member_settle` / `asset_claim` / `log_export` 等）时必须显式传 `session:"' + batchSessionId + '"`**；'
      + '省略时引擎按 worker 绑定自动归属（重启重建窗口内可能解析不到 ⇒ 显式传参是唯一可靠路径）。');
  }
  // 【b2-corpus · R6】层级段**在角色段之前**（AC-3e：先「这一层怎么干」，再「我是谁」）。
  //   恒内联：`system` 通道（persona）只是**额外**承载面，任务包这层兜底不因通道成功而省略。
  if (!layerGuidance.empty && typeof layerGuidanceBudget === 'string' && layerGuidanceBudget.trim() !== '') {
    L.push('');
    L.push(layerGuidanceModule.GUIDANCE_HEADING);
    L.push(layerGuidanceBudget);
  }
  if (roleData) appendRoleSections(L, roleData);
  if (typeof archContextBudget === 'string' && archContextBudget.length > 0) {
    L.push('');
    L.push(archContextBudget);
  }
  // 【R-3 ②】「意图与写域」段：位置**在 `## 项目上下文` 之前**（声明先于背景），且**必须**过 per-item 预算。
  //   为什么必须带预算：不带则本段只受末段 `taskpack.total` 上限约束 ⇒ 超长的 `scope.writes` 会挤占
  //   `taskpack.cmd` / `context` / `preflight` 的 total 配额（后果 = 成员看到的开工指令被截断）。
  //   `surface` 名只作省略标记标签（`…[omitted NB @ taskpack.intentScope]`），无需注册。
  const intentScopeRaw = renderIntentScopeText(intent, scope);
  const intentScopeBudget = budgeted
    ? applyInjectionBudget(intentScopeRaw, { surface: 'taskpack.intentScope', thresholds: injectBudget, kind: 'perItem' }).text
    : intentScopeRaw;
  if (typeof intentScopeBudget === 'string' && intentScopeBudget.length > 0) {
    L.push('');
    L.push('## 意图与写域');
    L.push(intentScopeBudget);
  }
  const contextBudget = budgeted && typeof context === 'string' && context.length > 0
    ? applyInjectionBudget(context, { surface: 'taskpack.context', thresholds: injectBudget, kind: 'perItem' }).text
    : context;
  if (typeof contextBudget === 'string' && contextBudget.length > 0) {
    L.push('');
    L.push('## 项目上下文');
    L.push(contextBudget);
  }
  let preflightBlock;
  try {
    preflightBlock = renderPreflightBlock(preflight, { injectBudget });
  } catch (e) {
    try {
      logger?.warn?.('[dsh-punky-swarm] composeWorkerPrompt: 开工前必做段渲染失败 ⇒ 降级为警示行（不阻断派发）：'
        + String(e?.message ?? e));
    } catch {  }
    preflightBlock = renderPreflightBlock(null, { injectBudget });
  }
  let checkpointsBlock = '';
  try {
    //   方言取源**单侧决定**：入参 `checkpointDialect` 由 `taskpackInputOf` 用 `dialectOfLane(batch, lane)`
    //   算好传入（与 G1/G2 门同一实现）；本文件**不自判方言**。
    //   ⚠ 右侧三元 `(subtasks != null ? 'subtasks' : 'legacy')` 是**兼容兜底**：只在调用方不传
    //   `checkpointDialect`（单测直调 / 老调用方）时命中。两个生产入口经 `taskpackInputOf` 后
    //   **恒传显式值** ⇒ 该分支在活体路径上不可达；删除会破坏直调方零兜底，故保留并在此标注。
    //   渲染源同时决定：有 `subtasks` 就用它，否则回退既有 `checkpoints`（spec §R-3 / §R-4）。
    const dialect = checkpointDialect ?? (subtasks != null ? SUBTASKS_DIALECT : 'legacy');
    checkpointsBlock = renderCheckpointsBlock(subtasks ?? checkpoints, { layer, dialect });
    //   双声明（同 lane 同时声明两者）⇒ 渲染块**首行**注明 checkspoints 已被取代（spec §4.2 第 3 行）。
    //   只有本层同时看得到两份声明面，故取代说明落在这里、而不是渲染函数里。
    if (checkpointsBlock && subtasks != null && checkpoints != null) {
      checkpointsBlock = CP_SUPERSEDED_LINE + '\n' + checkpointsBlock;
    }
  } catch (e) {
    try {
      logger?.warn?.('[dsh-punky-swarm] composeWorkerPrompt: checkpoint 计划段渲染失败 ⇒ 跳过该段（不阻断派发）：'
        + String(e?.message ?? e));
    } catch {  }
    checkpointsBlock = '';
  }
  if (checkpointsBlock) {
    L.push('');
    L.push(...String(checkpointsBlock).split('\n'));
  }
  const resumeClause = resumeClauseFor({ resume });
  if (resumeClause) {
    L.push('');
    L.push(resumeClause);
  }
  L.push('');
  L.push(...String(preflightBlock).split('\n'));
  L.push('');
  L.push('## 纪律');
  const roleAllowFace = listOf(roleData?.tools?.allow)
    .filter((x) => typeof x === 'string' && x.trim() !== '')
    .map((x) => x.trim());
  if (roleAllowFace.length > 0) {
    // 【R-11 · 2026-11-10】原文案把 `tools.allow`（**意图声明**）渲染成**可执行约束**（逐字旧文案见判据源 §P-1）——
    //   那是**假声明**：`tools.allow` 不产生任何技术限制，成员实际可见工具 = preset 组合面产出 − deny 单据。
    //   三个害处：① 假声明；② 诱使成员放弃实机自证（本批 7 条 lane 全部据此不查库）；③ 与下方纪律 3
    //   「断言『没有某工具/技能』前先实机核」自相矛盾。⇒ 改口径为「意图声明（**非**可见面保证）」+ 实机自证指引。
    L.push('本 lane 角色的**工具面意图声明**（role frontmatter `tools.allow`）：'
      + roleAllowFace.map((t) => '`' + t + '`').join(' / ') + '。');
    L.push('⚠ 这**不是**实际可见面的保证 —— 实际可见工具 = **preset 组合面产出 − deny 单据**'
      + '（`SUITE_DENY_TOOLS` ∪ `config.dispatch.denyTools`）。'
      + '**判断某工具在不在，禁凭本行断言：须按名直调看回执，或按协议面读工具目录实机自证。**');
    // 【⑤-1 · 裁决乙 2026-11-09】原文案写「已由引擎在 preset 面技术禁用」，对 `activation` 形态是**假声明**：
    //   该形态不承载 toolFilter（`provider-dsh/agent.js` 的 startActivation 分支只注入 agentPreset），
    //   引擎**不校验 preset 内容是否真的排除了这些工具**，只核「可解析且可核收窄」，不可核即拒派。
    //   ⇒ 按两形态分别如实陈述；真正补端口（让 activation 也承载 toolFilter）已登记为宿主需求，不在本批。
    L.push('（治理类工具 ' + SUITE_DENY_TOOLS.length + ' 件：`start` 形态由引擎注入 toolFilter **技术禁用**；'
      + '`activation` 形态改由 `agentPreset` 承载 —— 引擎只核 preset 可解析且可核收窄，'
      + '**不校验其内容是否真的排除了这些工具**，不可核即拒派（不以弱换强）。'
      + '其余角色边界靠本条约束 —— 引擎不为角色面提供技术沙箱。）');
  }
  let ruleNo = 0;
  const rule = (text) => { ruleNo += 1; L.push(ruleNo + '. ' + text); };
  rule('写盘只用 `edit`/`write`；临时件用 `node -e` 的 `fs`；UTF-8 无 BOM、LF。');
  rule('禁 `git` 写；禁重启宿主；只碰本 lane 文件域。');
  rule('断言「没有某工具/技能」前先实机核：`grep`/`glob` 扫宿主安装面与引擎源码，或按名直调看回执（折叠 ≠ 禁用），勿凭印象断言「没有」。');
  rule('完成/失败均**显式回报**（不给静默降级）；回报只给元数据与结论，不复制正文（不搬产物正文原文）——**实质必留**：改了什么 / 验了什么 / 结论 ＋ 锚点。');
  // 【批 `gate-info-align-20261208` · lane `engine-fix` · D-1-②】交接规则由「散文泛称」改为「打印实算清单」。
  //   修前（本批实证为事故根因）：文案写「向【本 lane 的全部出边】交接（含聚合 audit lane）」，
  //   而引擎的出边集合 = 下游 `deps` 反查 ∪ 下游声明入边 ∪ `next`（`state/gates/helpers.js#downstreamLanesOf`），
  //   写入面又只认建批期种下的条（`state/store/handoff.js:119-122`）⇒ 严格照模板向一个**不是出边**的
  //   audit lane 交必被拒，worker 空转。现在只打印**实算清单**，并显式声明「清单外不是你的出边」。
  const outEdgeList = (Array.isArray(outEdges) ? outEdges : [])
    .filter((x) => typeof x === 'string' && x.trim().length > 0)
    .map((x) => x.trim());
  const outEdgeText = outEdgeList.length
    ? outEdgeList.map((x) => '`' + x + '`').join('、')
    : '**（无）—— 本 lane 无出边**';
  rule('**【交接】完成时按本 lane 的「实际出边」清单交接**：' + outEdgeText + '。');
  L.push('   清单判据 = 下游 `deps` 反查 ∪ 下游声明入边 ∪ `next` 指向（与 `GATE_HANDOFF_MISSING` 结算门**同一实现**）；'
    + '**清单即全部**，清单外的 lane 一条都不交。');
  L.push('   清单每一条各 `handoff_submit` 一次（`from`=本 lane、`to`=该条、`artifacts` 逐个在场、`assertions` 非空）；'
    + '漏交会被 `GATE_HANDOFF_MISSING` 拒（**仅当 `gates.handoff.*` 开启（runtime `gates.handoff.*` 或 env `PSWARM_HANDOFF_GATE`）时拦截**），批会被停轮。');
  L.push('   **未列出的 lane（含 audit）不是你的出边：不要 `handoff_submit`；缺验收面请 `swarm_report` 向 Leader 报缺口。**');
  if (layer === 'plan') {
    rule('**【plan 产物】正文必须含六个【裸标题】**（行首恰为该串，非 `###`、无缩进/前缀）：');
    L.push('   `## 概述` / `## 问题` / `## 方案` / `## 需求` / `## 验收标准` / `## 约束`；');
    L.push('   **内容允许为空，标题一个都不能缺** —— 缺任一即被 `GATE_PLAN_CONTRACT` 拒（内容不校，只校标题）。');
  }
  rule('**【回报编号口径】**本 lane 的**验收项**编号以**判据源中承载 exec 验收项的那一章**为准（**章号与编号形态随判据源自定**：如 `§6` + `L-AC-1..N`，或 `V-1..V-28`）；');
  L.push('   判据源 `## 验收标准` 章内的自检项编号属于**规格自检**，**不是**本 lane 的验收项。');
  L.push('   回报引用验收项时：**照抄该章的编号 + 原文**（禁自行重排、禁把自检项编号当作验收项回填）。');
  const writeTargets = [...new Set([...produce, ...outputs].filter((p) => typeof p === 'string' && p.trim().length > 0))];
  const singleArtifactWriteLane = singleArtifactWrite === true || (layer === 'audit' && writeTargets.length === 1);
  if (singleArtifactWriteLane) {
    rule('**【留痕真源 · 本 lane = 单件写盘 lane】**写盘约束 = **只写声明的这一件产物**；');
    L.push('   ⇒ 子步骤留痕仍走 `lane_checkpoint(subtaskId=<原声明 id>)`（落在事件面，不占写盘面，照常逐项核）；'
      + '**不得**另开快照文件（多写一件即越界），子步骤记录写进**该件产物正文**或**汇报**里。');
  } else {
    rule('**【留痕真源】**每个 subtask 完成即一次 `lane_checkpoint(subtaskId=<原声明 id>)`（禁攒批；'
      + '崩溃后新 worker 据 `lane_checkpoint_status` 跳过已完成步骤）。'
      + '`<lane>/progress/NN-<slug>.md` 为**可选人读补充**，不作判据。');
  }
  if (leaderPromptBudget) {
    L.push('');
    L.push('## 任务要点（Leader 补充）');
    L.push(leaderPromptBudget);
  }
  const composed = L.join('\n');
  if (!budgeted) return composed;
  return applyInjectionBudget(composed, { surface: 'taskpack.total', thresholds: injectBudget, kind: 'total' }).text;
}
