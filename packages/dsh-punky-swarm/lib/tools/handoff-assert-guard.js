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

import { assertionEntryOf, assertionTextOf } from '../state/assertion-entry.js';

// 交接断言守卫（Wave 2a · B-1）——**写侧 fail-closed 判据的唯一判定点**。
//
// 面：`handoff_submit` 的 `assertions` 入参。判据三条，任一命中的条目进 `problems`：
//   ① 单条 UTF-8 字节 > `thresholds.perItemBytes` ⇒ `GATE_HANDOFF_ASSERTION_TOO_LONG`；
//   ② 正文特征任一命中 ⇒ `GATE_HANDOFF_ASSERTION_EMBEDDED_BODY`：
//      含连续三个反引号（代码围栏）/ 换行个数 ≥ `ASSERTION_MAX_NEWLINES` / 字节 > perBlockBytes ÷ `ASSERTION_BLOCK_DIVISOR`；
//   ③ **可核性**（批 `punky-handoff-hardening-20261204` 新增，`GATE_HANDOFF_ASSERTION_UNVERIFIABLE`）：
//      **对象形态**的 `verify` 必须命中「`文件:行`」或「`命令 ⇒ 期望读数`」之一；`claim` 不得为空。
//      判据只作用于对象形态，**存量字符串形态不适用**（理由见下方 `ASSERTION_VERDICT.UNVERIFIABLE` 处注释）。
//
// 能力位开关（finding `R-2` ①）：`thresholds.enabled === false` ⇒ **显式跳过**（返回
//   `{ ok:true, code:null, problems:[], skipped:'capability-disabled' }`，不是「通过」）。与读侧
//   `handoff_view` 读**同一个** `capabilities.injectBudget.enabled`；默认取向刻意不同（写侧 fail-closed）。
// 阈值非法（finding `R-2` ②）：抛 `GATE_ASSEMBLY_INVALID`（**不再是裸 `TypeError`**），判定位置见
//   `assertThresholdsOf` 上方注释。
//
// 与既有读侧降级路径是**对立面**，不是它的第二份实现：读侧（`comms/inject-budget.js` 的
// `applyInjectionBudget`，经 `buildHandoffTools` 内的 `budgetAssertionsOf` 调用）超限时**切段放行**、
// 产 omissions、永不 throw；本件只产「拒」的结论，既不截断也不写盘。两条路径在同一份输入上结论相反，
// 正是 fail-closed 的可核证据（对照用例见 `test/handoff-assert-guard.test.js`）。
//
// 纯函数契约：零 IO、零 ctx，只 import 一个**零依赖纯模块**（`state/assertion-entry.js` 的形态归一；
// 该模块自身不 import 任何模块）。形态归一只许一处实现，本文件**不得**再写第二套 `claim/verify` 拆解 ——
// 否则「写侧判定」与「读侧渲染/预算」会各自演化出不同口径。阈值**全部由调用方从装配能力位传入**
// （来源单点 = `lib/assembly/schema.js` 的 `injectBudget` 条目），本文件内无任何字节阈值字面量；
// 仅两个**结构**常量（换行阈值 / 块除数的 3）在模块内冻结，它们不是可配置预算值。
//
// 可达构造（本文件导出面的最小复现）：
//   · 长度判据：`assertionVerdictOf(['A'.repeat(perItemBytes + 1)], thresholds)` ⇒ TOO_LONG；
//   · 正文判据：`assertionVerdictOf(['x```y'], thresholds)` ⇒ EMBEDDED_BODY（短，不命中长度 ⇒ 两码不互相兜住）；
//   · 空集反例：`assertionVerdictOf([], thresholds)` ⇒ `{ ok: true, code: null, problems: [] }`（不抢答「assertions 必填」）。
//   · 能力位关闭：`assertionVerdictOf(['x'.repeat(3073)], { enabled: false, perItemBytes: 3072, perBlockBytes: 12288 })`
//     ⇒ `skipped:'capability-disabled'`（超长也放行 —— 是判据被**显式关掉**，不是它「通过」了）；
//   · 阈值非法：同一条超长断言只传 `{ enabled: false }`（块不完整）⇒ `GATE_ASSEMBLY_INVALID`
//     （既不是 `skipped` 也不是裸 `TypeError`）。

/**
 * 三条拒态码的单点定义（词表登记由 Leader 落地，本件只使用不登记）。
 *
 * ⚠ 形态是**刻意的**：外层键各持一个 `code: 'GATE_…'` 字面量，取值处一律写 `.code`。
 * 理由：字面量直陈才可被 grep 与人工审查逐处认出 —— 仓内认的「发射位」只有两种字面量形态：
 * `code: 'GATE_…'` 与 `throw new Error('GATE_…: …')`。若把码写成裸字符串常量、发射处再拼接
 * （`code: SOME_CONST`），该码在扫描面**不可见** ⇒ 码名纪律对这两个拒码静默失效（假绿）。
 * 原承载件 `scripts/check-vocab-counts.mjs` 已于 2026-12-01 退役（批 `punky-slim-retire-20261201` · 用户裁决 P-09），
 * 并**已归档**到 `scripts/_archive/punky-slim-retire-20261201/`；它承担的「发射码 ⊆ 词表」机检**当前无人接盘**
 * （口径见 `test/accept-pack2-vocabulary.test.js:205-214`）⇒ 本形态要求**照旧**，改由人工审查承载。
 * 所以：字面量必须留在 `code:` 位上，本表是唯一持有处。
 */
export const ASSERTION_VERDICT = Object.freeze({
  TOO_LONG: Object.freeze({ code: 'GATE_HANDOFF_ASSERTION_TOO_LONG' }),
  EMBEDDED_BODY: Object.freeze({ code: 'GATE_HANDOFF_ASSERTION_EMBEDDED_BODY' }),
  // 本批 `punky-handoff-hardening-20261204` 的**唯一新码**（plan §约束「新码登记面」；词表零变更有裁定 R-1）。
  //
  // 判据只作用于**对象形态**（`{claim, verify}`）——这不是漏判，是**向后兼容的显式边界**，三处可核依据：
  //   ① plan §方案 A「载荷形态」第 ① 形态原文：存量字符串「允许，但不满足『可核』⇒ 走 A-3 的分流」；
  //   ② 若把字符串也判不可核，则 `test/handoff-assert-guard.test.js` 的 G-1（合规断言 ⇒ ok:true）与
  //      W-5（新批 + 合规断言 ⇒ ok:true）立即转红 —— 而 AC-A-1 明确要求「W-5 须仍绿」；
  //   ③ 本批恒 strict（plan §约束 6），字符串若同判不可核 ⇒ 本批**自身**的每一次 `handoff_submit`
  //      （其 assertions 全是存量字符串形态）都会被自己的新判据拒 ⇒ 实现完即不可用。
  //   ⇒ 结论：可核性是**结构化形态的写入契约**；字符串形态保持既有四判据（形态层）不变。
  //   该取舍已登记进 `exec/handoff-report.md` 的「规格内部相抵项」，交 Leader 裁决。
  UNVERIFIABLE: Object.freeze({ code: 'GATE_HANDOFF_ASSERTION_UNVERIFIABLE' }),
});

/** 首期（存量批）告警码：`WARN_` 前缀不属词表面，只落 `lane.handoff.gap` 留痕。 */
export const HANDOFF_ASSERTION_WARN_CODE = 'WARN_HANDOFF_ASSERTION_SUSPECT';

/**
 * 多码并存时的**固定取码序**（同一构造的 `code` 读数必须确定）。
 * 新码排在既有两码**之后**：既有构造（超长 / 搬正文）的取码结果逐字不变，是「四条形态判据逐字保留」的
 * 机械保证；只有「形态无问题、仅可核性不达标」的构造才会取到 `UNVERIFIABLE`。
 */
const ASSERTION_CODE_PRIORITY = Object.freeze([
  ASSERTION_VERDICT.TOO_LONG.code,
  ASSERTION_VERDICT.EMBEDDED_BODY.code,
  ASSERTION_VERDICT.UNVERIFIABLE.code,
]);

/** 单条断言允许的换行个数上限（≥ 本值即视为「疑似搬正文」）。 */
const ASSERTION_MAX_NEWLINES = 3;

/** 单块预算的除数：单条超过 perBlockBytes ÷ 本值即视为「疑似搬正文」。 */
const ASSERTION_BLOCK_DIVISOR = 3;

/** 代码围栏标记（连续三个反引号）。 */
const CODE_FENCE = '```';

const REASON = Object.freeze({
  TOO_LONG: 'bytes-over-per-item',
  CODE_FENCE: 'code-fence',
  NEWLINES: 'newlines-over-limit',
  BLOCK_SHARE: 'bytes-over-block-share',
  // 可核性族（同一拒码下的两个**可区分** reason：判据不合并，读数才分得清「没写 verify」与「写了但不可核」）
  UNVERIFIABLE: 'unverifiable',
  CLAIM_MISSING: 'claim-missing',
});

/**
 * 「`文件:行`」锚点：`[^\s:]+:\d+` 且**冒号前**须含路径分隔符或文件扩展名。
 * 后半条是刻意收紧：只认 `[^\s:]+:\d+` 会把 `"Step:3"` / `"版本:2"` 这类普通文本判成锚点
 * （AC-A-2 的负向对照要的正是「不可核必须能红」）。
 */
const FILE_LINE_RE = /([^\s:]+):(\d+)/;

/**
 * 「命令」片段：须为独立词（防 `logistics` 命中 `git`、`nodejs` 命中 `node`）。
 * 词表 8 值 = 原 5 值（仓内可重跑）＋ 3 个**外部取证兜底**（`curl` / `gh` / `web_fetch`，批 `assertion-verifiability-forms`）。
 * 【取向】交接物**优先锚定仓内可重跑对象**（`node --test …` / 仓内脚本 / `文件:行`）；外部命令只作兜底——
 *   放行 ≠ 鼓励：外部证据的离线可复现性天然弱于仓内对象（网络/鉴权/限流都会漂）。
 * 【为何只扩表不改否定式】否定式（`foo ⇒ bar` 也放行）会让判据退化成「文本里有个箭头」，见该批 design D1。
 */
const COMMAND_TOKEN_RE = /(?:^|[^A-Za-z0-9_-])(node|npm|Select-String|grep|git|curl|gh|web_fetch)(?=$|[^A-Za-z0-9_-])/;

/** 「期望读数」标记（三种写法都算；`⇒` 仅是其中之一，不是唯一形态）。 */
const READOUT_MARKERS = ['\u21d2', '=>', '->'];

/**
 * `verify` 是否**可核**（plan §方案 A 判定顺序第 2 条，单点实现）。
 *
 * 两形态（命中任一即可核）：
 *   · `文件:行` —— `[^\s:]+:\d+` 且冒号前含路径分隔符或文件扩展名（`lib/lock.js:117`）；
 *   · `命令 ⇒ 读数` —— 含命令片段且含读数标记，标记后非空白
 *     （`node --test test/handoff-gate.test.js ⇒ 54 pass`）。
 *
 * ⚠ **不做**「verify 非空即通过」的省事写法：那会让 `"详见上文"` 判可核，正是 AC-A-2 的负向对照。
 * ⚠ **不核**锚点是否真跑过（那是 audit 的证据强度档职责），本函数只核「有没有可核形态」。
 *
 * @param {string} verify
 * @returns {boolean}
 */
function verifyIsVerifiable(verify) {
  if (typeof verify !== 'string') return false;
  const text = verify.trim();
  if (text.length === 0) return false;
  const fileLine = FILE_LINE_RE.exec(text);
  if (fileLine) {
    const head = fileLine[1];
    if (/[\\/]/.test(head) || /\.[A-Za-z0-9]+$/.test(head)) return true;
  }
  if (COMMAND_TOKEN_RE.test(text)) {
    for (const marker of READOUT_MARKERS) {
      const at = text.indexOf(marker);
      if (at < 0) continue;
      if (text.slice(at + marker.length).trim().length > 0) return true;
    }
  }
  return false;
}

function bytesOf(text) {
  return Buffer.byteLength(text, 'utf8');
}

function newlineCountOf(text) {
  let count = 0;
  for (const ch of text) if (ch === '\n') count += 1;
  return count;
}

/**
 * 阈值合法性（第二道，第一道是装配期 `injectBudgetValueErrors`）：
 * 依赖字段须为**有限正数**，否则抛 `GATE_ASSEMBLY_INVALID` —— 不静默放行（静默放行 = 判据被配置悄悄关掉）。
 *
 * 码名取舍（finding `R-2` ②）：修前此处抛**裸 `TypeError`**，违背工具对外契约「失败必带 `GATE_*` 码」。
 *   取**既有已登记码** `GATE_ASSEMBLY_INVALID`（语义 = 装配面非法；`injectBudget` 正是
 *   `lib/assembly/schema.js` 的装配能力位，其第一道校验 `injectBudgetValueErrors` 同属该面），
 *   而不是新登记一个码：本批 `R-5` 要求 `meta.counts.gateCodes` 与 `entries` 里 `kind:'gate'` 的
 *   条数**相等**（本轮读数 72），新增词表条目会让两侧一起飘成 73 并使该读数失配。
 *   ⇒ 若将来确需专用码（例 `GATE_HANDOFF_ASSERTION_THRESHOLDS_INVALID`），**必须与词表条目、
 *   `meta.counts` 三者同批落地**（单独落地即制造第二次算术漂移）。
 */
function assertThresholdsOf(thresholds) {
  const bad = [];
  for (const field of ['perItemBytes', 'perBlockBytes']) {
    const v = thresholds?.[field];
    if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) {
      bad.push(field + '=' + JSON.stringify(v === undefined ? null : v));
    }
  }
  if (bad.length > 0) {
    throw new Error('GATE_ASSEMBLY_INVALID: assertionVerdictOf 的阈值非法（须含有限正数字段，实得 '
      + bad.join(', ') + '）；阈值来源 = capabilities.injectBudget（禁在调用点内联字面量）。');
  }
}

/**
 * 判定一段交接断言是否可写入交接真源。
 *
 * @param {unknown} assertions 已过滤空串的断言列表（非数组 / 空数组 ⇒ no-op 放行）
 * @param {{enabled?:boolean, perItemBytes:number, perBlockBytes:number}} thresholds 装配能力位读数（`injectBudget` 条目）
 * @returns {{ok:boolean, code:string|null, problems:Array<{index:number,bytes:number,reason:string,code:string}>,
 *   skipped?:string}}
 *   `problems` 逐条留全（不因多码并存而只报首条）；`code` 按固定优先序取第一条：
 *   TOO_LONG → EMBEDDED_BODY → UNVERIFIABLE（保证同一构造读数确定；新码排末位 ⇒ 既有构造取码结果不变）。
 *   元素接受两种形态（字符串 / `{claim, verify}`，归一单点在 `state/assertion-entry.js`）；
 *   可核性判据只作用于**对象形态**（见 `ASSERTION_VERDICT.UNVERIFIABLE` 处注释）。
 *   `skipped:'capability-disabled'` = 能力位显式关闭（`enabled === false`），本判据**不适用**（非「通过」）。
 * @throws {Error} 阈值非有限正数（`GATE_ASSEMBLY_INVALID`，不静默放行）
 */
export function assertionVerdictOf(assertions, thresholds) {
  assertThresholdsOf(thresholds);
  // ── 能力位开关（finding R-2 ①）：读**同一个** `injectBudget.enabled`，关掉 ⇒ 写侧同样不拒 ──────────
  //   修前本函数只读两个字节阈值、不读 `enabled` ⇒ 关掉能力位后读侧（`handoff_view`）已停降级，
  //   写侧却仍按 default 阈值照拒（「关不掉」的半截开关）。
  //   ① 只认**显式** `=== false`：缺省 / 未给 `enabled` 一律当「判据在岗」。理由 = 两侧默认取向**刻意不同**：
  //      读侧 `enabled === true` 才降级（fail-soft，关掉只是少一层截断），写侧关掉等于把拒态判据**摘掉**
  //      ⇒ 写侧必须 fail-closed（默认在岗），开关位同源、默认值不同。
  //   ② 判定放在 `assertThresholdsOf` **之后**（不是之前）：不完整的块（如裸 `{enabled:false}`）不得
  //      因为一句 `enabled:false` 就静默摘掉判据 —— 同时这也是本 finding 对照组 C-2 的读数要求
  //      （裸 `{enabled:false}` ⇒ `GATE_*`，而不是 `skipped`）。
  //   真实链路上 `readCapability()` 会与装配缺省值 deepMerge ⇒ `enabled:false` 时阈值字段恒完整，
  //   故 ② 的先后不改变真实链路的读数，只在直调面把「不完整的关法」显式打成配置错。
  if (thresholds && thresholds.enabled === false) {
    return { ok: true, code: null, problems: [], skipped: 'capability-disabled' };
  }
  const problems = [];
  if (!Array.isArray(assertions) || assertions.length === 0) {
    return { ok: true, code: null, problems };
  }
  const perItemLimit = thresholds.perItemBytes;
  const blockShareLimit = Math.floor(thresholds.perBlockBytes / ASSERTION_BLOCK_DIVISOR);
  assertions.forEach((raw, index) => {
    // 形态归一只经 `state/assertion-entry.js`（禁在本文件拆第二套 claim/verify 口径）。
    // 归一为 null ⇒ 该元素不携带任何断言内容，与改动前「非非空字符串即跳过」净效果一致。
    const entry = assertionEntryOf(raw);
    if (entry === null) return;
    const text = assertionTextOf(raw);
    const bytes = bytesOf(text);
    if (bytes > perItemLimit) {
      problems.push({ index, bytes, reason: REASON.TOO_LONG, code: ASSERTION_VERDICT.TOO_LONG.code });
    }
    const bodyReasons = [];
    if (text.includes(CODE_FENCE)) bodyReasons.push(REASON.CODE_FENCE);
    if (newlineCountOf(text) >= ASSERTION_MAX_NEWLINES) bodyReasons.push(REASON.NEWLINES);
    if (bytes > blockShareLimit) bodyReasons.push(REASON.BLOCK_SHARE);
    for (const reason of bodyReasons) {
      problems.push({ index, bytes, reason, code: ASSERTION_VERDICT.EMBEDDED_BODY.code });
    }
    // ── 第五条：可核性（仅结构化形态；存量字符串形态不适用，理由见 `ASSERTION_VERDICT.UNVERIFIABLE`）──
    if (entry.structured === true) {
      if (entry.claim.trim().length === 0) {
        problems.push({ index, bytes, reason: REASON.CLAIM_MISSING, code: ASSERTION_VERDICT.UNVERIFIABLE.code });
      }
      if (!verifyIsVerifiable(entry.verify)) {
        problems.push({ index, bytes, reason: REASON.UNVERIFIABLE, code: ASSERTION_VERDICT.UNVERIFIABLE.code });
      }
    }
  });
  if (problems.length === 0) return { ok: true, code: null, problems };
  // 多码并存时的固定优先序（同一构造读数确定）：TOO_LONG → EMBEDDED_BODY → UNVERIFIABLE。
  const code = ASSERTION_CODE_PRIORITY.find((c) => problems.some((p) => p.code === c)) ?? null;
  return { ok: false, code, problems };
}
