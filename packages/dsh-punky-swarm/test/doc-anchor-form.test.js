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

// test/doc-anchor-form.test.js —— 「行号锚」四形态的机检守卫（批 `punky-followup-pool-20261128` · lane `e4-f9`）
//
// ## 为什么要有这道守卫（F-AC-1）
//
// 台账/文档用「`:81`」「`214 行`」这类**行号**当锚点：行号随任何无关改动漂移 ⇒ 锚点指向的行早就
// 不是它说的那行了，但读起来仍然像「已核过」。本仓 2026-11-28 的实物账：上一批 `2ab303b` 刚花整批
// 修「行号锚失效」，自己又在 `reports/tech-debt-ledger-20261021.md` §9.3 的「修法落点」一行埋了
// 3 个新锚（`:81` / `:98` / `:142-143`）⇒ 说明「靠人记得别写行号」这件事**没有守卫兜住**。
// 本文件补的就是这一层：把四形态正则落成可重跑的机检。
//
// ## 判据（窄口径，防误伤）
//
//   · **只扫** `reports/tech-debt-ledger-20261021.md` 的 `### 9.3` 段（取到下一个 `##`/`###` 之前）；
//   · **只判** markdown 反引号 span 的内容（散文里的裸数字不是锚）；
//   · 命中必须**全部落在「历史从句」行**（行内含「台账原记的」——那是引用旧记录的句子，允许 0..n 条锚），
//     任何其他行出现锚 ⇒ 红，并逐条点名 `(行号, 形态, span)`。
//
//   为什么判「命中行 ⊆ 历史从句行」而不是「零命中」：历史从句本身**需要**引用旧行号来叙述
//   「按行号已不可核」；把历史行也判红，等于逼人删掉这条证据。
//
// ## 四形态（互补，缺一式就有真锚漏检）
//
//   `name:NN`（`:81` / `install-selfcheck:60`）、`@NN`（`@185`）、`NN 行`（`214 行`）、
//   `NN-NN`（`member.js:94-96` / `:227-237`）。实测互补性：`:142-143` 只被 NN-NN 抓、`:81` 只被 name:NN 抓。
//   负样本（日期 / 端口 / 坐标 / 计数）必须**一个都不命中**：`2026-11-28`、`SCAN_FLOOR:0`、`13554` …
//
// ## 对照组（防「检测器恒绿」与「写死条数」——本仓已实证两个坑）
//
//   · 往「修法落点」行回注一处 `:999` ⇒ **必红并点名该行该形态**（证明有牙，不是恒绿）
//   · 删掉历史从句行 ⇒ **仍绿**（证明没把条数写死：历史行允许 0..n 条）
//   · 段外锚、段内无反引号的裸数字 ⇒ **均不算命中**（证明窄口径真的窄）
//
// ## 为什么只进 `npm test`、不进 `--check` 退出码
//
//   本守卫是**文档形态**判据。`fragility --check` 的 exit 1 语义是「仓内有未登记 P1 命中」；
//   把「旧文档里有个行号锚」塞进同一码位会让红无法归因（会与 `fragility` 刚理清的 0/1/2 三值混淆）。
//   故本文件只作 `npm test` 的既有守卫，不进扫描器退出码。
//
// ## 跑法（`test/*.test.js` 由 `npm test` 的 `tests` 段自动收集，无独立入口）
//
//   node --import ./test/helpers/isolated-home.preload.mjs --test test/doc-anchor-form.test.js
//
// ## 计价纪律
//
// 不做命中条数断言（条数断言会造出假绿/假红；历史行条数本就会变）。代码面不写整段仓内路径字面量
// （一律按段拼接），本文件自身也在 fragility 扫描面内 ⇒ 不自造 F-path 站点。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PKG = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** 目标台账位置（按段拼接：代码面不出现整段仓内路径字面量 ⇒ 不自造 F-path 站点）。 */
const LEDGER_SEGMENTS = ['reports', 'tech-debt-ledger-20261021.md'];

/** 窄口径的段边界：`### 9.3` 起，到下一个 `##`/`###` 之前。 */
const SECTION_HEADING_RE = /^###\s*9\.3(?![\d.])/;

/** 「历史从句」标记：含它的行是在**引用旧记录**，允许出现行号锚（0..n 条）。 */
const HISTORY_CLAUSE = '台账原记的';

/**
 * 四形态正则（与摸底实跑一致）。四式互补：
 *   · `name:NN` 抓 `:81` / `install-selfcheck:60`
 *   · `@NN`    抓 `@185`（`@185…@305` 抓前一个）
 *   · `NN 行`  抓 `214 行`
 *   · `NN-NN`  抓 `member.js:94-96` / `:142-143`（`name:NN` 的 `(?![\d-])` 会放过它，故必须有本式）
 * 每条都以「数字边界」收尾（`(?![\d-])`），否则 `2026-11-28` / `SCAN_FLOOR:0` 之类会被误伤。
 */
const FORMS = [
  { id: 'name:NN', re: /[A-Za-z0-9_.\/-]*:\d{2,4}(?![\d-])/ },
  { id: '@NN', re: /(?:^|[^\w])@\d{2,4}(?![\d-])/ },
  { id: 'NN 行', re: /\d{2,4}\s*行/ },
  { id: 'NN-NN', re: /(?<![\d-])\d{2,4}\s*[-\u2013\u2014]\s*\d{2,4}(?![\d-])/ },
];

/** 台账绝对路径（仓根可注入：对照组与窄口径用例都走同一份实现）。 */
function ledgerAbsOf(root) {
  return path.join(root, ...LEDGER_SEGMENTS);
}

/** 读台账全文（找不到 ⇒ 判据失去对象，直接抛可诊断错误）。 */
function readLedger(root = PKG) {
  const file = ledgerAbsOf(root);
  assert.equal(fs.existsSync(file), true, '台账不存在，F-AC-1 判据没有对象：' + file);
  return fs.readFileSync(file, 'utf8');
}

/** markdown 全文 ⇒ 行数组；§9.3 段 ⇒ `{start, end}`（`end` 为**半开**，即下一个标题的行下标）。 */
function sectionRangeOf(lines) {
  const start = lines.findIndex((text) => SECTION_HEADING_RE.test(text));
  if (start < 0) return null;
  let end = start + 1;
  while (end < lines.length && !/^#{2,3}\s/.test(lines[end])) end += 1;
  return { start, end };
}

/** 一行 ⇒ 反引号 span 的内容数组（窄口径：只有 span 内的文字才算锚点候选）。 */
function codeSpansOf(line) {
  const out = [];
  for (const m of String(line).matchAll(/`([^`\n]+)`/g)) out.push(m[1]);
  return out;
}

/** 一个 span ⇒ 四形态的**原始命中区间**（每条 = 一次正则命中，不是「每形态一次」）。 */
function rawHitsOfSpan(span) {
  const hits = [];
  for (const form of FORMS) {
    // 四形态本体**不动**（判据源原文）：只在判据层用等价 source 起全局扫描，取每次命中的区间。
    const re = new RegExp(form.re.source, 'g');
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(span))) {
      if (m[0].length === 0) { re.lastIndex += 1; continue; }
      hits.push({ form: form.id, start: m.index, end: m.index + m[0].length });
    }
  }
  return hits;
}

// ── 时间字面量白名单（判据层 · AG-6）：四形态正则**不动**，只把「完整落在时间字面量内部」的命中豁免 ──
//
// 为什么按**命中区间**而不是按整个 span：span `SINCE=2026-11-26T00:00:00.000Z 见 :81` 若按
// 「含时间 ⇒ 整 span 豁免」，`:81` 会被一起放过（假绿）。按区间覆盖 ⇒ 只有落在字面量内部的
// 命中被豁免，`:81` 仍出 `name:NN`。`2026-11-26T00:00:00.000Z:999`（时间后紧贴真锚）同理。
const TIME_LITERAL_RE = /\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2})?(?:\.\d{1,3})?(?:Z|[+-]\d{2}:?\d{2})?)?/g;
const TIME_ONLY_SPAN_RE = /^T?\d{1,2}:\d{2}(?::\d{2})?(?:\.\d{1,3})?$/;   // 整 span 就是裸时间

/** 命中 [start,end) 是否被某个时间字面量**逐字符完整覆盖**（白名单单位是命中区间，不是整个 span）。 */
function coveredByTimeLiteral(text, start, end) {
  const mask = new Array(text.length).fill(false);
  TIME_LITERAL_RE.lastIndex = 0;
  let m;
  while ((m = TIME_LITERAL_RE.exec(text))) {
    for (let i = m.index; i < m.index + m[0].length; i += 1) mask[i] = true;
  }
  for (let i = start; i < end; i += 1) if (!mask[i]) return false;
  return true;
}

/** 该命中是否属白名单（整 span 是裸时间，或其命中区间被时间字面量完整覆盖）。 */
function isTimeWhitelisted(span, start, end) {
  return TIME_ONLY_SPAN_RE.test(span.trim()) || coveredByTimeLiteral(span, start, end);
}

/** 一个 span ⇒ 过白名单后的命中（`{form, start, end}`）。 */
function hitsOfSpan(span) {
  return rawHitsOfSpan(span).filter((hit) => !isTimeWhitelisted(span, hit.start, hit.end));
}

/** 一个 span ⇒ 命中的形态 id 数组（空数组 = 不是锚）。 */
function formsOfSpan(span) {
  return hitsOfSpan(span).map((hit) => hit.form);
}

/** 命名口径：`(行号, 形态, span)` —— 红的时候必须能直接定位到「哪一行哪个东西」。 */
function detailOf(hit) {
  return '(' + 'L' + String(hit.lineNo) + ', ' + hit.form + ', ' + hit.span + ')';
}

/**
 * 行数组 + 段范围 ⇒ 锚点命中表。
 * 每条 `{lineNo, form, span, history}`；`history` = 该行是否属「历史从句行」。
 */
function anchorsOfLines(lines, range) {
  if (!range) return [];
  const hits = [];
  for (let i = range.start; i < range.end; i += 1) {
    const text = lines[i];
    const history = String(text).includes(HISTORY_CLAUSE);
    for (const span of codeSpansOf(text)) {
      for (const form of formsOfSpan(span)) hits.push({ lineNo: i + 1, form, span, history });
    }
  }
  return hits;
}

/** markdown 全文 ⇒ `{range, hits}`；找不到 §9.3 ⇒ `null`（不许静默退回空集，否则判据永不红）。 */
function anchorsIn(markdown) {
  const lines = String(markdown).split('\n');
  const range = sectionRangeOf(lines);
  if (!range) return null;
  return { range, hits: anchorsOfLines(lines, range) };
}

/** 越界命中（非历史从句行上的锚）⇒ 就是本守卫要判红的东西。 */
function offendersOf(hits) {
  return hits.filter((hit) => !hit.history);
}

// ---------------------------------------------------------------------------
// G1 主判据：§9.3 的锚必须全部落在历史从句行
// ---------------------------------------------------------------------------
test('F-AC-1 §9.3：行号锚只许出现在历史从句行（历史从句以外一律红并点名）', () => {
  const anchors = anchorsIn(readLedger());
  assert.notEqual(anchors, null,
    '在台账里找不到 `### 9.3` 段 ⇒ 判据失去对象（不是绿，是守卫失效，须按段标题现状修判据）');
  const offenders = offendersOf(anchors.hits);
  assert.deepEqual(offenders.map(detailOf), [],
    '历史从句以外的行出现行号锚（行号会随无关改动漂移，须改成符号/内容锚）：'
    + offenders.map(detailOf).join(' '));
});

// ---------------------------------------------------------------------------
// G2 四形态可达性（正样本）：每个形态至少有一个真锚被识别
// ---------------------------------------------------------------------------
test('F-AC-1 四形态正样本：真锚必被识别，且四式各有覆盖（防某式退化成死代码）', () => {
  // 正样本逐字取自摸底实跑（`%TEMP%\anchor-probe.mjs` 的 9 条）＋ AG-6 新增 2 条混排样本：
  // 「时间字面量 + 真锚同 span」必须仍出真锚（白名单只豁免时间那半）。
  const positives = [
    ':81',
    ':60',
    'install-selfcheck:60',
    'member.js:94-96',
    '@185',
    '@185…@305',
    '214 行',
    '183 行',
    ':227-237',
    '2026-11-26T00:00:00.000Z:999',      // AG-6 正控：时间后紧贴真锚
    '2026-11-26T00:00 与 :142-143',       // AG-6 正控：时间 + 真锚混排
  ];
  const missed = positives.filter((span) => formsOfSpan(span).length === 0);
  assert.deepEqual(missed, [], '以下真锚未被任何形态识别（漏检方向，会造成假绿）：' + missed.join(' | '));

  // 四式都必须至少抓到一个正样本 —— 否则把某条正则删掉/改坏，上面那条仍可能全绿。
  const covered = new Set(positives.flatMap((span) => formsOfSpan(span)));
  const dead = FORMS.filter((form) => !covered.has(form.id)).map((form) => form.id);
  assert.deepEqual(dead, [], '以下形态没有任何正样本被识别 ⇒ 该式已退化：' + dead.join(' | '));
});

// ---------------------------------------------------------------------------
// G3 负样本（不误伤）：日期 / 端口 / 坐标 / 计数 / 伪代码不得被当锚
// ---------------------------------------------------------------------------
test('F-AC-1 负样本：日期、端口、坐标、计数、伪代码、时间字面量不得被误判为行号锚', () => {
  // 前 9 条逐字取自摸底实跑（含 §9.3 现存的真实非锚 span）；后 4 条为 AG-6 时间白名单的负控。
  const negatives = [
    '4 条',
    '7 条形态正则',
    '2026-11-28',
    'SCAN_FLOOR:0',
    'FACE_EMPTY:preset',
    '13554',
    'faces:{skills,preset}',
    'track1.exitCode',
    'assert.ok(true)',
    // AG-6 负控：整 span 是时间字面量（含只有时分秒的裸时间）⇒ 必须一个都不命中
    '2026-11-26T00:00:00.000Z',
    'T00:00:00',
    '2026-11-26 00:00:00',
    '00:00:00',
  ];
  const wounded = negatives
    .map((span) => ({ span, forms: formsOfSpan(span) }))
    .filter((row) => row.forms.length > 0)
    .map((row) => row.span + ' ⇒ ' + row.forms.join('/'));
  assert.deepEqual(wounded, [], '以下非锚 span 被误伤（会造成假红，逼人改写正常文本）：' + wounded.join(' | '));
});

// ---------------------------------------------------------------------------
// G3b 时间白名单的**区间**语义（AG-6 承重判据）：豁免单位是命中区间，不是整个 span
// ---------------------------------------------------------------------------
test('AG-6 时间白名单按命中区间：时间那半被豁免，同一 span 里的真锚仍必红', () => {
  // ① 负控：整 span 就是时间（含字面量里被四形态命中的那几段）⇒ 零命中
  assert.deepEqual(formsOfSpan('HANDOFF_ASSERTION_STRICT_SINCE = 2026-11-26T00:00:00.000Z'), [],
    '时间字面量内部的命中未被豁免 ⇒ 会误伤正常时间戳');
  assert.deepEqual(formsOfSpan('2026-11-26T00:00:00.000Z'), [], '整 span 是时间 ⇒ 不得出锚');
  assert.deepEqual(formsOfSpan('T00:00:00'), [], '裸时间 `T00:00:00` ⇒ 不得出锚（四形态会从 `T00` 起步）');

  // ② 正控：时间后紧贴真锚 ⇒ 时间那半豁免、真锚仍被点名（且只点那一条）
  assert.deepEqual(formsOfSpan('2026-11-26T00:00:00.000Z:999'), ['name:NN'],
    '时间字面量 + 紧贴真锚：真锚 `:999` 必须仍被 `name:NN` 点名');

  // ③ 区间覆盖的**反证**：同一 span 里时间与真锚混排 ⇒ 只剩真锚那一条命中。
  //    若白名单错写成「span 含时间字面量 ⇒ 整 span 豁免」，本断言会退化成 []（假绿）。
  const mixed = 'HANDOFF_ASSERTION_STRICT_SINCE = 2026-11-26T00:00:00.000Z 见 :81';
  assert.deepEqual(formsOfSpan(mixed), ['name:NN'],
    '混排 span 里的真锚 `:81` 被时间白名单连坐放过了 ⇒ 白名单单位错成了「整个 span」而不是命中区间');
  // 把真锚去掉 ⇒ 同一段文字回空（证明上一条的红是 `:81` 带来的，不是常量）
  assert.deepEqual(formsOfSpan('HANDOFF_ASSERTION_STRICT_SINCE = 2026-11-26T00:00:00.000Z 见 日志'), [],
    '去掉真锚后仍命中 ⇒ 命中的不是 `:81`，本组对照失去区分力');
});

// ---------------------------------------------------------------------------
// G4 对照组（必红）：往「修法落点」行回注一处行号锚
// ---------------------------------------------------------------------------
test('F-AC-1 对照组（必红）：往「修法落点」行回注 `:999` ⇒ 判红并点名该行该形态', () => {
  const lines = readLedger().split('\n');
  const range = sectionRangeOf(lines);
  assert.notEqual(range, null, '找不到 `### 9.3` 段 ⇒ 对照组失去对象');

  // 定位「修法落点」行：按内容找，不按行号找（本守卫本身就不许依赖行号）。
  const rowIndex = (() => {
    for (let i = range.start; i < range.end; i += 1) {
      if (String(lines[i]).includes('修法落点')) return i;
    }
    return -1;
  })();
  assert.notEqual(rowIndex, -1, '§9.3 内找不到「修法落点」行 ⇒ 对照组失去对象');

  const before = lines[rowIndex];
  const mutated = [...lines];
  // 在行尾单元格内回注：去掉行尾 ` |`，插入 span，再补回 ⇒ 只动这一行。
  mutated[rowIndex] = before.replace(/\s*\|\s*$/, '') + '（`:999`） |';
  assert.notEqual(mutated[rowIndex], before, '回注没落到「修法落点」行 ⇒ 对照组无效（须先修构造）');

  const offenders = offendersOf(anchorsOfLines(mutated, sectionRangeOf(mutated)));
  const hit = offenders.find((h) => h.span === ':999');
  assert.ok(hit, '回注 `:999` 后未被判红 ⇒ 检测器恒绿（该实现无牙）');
  assert.equal(hit.form, 'name:NN', '`:999` 应由 `name:NN` 形态点名');
  assert.equal(hit.lineNo, rowIndex + 1, '点名的行号须是被回注的那一行');
  assert.equal(hit.history, false, '「修法落点」行不属历史从句 ⇒ 不得被豁免');
  assert.match(detailOf(hit), /:999/, '点名文本里必须含被回注的 span（否则人看不到改哪）');
});

// ---------------------------------------------------------------------------
// G5 对照组（未写死条数）：历史从句行删掉仍绿
// ---------------------------------------------------------------------------
test('F-AC-1 对照组（未写死条数）：删掉历史从句行 ⇒ 不新增越界命中（历史行允许 0..n 条锚）', () => {
  const lines = readLedger().split('\n');
  const range = sectionRangeOf(lines);
  assert.notEqual(range, null, '找不到 `### 9.3` 段 ⇒ 对照组失去对象');

  const kept = lines.filter((text, i) => !(i >= range.start && i < range.end && String(text).includes(HISTORY_CLAUSE)));
  const removed = lines.length - kept.length;
  assert.ok(removed >= 1, '历史从句行一行都没删掉 ⇒ 本对照组没构造出「历史行缺席」的情形（须先修构造）');

  // 判定用**相对**口径（`after − before` 必须为空），不判「删完必须绝对绿」：
  // 后者会把本对照组与「文档此刻是否干净」耦合 ⇒ 文档别处有越界命中时，本对照组会因无关原因变红，
  // 红的归因就废了。本对照组要证的只有一件事：判据里没有「历史行必须有锚」这条数量约束。
  // 比较键用 `形态|span` 而**不含行号**：删掉一行会让其后的行号整体上移，带行号比较会把「同一处锚
  // 换了行号」误当成「新增了某个锚」⇒ 又变成无关原因变红。
  const keyOf = (hit) => hit.form + ' | ' + hit.span;
  const before = offendersOf(anchorsOfLines(lines, range)).map(keyOf);
  const after = offendersOf(anchorsOfLines(kept, sectionRangeOf(kept))).map(keyOf);
  const introduced = after.filter((key) => !before.includes(key));
  assert.deepEqual(introduced, [],
    '删掉历史从句行后出现了新的越界锚 ⇒ 判据里写死了「历史行必须存在/必须有锚」：' + introduced.join(' '));
});

// ---------------------------------------------------------------------------
// G6 窄口径：段外锚与段内裸数字都不进判据
// ---------------------------------------------------------------------------
test('F-AC-1 窄口径：段外的锚、以及段内不带反引号的裸数字，均不得判红', () => {
  const lines = readLedger().split('\n');
  const range = sectionRangeOf(lines);
  assert.notEqual(range, null, '找不到 `### 9.3` 段 ⇒ 窄口径用例失去对象');

  // ① 段外（`### 9.4` 之后）放一处真锚 ⇒ 不在扫描范围内
  const outOfScope = [...lines];
  outOfScope.splice(range.end + 1, 0, '段外锚点示例：`:999` 与 `214 行`（不在 §9.3 ⇒ 不该被扫）');
  const outsideHits = anchorsOfLines(outOfScope, sectionRangeOf(outOfScope));
  assert.deepEqual(outsideHits.filter((h) => h.span === ':999').map(detailOf), [],
    '段外（§9.3 之外）的锚被判红了 ⇒ 窄口径失效（会把整份文档的历史锚全部拉红）');

  // ② 段内裸数字（不带反引号）⇒ 不是 span，不算锚
  const bare = [...lines];
  const probeRow = bare[range.start];
  assert.equal(typeof probeRow, 'string');
  bare[range.start] = probeRow + ' :999 / 214 行 / member.js:94-96（本节标题行追加的裸文本）';
  const bareHits = anchorsOfLines(bare, sectionRangeOf(bare));
  assert.deepEqual(bareHits.filter((h) => h.span === ':999' || h.span === '214 行').map(detailOf), [],
    '不带反引号的裸数字被判成锚了 ⇒ 窄口径失效（散文里的数字不是锚）');
});
