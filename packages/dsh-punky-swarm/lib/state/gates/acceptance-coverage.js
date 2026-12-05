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
// 验收项覆盖反查门族（批 `punky-wave2b-settle-gates-20261125` · lane `E2`；判据源 = 本批 plan spec §方案·五）
//   **纯判定**：零写盘 / 零 git / 零事件。事件发射与 `commitBatch` 归调用方
//   （`state/store/member-gates.js` 的 `runMergedGateChain`），与 entry / exit / targets / command /
//   checkpoints / settle-output 诸门**同款契约** ⇒「拒前零写入」才可机械复验。
//
// ── 判据（唯一形态：**id 键接住行**）──────────────────────────────────────────────────────────────
//   每条**非空** `subtasks[].acceptance` 必须在 corpus（settle `note` ∪ `audit/gap-list.*`）里被一
//   行**行首锚定**的接住行接住：
//
//       acceptance-cover: <subtaskId> -> <evidence>
//
//   · `<subtaskId>` 与 `subtasks[].id` **精确相等**（不做包含匹配 —— 与 `reason:` / `gate:` /
//     `empty-reason:` / `element:` 同一行族纪律）；
//   · `<evidence>` 非空 token（探针命令 / 断言编号 / 产物路径），且**同一 lane 内不得复用**
//     —— 一条断言不得冒充多重覆盖。
//   为什么必须是 id 键行族：`acceptance` 是**自由文本单串**（归一为 `trim()` 后字符串），拿
//   `includes(acceptance 文本)` 反查会因句子形态不同而恒假 ⇒ 覆盖关系必须有一个**可机械提取的键**。
//
// ── 禁数量断言（判据源明令；本仓已有同款反例）──────────────────────────────────────────────────
//   判据**只能**是「每条验收项 ≥1 条接住它的断言/探针」，**不得**写成「断言条数 ≥ 验收项条数」。
//   退化反例（同时写进 `test/acceptance-coverage-gate.test.js`）：某 lane 声明 3 个 subtask、各自
//   `acceptance` 非空，成员在 note 里写三行**同名**断言 `node scripts/x.mjs`（重复 3 次）⇒
//   「条数 ≥ 条数」成立而**假绿**（3 ≥ 3），但没有任何一条指向具体验收项；本判据下三行都不含
//   `acceptance-cover: <id> -> …` ⇒ 三个 subtask 全部 uncovered ⇒ **拒**。这才是「接住」。
//   同源教训见 `gates/presence.js` 的 `elementLineHit` 注释（短 id 用 `includes` 会假绿）。
//
// ── 与 `GATE_CHECKPOINTS_INCOMPLETE` **正交并列、不合并** ──────────────────────────────────────
//   后者判「每个 subtask 是否**留痕**」（`lane_checkpoint(subtaskId)`），本门判「每条**验收项**是否
//   被断言**接住**」—— 两个不同的问题；合并会让任一不足都被报成另一个码。故本门排在该门**之后**
//   （先判留痕齐，再判接住）：拿未留痕的 subtask 去判「接住」只会产生与本门无关的噪音。
//
// ── 豁免与降级（全部**显式**，不静默）──────────────────────────────────────────────────────────
//   · `layer !== 'exec'`（plan / audit 只读 lane）⇒ `{ok:true, skipped:'layer-not-exec'}`
//   · `smokeOf(batch)` ⇒ `{ok:true, skipped:'smoke'}`
//   · 无 subtasks 或全部 `acceptance` 空 ⇒ `{ok:true, skipped:'no-acceptance-declared'}`
//   · prims 缺 `declaredSubtasksDetailOf` 槽 ⇒ `{ok:true, skipped:'no-checkpoint-primitives'}`
//   · lane 不在 `wavePlan.tasks` ⇒ `{ok:true, skipped:'lane-not-in-plan'}`
//   · **人工可推翻**：note 里出现 `acceptance-waiver:<非空理由>` ⇒ 放行并回传 `waiver`（理由原文），
//     调用方据此落 `EVT_ACCEPTANCE_WAIVER`（**不是** `EVT_HUMAN_DECISION` —— 豁免文本不等于真人裁决，
//     见 finding R-3）。理由为**空**不算推翻（`waiverRejected:'empty-reason'`，
//     显式登记，不静默按无 waiver 处理）。
//
// ── 判据原料（**参数注入**，禁 import `../resume.js`）──────────────────────────────────────────
//   `prims.declaredSubtasksDetailOf(batch, lane)` 回 `[{id, acceptance, …}]`（明细，不是 id 清单）。
//   本模块**不 import** `../resume.js`：`gates.js → gates/acceptance-coverage.js → resume.js →
//   wave-plan.js → gates.js` 会成环，`test/esm-first-eval.test.js` 断言全仓 SCC=0。单点实现仍在
//   `resume.js`，注入面见 `store/member.js` 的 `CHECKPOINT_PRIMITIVES`。
import fs from 'node:fs';
import path from 'node:path';
import { taskOf, smokeOf } from './detect.js';
import { readArtifactText } from './artifact-read.js';

const GAP_LIST_DIR = 'audit';
const GAP_LIST_PREFIX = 'gap-list.';

/** 接住行解析（**行首锚定**，逐次新建正则：global 正则带 `lastIndex` 状态，禁模块级复用）。 */
function coverPairsOf(text, source) {
  const out = [];
  if (typeof text !== 'string' || text.length === 0) return out;
  const re = /^acceptance-cover:[ \t]*(\S+)[ \t]*->[ \t]*(.+?)[ \t]*$/gm;
  let m;
  while ((m = re.exec(text)) !== null) {
    const id = m[1].trim();
    const evidence = m[2].trim();
    if (!id || !evidence) continue;
    out.push({ id, evidence, source });
  }
  return out;
}

/** waiver 抽取（**非**行首锚定：判据源写「note 里出现」）；返回 `{present, reason}`。 */
function waiverOf(note) {
  const text = typeof note === 'string' ? note : '';
  const m = /acceptance-waiver:[ \t]*(.*)$/m.exec(text);
  if (!m) return { present: false, reason: '' };
  return { present: true, reason: String(m[1] ?? '').trim() };
}

// ── gap-list 形态判读（批 `punky-handoff-hardening-20261204` · lane `e2-gaplist`；判据源 = 本批 plan spec §方案 D）──
//   **读数，不是门**。三条硬语义（改任一条即违约，逐条有裁决出处）：
//     ① **可空即合法通过态**：`audit/gap-list.*` 一件不在场 ⇒ `state:'absent'` / `warnings: []`；
//        本文件**不得**把这个分支写成「缺失 / problems / 必填」（依据 = 下方 `gapListCorpusOf` 的 ENOENT 注释，
//        用户裁决「批次质量合格即可判通过，缺 gap-list 不是缺失」）；
//     ② `ok` 恒 `true`：五态**全部**是「通过」。含 `blocking` 条目只进 `warnings`，
//        **不**映射任何 `GATE_*` 拒态、不进 `checkAcceptanceCoverage` 的拒态路径、不改 `member_settle` 结果
//        （与 `GATE_ACCEPTANCE_UNCOVERED` 正交并列：那条码仍只由「验收项未被接住」触发）；
//     ③ 优先级**单点**：`absent > skeleton-missing > anchor-missing > has-blocking > valid`。
//   **只核「有没有可核形态」，不核锚点是否真跑过**（证据强度档 `PROVED`/`SEMI_PROVED`/`UNKNOWN` 属 audit
//   阶段职责，不在本校验器面内）。

/** 四节骨架（名称与顺序**定死**）：定义面 = `presets/punky-preset/references/discipline.md` §0y；
 *  样例 = `skills/software-team/references/templates/gap-list.md`（`:9` / `:28` / `:39` / `:50`）。
 *  ⚠ 值域即 `missing` / `outOfOrder` 两键的元素形态（**节名不带 `## ` 前缀**）。 */
const GAP_LIST_SECTIONS = Object.freeze(['汇总', 'blocking', 'followup', '验收结论']);
/** 可核锚点形态①：`文件:行`（`lib/lock.js:117` / `research-team.md:41`）。 */
const GAP_LIST_FILE_LINE_RE = /[^\s:]+:\d+/;
/** 可核锚点形态②：命令原文（`node` / `npm` / `Select-String` / `grep` / `git` 起首；起首 = 行首或分隔符之后）。 */
const GAP_LIST_COMMAND_RE = /(?:^|[\s`("'[|>])(?:node|npm|npx|Select-String|grep|git|rg|pwsh|bash)(?=$|[\s`"')])/i;

/** 二级标题切块：只认 `## <节名>`（`###` / `####` 不切块，并入所在 `##` 块）。 */
function headingBlocksOf(text) {
  const lines = String(text ?? '').split(/\r?\n/);
  const blocks = [];
  let cur = null;
  for (let i = 0; i < lines.length; i += 1) {
    const m = /^##[ \t]+(.+?)[ \t]*$/.exec(lines[i]);
    if (m) {
      cur = { name: m[1].trim(), line: i + 1, lines: [] };
      blocks.push(cur);
      continue;
    }
    if (cur) cur.lines.push({ text: lines[i], line: i + 1 });
  }
  return blocks;
}

/** 条目 id：优先反引号包裹的编号（模板形态 `` `G-01@demo` ``），其次 `字母-数字` 编号，末位回落行号。 */
function entryIdOf(text, fallback) {
  const s = String(text ?? '');
  const ticked = /`([^`]+)`/.exec(s);
  if (ticked && ticked[1].trim().length > 0) return ticked[1].trim();
  const labeled = /\b([A-Za-z]{1,5}-\d+[A-Za-z0-9-]*)\b/.exec(s);
  if (labeled) return labeled[1];
  return fallback;
}

/** 一节内的**条目**：有 `### <id> …` 标题时条目 = 各标题块（连同其后续行）；否则 = 顶层 `- ` / `* ` 列表项。
 *  「有标题 ⇒ 只认标题块」是**结构判据**而非口味：`###` 块下的 `- **证据锚点**：…` 是**条目字段**，
 *  若也当成独立条目，同一条目会被拆成 6 条假条目（模板 `:32-37` 实测）。 */
function entriesOf(block) {
  const rows = (block ? block.lines : []);
  const hasBlocks = rows.some((r) => /^###[ \t]+\S/.test(r.text));
  const out = [];
  let cur = null;
  const flush = () => {
    if (cur) {
      out.push(cur);
      cur = null;
    }
  };
  for (const { text, line } of rows) {
    const h3 = /^###[ \t]+(.+?)[ \t]*$/.exec(text);
    if (hasBlocks) {
      if (h3) {
        flush();
        cur = { id: entryIdOf(h3[1], 'L' + line), text, line };
      } else if (cur) {
        cur.text += '\n' + text;
      }
      continue;
    }
    if (/^[-*][ \t]+\S/.test(text)) {
      flush();
      cur = { id: entryIdOf(text, 'L' + line), text, line };
      continue;
    }
    if (cur) cur.text += '\n' + text;
  }
  flush();
  return out;
}

/** 一节内的**第一张**表格的数据行（跳过表头行与其后的分隔行）。
 *  只取第一张：`## 汇总` 里常紧跟一张「证据强度档」图例表（模板 `:22-26`），图例**不是条目**。 */
function firstTableRowsOf(block) {
  const rows = (block ? block.lines : []);
  const isSep = (s) => /^\|[\s:|-]+\|?[ \t]*$/.test(s) && s.includes('-');
  let i = rows.findIndex((r) => /^\|/.test(r.text));
  if (i < 0) return [];
  const out = [];
  for (; i < rows.length && /^\|/.test(rows[i].text); i += 1) {
    const text = rows[i].text;
    if (isSep(text)) continue;
    if (i + 1 < rows.length && isSep(rows[i + 1].text)) continue; // 表头
    out.push({ text, line: rows[i].line });
  }
  return out;
}

/** 表格行 id = 首格（去反引号）；空首格回 `''`（调用方据此跳过，不冒充条目）。 */
function rowIdOf(text) {
  const cells = String(text ?? '').split('|');
  return (cells[1] ?? '').replace(/`/g, '').trim();
}

/** 单文件判读：骨架缺节 / 顺序错 / 缺锚点条目 / blocking 条目。**纯函数**（只读字符串）。 */
function judgeGapTextOf(text) {
  const blocks = headingBlocksOf(text);
  const byName = new Map();
  for (const b of blocks) if (!byName.has(b.name)) byName.set(b.name, b);
  const missing = GAP_LIST_SECTIONS.filter((n) => !byName.has(n));
  const observed = blocks.map((b) => b.name).filter((n) => GAP_LIST_SECTIONS.includes(n));
  const canonical = GAP_LIST_SECTIONS.filter((n) => observed.includes(n));
  const ordered = observed.length === canonical.length && observed.every((n, i) => n === canonical[i]);
  const outOfOrder = ordered ? [] : observed.filter((n, i) => n !== canonical[i]);
  // 「条目」两个载体：`## 汇总` 的数据行（模板 `:13` / `:14` 的样例行即此形态）＋ `## blocking` / `## followup`
  //   的 `### <id>` 块（模板 `:30` / `:41` 的条目即此形态）。两处都必须带可核锚点，故一并判。
  //   汇总行只认**编号形态**（`编号@短码`，见 discipline §0y）：图例表 / 非条目行不判，避免把「证据强度档」
  //   的 `PROVED|SEMI_PROVED|UNKNOWN` 三行读成缺锚点条目（模板实测）。
  const entries = [];
  for (const row of firstTableRowsOf(byName.get('汇总'))) {
    const id = rowIdOf(row.text);
    if (!/^[A-Za-z]{1,5}-\d/.test(id)) continue;
    entries.push({ id, text: row.text });
  }
  for (const name of ['blocking', 'followup'])
    for (const e of entriesOf(byName.get(name))) entries.push({ id: e.id, text: e.text });
  const lint = [...new Set(entries
    .filter((e) => !(GAP_LIST_FILE_LINE_RE.test(e.text) || GAP_LIST_COMMAND_RE.test(e.text)))
    .map((e) => e.id))];
  const blocking = [...new Set(entriesOf(byName.get('blocking')).map((e) => e.id))];
  const followup = [...new Set(entriesOf(byName.get('followup')).map((e) => e.id))];
  return { missing, outOfOrder, lint, blocking, followup };
}

/**
 * gap-list 五态读数（**纯函数**：只吃 corpus，不读盘、不写盘、不发事件）。
 * 返回体 `ok` **恒 true** —— 五态全是「通过」，本函数不供任何门消费。
 * @param {Array<{source:string, text:string}>} files `gapListCorpusOf` 的文件面
 * @param {string[]} [problems] `gapListCorpusOf` 的读取问题（不静默：进 warnings）
 * @returns {{state:'absent'|'skeleton-missing'|'anchor-missing'|'has-blocking'|'valid', ok:true,
 *   warnings:string[], missing:string[], outOfOrder:string[], lint:string[],
 *   blocking:string[], followup:string[], files:string[], problems:string[]}}
 */
function gapListVerdictOf(files, problems = []) {
  const list = Array.isArray(files) ? files : [];
  const readProblems = Array.isArray(problems) ? problems : [];
  const base = {
    ok: true, warnings: [], missing: [], outOfOrder: [], lint: [], blocking: [], followup: [],
    files: list.map((f) => f.source), problems: [...readProblems],
  };
  if (list.length === 0) {
    // ① 一件都不在场 = **合法通过态**（不是「缺失」）：warnings 必须为空、不得出任何问题字样。
    if (readProblems.length === 0) return { ...base, state: 'absent' };
    // 在场却读不出（EACCES / 非法目录…）⇒ 不得冒充 absent（那会把「读不出」读成「没写」）；
    //   骨架**未观测**，逐节列进 missing 并把原因写进 warnings —— 仍然 ok:true（读数，不阻断）。
    return {
      ...base,
      state: 'skeleton-missing',
      missing: [...GAP_LIST_SECTIONS],
      warnings: ['gap-list 不可读（骨架未观测，只告警不阻断）：' + readProblems.join(' / ')],
    };
  }
  const missing = [];
  const outOfOrder = [];
  const lint = [];
  const blocking = [];
  const followup = [];
  for (const f of list) {
    const j = judgeGapTextOf(f.text);
    for (const n of j.missing) if (!missing.includes(n)) missing.push(n);
    for (const n of j.outOfOrder) if (!outOfOrder.includes(n)) outOfOrder.push(n);
    for (const n of j.lint) if (!lint.includes(n)) lint.push(n);
    for (const n of j.blocking) if (!blocking.includes(n)) blocking.push(n);
    for (const n of j.followup) if (!followup.includes(n)) followup.push(n);
  }
  const warnings = [];
  if (readProblems.length > 0) warnings.push('gap-list 读取问题（不静默）：' + readProblems.join(' / '));
  let state = 'valid';
  if (missing.length > 0 || outOfOrder.length > 0) {
    state = 'skeleton-missing';
    warnings.push('gap-list 骨架不齐（只告警不阻断）：'
      + (missing.length > 0 ? '缺节 [' + missing.join(', ') + ']' : '')
      + (missing.length > 0 && outOfOrder.length > 0 ? '；' : '')
      + (outOfOrder.length > 0 ? '顺序错 [' + outOfOrder.join(', ') + ']' : '')
      + '；文件 ' + base.files.join(', '));
  } else if (lint.length > 0) {
    state = 'anchor-missing';
    warnings.push('gap-list 条目缺可核锚点（只告警不阻断）：' + lint.join(', '));
  } else if (blocking.length > 0) {
    state = 'has-blocking';
    // 用户裁决：blocking 非空**只告警不阻断结算** —— 此处只出 warnings，零拒态。
    warnings.push('gap-list 含 blocking 条目（只告警不阻断结算）：' + blocking.join(', '));
  }
  return { ...base, state, warnings, missing, outOfOrder, lint, blocking, followup };
}

export function buildAcceptanceCoverage(cx) {
  const { artifactsDirOf } = cx;

  /**
   * corpus 的文件面：批次产物根下 `audit/gap-list.*`（**在场才读**；读不出显式进 problems，不静默）。
   * @returns {{files: Array<{source:string, text:string}>, problems: string[]}}
   */
  function gapListCorpusOf(sessionId, batchId) {
    const files = [];
    const problems = [];
    const dir = (typeof artifactsDirOf === 'function') ? artifactsDirOf(sessionId, batchId) : null;
    if (typeof dir !== 'string' || dir.length === 0) {
      problems.push('批次产物根不可解析（artifactsDirOf 不可用）⇒ corpus 只含 settle note');
      return { files, problems };
    }
    const gapDir = path.join(dir, GAP_LIST_DIR);
    let names;
    try {
      names = fs.readdirSync(gapDir);
    } catch (err) {
      const code = err && err.code;
      // ENOENT = 本批根本没写 gap-list（在场才读）⇒ 不是读不出，不进 problems。
      if (code !== 'ENOENT') {
        problems.push('audit/ 目录不可读（code=' + String(code ?? 'null') + '）：' + String((err && err.message) || err));
      }
      return { files, problems };
    }
    for (const name of [...names].sort()) {
      if (typeof name !== 'string' || !name.startsWith(GAP_LIST_PREFIX)) continue;
      const read = readArtifactText(path.join(gapDir, name));
      if (read.ok) {
        files.push({ source: GAP_LIST_DIR + '/' + name, text: read.text });
      } else {
        problems.push('audit/' + name + ' 不可读：' + String((read.error && read.error.message) || read.error));
      }
    }
    return { files, problems };
  }

  /**
   * gap-list 形态读数（**只读、零写入、零事件**；`ok` 恒 `true`）。
   * ⚠ 读出口时机（裁定 R-3 / 约束 C-8）：`buildStatus`（`gates.js:389`）**早于** `buildAcceptanceCoverage`
   *   （`:400`）构建 ⇒ 禁由 `buildStatus` 在构建期解构本槽位（会拿到 `undefined`）。故本函数只由
   *   `gates/status.js` 的 lane 投影在**工具执行期**经 `cx.gapViewOf` 取值，且一次批投影只取一次
   *   （`gateStatusOfBatch` 取一次后逐 lane 透传；禁逐 lane 重读 —— 读放大，见 spec RK-8）。
   * ⚠ 复用同文件既有 `gapListCorpusOf`（**零新增读盘口径**）：它把 `audit/gap-list.*` 当语料读，
   *   `ENOENT` 显式不是问题 ⇒ 正是「可空即合法」的既有事实，本函数只在其上补形态判读。
   * @param {string} sessionId
   * @param {string} batchId
   * @returns {ReturnType<typeof gapListVerdictOf>}
   */
  function gapViewOf(sessionId, batchId) {
    const corpus = gapListCorpusOf(sessionId, batchId);
    return gapListVerdictOf(corpus.files, corpus.problems);
  }

  /**
   * merged 唯一通路上的验收项覆盖门（**拒**，码 `GATE_ACCEPTANCE_UNCOVERED`，error 级、不回退 warning）。
   * ⚠ 本门**只在 merged 链**（`runMergedGateChain`）被调用 ⇒「`to === 'merged'`」由调用位置结构性保证。
   * @param {string} sessionId
   * @param {string} batchId
   * @param {object} batch 已读批次对象（本函数**不改它**）
   * @param {string} lane
   * @param {string|null} note 调用方原样透传的 `member_settle` note（**不做归一化**）
   * @param {{declaredSubtasksDetailOf?:Function}|null} prims 判据原料（参数注入）
   * @returns {{ok:boolean, lane:string, code:string|null, skipped:string|null, uncovered:string[],
   *   uncoveredDetail:Array<{id:string, reason:string}>, covered:Array<{id:string, evidence:string, source:string}>,
   *   acceptance:Array<{id:string, acceptance:string}>, waiver:string|null, waiverRejected:string|null,
   *   problems:string[], corpusProblems:string[]}}
   */
  function checkAcceptanceCoverage(sessionId, batchId, batch, lane, note = null, prims = null) {
    const base = {
      lane, code: null, skipped: null, uncovered: [], uncoveredDetail: [], covered: [],
      acceptance: [], waiver: null, waiverRejected: null, problems: [], corpusProblems: [],
    };
    if (prims === null || typeof prims !== 'object' || typeof prims.declaredSubtasksDetailOf !== 'function') {
      return { ...base, ok: true, skipped: 'no-checkpoint-primitives',
        problems: ['判据原料未注入（prims.declaredSubtasksDetailOf）⇒ 本门放行'] };
    }
    const t = taskOf(batch, lane);
    if (!t) return { ...base, ok: true, skipped: 'lane-not-in-plan' };
    if (t.layer !== 'exec') return { ...base, ok: true, layer: t.layer ?? null, skipped: 'layer-not-exec' };
    if (smokeOf(batch)) return { ...base, ok: true, skipped: 'smoke' };
    const details = prims.declaredSubtasksDetailOf(batch, lane);
    const judged = (Array.isArray(details) ? details : [])
      .filter((d) => d && typeof d === 'object')
      .map((d) => ({
        id: typeof d.id === 'string' ? d.id.trim() : '',
        acceptance: typeof d.acceptance === 'string' ? d.acceptance.trim() : '',
      }))
      .filter((d) => d.id.length > 0 && d.acceptance.length > 0);
    if (judged.length === 0) {
      return { ...base, ok: true, skipped: 'no-acceptance-declared',
        problems: ['本 lane 无 subtasks 或全部 `acceptance` 为空 ⇒ 无验收项可反查，本门放行'] };
    }
    // ── 人工可推翻口（唯一）：`acceptance-waiver:<非空理由>` ────────────────────────────────
    const waiver = waiverOf(note);
    if (waiver.present && waiver.reason.length > 0) {
      return { ...base, ok: true, waiver: waiver.reason, acceptance: judged };
    }
    const waiverRejected = waiver.present && waiver.reason.length === 0 ? 'empty-reason' : null;

    // ── corpus = settle note ∪ audit/gap-list.* ────────────────────────────────────────────
    const notePairs = coverPairsOf(note, 'note');
    const gap = gapListCorpusOf(sessionId, batchId);
    const pairs = [...notePairs];
    for (const f of gap.files) pairs.push(...coverPairsOf(f.text, f.source));

    // 同一 evidence 的声明次数（用于把「被多个 subtask 争用的证据」让到最后分配，避免假拒）
    const claimCount = new Map();
    for (const p of pairs) claimCount.set(p.evidence, (claimCount.get(p.evidence) ?? 0) + 1);

    const used = new Set();
    const covered = [];
    const uncoveredDetail = [];
    for (const d of judged) {
      const cands = pairs.filter((p) => p.id === d.id);
      const free = cands.filter((p) => !used.has(p.evidence));
      // 先取「仅被本 subtask 声明」的证据，再退让到尚未占用的 ⇒ 单条证据不会被前一个 subtask 抢走
      const pick = free.find((p) => claimCount.get(p.evidence) === 1) ?? free[0] ?? null;
      if (!pick) {
        uncoveredDetail.push({ id: d.id, reason: cands.length === 0 ? 'no-cover-line' : 'evidence-reused' });
        continue;
      }
      used.add(pick.evidence);
      covered.push({ id: d.id, evidence: pick.evidence, source: pick.source });
    }
    const uncovered = uncoveredDetail.map((u) => u.id);
    const corpusProblems = [...gap.problems];
    if (uncovered.length === 0) {
      return { ...base, ok: true, covered, acceptance: judged, waiverRejected, corpusProblems };
    }
    const acceptanceOf = new Map(judged.map((d) => [d.id, d.acceptance]));
    const problems = [];
    for (const u of uncoveredDetail) {
      const brief = acceptanceOf.get(u.id) ?? '';
      const shown = brief.length > 80 ? brief.slice(0, 80) + '…' : brief;
      problems.push('验收项未被接住：subtask `' + u.id + '`（acceptance=' + JSON.stringify(shown) + '）'
        + '——corpus 中缺 `acceptance-cover: ' + u.id + ' -> <evidence>` 行'
        + (u.reason === 'evidence-reused' ? '（该 evidence 已被本 lane 其他 subtask 占用：一条断言不得冒充多重覆盖）' : ''));
    }
    problems.push('判据 = 每条非空 `acceptance` **≥1 条以该 subtask id 为键的接住行**；'
      + '**不是**断言条数比较（三行同名断言重复 ≠ 接住）');
    problems.push('corpus 面 = settle note（接住行 ' + notePairs.length + ' 条）∪ '
      + 'audit/gap-list.*（在场 ' + gap.files.length + ' 个文件）');
    if (waiverRejected === 'empty-reason') {
      problems.push('note 含 `acceptance-waiver:` 但理由为空 ⇒ **不构成人工推翻**（理由必须非空）');
    }
    for (const p of corpusProblems) problems.push('corpus 读取问题（不静默）：' + p);
    return {
      ...base,
      ok: false,
      // 码以**行内字符串字面量**形态出现（`code: 'GATE_…'`）。**禁**改成标识符/常量引用：
      //   依据已退役：`scripts/check-vocab-counts.mjs` 已于 2026-12-01（批 `punky-slim-retire-20261201` ·
      //   用户裁决 P-09）退役并**已归档**到 `scripts/_archive/punky-slim-retire-20261201/`；其守护面
      //   「发射码 ⊆ 词表」当前**无任何机检守护**（口径与代价见 `test/accept-pack2-vocabulary.test.js:205-214`）。
      //   约束语义**照旧成立**：字面量直陈才可被 grep 与人工审查逐处认出；若将来复活机检或改人工核，
      //   常量间接会让码在扫描面不可见（假绿）。
      code: 'GATE_ACCEPTANCE_UNCOVERED',
      uncovered,
      uncoveredDetail,
      covered,
      acceptance: judged,
      waiver: null,
      waiverRejected,
      problems,
      corpusProblems,
    };
  }

  return { checkAcceptanceCoverage, gapViewOf };
}
