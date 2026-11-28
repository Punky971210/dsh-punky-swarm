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

// 交接断言守卫（Wave 2a · B-1）——**写侧 fail-closed 判据的唯一判定点**。
//
// 面：`handoff_submit` 的 `assertions` 入参。判据两条，任一命中的条目进 `problems`：
//   ① 单条 UTF-8 字节 > `thresholds.perItemBytes` ⇒ `GATE_HANDOFF_ASSERTION_TOO_LONG`；
//   ② 正文特征任一命中 ⇒ `GATE_HANDOFF_ASSERTION_EMBEDDED_BODY`：
//      含连续三个反引号（代码围栏）/ 换行个数 ≥ `ASSERTION_MAX_NEWLINES` / 字节 > perBlockBytes ÷ `ASSERTION_BLOCK_DIVISOR`。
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
// 纯函数契约：零 IO、零 ctx、不 import 本包任何模块。阈值**全部由调用方从装配能力位传入**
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
 * 两条拒态码的单点定义（词表登记由 Leader 落地，本件只使用不登记）。
 *
 * ⚠ 形态是**刻意的**：外层键各持一个 `code: 'GATE_…'` 字面量，取值处一律写 `.code`。
 * 理由：仓内词表机检（`scripts/check-vocab-counts.mjs`）认的「发射位」只有两种字面量形态 ——
 * `code: 'GATE_…'` 与 `throw new Error('GATE_…: …')`。若把码写成裸字符串常量、发射处再拼接
 * （`code: SOME_CONST`），该码在机检面**不可见** ⇒ 词表纪律对这两个拒码静默失效（假绿）。
 * 所以：字面量必须留在 `code:` 位上，本表是唯一持有处。
 */
export const ASSERTION_VERDICT = Object.freeze({
  TOO_LONG: Object.freeze({ code: 'GATE_HANDOFF_ASSERTION_TOO_LONG' }),
  EMBEDDED_BODY: Object.freeze({ code: 'GATE_HANDOFF_ASSERTION_EMBEDDED_BODY' }),
});

/** 首期（存量批）告警码：`WARN_` 前缀不属词表面，只落 `lane.handoff.gap` 留痕。 */
export const HANDOFF_ASSERTION_WARN_CODE = 'WARN_HANDOFF_ASSERTION_SUSPECT';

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
});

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
 *   TOO_LONG 先于 EMBEDDED_BODY（保证同一构造读数确定）。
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
    if (typeof raw !== 'string' || raw.length === 0) return;
    const bytes = bytesOf(raw);
    if (bytes > perItemLimit) {
      problems.push({ index, bytes, reason: REASON.TOO_LONG, code: ASSERTION_VERDICT.TOO_LONG.code });
    }
    const bodyReasons = [];
    if (raw.includes(CODE_FENCE)) bodyReasons.push(REASON.CODE_FENCE);
    if (newlineCountOf(raw) >= ASSERTION_MAX_NEWLINES) bodyReasons.push(REASON.NEWLINES);
    if (bytes > blockShareLimit) bodyReasons.push(REASON.BLOCK_SHARE);
    for (const reason of bodyReasons) {
      problems.push({ index, bytes, reason, code: ASSERTION_VERDICT.EMBEDDED_BODY.code });
    }
  });
  if (problems.length === 0) return { ok: true, code: null, problems };
  const code = problems.some((p) => p.code === ASSERTION_VERDICT.TOO_LONG.code)
    ? ASSERTION_VERDICT.TOO_LONG.code
    : ASSERTION_VERDICT.EMBEDDED_BODY.code;
  return { ok: false, code, problems };
}
