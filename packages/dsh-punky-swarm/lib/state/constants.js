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

// lib/state/constants.js —— 标识符/路径校验常量单点
// 零依赖纯常量/纯函数模块：不 import 任何本包模块（避免循环依赖）。

// 【D-09 / RQ-3 · 路径组件校验器**单点**】`session` / `batchId` / `lane` 三个会被拼进路径的组件
//   全部走这一个判据（`isSafeId` / `assertSafeId`），下游只消费、禁复制第二份。
//
// 为什么不再用 `/^[a-zA-Z0-9._-]+$/`：该式对下列输入**全部放行** ——
//   `..`（`path.join(root,'sessions','..')` 直接跳出 sessions/）、`.`、Windows 设备名
//   （`NUL`/`CON`/`PRN`/`AUX`/`COM1`/`LPT1`）、尾点（`a.` 在 Win32 归一到 `a` ⇒ 与 `a` 撞名）、
//   超长名（无上限）。实测后果：`lane_claim({session:'../../../../tmp/probe'})` 可在任意位置建目录
//   并落一个锁文件（`lib/lock.js#acquire` 先 `mkdirSync`）。判定 P0（写到仓外）。
//
// 现行判据（逐条对应 D-09 逃逸面，见 plan/defect-leads.md D-09 表）：
//   ① 长度 1..MAX_ID_LEN —— 拒超长；
//   ② 首字符须 `[A-Za-z0-9_-]` —— 拒 `.` 与 `..`（首字符即点）；
//   ③ 末字符须 `[A-Za-z0-9_-]` —— 拒尾点 / 尾空格（`a.`）；
//   ④ 禁出现 `..` 段 —— 拒 `a..b` 型中间穿越；
//   ⑤ 大小写不敏感地拒 Windows 设备名（含带扩展名形态 `nul.txt`）；
//   ⑥ 字符集只留 `[A-Za-z0-9._:-]` —— 顺带拒 `/`、`\`（路径分隔，唯一的**逃逸**载体）、NUL 字符、空格。
//      为什么放行 `:`：它**不是逃逸载体**（`path.join(root,'sessions','C:x')` 仍是 root 内的相对名，
//      Win32 也不把「非首段」的 `C:` 当盘符），且既有用例以 ISO 时间戳拼批次名
//      （`test/gate-hardening-red.test.js` 的 `t27-e1-2099-01-01T00:00:00.000Z`）——
//      收紧到禁 `:` 会打红一条与本面无关的既有用例，属「要求之外的收窄」。
//      ⚠ 残余风险（登记、不在本 lane 修）：NTFS 备用数据流（ADS，`name:stream`）形态本判据不拦。
const MAX_ID_LEN = 128;

export const SAFE_ID = new RegExp(
  '^(?=.{1,' + MAX_ID_LEN + '}$)'
  + '(?!.*\\.\\.)'
  + '(?!(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\\.|$))'
  + '[a-zA-Z0-9_:\\-](?:[a-zA-Z0-9._:\\-]*[a-zA-Z0-9_:\\-])?$',
  'i',
);

export const SESSION_RE = SAFE_ID;

/** 三组件共用的校验谓词（**唯一实现**）。
 *  非字符串一律 false —— 旧写法 `SESSION_RE.test(x)` 会把 `undefined` 当字符串 `"undefined"` 放行。 */
export function isSafeId(value) {
  return typeof value === 'string' && SAFE_ID.test(value);
}

/** 校验并回传（便于内联进路径表达式）；非法即抛，**禁静默回落**（fail-closed）。 */
export function assertSafeId(value, what = 'id') {
  if (!isSafeId(value)) {
    throw new Error('invalid ' + what + ': ' + JSON.stringify(value === undefined ? null : value)
      + '（路径组件须 1..' + MAX_ID_LEN + ' 字符、只含 [A-Za-z0-9._:-]、首末非点、'
      + '禁 `..` 段、禁 Windows 设备名 —— RQ-3 校验器单点兑现）');
  }
  return value;
}

// ── 【D-1 · lane id 的**第二套**语法：为什么必须是两套】 ────────────────────────────────
//   `SAFE_ID`（上）是**路径组件**判据，同时管 `sessionId` / `batchId`；lane 与二者的唯一差别是
//   lane 允许**两段式** `layer/name`（如 `exec/impl-a`，即本仓 `layer/name` 命名法）。把 `/` 加进
//   `SAFE_ID` 会把会话/批次路径组件也变成「可含分隔符」⇒ D-09 逃逸面重开
//   （`path.join(root,'sessions','a/b')` 直接多一层目录）。故 lane 侧**独立**一套语法，且只准比
//   `SAFE_ID` 宽在 `/` 这一个字符上：`\`、`:`、空格、控制字符、`?*<>|` 一律仍在字符集外
//   （它们是「校验过、落盘崩」的另一半来源）。
//   两套的分工是**单向**的：`SAFE_ID` 管 sessionId/batchId（`assertSafeId`），`SAFE_LANE_ID` 只管 lane
//   （`assertLaneId`）；lane 侧**不得**再复制第三份判据（`lib/comms/mailbox.js` 原有的 `LANE_RE` 即
//   此类分叉，已在本批删除）。
const LANE_SEG = '[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?';
// Windows 设备名在**每一段**都要拒（`exec/nul` 与 `nul` 同样不可落盘）；段数 ≤2 ⇒ 一个 lookahead 够。
const LANE_DEVICE = '(?!(?:.*\\/)?(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\\.|\\/|$))';

/**
 * lane id 语法（**唯一** lane 判据）：`seg` 或 `seg/seg`，段字符 `[A-Za-z0-9._-]` 且段首末须字母数字。
 * 逐条对应逃逸面：① 长度 1..128；② 禁 `..` 段；③ 禁绝对路径与首尾 `/`；④ 禁 Windows 设备名；
 * ⑤ 禁 `\`（段字符集外）⇒ 两段式**唯一的**分隔符只有 `/`。
 * `i` 语义：存量 lane id 有 16 条大写（如 `A1` / `E1`），必须收。
 */
export const SAFE_LANE_ID = new RegExp(
  '^(?=.{1,' + MAX_ID_LEN + '}$)'
  + '(?!.*\\.\\.)'
  + '(?!\\/)(?!.*\\/$)'
  + LANE_DEVICE
  + LANE_SEG + '(?:/' + LANE_SEG + ')?$',
  'i',
);

/** plan 侧（`artifacts/<batch>/plan/constraints.md` §4.1）把同一单点称作 `LANE_ID`：别名，勿另建第二份。 */
export const LANE_ID = SAFE_LANE_ID;

/** lane 谓词（`SAFE_ID` 的 lane 侧对应物）；非字符串一律 false。 */
export function isLaneId(value) {
  return typeof value === 'string' && SAFE_LANE_ID.test(value);
}

/** 校验并回传 lane id；非法即抛（fail-closed，禁静默回落）。 */
export function assertLaneId(value, what = 'laneId') {
  if (!isLaneId(value)) {
    throw new Error('invalid ' + what + ': ' + JSON.stringify(value === undefined ? null : value)
      + '（lane 须 1..' + MAX_ID_LEN + ' 字符、至多两段 `layer/name`、段字符 [A-Za-z0-9._-] 且段首末为字母数字、'
      + '禁 `..` 段、禁绝对路径与首尾 `/`、禁 Windows 设备名 —— D-1 单点判据）');
  }
  return value;
}

/**
 * lane → **扁平**名字组件（`/`→`@`）：目录名 / 分支名 / 锁文件名三处共用这一把尺子。
 *
 * 为什么是 `@`：它不在 `SAFE_ID` 的 `[A-Za-z0-9._:-]` 内、也不在 lane 段字符集内 ⇒ 真实 lane 不可能
 * 占用它 ⇒ 映射**单射**、`laneFromSlug` 可逆；且存量 1517 份锁文件名里 `@` 出现 0 次 ⇒ 零迁移。
 * （实测 `~` 不行：`git check-ref-format --branch 'punky/exec~impl-a'` ⇒ INVALID。）
 */
export function laneSlug(lane) {
  return String(lane).split('/').join('@');
}

/** slug → lane 的逆映射（仅对经 `assertLaneId` 校验过的 lane 成立，因 `@` 不在 lane 字符集内）。 */
export function laneFromSlug(slug) {
  return String(slug).split('@').join('/');
}

/**
 * lane 锁文件名 **单点**（`<batchId>.<laneSlug>.lock`）：`tier-gate.js#lockPath` 与
 * `state/store/lifecycle.js` 的恢复清锁曾各自拼同一格式（两份副本、易漂移），现只留这一份。
 * 落点选零依赖叶子而非 `lib/tools/tier-gate.js`：lifecycle 在 `lib/state/**`，反向 import 工具层会
 * 把 provider-dsh / engine 拉进状态层（分层倒置 + 潜在环）。扁平 lane 的文件名**逐字不变**。
 */
export function laneLockFileName(batchId, lane) {
  return assertSafeId(batchId, 'batchId') + '.' + laneSlug(assertLaneId(lane, 'lane')) + '.lock';
}

export function isAbsPath(p) {
  return /^[A-Za-z]:[\\/]|^\\|^\//.test(p);
}

// 方言名 **单点**（`batch.wavePlan[].tasks[]` 是否用 `subtasks` 声明面）。
//   为什么落本模块：判定面在 `state/resume.js#dialectOfLane`，消费面却在 `state/gates/**` 与
//   `engine/**` 两侧，而 gates 按设计**不 import** resume（原料由调用方注入）⇒ 两侧唯一能共用的
//   就是这个零依赖叶子。此前三份本地副本（resume / gates/checkpoints / engine/dispatch-autoworktree）
//   各写一遍字面量，改一处漏两处就是静默判错方言。
export const SUBTASKS_DIALECT = 'subtasks';

export const TERMINAL = ['merged', 'failed', 'skipped', 'conflict'];

export const HUMAN_EVIDENCE_RE = /^human:[^\s:@]+[@:]\d{4}-\d{2}-\d{2}[^\s:]*:[^\s].*/m;

/** 从 note 提取人工裁决证据；无证据返回 null（与既有 `(note.match(...) ?? [null])[0]` 语义一致）。 */
export function humanEvidenceOf(note) {
  return typeof note === 'string' ? (note.match(HUMAN_EVIDENCE_RE) ?? [null])[0] : null;
}

/**
 * 交接断言守卫（写侧 fail-closed）的**生效分界**：批龄比较点，ISO 8601 带毫秒。
 *
 * 语义：`batch.createdAt > 本值` ⇒ 新批，判据命中即**拒**（抛 `GATE_HANDOFF_ASSERTION_*`，零写入）；
 * `batch.createdAt <= 本值`（含缺 `createdAt` 的存量批）⇒ 只落一条 `WARN_HANDOFF_ASSERTION_SUSPECT`
 * 留痕、提交照常成功 —— 存量批回放不被打断。
 *
 * 为什么是**单点常量**而不是散落的日期字面量：两态切换只允许改这里一处（改值须显式裁决，
 * 不是执行期可调项）；实现侧（守卫与交接工具）内零日期字面量。
 *
 * 本值是**判据生效分界**，不是改动日期。
 */
export const HANDOFF_ASSERTION_STRICT_SINCE = '2026-11-26T00:00:00.000Z';
