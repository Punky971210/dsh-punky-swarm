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
 * 依赖字段须为**有限正数**，否则 throw TypeError —— 不静默放行（静默放行 = 判据被配置悄悄关掉）。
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
    throw new TypeError('assertionVerdictOf: thresholds 须含有限正数字段（实得 ' + bad.join(', ')
      + '）；阈值来源 = capabilities.injectBudget（禁在调用点内联字面量）。');
  }
}

/**
 * 判定一段交接断言是否可写入交接真源。
 *
 * @param {unknown} assertions 已过滤空串的断言列表（非数组 / 空数组 ⇒ no-op 放行）
 * @param {{perItemBytes:number, perBlockBytes:number}} thresholds 装配能力位读数（`injectBudget` 条目）
 * @returns {{ok:boolean, code:string|null, problems:Array<{index:number,bytes:number,reason:string,code:string}>}}
 *   `problems` 逐条留全（不因多码并存而只报首条）；`code` 按固定优先序取第一条：
 *   TOO_LONG 先于 EMBEDDED_BODY（保证同一构造读数确定）。
 * @throws {TypeError} 阈值非有限正数（不静默放行）
 */
export function assertionVerdictOf(assertions, thresholds) {
  assertThresholdsOf(thresholds);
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
