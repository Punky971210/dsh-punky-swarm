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

// 运行基线判定（批 `punky-run-baseline` · lane `e3-decide` · 规格 `plan/00-run-baseline.md` §四）。
//
// ── 存在理由（audit `GAP-A1-02` 的处置）───────────────────────────────────────────────────────
// 「唯一判定点」原本有**两份实现**，且已分歧三处：
//   ① `scripts/dev/baseline-capture.mjs`（`--check` 面）与 `test/baseline-run-freshness.test.js`
//      （守卫 B-3/B-5/B-7 面）各一份 `decideBaselineExitCode`；
//   ② 一侧缺坐标 ⇒ 2（`COORD_UNMEASURED`），另一侧 ⇒ `continue` 跳过（判不出 2）；
//   ③ 不可测量通道不同名（`observed.unmeasurable[].level` 对象 vs `observed.unmeasured[]` 字符串），
//      等式校验面也不同（一侧校两侧、一侧只校一侧）。
// 两份实现一旦继续分化，就会出现「CLI 判 2、门禁判 0」这类**两套都合法**的静默错判 —— 正是规格 §二 /
// P-1 反复点名的形态（该规格已为 `registrySha256` 立了单实现点纪律，判定函数当时漏了）。
// 因此本件把判定序与配套纯函数收为**唯一实现**，两个消费面都只 `import`，
// **禁**保留副本或「兼容实现」（与 `registrySha256` 同一纪律，规格 R-3 / GAP-A1-02 建议处置）。
//
// ── 纯函数纪律（AC-5）───────────────────────────────────────────────────────────────────────
// 本件**不** import `node:fs`、不读盘、不看环境变量、不取时钟。唯一的 import 是
// `scripts/dev/test-chain.mjs#classifyFailNames`（名集边界匹配的既有单一实现点，规格 C-5：只消费不改写）。
//
// ── 判定序（**不可调换**，C-4）───────────────────────────────────────────────────────────────
//   序 1 基线文件不存在 ……………………………………………… 2 BASELINE_ABSENT
//   序 2 不可解析 / schema 不认 / 缺必填键 / 内部不自洽 …… 2 BASELINE_UNREADABLE
//   序 3 坐标（先于名集）…………………………………………… 2 BASELINE_STALE（不符）/ COORD_UNMEASURED（缺）
//   序 4 任一轨读数不可得 ………………………………………… 2 TRACK_UNMEASURED
//   序 5 自洽等式破（`cases ≠ pass+fail+skipped+todo`）…… 2 TALLY_INCONSISTENT
//   序 6 新增红（`failNames − redRegistry.ids ≠ ∅`）……… 1 NEW_RED
//   序 7 轨二自身判红 ………………………………………………… 1 HOST_SELFCHECK_FAIL
//   序 8 以上皆否 …………………………………………………… 0 MATCHED（+ 逐条 stale / 逐条 advisory）
// 优先级 **2 > 1 > 0**（与 `test-chain.mjs` / `lib/tools/selfcheck.js` 同源，禁新造第四值，C-3）。
//
// ── 三处分歧的统一口径（本件的核心契约）─────────────────────────────────────────────────────
//   ① **坐标**：只有**已裁决可空**的两项（`hostHostVersion` / `hostScopeVersion`，Leader 同 Q-3 法裁决）
//      在取不到值时跳过比对（记 `COORD_UNAVAILABLE`，不阻断）；其余 5 项**缺一即 2**（`COORD_UNMEASURED`）——
//      禁拿 5/6 的相符冒充 6/6。`observed.coord` 里**没有该键**表示「本轮未观测该项」（守卫进程内只观测
//      `engineVersion` / `registrySha256`），与「观测到 null」是两件事，必须分开。
//   ② **不可测量通道**：唯一通道 = `observed.unmeasurable[]`（对象数组，与 §字段表 29 行同形）。
//      `level === 'blocking'` ⇒ 进序 4（未测量 ⇒ 2）；`level === 'advisory'` 或缺省 ⇒ **不阻断**，
//      只在序 8 逐条点名。`coord.*` 类（含裸坐标名）的未测量归序 3 管，**不**在序 4 二次判 ——
//      否则一个可空坐标会把整条链钉死在 2（正是 P-3 的死路形态）。
//   ③ **等式面**：基线与实测**两侧**都校，逐侧点名（`实测侧` / `基线侧`）；`observed` 未给 `track1` 时
//      实测侧回落到基线自身（守卫的观测面分工：进程内不实跑全量套件），此时两侧是同一份、只校一次。

import { classifyFailNames } from './test-chain.mjs';

/** 码表（与 `test-chain.mjs` / `lib/tools/selfcheck.js` 逐字同源：0/1/2，优先级 2 > 1 > 0）。 */
export const EXIT_OK = 0;
export const EXIT_RED = 1;
export const EXIT_UNMEASURED = 2;

/** 基线 schema 常量（§字段表 1 / 2 行，值固定，不来自任何外部输入）。 */
export const SCHEMA_VERSION = 1;
export const KIND = 'run-baseline';

/** 轨二 `checks` 的声明序（`lib/tools/selfcheck.js#CHECK_IDS` 同源；顺序不符即红，§字段表 16 行）。 */
export const CHECK_IDS = Object.freeze(['binding', 'registry', 'schema-compile', 'wake-path']);
export const CHECK_STATUSES = Object.freeze(['pass', 'fail', 'unmeasurable', 'skipped']);

/**
 * `unmeasurable[].level` 的取值域（本批 Leader 裁决 Q-3=A 后新增的机器可读位，三键之外的第 4 键）：
 *   `advisory` = 记录 + 豁免，**不阻断**（判定仍可给 0）；`blocking` = 进判定序 4（未测量 ⇒ 2）。
 * 缺省（无 `level` 键）= `advisory`：§字段表 29 行的原语义是「非空 ⇒ 相关项豁免 + 记录，**不**自动 2」，
 *   要阻断必须**显式**写 `blocking`。
 */
export const LEVEL_ADVISORY = 'advisory';
export const LEVEL_BLOCKING = 'blocking';

// ---------------------------------------------------------------------------
// 字段表（30 行）—— 拼装与形态校验的单一真源
// ---------------------------------------------------------------------------

const T_STRING = 'string';
const T_INT = 'integer';
const T_BOOL = 'boolean';
const T_ARRAY = 'array';
const T_OBJECT = 'object';
const T_STRING_OR_NULL = 'string|null';
const T_SHA256 = 'sha256';
const T_CHECKS = 'checks';
const T_COORD_SOURCE = 'coordSource';
const T_UNMEASURABLE = 'unmeasurable';
const T_REVERSE_CONTROL = 'reverseControl';

/**
 * 字段表（`plan/00-run-baseline.md` §字段表，30 行；`required` 列全为 ✅ ⇒ 这里即 AC-1 的逐行清单）。
 * 类型取值：string / integer / boolean / array / object / string|null / sha256 / checks /
 *   coordSource / unmeasurable / reverseControl。
 */
export const FIELD_TABLE = Object.freeze([
  { key: 'schemaVersion', type: T_INT, note: '必须 === 1' },
  { key: 'kind', type: T_STRING, note: '必须 === "run-baseline"' },
  { key: 'meta.generatedAt', type: T_STRING, note: 'ISO8601，禁比对（时钟量）' },
  { key: 'meta.generator', type: T_STRING, note: '采集器标识' },
  { key: 'meta.reason', type: T_STRING, note: '重冻事由，非空' },
  { key: 'track1.files', type: T_INT, note: 'test/*.test.js 文件数' },
  { key: 'track1.cases', type: T_INT, note: 'TAP # tests' },
  { key: 'track1.pass', type: T_INT, note: 'TAP # pass' },
  { key: 'track1.fail', type: T_INT, note: 'TAP # fail' },
  { key: 'track1.skipped', type: T_INT, note: 'TAP # skipped' },
  { key: 'track1.todo', type: T_INT, note: 'TAP # todo' },
  { key: 'track1.exitCode', type: T_INT, note: 'test-chain 链退出码' },
  { key: 'track1.failNames', type: T_ARRAY, note: '失败名集（排序去重）' },
  { key: 'track2.exitCode', type: T_INT, note: 'suite_selfcheck 退出码' },
  { key: 'track2.ok', type: T_BOOL, note: 'exitCode===0 的派生' },
  { key: 'track2.checks', type: T_CHECKS, note: '恰 4 条，顺序 = CHECK_IDS' },
  { key: 'track2.specCount', type: T_INT, note: '引擎工具 spec 数' },
  { key: 'track2.summary', type: T_STRING, note: 'id=status 空格串（纯派生）' },
  { key: 'coord.engineVersion', type: T_STRING, note: '引擎包版本' },
  { key: 'coord.registrySha256', type: T_SHA256, note: '登记名集指纹（64 位小写十六进制）' },
  { key: 'coord.casesBase', type: T_INT, note: '冻结时的用例基数' },
  { key: 'coord.hostKernel', type: T_STRING, note: '宿主外壳版本' },
  { key: 'coord.hostSpecCount', type: T_INT, note: '工具数' },
  { key: 'coord.hostHostVersion', type: T_STRING_OR_NULL, note: '真导出 defineTool 的宿主包版本' },
  { key: 'coord.hostScopeVersion', type: T_STRING_OR_NULL, note: '作用域版本；当前恒 null（Q-3=A：advisory）' },
  { key: 'coordSource', type: T_COORD_SOURCE, note: '每个非 null 坐标的取值来源串' },
  { key: 'redRegistry.ids', type: T_ARRAY, note: '冻结时的登记名集（排序）' },
  { key: 'redRegistry.count', type: T_INT, note: '=== ids.length' },
  { key: 'unmeasurable', type: T_UNMEASURABLE, note: '不可测量项显式列（空数组 = 全可测）' },
  { key: 'evidence.reverseControl', type: T_REVERSE_CONTROL, note: '有牙证据（一次留痕，不参与常态比对）' },
]);

/** 按点路径取嵌套值（不抛）。 */
export function readPath(target, dotted) {
  let node = target;
  for (const key of String(dotted).split('.')) {
    if (node === null || typeof node !== 'object') return undefined;
    node = node[key];
  }
  return node;
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.length > 0;
}

function typeMatches(value, type) {
  switch (type) {
    case T_STRING:
      return isNonEmptyString(value);
    case T_INT:
      return Number.isInteger(value);
    case T_BOOL:
      return typeof value === 'boolean';
    case T_ARRAY:
      return Array.isArray(value) && value.every((item) => typeof item === 'string');
    case T_OBJECT:
      return value !== null && typeof value === 'object' && !Array.isArray(value);
    case T_STRING_OR_NULL:
      return value === null || isNonEmptyString(value);
    case T_SHA256:
      return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
    case T_CHECKS:
      return (
        Array.isArray(value) &&
        value.length === CHECK_IDS.length &&
        value.every(
          (entry, index) =>
            entry !== null &&
            typeof entry === 'object' &&
            entry.id === CHECK_IDS[index] &&
            CHECK_STATUSES.includes(entry.status),
        )
      );
    case T_COORD_SOURCE:
      return (
        value !== null &&
        typeof value === 'object' &&
        !Array.isArray(value) &&
        Object.values(value).every((item) => isNonEmptyString(item))
      );
    case T_UNMEASURABLE:
      return (
        Array.isArray(value) &&
        value.every(
          (entry) =>
            entry !== null &&
            typeof entry === 'object' &&
            typeof entry.track === 'string' &&
            typeof entry.field === 'string' &&
            isNonEmptyString(entry.reason),
        )
      );
    case T_REVERSE_CONTROL:
      // 形态层只要求「是个带 args / call 的对象」：`observedExitCode` 是否已有实测值属**准入**判据
      // （见 `validateBaselineEvidence`），不是判定输入 —— §字段表 30 行明写「不参与常态比对」。
      return value !== null && typeof value === 'object' && 'args' in value && 'call' in value;
    default:
      return false;
  }
}

/**
 * 基线形态校验（AC-1 的机械面）：30 个必填键逐个在场 + 类型正确 + `schemaVersion/kind` 值正确
 * + 内部自洽（`redRegistry.count`、`track2.ok`、`track2.specCount`、`coordSource` 覆盖率）。
 * 采集器（拼装后自检）与守卫（B-1）共用本函数 —— 两处各写一份就会漂出两个「都合法」的形态面。
 * @param {object} baseline
 * @returns {{ok:boolean, problems:string[]}}
 */
export function validateBaselineShape(baseline) {
  const problems = [];
  if (!baseline || typeof baseline !== 'object' || Array.isArray(baseline)) {
    return { ok: false, problems: ['基线不是对象（当前 ' + JSON.stringify(baseline) + '）'] };
  }
  for (const field of FIELD_TABLE) {
    const value = readPath(baseline, field.key);
    if (value === undefined) {
      problems.push('缺必填键：' + field.key);
      continue;
    }
    if (!typeMatches(value, field.type)) {
      problems.push('类型不符：' + field.key + '（期望 ' + field.type + '，实际 ' + JSON.stringify(value) + '）');
    }
  }
  // 键位/类型面有缺时不再做语义面检查：后续检查假定嵌套对象在场（否则会抛而不是报问题）。
  if (problems.length > 0) return { ok: false, problems };

  if (baseline.schemaVersion !== SCHEMA_VERSION) {
    problems.push('schemaVersion ≠ ' + SCHEMA_VERSION + '（实际 ' + JSON.stringify(baseline.schemaVersion) + '）');
  }
  if (baseline.kind !== KIND) {
    problems.push('kind ≠ "' + KIND + '"（实际 ' + JSON.stringify(baseline.kind) + '）');
  }
  if (baseline.redRegistry.count !== baseline.redRegistry.ids.length) {
    problems.push(
      'redRegistry.count ≠ ids.length（' + baseline.redRegistry.count + ' vs ' + baseline.redRegistry.ids.length + '）',
    );
  }
  if (baseline.track2.ok !== (baseline.track2.exitCode === 0)) {
    problems.push('track2.ok 与 track2.exitCode 不一致');
  }
  if (baseline.track2.specCount !== baseline.coord.hostSpecCount) {
    problems.push(
      'track2.specCount ≠ coord.hostSpecCount（' + baseline.track2.specCount + ' vs ' + baseline.coord.hostSpecCount + '）',
    );
  }
  // AC-1：coordSource 必须覆盖全部**非 null** 坐标项（覆盖率 100%，禁手抄坐标，C-7）。
  for (const key of COORD_KEYS) {
    const value = baseline.coord[key];
    if (value === null) continue;
    const source = baseline.coordSource[key];
    if (!isNonEmptyString(source)) {
      problems.push('coordSource 缺 coord.' + key + ' 的取值来源串（非 null 坐标必须溯源，规格 C-7）');
    }
  }
  return { ok: problems.length === 0, problems };
}

/**
 * 有牙证据（`evidence.reverseControl`）的**准入**判据：`expectExitCode` / `observedExitCode` 必须是整数。
 * 与形态面分开：§字段表 30 行把该段标为「不参与常态比对」，故判定序不因它缺席而判 2；
 *   但落盘基线必须证明「这道门有牙」（`GAP-A1-03` 的准入面由守卫 B-1 逐条核）。
 * @param {object} baseline
 * @returns {string[]} 问题清单（空 = 通过）
 */
export function validateBaselineEvidence(baseline) {
  const node = readPath(baseline, 'evidence.reverseControl');
  if (node === undefined) return ['缺必填键：evidence.reverseControl'];
  if (node === null || typeof node !== 'object' || Array.isArray(node)) {
    return ['类型不符：evidence.reverseControl（期望 object，实际 ' + JSON.stringify(node) + '）'];
  }
  const problems = [];
  if (!('args' in node)) problems.push('evidence.reverseControl.args 缺失');
  if (!('call' in node)) problems.push('evidence.reverseControl.call 缺失');
  if (!Number.isInteger(node.expectExitCode)) problems.push('evidence.reverseControl.expectExitCode 不是整数');
  if (!Number.isInteger(node.observedExitCode)) problems.push('evidence.reverseControl.observedExitCode 不是整数');
  return problems;
}

// ---------------------------------------------------------------------------
// 坐标面（序 3）
// ---------------------------------------------------------------------------

/** 参与坐标比对的 7 项（轨一 3 + 轨二 4；其中两项已裁决可空）。 */
export const COORD_KEYS = Object.freeze([
  'engineVersion',
  'registrySha256',
  'casesBase',
  'hostKernel',
  'hostSpecCount',
  'hostHostVersion',
  'hostScopeVersion',
]);

/**
 * **已裁决可空**的坐标项（Leader 同 Q-3 法裁决）：取不到值时跳过比对（记 `COORD_UNAVAILABLE`），
 * **不**阻断。除此之外的坐标项一律「缺一即 2」—— 这是分歧 ① 的统一口径，也是 AC-1 的实质要求。
 */
export const NULLABLE_COORD_KEYS = Object.freeze(['hostHostVersion', 'hostScopeVersion']);

/**
 * 该 `unmeasurable[].field` 是否指向坐标项（裸名 `hostKernel` 与带前缀 `coord.hostKernel` 都算）。
 * 存在理由：坐标项的未测量归序 3 管；若在序 4 二次判，一个可空坐标会把整条链钉死在 2。
 * @param {unknown} field
 * @returns {string|null} 命中的坐标键，否则 null
 */
export function coordKeyOfField(field) {
  const raw = String(field ?? '').trim();
  const bare = raw.startsWith('coord.') ? raw.slice('coord.'.length) : raw;
  return COORD_KEYS.includes(bare) ? bare : null;
}

// ---------------------------------------------------------------------------
// 量值自洽（序 5）
// ---------------------------------------------------------------------------

/** 自洽等式（§字段表「硬约束」）：`cases == pass + fail + skipped + todo`。 */
export function tallyConsistent(track1) {
  const { cases, pass, fail, skipped, todo } = track1 ?? {};
  if (![cases, pass, fail, skipped, todo].every((value) => Number.isInteger(value))) return false;
  return cases === pass + fail + skipped + todo;
}

// ---------------------------------------------------------------------------
// 不可测量项清单（采集器产出面；与判定序 4 / 8 的 level 语义同源）
// ---------------------------------------------------------------------------

/**
 * 不可测量项清单（显式列，**禁**用「字段缺失」表达——缺失与「取到 null」在 JSON 里不可区分）。
 *
 * `field` 一律写**裸字段名**（不带 `coord.` 前缀）：守卫 B-4 按裸名匹配；带前缀会让 candidate
 *   过不了自家守卫，导致「采集 → 落盘 → 守卫」回路断裂（audit `GAP-A1-01`，本批已修）。
 * `level` 语义见 `LEVEL_ADVISORY` / `LEVEL_BLOCKING`：坐标项（`hostKernel`）由序 3 归口，
 *   这里标 `blocking` 只作人读一致（判定侧的阻断由「非可空坐标取不到」这件事本身给出）。
 */
export function unmeasurableNotes(input = {}) {
  const { hostKernel, hostHostVersion, track2Source } = input ?? {};
  const list = [];
  if (hostKernel?.value === null || hostKernel === null) {
    list.push({
      track: 'track2',
      field: 'hostKernel',
      reason: String(hostKernel?.reason ?? '宿主外壳版本无机读面'),
      level: LEVEL_BLOCKING,
    });
  }
  if (hostHostVersion === null) {
    list.push({
      track: 'track2',
      field: 'hostHostVersion',
      reason:
        '引擎侧无宿主包解析面（`@deepseek-ai/dsh-tools` / `@deepseek-ai/cordis` 在 plain node 下均 MODULE_NOT_FOUND），' +
        '渲染文本面亦不含 `checks[binding].readout.hostVersion` ⇒ 唯一合法来源是 `--track2=<原始 JSON>`（C-7 禁手抄）',
      // Leader 裁决（同 Q-3 法）：降 advisory —— 不参与坐标比对、不阻断，轨二仍可判 0。
      level: LEVEL_ADVISORY,
    });
  }
  list.push({
    track: 'track2',
    field: 'hostScopeVersion',
    reason:
      '引擎侧无 `@deepseek-ai/dsh-scope` 的 package.json 解析面（node_modules 无该包）；按 Leader 裁决 Q-3=A 降为 advisory：' +
      '不参与坐标比对、不阻断，轨二仍可判 0',
    level: LEVEL_ADVISORY,
  });
  if (track2Source === 'render') {
    list.push({
      track: 'track2',
      field: 'track2.checks[].readout',
      reason: '渲染文本面只给 `id=status` 汇总，不含逐项 readout ⇒ readout 面未取到（如需，改用 --track2=<原始 JSON>）',
      level: LEVEL_ADVISORY,
    });
  }
  return list;
}

// ---------------------------------------------------------------------------
// 判定（唯一实现 · 规格 §四 八序短路表）
// ---------------------------------------------------------------------------

const HINT_ABSENT =
  '基线文件不在场（缺失一律 2，**禁**折算为 1，也**禁** skip；重冻归 Leader）';
const HINT_REFREEZE =
  '修复出口：请 Leader 按规格 §字段表重冻/补全基线（`baselines/**` 单写方 = Leader）。禁 skip、禁静默填默认值：' +
  '字段缺失与「取到 null」在 JSON 里不可区分。';
const HINT_STALE = '这是**基线过期**（坐标不符），不是代码退化 ⇒ 请 Leader 重冻基线。';

function verdict(exitCode, code, detail) {
  return { exitCode, reasons: [{ code, detail }], stale: [], newRed: [] };
}

/** 单侧轨一读数的问题清单（序 4：名集不可信时**既不判绿也不判红**）。 */
function collectTrack1Problems(track1) {
  const problems = [];
  if (!Number.isInteger(track1?.cases)) problems.push('cases 缺失');
  if (!Array.isArray(track1?.failNames)) {
    problems.push('failNames 缺失');
    return problems;
  }
  if (Number.isInteger(track1?.fail) && track1.failNames.length !== track1.fail) {
    problems.push(
      '名集与 `# fail` 不一致：failNames=' +
        track1.failNames.length +
        ' / fail=' +
        track1.fail +
        '（TAP 解析漏了一类结局 ⇒ 读数不可归因）',
    );
  }
  return problems;
}

function formatCoordSkew(key, expected, actual) {
  return 'coord.' + key + '（基线 ' + JSON.stringify(expected) + ' ≠ 实测 ' + JSON.stringify(actual) + '）';
}

/**
 * 基线判定的**唯一判定点**（纯函数：不 import `node:fs`、不做任何 IO）。
 *
 * 顺序即优先级（**不可调换**，C-4）：坐标判定**先于**名集判定 ——
 *   坐标不符时 `NEW_RED` 根本不会被求值，于是「拿过期基线的名集去判代码退化」这条路径结构上不存在。
 *
 * @param {object} input
 * @param {object|string|null} input.baseline 基线文档；`null` ⇒ 缺失；字符串 ⇒ 自行 parse；
 *   `{__unreadable:string}` ⇒ 不可解析
 * @param {object} [input.observed] 实测读数（与基线同形；缺 `track1`/`track2` 时回落到基线自身）
 * @returns {{exitCode:number, reasons:{code:string, detail:string}[], stale:string[], newRed:string[]}}
 */
export function decideBaselineExitCode(input = {}) {
  const { baseline } = input ?? {};
  const observed = input?.observed !== null && typeof input?.observed === 'object' ? input.observed : {};

  // 序 1：基线文件不存在
  if (baseline === null || baseline === undefined) {
    return verdict(EXIT_UNMEASURED, 'BASELINE_ABSENT', HINT_ABSENT);
  }

  // 序 2：不可解析 / schema 不认 / 缺必填键 / 内部不自洽
  let doc = baseline;
  if (typeof baseline === 'string') {
    try {
      doc = JSON.parse(baseline);
    } catch (error) {
      return verdict(
        EXIT_UNMEASURED,
        'BASELINE_UNREADABLE',
        '基线正文不可解析（JSON.parse 失败）：' + String(error?.message ?? error) + '。' + HINT_REFREEZE,
      );
    }
  }
  if (doc !== null && typeof doc === 'object' && typeof doc.__unreadable === 'string') {
    return verdict(EXIT_UNMEASURED, 'BASELINE_UNREADABLE', '基线不可解析：' + doc.__unreadable + '。' + HINT_REFREEZE);
  }
  const shape = validateBaselineShape(doc);
  if (!shape.ok) {
    return verdict(
      EXIT_UNMEASURED,
      'BASELINE_UNREADABLE',
      '基线形态不符：' + shape.problems.join('；') + '。' + HINT_REFREEZE,
    );
  }

  // 读数两侧：`observed` 未给该项时回落到基线自身（守卫进程内不实跑全量套件，见本件头「等式面」）。
  const baselineCoord = doc.coord ?? {};
  const observedCoord = observed.coord !== null && typeof observed.coord === 'object' ? observed.coord : {};
  const reading1 = observed.track1 !== null && typeof observed.track1 === 'object' ? observed.track1 : doc.track1;
  const reading2 = observed.track2 !== null && typeof observed.track2 === 'object' ? observed.track2 : doc.track2;

  // 序 3：坐标（**先于**名集判定，C-4）
  //   「observed.coord 里没有该键」= 本轮未观测该项（守卫只观测两项）⇒ 不比对、不判未测量；
  //   「观测到 null」= 该项取不到 ⇒ 可空项跳过并记 COORD_UNAVAILABLE；非可空项 ⇒ COORD_UNMEASURED（2）。
  const staleCoords = [];
  const unavailableCoords = [];
  const unmeasuredCoords = [];
  for (const key of COORD_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(observedCoord, key)) continue;
    const expected = baselineCoord[key];
    const actual = observedCoord[key];
    const expectedMissing = expected === null || expected === undefined;
    const actualMissing = actual === null || actual === undefined;
    const nullable = NULLABLE_COORD_KEYS.includes(key);
    if (nullable && (expectedMissing || actualMissing)) {
      unavailableCoords.push(key);
      continue;
    }
    if (expectedMissing || actualMissing) {
      unmeasuredCoords.push(
        'coord.' +
          key +
          '（基线 ' +
          JSON.stringify(expected ?? null) +
          ' / 实测 ' +
          JSON.stringify(actual ?? null) +
          '）',
      );
      continue;
    }
    if (expected !== actual) staleCoords.push(formatCoordSkew(key, expected, actual));
  }
  if (staleCoords.length > 0) {
    return verdict(
      EXIT_UNMEASURED,
      'BASELINE_STALE',
      '坐标不符 ⇒ 基线过期、须重冻（**不是**代码退化，禁折算为 1）：' + staleCoords.join('；') + '。' + HINT_STALE,
    );
  }
  if (unmeasuredCoords.length > 0) {
    return verdict(
      EXIT_UNMEASURED,
      'COORD_UNMEASURED',
      '坐标比对不可用（缺一即 2，禁拿部分相符冒充全等；可空项仅限 ' +
        NULLABLE_COORD_KEYS.join(' / ') +
        '）：' +
        unmeasuredCoords.join('；'),
    );
  }

  // 序 4：任一**轨读数**不可得（坐标项的未测量已在序 3 归口，**不**在这里二次判）
  const unmeasurable = Array.isArray(observed.unmeasurable) ? observed.unmeasurable : [];
  const blocking = unmeasurable.filter(
    (entry) =>
      entry !== null &&
      typeof entry === 'object' &&
      entry.level === LEVEL_BLOCKING &&
      coordKeyOfField(entry.field) === null,
  );
  if (blocking.length > 0) {
    return verdict(
      EXIT_UNMEASURED,
      'TRACK_UNMEASURED',
      '存在阻断性不可测量项（未测量 ≠ 绿）：' +
        blocking.map((entry) => String(entry.field) + '（' + String(entry.reason) + '）').join('；'),
    );
  }
  const track1Problems = collectTrack1Problems(reading1);
  if (track1Problems.length > 0) {
    return verdict(EXIT_UNMEASURED, 'TRACK_UNMEASURED', '轨一读数不可得：' + track1Problems.join('；'));
  }
  if (!Number.isInteger(reading2?.exitCode)) {
    return verdict(EXIT_UNMEASURED, 'TRACK_UNMEASURED', '轨二读数不可得（track2.exitCode 缺失）');
  }

  // 序 5：自洽等式（基线与实测**两侧**都校，逐侧点名）
  const tallySides = [{ label: '实测侧', track: reading1 }];
  if (doc.track1 !== reading1) tallySides.push({ label: '基线侧', track: doc.track1 });
  for (const side of tallySides) {
    if (tallyConsistent(side.track)) continue;
    return verdict(
      EXIT_UNMEASURED,
      'TALLY_INCONSISTENT',
      '自洽等式破（' +
        side.label +
        '）：cases=' +
        String(side.track?.cases) +
        ' ≠ pass+fail+skipped+todo=' +
        String(
          (side.track?.pass ?? 0) + (side.track?.fail ?? 0) + (side.track?.skipped ?? 0) + (side.track?.todo ?? 0),
        ) +
        '（口径不再自洽 ⇒ 未测量，禁拿残缺口径判绿）',
    );
  }

  // 序 6：新增红（名集差，**不看失败数**）
  const registeredIds = Array.isArray(doc.redRegistry?.ids) ? doc.redRegistry.ids : [];
  const classified = classifyFailNames(
    reading1.failNames,
    registeredIds.map((id) => ({ id })),
  );
  if (classified.newRed.length > 0) {
    return {
      exitCode: EXIT_RED,
      reasons: [
        {
          code: 'NEW_RED',
          detail:
            '新增红（名集差）：' +
            classified.newRed.join('、') +
            '。出口只有两个：修代码，或走**显式登记**（`scripts/dev/known-red.json` 加条目 + 重冻基线，两步都要留痕）',
        },
      ],
      stale: [],
      newRed: classified.newRed,
    };
  }

  // 序 7：轨二自身判红（且未归因为不可测量 —— 序 4 已先判）
  if (reading2.exitCode !== 0) {
    return {
      exitCode: EXIT_RED,
      reasons: [
        {
          code: 'HOST_SELFCHECK_FAIL',
          detail: '轨二（真宿主自检）exitCode=' + reading2.exitCode + '（' + String(reading2.summary ?? '') + '）',
        },
      ],
      stale: [],
      newRed: [],
    };
  }

  // 序 8：全等（+ 变好出口：stale 逐条点名、不阻断、禁聚合为计数）
  const reasons = [{ code: 'MATCHED', detail: '坐标相符、无新增红、轨二全 pass' }];
  for (const key of unavailableCoords) {
    reasons.push({
      code: 'COORD_UNAVAILABLE',
      detail: '坐标 ' + key + ' 取不到值（已裁决可空）⇒ 该项不参与比对，**禁**读作相符',
    });
  }
  for (const entry of unmeasurable) {
    if (entry === null || typeof entry !== 'object') continue;
    if (entry.level === LEVEL_BLOCKING) continue; // 非坐标 blocking 已在序 4 截住；坐标项由序 3 归口
    reasons.push({
      code: 'UNMEASURABLE_ADVISORY',
      detail: '不阻断的不可测量项：' + String(entry.field ?? '') + '（' + String(entry.reason ?? '') + '）',
    });
  }
  for (const id of classified.registryStale) {
    reasons.push({
      code: 'STALE_REGISTERED',
      detail: '登记红已转绿：' + id + ' ⇒ 应从登记集销账并重冻基线（不阻断，但必须点名）',
    });
  }
  return { exitCode: EXIT_OK, reasons, stale: classified.registryStale, newRed: [] };
}
