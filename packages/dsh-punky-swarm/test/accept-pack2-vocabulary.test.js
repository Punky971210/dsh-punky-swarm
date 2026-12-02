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

// test/accept-pack2-vocabulary.test.js —— 批 `punky-iter-a-20261024` · **pack2 验收套件**（lane `t1-tests`）
// ─────────────────────────────────────────────────────────────────────────────
// 判据来源 = `plan/p2-taskpack-2.md` 的 `## 验收标准`（AC-1..AC-12），逐条一对一编号 `AC-pack2-N`。
//
// 只读纪律：
//   · 本件**不改**任何仓内文件；夹具（词表 / 团队资产 / 产物）一律落 `os.tmpdir()`。
//   · **禁跑** `npm run build` / `npm test`（build 窗口归 pack2 coder；tester 只在单文件粒度跑 `node --test`）
//     —— 原注曾称「读 TS build 产物是本件判据的一部分（原 AC-10）」——该表述**已订正**：该 AC 已随
//        「取消 TS 双载体」一并取消，本件**不**再以任何 TS 产物为判据（2026-12-01 批
//        `punky-slim-exec-20261201` · D-09；三枚指向 contracts.* 的路径常量亦随之删除）。
//   · 执行方式：`node --test test/accept-pack2-vocabulary.test.js`
//
// 独立计算原则（对齐 `scripts/evidence-guard.mjs:44`「禁写期望值」）：
//   集合类判据**本件自行运行期计算**，不读任何生产脚本的自报结论，以免「脚本自证自己」。
//
// 【2026-12-01 · 批 `punky-slim-retire-20261201` / lane `e4-p09` · P-09 退役处置】本件原有三处依赖已随退役移除：
//   · `scripts/check-vocab-counts.mjs`（266 行机检）已**归档**至 `scripts/_archive/punky-slim-retire-20261201/`；
//   · `lib/state/vocabulary.js` 的 `gateCodeKnown`（零生产消费导出）与词表 **72 条 `kind:'gate'` 条目**已删。
//   处置口径（唯一不变式：只移除对已删对象的依赖，不顺带削弱其他判定力）：
//     · `AC-pack2-1` 改判**退役形态不变式**（在役面与归档本恰一在场：皆无 = 直接删除、皆有 = 退役未落地）；
//     · `AC-pack2-2` 的判据对象（脚本 exit 0 ＋ 发射码 ⊆ 词表）整体消失 ⇒ **整例删除并留痕**（不改成空断言）；
//     · `AC-pack2-5/8` 的 gate 分支改落在**仍在役的 reason 判定面**（同一判定单点 `reasonTokenKnown`，
//       阳性对照与空表两态一字未减）；`AC-pack2-9` 的脚本半删除，`test/` 侧「counts 不当真值」半原样保留。
//   ⚠ 代价（用户已决、知情接受）：自本批起「发射码 ⊆ 词表」**不再有任何机检守护**。
//
// 四态纪律：每条用例正文首行写明**失败条件**；`AC-pack2-1` 的「改前 RED」是时点读数（本件只能断言其机制在场），
//   真实读数由 exec 报告原样贴出。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { createGates } from '../lib/state/gates.js';
import {
  VOCABULARY_REL, loadVocabulary, reasonTokenKnown,
} from '../lib/state/vocabulary.js';
import { writeSyntheticTeam } from './helpers/team-fixture.mjs';

const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// 【2026-11-15 删除】原 `const REPO_ROOT = path.resolve(PKG_ROOT, '..', '..');` ——
//   唯一使用者是 `AC-pack2-12` 的 `git status` 调用（该例已按用户裁决 Q-1=B 整例删除）⇒ 孤儿常量，一并移除。
// 【本批删除】原 `const BASELINE = 'bfb9b0c';` —— 全文件**零引用**（`grep -c BASELINE` = 1，即定义行本身），
//   属死常量；且它误导读者以为本件「锚历史基线字节」（本件的窗口判据在 `AC-pack2-12`，与 bfb9b0c 无关）。
//   删除性检验：零引用 ⇒ 不承载任何判据；删后本件 12/12 仍绿（见 progress/02）。
const VOCAB_JSON_REL = 'lib/state/vocabulary.json';
// 【TR1 出清后删除】原 `const VOCAB_JS_REL = 'lib/state/vocabulary.js';` —— AC-8 改为行为面后**零引用**
//   （读源码文本的路径已不再需要）；留着会误导读者以为本件仍在数注释字面。删后本件 12/12 仍绿。
/** P-09 退役前的机检路径（**absence 锁**：在役面必须已无此件）。 */
const RETIRED_SCRIPT_REL = 'scripts/check-vocab-counts.mjs';
/** 退役落点：**归档而非删除**（可直接 `git checkout` 复活）。 */
const ARCHIVED_SCRIPT_REL = 'scripts/_archive/punky-slim-retire-20261201/check-vocab-counts.mjs';
const BATCH_ARTIFACTS = process.env.PUNKY_BATCH_ARTIFACTS
  ?? path.join('C:\\', 'Users', 'Administrator', '.dsh', 'punky-preset', 'sessions',
    'aa_8dbc24d193cde729_sess_Io1QHlQjQQDFxw', 'artifacts', 'punky-iter-a-20261024');

const TMP = [];
test.after(() => { for (const d of TMP) fs.rmSync(d, { recursive: true, force: true }); });
const mkTmp = (prefix) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), prefix)); TMP.push(d); return d; };

const absOf = (rel) => path.join(PKG_ROOT, ...rel.split('/'));
const readRel = (rel) => fs.readFileSync(absOf(rel), 'utf8');
const existsRel = (rel) => fs.existsSync(absOf(rel));

/** K-1 的 12 码（`plan/p2-taskpack-2.md` 原文逐字）。 */
const K1_CODES = [
  'GATE_COMPLETE_NO_TIER', 'GATE_EXIT_NO_DECLARATION',
  'GATE_LANE_LAYER_MISSING', 'GATE_LANE_NOT_IN_PLAN',
  'GATE_NO_DECLARATION', 'GATE_ORPHAN_PRODUCT',
  'GATE_PAIRING_CARDINALITY_DRIFT', 'GATE_PLAN_NO_DECLARATION',
  'GATE_ROLE_ASSEMBLY_MISSING', 'GATE_ROLE_INVALID',
  'GATE_ROLE_MANAGER_AS_LANE', 'GATE_STANDALONE_UNJUSTIFIED',
];

/** p1 §2.4「仅标识符（非码）」30 项（逐字抄自 `plan/p1-recon.md` §2.4 该行）。 */
const IDENTIFIER_ONLY = [
  'GATE_ASSEMBLY_', 'GATE_AUDIT_CONTRACT_', 'GATE_CLASS', 'GATE_COMPLETE_', 'GATE_COMPLETE_BLOCKED',
  'GATE_CONCURRENCY_BLOCKED', 'GATE_CONTRACT_MISSING', 'GATE_DEGRADE', 'GATE_DIFFICULTY_',
  'GATE_DISPATCH_', 'GATE_ESCAPE', 'GATE_EXIT_BLOCKED',
  'GATE_MANAGER_', 'GATE_MANAGER_NOT_RAISED', 'GATE_MANAGER_ROSTER_GAP', 'GATE_NEEDHUMAN_BLOCKED',
  'GATE_R', 'GATE_RO', 'GATE_ROLE_', 'GATE_ROW_HEADROOM', 'GATE_SCRIPT_SHA_RE', 'GATE_SIG_',
  'GATE_SIG_DUPLICATE', 'GATE_TARGET_BLOCKED', 'GATE_TARGET_PASSED', 'GATE_TEAMS_ROOT_',
  'GATE_TEAM_ASSET_', 'GATE_X_RE', 'GATE_X_Y',
];

// ── 独立解析：词表 / 退役锁 ──────────────────────────────────────────────────
//
// 【P-09 退役删除】原 `emittedCodes()`（自行扫源件面取 `code:` ∪ `throw new Error(` 字面量，
//   用于 AC-pack2-2 独立复算「发射码 ∖ 词表」）已删除：词表不再登记 `kind:'gate'` 条目 ⇒ 该复算
//   在空册下缺口恒 = 全部发射码（判据对象消失，非放宽）。面单点 `scripts/lib/source-face.mjs`
//   的独立消费方仍在 `test/ts-gate-face.test.js`（同一件继续判面集合相等）。

function vocabEntries() {
  return JSON.parse(readRel(VOCAB_JSON_REL)).entries ?? [];
}
const vocabCodes = (kind) => new Set(vocabEntries().filter((e) => !kind || e.kind === kind).map((e) => e.code));

/**
 * 解析报告文本的「逐码说明」面 ⇒ 被点名的码集合（`AC-pack2-7` 的两条报告类判据共用）。
 *
 * 【批 punky-criteria-trim-20261201 · lane e1-text · F1 改造站点 `:331`/`:345`（Leader 裁 Q-P05-2 = B）】
 * 原形态是 `report.includes(<码>)` 全文子串匹配：判「字面出现过」，拿不到「缺哪几码」的结构化读数。
 * 改为先解析出码集合（反引号包裹 或 独立成词的大写下划线码）再断集合差 —— 判据对象不变。
 */
function documentedCodesOf(report) {
  const out = new Set();
  for (const m of String(report).matchAll(/`([A-Z][A-Z0-9_]{2,})`/g)) out.add(m[1]);
  for (const m of String(report).matchAll(/(?:^|[^A-Za-z0-9_])([A-Z][A-Z0-9_]{2,})(?![A-Za-z0-9_])/g)) out.add(m[1]);
  return out;
}

/** 退役锁的 35 码（从用例文件 `test/retired-locks.test.js` 的 `const RETIRED_CODES = [ … ];` 原文提取；
 *  本件只读它、不改它。原 `test/retired-codes-lock.test.js` 已按批 `punky-slim-exec-20261201` D-08 并入该件）。 */
function retiredCodes() {
  const text = readRel('test/retired-locks.test.js');
  const start = text.indexOf('const RETIRED_CODES = [');
  assert.ok(start >= 0, 'retired-locks 内找不到 RETIRED_CODES');
  const end = text.indexOf('];', start);
  assert.ok(end > start, 'RETIRED_CODES 数组未闭合');
  return new Set([...text.slice(start, end).matchAll(/['"]([A-Z][A-Z0-9_]*)['"]/g)].map((m) => m[1]));
}

/** 子进程 env：剥掉「本进程作为 `--test` 子上下文」时注入的变量，
 *  否则被 spawn 的 `node --test` 会改走 TAP 通道 ⇒ `ℹ tests/pass/fail` 摘要行读不到（实测踩过）。 */
function childEnv() {
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (k.startsWith('NODE_TEST_')) delete env[k];
  return env;
}

function runNodeTest(files) {
  const r = spawnSync(process.execPath, ['--test', ...files], { cwd: PKG_ROOT, encoding: 'utf8', env: childEnv() });
  const out = (r.stdout ?? '') + (r.stderr ?? '');
  const num = (label) => {
    const m = new RegExp('^\\s*(?:ℹ|#)\\s*' + label + '\\s+(\\d+)\\s*$', 'm').exec(out);
    return m ? Number(m[1]) : null;
  };
  return { status: r.status, out, tests: num('tests'), pass: num('pass'), fail: num('fail') };
}

// ── 夹具：临时包根（flows 声明根 + 词表根 = `createGates` 的两个 DI 缝）──────────

function mkPkg() {
  const p = mkTmp('accept-p2-pkg-');
  fs.mkdirSync(path.join(p, 'presets'), { recursive: true });
  return p;
}

const SESS = 'sess-accept-p2';
const TEAM = 'accept-p2-team';

function writeTeam(pkg) {
  return writeSyntheticTeam(pkg, TEAM, {
    team: TEAM,
    layers: { plan: { roles: ['designer'], skills: { designer: ['dev-designer'] } } },
    flows: {
      plan: {
        produce_field: 'produce',
        entry_requires: [],
        contract: {
          artifact_globs: ['plan/*spec.md'],
          required_sections: ['## 概述\n- x\n## 问题\n- x\n## 方案\n- x\n## 需求\n- x\n## 验收标准', '## 约束'],
        },
      },
      exec: { produce_field: 'outputs', entry_requires: ['consume'] },
      audit: {
        produce_field: 'produce',
        entry_requires: ['consume'],
        audit_contract: { criteria_from: 'plan/**', consumes_required: ['plan/', 'exec/'], verdict: ['pass', 'skip'] },
      },
    },
  }, { filename: 'team-asset.yml' });
}

function seedVocab(pkg, entries) {
  const abs = path.join(pkg, ...VOCABULARY_REL.split('/'));
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, JSON.stringify({
    $schema: 'dsh-punky-swarm/vocabulary@2',
    meta: { version: 1, updated: '2026-10-24', counts: { gateCodes: 0, reasonTokens: 0 } },
    // `sources` 是 schema 必检面（`checkSources`：id/path/line/note 四项齐、path 须在**真包根**在场）
    sources: [{ id: 'gate-entry', path: 'lib/state/gates.js', line: 1, note: 'GATE_* 拒码面（Entry 门）' }],
    entries,
  }, null, 2), 'utf8');
  return abs;
}

function writeArt(state, batchId, rel, content) {
  const abs = path.join(state, 'sessions', SESS, 'artifacts', batchId, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content, 'utf8');
  return abs;
}

const batchOf = (tasks) => ({
  batchId: 'b1', team: TEAM, createdAt: '2026-10-24T00:00:00.000Z', lanes: {}, events: [], wavePlan: [{ wave: 1, tasks }],
});

// ═══════════════════════════════════════════════════════════════════════════════
// AC-1（P-09 退役後形态）机检脚本「退役 ⇒ 归档」不变式：在役面与归档本**恰一**在场
// ═══════════════════════════════════════════════════════════════════════════════
test('AC-pack2-1 `check-vocab-counts.mjs` 退役不变式：在役面与归档本恰一在场（退役≠删除）', () => {
  // 【2026-12-01 · P-09】原判据 = 「脚本在场且两条职责齐备」（读源码验 `code:` / `throw new Error` / `.d.ts` /
  //   `node_modules` 四处）。词表 72 条 gate 条目退役後，该脚本所判的「发射码 ⊆ 词表」已无判据对象
  //   ⇒ 判据改判**退役动作本身的形态**，且写法对「退役前 / 退役後」两态同时成立（不在本 lane 中间步骤制造假红）：
  //   · 在役面有件 XOR 归档本有件 —— 两件皆无 = 被**直接删除**（用户裁决明令退役≠删除，禁）；
  //     两件皆有 = 退役未落地（在役面残留）。
  // 失败条件：脚本被直接删除（归档本缺失）/ 归档后又回生到 `scripts/`（两件皆在）。
  const inService = existsRel(RETIRED_SCRIPT_REL);
  const archived = existsRel(ARCHIVED_SCRIPT_REL);
  assert.equal(inService !== archived, true,
    `退役形态非法：在役面在场=${inService}｜归档本在场=${archived}`
    + '（须恰一在场 —— 皆无 = 直接删除；皆有 = 退役未落地）');
});

// ═══════════════════════════════════════════════════════════════════════════════
// 【2026-12-01 · P-09 · AC-2 整例删除】
//   `AC-pack2-2` 原判两件事：① `node scripts/check-vocab-counts.mjs` exit 0；② 本件独立复算「发射码 ∖ 词表」= ∅。
//   72 条 `kind:'gate'` 词条退役後，任何真实发射码都必然落在词表之外（缺口恒 = 全部发射码）⇒ ② **不可判**；
//   ① 的载体（脚本）已归档 ⇒ 也不可判。判据对象整体消失，按「不拿删测试掩盖」的口径**显式删除并留痕**，
//   不改成一条看似通过的空断言。
//   ⚠ 代价（用户已决、知情接受）：自本批起**「发射码 ⊆ 词表」不再有任何机检守护** —— 新增 `GATE_*` 码
//     既不会被要求登记，也不会因为未登记而被点名。面单点 `scripts/lib/source-face.mjs` 的车轮不打滑：
//     它仍被 `test/ts-gate-face.test.js`（面集合相等）与 `test/retired-locks.test.js` 消费。
// ═══════════════════════════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════════════════════════
// AC-3 底料 = union 成员（**双向**）＋ 12 码在 union 内
// ═══════════════════════════════════════════════════════════════════════════════
test('AC-pack2-4 词表 code 集 ∩「仅标识符」清单 = ∅（清单自检：无重复 / 形态合法 / 判别力 / 下界棘轮 ≥ 30）', () => {
  // 失败条件：任一把标识符/正则名/前缀灌进词表（= 给非码开白，R-02）。
  //   注：本断言在「空词表」时**天然为真**（惰性通过）——空表的**非空性**由 `lib/state/vocabulary.js`
  //   的 `validateVocabulary`（`:216-219`：空数组属于合法形态，但语义 = 全部 token 未登记 ⇒ 全拒，不是放行）
  //   承担；其**行为面**补强责任在本文件内实存的 `AC-pack2-8`（`:381` 空表 vs 非空表两态断言）。二者必须同绿。
  const codes = vocabCodes();
  // 交集判定抽成**可喂入任意集合**的函数：既用于真词表，也用于下面的鉴别力自证。
  const intersect = (set) => IDENTIFIER_ONLY.filter((id) => set.has(id)).sort();
  const hit = intersect(codes);
  assert.deepEqual(hit, [], `词表含「仅标识符」项（禁）：${JSON.stringify(hit)}`);

  // ── 清单自检：原写法是 `IDENTIFIER_ONLY.length === 30`（规模精确等值 —— 它同时咬「少抄」与「合法补项」两件事）。 ──
  //    现改为「三条不变量 ＋ 一条下界棘轮」并存：不变量兜住重复/形态/判别力，棘轮**只**兜「不得静默少抄」。
  // ① 无重复：重复项会让交集检查重复计，掩盖真实覆盖
  const dup = [...new Set(IDENTIFIER_ONLY.filter((id, i, arr) => arr.indexOf(id) !== i))].sort();
  assert.deepEqual(dup, [], `清单不得有重复项：${JSON.stringify(dup)}`);
  // ② 形态合法：拼写噪声会让「不在词表」恒真 ⇒ 假绿
  const malformed = IDENTIFIER_ONLY.filter((id) => !/^GATE_[A-Z0-9_]*$/.test(id));
  assert.deepEqual(malformed, [], `清单每项须为 \`GATE_[A-Z0-9_]*\` 形态：${JSON.stringify(malformed)}`);
  // ③ 判别力自证：把清单首项喂进「伪词表」必须被点名。
  //    ⇒ 若 `intersect` 被改成恒空（判据失效），本条立刻红；也顺带保证清单**非空**。
  assert.deepEqual(intersect(new Set([IDENTIFIER_ONLY[0]])), [IDENTIFIER_ONLY[0]],
    '交集检查须能点名被塞入词表的项（否则 AC-pack2-4 恒绿 = 无鉴别力）');
  // ④ 下界棘轮（单调棘轮）：只锁「不得静默少抄」，允许将来补项。
  //    **下界来源**：本清单在仓内的唯一载体就是本文件（无第二真源可对齐），其建立时的规模为 **30 项**
  //    （逐字转录自 recon §2.4 该行）；**W4 `codename` 有 1 项转正**（`GATE_DIFFICULTY_CHANNEL_UNRESOLVED` 已登记词表 ⇒ 不再是「仅标识符」）⇒ 下界同步 30 → **29**。
  //    语义：`28 >= 29` 为假 ⇒ **删项必红**；`30 >= 29` 为真 ⇒ 合法补项不红（这正是本件要的「只拆咬合法改动的那一半」）。
  assert.ok(IDENTIFIER_ONLY.length >= 29,
    `清单不得少于下界 29 项（现 ${IDENTIFIER_ONLY.length} 项）：本清单是仓内唯一载体，少抄一项会让交集检查静默变弱`);
  process.stdout.write(`[AC-pack2-4] 清单=${IDENTIFIER_ONLY.length}（下界 29）｜词表命中=${JSON.stringify(hit)}\n`);
});

// ═══════════════════════════════════════════════════════════════════════════════
// AC-5 负例：未登记 token **必拒**（Q-D 的核心风险面）
// ═══════════════════════════════════════════════════════════════════════════════
test('AC-pack2-5 负例：未登记 token 必拒 —— 判定单点 ＋ 命令门 C3 端到端，含同输入阳性对照', () => {
  // 【2026-12-01 · P-09】gate 分支改落在**仍在役的 reason 判定面**（`reasonTokenKnown`）：`gateCodeKnown`
  //   已作为零消费导出删除、词表零 gate 条目 ⇒ 「未登记 gate code 必拒」无对象可测。判定结构（负例 ＋
  //   同夹具阳性对照 ＋ C3 端到端三件套）与断言强度一字未减，只是被检 kind 换成 reason。
  // 失败条件：
  //   ① 未登记 token 被判 known（= 拦截没生效，词表形同虚设）；
  //   ② 已登记 token 亦被判 unknown（= 拦过头，会误拒全部合法产物）；
  //   ③ 产物声明未登记 `reason:` token 时命令门不返回 GATE_TOKEN_UNKNOWN（= 「转拦截」未落到门禁面）。
  const PROBE = 'accept_suite_unregistered_probe';
  // ① 真仓词表：探测 token 必未登记（当前交付词表零条目 ⇒ 任何 token 都未登记）
  assert.equal(reasonTokenKnown(PROBE).known, false, '未登记 token 不得被判 known：' + PROBE);
  // ② 阳性对照（临时根）：同判据、同形状，只让「是否登记」不同 ⇒ 证明拒绝是**针对性**的
  const okPkg = mkPkg();
  seedVocab(okPkg, [{
    id: 'reason-accept-fixture-ok', code: 'accept_fixture_ok', label: '夹具：已登记 token',
    kind: 'reason', enabled: true, since: '0.5.3',
  }]);
  assert.equal(reasonTokenKnown('accept_fixture_ok', { root: okPkg, force: true }).known, true,
    '同夹具下已登记 token 须被判 known（阳性对照）');
  assert.equal(reasonTokenKnown(PROBE, { root: okPkg, force: true }).known, false,
    '同夹具下未登记 token 仍须被判 unknown（排除「一律 unknown」的假拦截）');
  // ③ 端到端：命令门 C3（产物声明未登记 reason token ⇒ GATE_TOKEN_UNKNOWN）
  const pkg = mkPkg();
  writeTeam(pkg);
  seedVocab(pkg, [{
    id: 'reason-known-fixture', code: 'known_fixture_token', label: '夹具：已登记 reason',
    kind: 'reason', enabled: true, since: '0.5.3',
  }]);
  assert.equal(loadVocabulary({ root: pkg, force: true }).ok, true, '夹具词表须 schema 自洽（否则 C3 走 fail-open，测出假绿）');
  const state = mkTmp('accept-p2-state-');
  const g = createGates(state, { flowsRoot: pkg, vocabularyRoot: pkg });
  writeArt(state, 'b1', 'exec/e1.md', 'out\nreason: never_registered_token\n');
  const b = batchOf([{ id: 'e1', layer: 'exec', consume: ['plan/spec.md'], outputs: ['exec/e1.md'] }]);
  const r = g.checkCommandGate(SESS, 'b1', b, 'e1');
  assert.equal(r.ok, false, '未登记 token 须被拒：' + JSON.stringify(r));
  assert.equal(r.code, 'GATE_TOKEN_UNKNOWN', '拒码须恒为 GATE_TOKEN_UNKNOWN：' + JSON.stringify(r));
  assert.equal(r.token, 'never_registered_token');
  process.stdout.write(`[AC-pack2-5] C3 回显 code=${r.code} token=${r.token} source=${r.source}\n`);
});

// ═══════════════════════════════════════════════════════════════════════════════
// AC-6 正例：存量 token 不被误拒 ＋ 两个词表测试文件全 pass
// ═══════════════════════════════════════════════════════════════════════════════
test('AC-pack2-7 退役锁 GREEN；词表∩退役锁可算且逐码有理由；两枚幽灵码各有显式归属', (t) => {
  // 失败条件：锁用例回归（退役码回生）/ 交集非空却无理由（两本账）/ 幽灵码被悄悄漏掉（R-09、R-14 要求「禁悄悄漏掉」）。
  const r = runNodeTest(['test/retired-locks.test.js']);
  assert.equal(r.status, 0, '退役锁须仍 GREEN；尾部输出：\n' + r.out.slice(-800));
  const retired = retiredCodes();
  const codes = vocabCodes();
  const inter = [...codes].filter((c) => retired.has(c)).sort();
  const reportPath = path.join(BATCH_ARTIFACTS, 'exec', 'e2-vocab.md');
  const reportOnDisk = fs.existsSync(reportPath);
  // 【2026-10-25 CI 修复】批次产物是**会话态**（`PUNKY_BATCH_ARTIFACTS`，默认指向某个本机 session 目录），
  //   干净检出 / CI runner 上不存在。原写法把「报告不在场」直接判红 ⇒ CI 必红（Linux CI 实测红）。
  //   正确处置：报告不在场 = 该环境**不可核**（不是不合格）⇒ 逐项留痕 + 只退掉「报告内容」类断言，
  //   结构性断言（退役锁 GREEN、交集可算、幽灵码登记态）照常执行，不静默丢失守卫面。
  if (!reportOnDisk) {
    t.diagnostic('批次产物不在场（' + BATCH_ARTIFACTS + '）⇒ 「报告内逐码理由 / 幽灵码书面说明」类断言本环境不可核；'
      + '结构性断言（锁 GREEN / 交集可算 / 登记态）仍已执行。用 PUNKY_BATCH_ARTIFACTS 指向该批产物可补核。');
  }
  if (inter.length > 0 && reportOnDisk) {
    const report = fs.readFileSync(reportPath, 'utf8');
    // 【批 punky-criteria-trim-20261201 · lane e1-text · F1 改造站点 `:331`（Leader 裁 Q-P05-2 = B：改造，
    //   不整件退役）】原形态是逐码 `report.includes(c)` 全文子串匹配 —— 只判「字面出现过」，拿不到缺口
    //   结构化读数。⇒ 改为**先解析报告结构（码集合）再断言集合差**：判据对象（逐码书面说明、禁口头说明）
    //   与治理价值不变，失败时可点名缺哪几码。
    const documented = documentedCodesOf(report);
    const missing = inter.filter((c) => !documented.has(c));
    assert.deepEqual(missing, [],
      '交集码须在报告内逐码点名说明（禁口头说明）；缺=' + JSON.stringify(missing)
      + '；报告已点名=' + JSON.stringify([...documented].sort()));
  } else if (inter.length > 0) {
    t.diagnostic('交集非空 ' + JSON.stringify(inter) + '，但报告不在场 ⇒ 逐码理由未核（不计通过，亦不判红）。');
  }
  // 两枚幽灵/不可达码：登记（enabled:false ＋ note）或明确不登记并给理由
  // 【2026-12-01 · 批 `punky-slim-boundary-20261201`（P-08）】原判据含「`deprecatedIn` 须为非空字符串」——
  //   该列已从词表删除 ⇒ 判据收为「`enabled:false` ＋ note 非空」。当前交付词表 `entries` 为空 ⇒ 本分支走
  //   `t.diagnostic`（不判红），但保留旧条件会让下一读者以为该列还在。
  const report = reportOnDisk ? fs.readFileSync(reportPath, 'utf8') : '';
  // 【F1 改造站点 `:345`】`report.includes(ghost)` ⇒ 报告码集合成员判定（同上，解析后断集合）
  const documentedCodes = documentedCodesOf(report);
  for (const ghost of ['GATE_MANAGER_NOT_RAISED', 'GATE_EXIT_MISSING_PLAN']) {
    const entry = vocabEntries().find((e) => e.code === ghost) ?? null;
    const registered = entry !== null && entry.enabled === false
      && typeof entry.note === 'string' && entry.note.trim().length > 0;
    const documented = documentedCodes.has(ghost);
    if (!reportOnDisk && !registered) {
      t.diagnostic(ghost + ' 既未登记、报告又不在场 ⇒ 归属本环境不可核（不计通过）。');
      continue;
    }
    assert.ok(registered || documented,
      `${ghost} 须有显式归属：登记为 enabled:false＋note，或在 exec/e2-vocab.md 明确说明不登记的理由`);
  }
  process.stdout.write(`[AC-pack2-7] 退役锁=${retired.size} 码｜词表∩退役锁=${inter.length}：${JSON.stringify(inter)}｜报告在场=${reportOnDisk}\n`);
});

// ═══════════════════════════════════════════════════════════════════════════════
// AC-8 `vocabulary.js` 注释订正（R-03：空表 ⇒ 全拒，非放行）
// ═══════════════════════════════════════════════════════════════════════════════
test('AC-pack2-8 空表语义（**行为面**）：已登记表 known:true ／ 空表副本 known:false（空表不是放行）', () => {
  // 【TR1 出清 · 2026-11-01】原断言读的是**注释文本**（`src.match(/空表/)` ≥1、旧表述 = 0）。
  //   变异实测（副本 + 读路径重定向；真仓 lib 零改动）：
  //     · 改实现「空表 ⇒ 全放行」而注释一字不动 ⇒ 旧断言**仍绿**（J-1：不保护行为）
  //     · 只改注释措辞、实现不动 ⇒ 旧断言**变红**（J-2：实际在测文本）
  //   ⇒ 改为钉**实际判定结果**（两态）：已登记词表 ⇒ known:true；只把 entries 换成 [] 的副本 ⇒ known:false。
  // 【2026-12-01 · P-09】态①原取「真仓词表里的 gate 样例」——交付词表现在是空表（72 条 gate 词条已退役），
  //   再无样例可取 ⇒ 态① 改用**同形状临时夹具**（一条 reason 词条）。判定对象（空表 vs 非空表的行为分档）
  //   与强度一字未变，只是样例来源从交付物改为夹具。
  const root1 = mkPkg();
  const abs = seedVocab(root1, [{
    id: 'reason-sample-token', code: 'sample_reason_token', label: '夹具：样例 token',
    kind: 'reason', enabled: true, since: '0.6.0',
  }]);
  // 态①（对照态）：同 schema/meta/sources，entries 含该条 ⇒ known:true（防「恒拒」把本判据变恒真）
  assert.equal(reasonTokenKnown('sample_reason_token', { root: root1, force: true }).known, true,
    '非空表下已登记 token 必须 known:true（对照态）');

  // 态② 空表副本（**保留 schema/meta/sources，仅 entries: []**）⇒ known:false（全拒档）
  const doc = JSON.parse(fs.readFileSync(abs, 'utf8'));
  doc.entries = [];
  fs.writeFileSync(abs, JSON.stringify(doc, null, 2), 'utf8');
  const load = loadVocabulary({ root: root1, force: true });
  assert.equal(load.ok, true,
    '空表本身必须**合法**（否则测到的是「词表不可用 ⇒ fail-open」那档，两档会互读）；problems='
    + JSON.stringify(load.problems ?? []));
  assert.equal(reasonTokenKnown('sample_reason_token', { root: root1, force: true }).known, false,
    '**空表 ⇒ 全拒**：空表不是放行（若实现把空表当放行 ⇒ 本断言必红）');
});

// ═══════════════════════════════════════════════════════════════════════════════
// AC-9 `meta.counts` 未被升为判据（K-6 硬）
// ═══════════════════════════════════════════════════════════════════════════════
test('AC-pack2-9 `test/` 内无「counts vs 数值」真值比对', () => {
  // 【2026-12-01 · P-09】原用例判两件事：①机检脚本对 counts 零判定性引用；②test/ 内无 counts 与字面数值
  //   的真值比对。判据对象 ① 的载体（该脚本）已归档 ⇒ 只保留 ②（活面）。①的结论性事实随归档一同消失，
  //   不再有机检面 —— 与「词表规模真值机检退役」同一代价（用户已决、知情接受）。
  // 失败条件：拿 counts 当真值判据（⇒ 邻居 lane 合法增条目即误红，造出必假红的第二真源）。
  //   口径（判据对象 = **判定性引用**，不是「出现过 counts」）：`counts`（可带 `.key`）紧邻比较符
  //   且右侧是**字面数值** ⇒ 命中；日志文本（打印/形状读）不算。
  const bad = [];
  const walk = (dir) => {
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, d.name);
      if (d.isDirectory()) { walk(p); continue; }
      if (!d.name.endsWith('.test.js') && !d.name.endsWith('.mjs')) continue;
      const lines = fs.readFileSync(p, 'utf8').split(/\r?\n/);
      lines.forEach((line, i) => {
        if (!/counts/.test(line)) return;
        if (/\bcounts(?:\.\w+)?\s*(?:===|!==|==|!=)\s*\d/.test(line) || /\d\s*(?:===|!==|==|!=)\s*[^\n]{0,20}\bcounts\b/.test(line)) {
          bad.push(`${path.relative(PKG_ROOT, p)}:${i + 1}: ${line.trim()}`);
        }
      });
    }
  };
  walk(path.join(PKG_ROOT, 'test'));
  assert.deepEqual(bad, [], 'test/ 内出现 counts 与字面数值的真值比对（禁）：' + JSON.stringify(bad));
});

// ═══════════════════════════════════════════════════════════════════════════════
// 【2026-11-15 用户裁决 Q-1=B · AC-pack2-12 整例删除】
//   本例原判两件事：① `baselines/ docs/ reports/` 零未提交变更（**文档目录守卫**）；
//   ② 每行脏项须落在已知面内（`FACE_RULES` 前缀分类 + `RELEASE_RE` 发行面）。
//   前一轮我只删了 ① 而保留 ②（理由：② 判的是「脏项摆在哪个目录」，不读文档内容、也不限文档目录，
//   属通用写域治理）；用户复核后裁定**整例删除**，② 一并移除 —— 本文件按此执行。
//
//   ⚠ 代价（已知并接受）：往后往仓里摆一个不属于任何已知面的新目录 / 新文件（例如新建 `tooling/`）
//     **不再有任何机检提醒**，写域归属全靠 review / audit 人工把关。
//   ⚠ 连带孤儿清理（均只被本例使用）：`FACE_RULES` / `FACE_ORDER` / `KNOWN_FACES` / `RELEASE_RE` /
//     `classifyFace` / `REPO_ROOT`。`spawnSync` 仍被 `runNodeTest`（AC-pack2-7）使用，导入保留。
// ═══════════════════════════════════════════════════════════════════════════════

