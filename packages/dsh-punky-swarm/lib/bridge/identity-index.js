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

// 引擎自持身份表（identityIndex）—— 批 `roster-selfhold-20261121` · lane `e1-impl` · 判据 `plan/spec.md` §S1/S2。
//
// ── 为什么要有它（P1/P3 的结论）──────────────────────────────────────────────────────────
//   宿主 `agentTeams` 已撤销 `listMembers`（运行时 asar 代码面 0 处）⇒ 引擎**没有任何自持**身份记录，
//   于是 `spawn_teammate` 结果反查（`dispatch-register.js#teammateWorkerSessionIdOf`）、
//   `createRosterPort().sessionOf`、N-2 守卫的寻址全都退化成「靠猜或靠正则」。本模块补那张表。
//
// ── 语义边界（C-2 / S5，必读）────────────────────────────────────────────────────────────
//   `identityIndex` 只回答「**这个 worker 是谁**」。
//   **不得**用它判定批归属 —— 批归属的真源仍只有 `dispatchIndex`（`engine/dispatch-bind.js:43` 的既有纪律）；
//   本模块刻意**不含**批归属会话 id 字段，就是为了让「拿身份表当第二套 worker→批 索引」在形状上不可写。
//
// ── 形状（S1）────────────────────────────────────────────────────────────────────────────
//   identityIndex: Map<workerSessionId, { name, title, batchId, lane, handle, superseded? }>
//     · 键 `workerSessionId`：worker 的**宿主会话 id**（权威身份；与 `dispatchIndex` 同键域、同写入时机）。
//     · `name`：上游（宿主）会话 id。常规情形与键同值；保留为独立字段以承受**键域漂移**
//       （`dispatch-register.js#extractWorkerSessionId` 在结构化 id 缺失时会把结果文本里的
//       `subagent <name>` 当 id 回填 ⇒ 键变成名字本身；此时 `name` 仍记真身份）。
//     · `title`：宿主分配的**可读名**（`agent-1` / `agent-2` …）；**允许为 null**（抽不到就留空，不造假名，R-4/C-9）。
//       **仅供内部使用**：它是 ③ 档反查键（`resolveIdentity`）与名册回填的目标值（`applyRosterRows`），
//       **不得**作为成员对外标识展示 —— 对外一律用 `handle`（批 `punky-wave2-fixes-b-20261126` · lane `r1`）。
//     · `batchId` / `lane`：批归属标签（**仅供留痕/回显**，不参与批归属判定）。
//     · `handle`：成员**对外**的稳定标识，值 = `labelOf(batchId, lane)`（`engine/dispatch-bind.js`，
//       `'punky-swarm:<batchId>:<lane>'`）。**单点派生**（`memberHandleOf`），禁在本文件另写拼接（R-5 单源纪律）。
//       `batchId` / `lane` 缺一 ⇒ `null`（不造 `punky-swarm:null:null` 这类假句柄）。
//       它**不替代** `lanes[].roster`：`roster` 是跨批对账的长期身份，`handle` 是本次派发的可读句柄。
//     · `superseded`：**仅死行携带**（值为 `true`）。同 `(batchId,lane)` 有新一代 worker 写入时，
//       旧代被标此位（`recordWorkerIdentity`）—— 老行**保留且 title / handle 不被改写**，但不再参与名册回填。
//
// ── 代际语义（AG-03 修复，本模块最重要的不变量）──────────────────────────────────────────
//   **同一 `(batchId,lane)` 在表内至多一条活行（不带 `superseded` 的行）。**
//   为什么必须由**写侧**保证：返工/重派后名册投影里同一 lane 的两代 worker 长得一模一样
//   （`punky-swarm:<batchId>:<lane>`），代际判别信息（worker 会话 id）恰恰是投影里没有的那一项
//   —— 宿主 `list_agents` 的 `output.schema` 只有 `{name, status, description}` 且
//   `additionalProperties: false`（asar 实测，见批产物 `exec/ag03.md` §取证）。
//   ⇒ 回填侧**不存在**任何可判别活行的字段，任何「按插入序取最后一条」的取法都是猜。
//   ⇒ 唯一性只能在写侧建立；回填侧只需跳过死行（`applyRosterRows`）。
//
// ── 纪律 ────────────────────────────────────────────────────────────────────────────────
//   · 零 I/O、零 ctx、零宿主服务名（R-1）：本文件**只** import 派发标签单点 `labelOf`
//     （`engine/dispatch-bind.js`；纯函数、零 I/O、零 ctx，其传递闭包仅 `state/dispatch-events.js`）。
//     句柄值**禁**在本文件另写一份拼接（R-5）。宿主服务名只许出现在 `lib/provider-dsh/**`。
//   · 行形状**只经** `identityEntryOf` 构造（C-1，对齐 `dispatch-bind.js:86#dispatchIndexEntryOf` 的单点纪律）。
//   · `resolveIdentity` 是**纯函数**：读不到就 `null`（调用方 fail-open / 不登记，**禁猜**，S2-④）。
//   · 重启语义如实声明（C-10）：这是**进程内内存态**，重启即空；`member.dispatch` 事件并不持久化 `title`，
//     故 title 档重启后不可用（id 档由 `createDispatchIndexRebuilder` 覆盖主路径）—— 见 `plan/spec.md` §S6-1。

import { labelOf } from '../engine/dispatch-bind.js';

const asText = (v) => (typeof v === 'string' && v.length > 0 ? v : null);
const asTrimmedText = (v) => {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t.length > 0 ? t : null;
};
const asRow = (v) => (v && typeof v === 'object' ? v : null);

/** 结果文本里「已启动的 subagent/agent」——与 `dispatch-register.js:66` 的会话 id 提取同款口径。 */
const TEXT_TITLE_RE = /(?:started\s+)?(?:subagent|agent)\s+([A-Za-z0-9._-]+)/i;

/**
 * 成员句柄派生**单点**（R-5）：`(batchId, lane)` ⇒ `labelOf(batchId, lane)`。
 *
 * 为什么不是在本文件里拼 `'punky-swarm:' + batchId + ':' + lane`：那是第二份格式定义 ——
 *   格式一改就要改两处，且 `dispatch-register.js#rosterRowsOf` 的逆函数（`labelPartsOf`）只认
 *   `labelOf` 这一份（见 `engine/dispatch-bind.js:31-44` 的「禁第二份格式解析」纪律）。
 * `batchId` / `lane` 缺一 ⇒ `null`：句柄是**可读标识**，缺半边键时造出来的
 *   `punky-swarm:null:null` 只会让读者误以为它是真句柄（本仓「不造假身份」纪律，C-9）。
 * @param {unknown} batchId
 * @param {unknown} lane
 * @returns {string|null}
 */
export function memberHandleOf(batchId, lane) {
  const b = asText(batchId);
  const l = asText(lane);
  if (b === null || l === null) return null;
  return labelOf(b, l);
}

/** 行内句柄：**行自带值优先**（死行保留原值，与 title 同纪律），缺则按同一单点现派生。 */
const rowHandleOf = (row) => asText(row?.handle) ?? memberHandleOf(row?.batchId, row?.lane);

/**
 * 建空表。与 `lib/index.js` 内 `dispatchIndex` 的 `new Map()` 同点风格（S5：两者并列装配、并列透传）。
 * ⚠ 本文件**不得**出现 `dispatchIndex` 的赋值形态：`test/lane-session-bind.test.js` AC-5① 机检
 *   「worker→批 索引的 Map 构造恰 1 处（装配层）」—— 此处只写注释也一样会被该正则命中（实测踩过）。
 * @returns {Map<string, {name:string|null, title:string|null, batchId:string|null, lane:string|null, handle:string|null}>}
 */
export function createIdentityIndex() {
  return new Map();
}

/**
 * 行构造**单点**（C-1）。消费侧只读，禁就地写字段。
 *
 * `superseded` **只在死行上出现**（值恒 `true`）：活行保持五字段形状（`name` / `title` / `batchId` /
 * `lane` / `handle`）不变，避免给主路径行形状加噪声字段（也让既有 `deepEqual` 形状锁
 * （`test/identity-index.test.js` S1）继续有意义）。
 *
 * `handle` **不接受外部传入**（即使 `fields` 里带了也忽略）：它必须由 `(batchId, lane)` 现派生 ——
 * 允许注入等于给「第二个真源」开口子（R-5）。死行/回填写回时 `batchId` / `lane` 不变 ⇒ 派生值不变，
 * 故「死行 handle 仍为原值」是这条派生的自然结果，不需要额外保留逻辑。
 *
 * @param {string} workerSessionId 键（worker 的宿主会话 id）
 * @param {{name?:string, title?:string|null, batchId?:string, lane?:string, superseded?:boolean}} [fields]
 * @returns {{name:string|null, title:string|null, batchId:string|null, lane:string|null, handle:string|null, superseded?:true}}
 */
export function identityEntryOf(workerSessionId, { name, title, batchId, lane, superseded } = {}) {
  const key = asText(workerSessionId);
  const batch = asText(batchId);
  const laneId = asText(lane);
  const row = {
    // `name` 缺省 = 键（常规情形与键同值）；显式传入时保留传入值（键域漂移兜底用）。
    name: asText(name) ?? key,
    // 抽不到就 null —— 不得用 worker 会话 id 或空串充数（R-4 / C-9「不写查不到的记录」）。
    title: asTrimmedText(title),
    batchId: batch,
    lane: laneId,
    // 对外标识，由上面两个字段在同一点派生（R-5）。缺任一 ⇒ null（不造假句柄）。
    handle: memberHandleOf(batch, laneId),
  };
  if (superseded === true) row.superseded = true;
  return row;
}

/**
 * 从工具结果抽可读名（title）。三级回退，抽不到 ⇒ `null`（**不造假名**，R-4）。
 *
 *   ① `value.name`                     —— 宿主结构化结果里的成员名（`agent-1` 这类）
 *   ② `value.member.target`            —— 旧 D 档（`spawn_teammate`）形状
 *   ③ 结果文本 `(started )?(subagent|agent) <name>` —— 文本兜底，与 `extractWorkerSessionId` 同款正则
 *
 * @param {unknown} result 宿主 `ToolExecutionResult`（`{value}` / `{content}` 两形态）
 * @returns {string|null}
 */
export function identityTitleOf(result) {
  const v = asRow((result && typeof result === 'object' && 'value' in result ? result.value : result) ?? null);
  const direct = asTrimmedText(v?.name);
  if (direct) return direct;
  const member = asRow(v?.member);
  const target = asTrimmedText(member?.target);
  if (target) return target;
  const c = result?.content;
  const text = typeof c === 'string' ? c : Array.isArray(c)
    ? c.map((b) => (typeof b === 'string' ? b : b && typeof b.text === 'string' ? b.text : '')).join(' ')
    : '';
  const m = TEXT_TITLE_RE.exec(text);
  return m ? m[1] : null;
}

/**
 * 写点唯一化（AG-03）：新代 worker 写入前，把**同 `(batchId,lane)`** 的旧行标 `superseded`。
 *
 * 语义边界（防误伤，逐条对应用例）：
 *   · 只命中 `row.batchId === batchId && row.lane === lane` —— **跨批同 lane**（批隔离）与
 *     **同批不同 lane** 的行一律不动；`batchId` / `lane` 缺一即**零匹配**（不凭半个键扫表）。
 *   · `keepKey`（本次写入的键）自己永不被标。
 *   · 已 `superseded` 的行跳过 ⇒ **幂等**：重入不再改行、也不再落痕（不刷屏）。
 *   · 旧行**保留**（只标记，不删、不改写 `title` / `handle`）—— 死行的可读名与句柄是真历史，改写会造假。
 *   · 有任何标记动作必调 `warn` 落一行留痕：**禁静默兜底**（本仓吃过「零归因」的亏）。
 *
 * @param {Map|unknown} index 身份表（非 Map ⇒ `[]`，不抛）
 * @param {{batchId?:string, lane?:string, keepKey?:string}} [scope] 作用域（缺 batchId 或 lane ⇒ 零匹配）
 * @param {(message:string)=>void} [warn] 留痕 sink（可选；纯函数的唯一外部作用）
 * @returns {string[]} 本次被标记为 `superseded` 的键
 */
export function markSiblingRowsSuperseded(index, { batchId, lane, keepKey } = {}, warn) {
  if (!(index instanceof Map)) return [];
  const b = asText(batchId);
  const l = asText(lane);
  if (!b || !l) return []; // 半个键不得扫表：宁可少标，也不许误伤它批/它 lane
  const keep = asText(keepKey);
  const marked = [];
  for (const [key, row] of index) {
    const cur = asRow(row);
    if (!cur || key === keep) continue;
    if (cur.superseded === true) continue;
    if (cur.batchId !== b || cur.lane !== l) continue;
    index.set(key, identityEntryOf(key, { ...cur, superseded: true }));
    marked.push(key);
  }
  if (marked.length > 0 && typeof warn === 'function') {
    warn('[dsh-punky-swarm] identity-superseded: (batchId=' + JSON.stringify(b) + ', lane=' + JSON.stringify(l)
      + ') 新代 worker=' + JSON.stringify(keep) + ' 取代旧代 ' + marked.length + ' 行='
      + JSON.stringify(marked) + ' —— 旧行保留（title / handle 不改写）但不再参与名册回填；'
      + '这是状态侧唯一化，不是静默兜底');
  }
  return marked;
}

/**
 * 身份表**唯一写点**（AG-03）：先唯一化同 `(batchId,lane)` 的旧代，再写入本行（行形状仍经 `identityEntryOf`）。
 *
 * 为什么收敛成一个函数：两个历史写点（`engine/dispatch-core.js` 引擎自派、`bridge/dispatch-register.js`
 * 观察者登记）各自 `set` 一次，唯一性散落两处就必然漏一处。写侧单点后，"同 `(batchId,lane)` 至多一条活行"
 * 是表级不变量，回填侧（`applyRosterRows`）只需跳过死行，不需要、也不得猜顺序。
 *
 * 幂等边界：本函数**不做**"已登记则跳过"的守卫（那是调用方既有的语义：`dispatch-core` 用
 * `identityIndex.has()`、`dispatch-register` 用 `dispatchIndex.has()`）；重复调用只会把旧代标一次。
 *
 * @param {Map|unknown} index 身份表
 * @param {string} workerSessionId 键
 * @param {{name?:string, title?:string|null, batchId?:string, lane?:string}} [fields] 行字段（`handle` 由本函数派生，禁传）
 * @param {(message:string)=>void} [warn] 留痕 sink
 * @returns {string[]} 本次被标记 `superseded` 的旧代键（空数组 = 没有旧代）
 */
export function recordWorkerIdentity(index, workerSessionId, fields = {}, warn) {
  const key = asText(workerSessionId);
  if (!(index instanceof Map) || !key) return [];
  const f = asRow(fields) ?? {};
  const marked = markSiblingRowsSuperseded(index, { batchId: f.batchId, lane: f.lane, keepKey: key }, warn);
  index.set(key, identityEntryOf(key, f));
  return marked;
}

/**
 * 把名册行（`{title, batchId, lane}`）的**可读名**回填进身份表 —— title 档的唯一收割点。
 *
 * 为什么需要它：引擎自派走 `dispatch-core.js` 的 `rt.start`，**只拿到会话 id、没有可读名** ——
 *   `agent-N` 是宿主 registry 分配的，只出现在 `list_agents` 的投影里（其描述恰为 `labelOf(batchId,lane)`）。
 *   于是 `title` 在引擎自派路径上恒 `null`，`resolveIdentity` 的 ③ 档永不命中。
 * 收割时机天然闭环：Leader **必须先查 `list_agents`** 才知道该用哪个 `agent-N`
 *   ⇒ 在它发出 `send_message({agent:'agent-N'})` 之前，那次查询已经跑过、映射已经回填完毕。
 *
 * 纪律：
 *   · **只回填已存在的行**（按 `batchId`+`lane` 精确配对）；配不上就跳过 —— 不新建行、不造假身份（C-9）。
 *     ⚠ 配对键**恒为 `(batchId, lane)`**，**不得**换成 `handle`：`handle` 正是由这两字段派生的，
 *     拿派生值当键等于把「值与键」错位（同一对键必然同值，换键换不来判别力，只会多一处真源）。
 *   · **跳过死行**（`superseded === true`）：同 `(batchId,lane)` 的旧代还留在表里，但可读名属于活代。
 *     这是 AG-03 的修复点：修复前这里按插入序取首个匹配，返工后会把可读名填给上一代已死行
 *     （活行恒 `null`、`filled` 虚报、反查解到死会话）。**不得**改成"取插入序最后一条"的猜法：
 *     代际判别信息在名册投影里根本不存在（见本文件头部"代际语义"）。
 *   · 行形状仍经 `identityEntryOf` 构造（C-1），不就地改字段。
 *   · 纯函数、零上下文：`rows` 由调用方解析好再传入（本文件不碰 ctx / 不做 I/O，R-1）。
 *
 * @param {Map|unknown} index 身份表
 * @param {Array<{title?:string, batchId?:string, lane?:string}>|unknown} rows
 * @returns {number} 本次真正回填的行数（幂等：已回填的不重复计数）
 */
export function applyRosterRows(index, rows) {
  if (!(index instanceof Map) || !Array.isArray(rows)) return 0;
  let filled = 0;
  for (const r of rows) {
    const title = asTrimmedText(r?.title);
    const batchId = asText(r?.batchId);
    const lane = asText(r?.lane);
    if (!title || !batchId || !lane) continue;
    for (const [key, row] of index) {
      const cur = asRow(row);
      if (!cur || cur.batchId !== batchId || cur.lane !== lane) continue;
      if (cur.superseded === true) continue; // 死行不参与回填（活行唯一性由写点保证，不靠插入序猜）
      if (cur.title === title) break; // 已回填 ⇒ 幂等跳过
      index.set(key, identityEntryOf(key, { ...cur, title }));
      filled += 1;
      break;
    }
  }
  return filled;
}

/**
 * 命中投影：**对外标识一律用 `handle`**（批 `punky-wave2-fixes-b-20261126` · r1）。
 *   `title` 仍随行返回（它是 ③ 档反查键，属于内部字段；消费方**不得**拿它当成员标识展示）。
 */
const hitOf = (workerSessionId, row, via) => ({
  workerSessionId,
  name: asText(row.name) ?? workerSessionId,
  title: asTrimmedText(row.title),
  batchId: asText(row.batchId),
  lane: asText(row.lane),
  handle: rowHandleOf(row),
  via,
});

/**
 * 双档解析（S2）：**id 优先、name 兜键域漂移、title 回退、miss 不猜**。
 *
 *   ① `index.get(target)` 命中          ⇒ `via:'id'`    （键即 worker 会话 id）
 *   ② 某行 `row.name === target`        ⇒ `via:'name'`  （键被正则回填成名字时仍可命中）
 *   ③ 某行 `row.title === target`       ⇒ `via:'title'` （可读名回退）
 *   ④ 其余                              ⇒ `null`        （调用方 fail-open / 不登记，禁猜）
 *
 * 优先级硬约束：**即使某行的 `title` 字面量恰等于另一行的 id/name，也必须先命中 id/name**（AC-3）。
 * ③ 出现**多行同名**时取插入序**最后一条**（最近写入者），并调 `warn` 落一行留痕（禁静默取任意一条，AC-4）。
 *
 * 留痕口径（r1）：**身份位改用 `handle`**，命中候选以句柄串给出（同一 `agent-N` 的两代 worker 各有自己的
 *   `handle`，这正是 Leader 该用来分辨它们的读数）。**入参回显位保留原文**：这条告警的唯一用途是告诉
 *   Leader「你查的哪个名字歧义了」，删掉入参即失去可操作性；它不是身份展示位，不纳入「对外标识」面。
 *
 * @param {Map|unknown} index 身份表（非 Map ⇒ `null`，不抛）
 * @param {unknown} target 目标名（非「非空字符串」⇒ `null`）
 * @param {(message:string)=>void} [warn] 可选留痕 sink（纯函数的唯一外部作用；缺省不落痕）
 * @returns {{workerSessionId:string, name:string|null, title:string|null, batchId:string|null, lane:string|null, handle:string|null, via:'id'|'name'|'title'}|null}
 */
export function resolveIdentity(index, target, warn) {
  if (!(index instanceof Map)) return null;
  const wanted = asText(target);
  if (!wanted) return null;
  // ① 键命中（id 档）—— 先于 name/title 扫描：id 是权威身份。
  const direct = asRow(index.get(wanted));
  if (direct) return hitOf(wanted, direct, 'id');
  let byName = null;
  const titleHits = [];
  for (const [workerSessionId, row] of index) {
    const r = asRow(row);
    if (!r) continue;
    if (byName === null && r.name === wanted) byName = [workerSessionId, r];
    if (r.title === wanted) titleHits.push([workerSessionId, r]);
  }
  // ② name 档（键域漂移兜底）—— 仍先于 title：名字是身份字段，title 只是可读名。
  if (byName) return hitOf(byName[0], byName[1], 'name');
  if (titleHits.length === 0) return null;
  const byTitle = titleHits[titleHits.length - 1]; // 插入序最后一条（最近写入者）
  if (titleHits.length > 1 && typeof warn === 'function') {
    warn('[dsh-punky-swarm] identity-title-ambiguous: 入参 target=' + JSON.stringify(wanted)
      + ' 命中 ' + titleHits.length + ' 行 ⇒ 取插入序最后一条（handle=' + String(rowHandleOf(byTitle[1]) ?? '未登记')
      + '，workerSessionId=' + JSON.stringify(byTitle[0])
      + '）；候选 handle=' + JSON.stringify(titleHits.map(([, r]) => rowHandleOf(r)))
      + '；禁静默取任意一条');
  }
  return hitOf(byTitle[0], byTitle[1], 'title');
}
