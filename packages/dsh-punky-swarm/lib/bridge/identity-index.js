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
//   identityIndex: Map<workerSessionId, { name, title, batchId, lane }>
//     · 键 `workerSessionId`：worker 的**宿主会话 id**（权威身份；与 `dispatchIndex` 同键域、同写入时机）。
//     · `name`：上游（宿主）会话 id。常规情形与键同值；保留为独立字段以承受**键域漂移**
//       （`dispatch-register.js#extractWorkerSessionId` 在结构化 id 缺失时会把结果文本里的
//       `subagent <name>` 当 id 回填 ⇒ 键变成名字本身；此时 `name` 仍记真身份）。
//     · `title`：宿主分配的**可读名**（`agent-1` / `agent-2` …）；**允许为 null**（抽不到就留空，不造假名，R-4/C-9）。
//     · `batchId` / `lane`：批归属标签（**仅供留痕/回显**，不参与批归属判定）。
//
// ── 纪律 ────────────────────────────────────────────────────────────────────────────────
//   · 零 I/O、零 ctx、零宿主服务名（R-1）：本文件不 import 任何东西，宿主服务名只许出现在 `lib/provider-dsh/**`。
//   · 行形状**只经** `identityEntryOf` 构造（C-1，对齐 `dispatch-bind.js:86#dispatchIndexEntryOf` 的单点纪律）。
//   · `resolveIdentity` 是**纯函数**：读不到就 `null`（调用方 fail-open / 不登记，**禁猜**，S2-④）。
//   · 重启语义如实声明（C-10）：这是**进程内内存态**，重启即空；`member.dispatch` 事件并不持久化 `title`，
//     故 title 档重启后不可用（id 档由 `createDispatchIndexRebuilder` 覆盖主路径）—— 见 `plan/spec.md` §S6-1。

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
 * 建空表。与 `lib/index.js` 内 `dispatchIndex` 的 `new Map()` 同点风格（S5：两者并列装配、并列透传）。
 * ⚠ 本文件**不得**出现 `dispatchIndex` 的赋值形态：`test/lane-session-bind.test.js` AC-5① 机检
 *   「worker→批 索引的 Map 构造恰 1 处（装配层）」—— 此处只写注释也一样会被该正则命中（实测踩过）。
 * @returns {Map<string, {name:string|null, title:string|null, batchId:string|null, lane:string|null}>}
 */
export function createIdentityIndex() {
  return new Map();
}

/**
 * 行构造**单点**（C-1）。消费侧只读，禁就地写字段。
 * @param {string} workerSessionId 键（worker 的宿主会话 id）
 * @param {{name?:string, title?:string|null, batchId?:string, lane?:string}} [fields]
 * @returns {{name:string|null, title:string|null, batchId:string|null, lane:string|null}}
 */
export function identityEntryOf(workerSessionId, { name, title, batchId, lane } = {}) {
  const key = asText(workerSessionId);
  return {
    // `name` 缺省 = 键（常规情形与键同值）；显式传入时保留传入值（键域漂移兜底用）。
    name: asText(name) ?? key,
    // 抽不到就 null —— 不得用 worker 会话 id 或空串充数（R-4 / C-9「不写查不到的记录」）。
    title: asTrimmedText(title),
    batchId: asText(batchId),
    lane: asText(lane),
  };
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
 *   · 行形状仍经 `identityEntryOf` 构造（C-1），不就地改字段。
 *   · 纯函数、零依赖：`rows` 由调用方解析好再传入（本文件不得 import 任何东西，R-1）。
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
      if (cur.title === title) break; // 已回填 ⇒ 幂等跳过
      index.set(key, identityEntryOf(key, { ...cur, title }));
      filled += 1;
      break;
    }
  }
  return filled;
}

const hitOf = (workerSessionId, row, via) => ({  workerSessionId,
  name: asText(row.name) ?? workerSessionId,
  title: asTrimmedText(row.title),
  batchId: asText(row.batchId),
  lane: asText(row.lane),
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
 * @param {Map|unknown} index 身份表（非 Map ⇒ `null`，不抛）
 * @param {unknown} target 目标名（非「非空字符串」⇒ `null`）
 * @param {(message:string)=>void} [warn] 可选留痕 sink（纯函数的唯一外部作用；缺省不落痕）
 * @returns {{workerSessionId:string, name:string|null, title:string|null, batchId:string|null, lane:string|null, via:'id'|'name'|'title'}|null}
 */
export function resolveIdentity(index, target, warn) {
  if (!(index instanceof Map)) return null;
  const wanted = asText(target);
  if (!wanted) return null;
  // ① 键命中（id 档）—— 先于 name/title 扫描：id 是权威身份。
  const direct = asRow(index.get(wanted));
  if (direct) return hitOf(wanted, direct, 'id');
  let byName = null;
  let byTitle = null;
  let titleHits = 0;
  for (const [workerSessionId, row] of index) {
    const r = asRow(row);
    if (!r) continue;
    if (byName === null && r.name === wanted) byName = [workerSessionId, r];
    if (r.title === wanted) { byTitle = [workerSessionId, r]; titleHits += 1; }
  }
  // ② name 档（键域漂移兜底）—— 仍先于 title：名字是身份字段，title 只是可读名。
  if (byName) return hitOf(byName[0], byName[1], 'name');
  if (!byTitle) return null;
  if (titleHits > 1 && typeof warn === 'function') {
    warn('[dsh-punky-swarm] identity-title-ambiguous: target=' + JSON.stringify(wanted)
      + ' 命中 ' + titleHits + ' 行 ⇒ 取插入序最后一条（workerSessionId=' + JSON.stringify(byTitle[0])
      + '）；禁静默取任意一条');
  }
  return hitOf(byTitle[0], byTitle[1], 'title');
}
