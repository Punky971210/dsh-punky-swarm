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
      // 码以**行内字符串字面量**形态出现（`code: 'GATE_…'`）—— 这是 `scripts/check-vocab-counts.mjs`
      //   唯一的发射位识别形态（`CODE_LITERAL_RE`）。**禁**改成标识符/常量引用：那样该码对机检不可见，
      //   「发射码 ⊆ 词表」会假绿（E1 实测：常量形态报缺口 0）。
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

  return { checkAcceptanceCoverage };
}
