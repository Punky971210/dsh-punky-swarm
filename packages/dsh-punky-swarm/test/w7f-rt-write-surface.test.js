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

// `rt` 真源写面单测（batch `punky-w7f-20261020` · lane `e2-w7f-test`）
//
// 判据源：`plan/scope.md` §6（L1/L2/L3 三层）、§8（测试面）、AC-2/3/4/5/6/7/9/11/18
//         ＋ `plan/rt-write-observability.md` §1.1（八写集 → 期望写序列）/ §4（断言形态 + 阴性对照）
//
// **本件存在的唯一理由**：`end-state 同构`（只写一个字段 vs 同步多写一个字段）普通探针**区分不了**。
//   举例：设 ⑤ 分支多写一行 `rt.watchTimer = null;`（该字段当时本来就是 null）——
//     · 终态（`appliedWatch` / `liveTimers()` / dispose 后计数）：正确实现与双写实现**完全一致**；
//     · **写序列**（本件）：正确 `[governanceHook, governanceInstalledCfg]` vs 双写「多一项 watchTimer」。
//   ⇒ 序列判据是本批「单写 vs 双写可区分」的**唯一**可判面（L1 静态 + L2 痕迹为补充，三层不得互相冒充）。
//
// 断言纪律（AC-18）：每条「0 次 / 为空 / 不变 / 不抛 / disabled / 超时」断言，**同一测试内**都先做
//   一次同输入阳性（先 1 次 / 非空 / 变化 / 可触发 / 阈值内可观测），否则该断言在「实现根本没跑」时也成立。
//
// 盲区纪律（d1 §3 / impl §9，**不得越界写成序列断言**）：
//   · B-2 `heartbeatRef.current`（对象属性写）与 B-3 `topicSink.emit`（调用非赋值）⇒ 走 L2，不进序列；
//   · B-1/B-7：序列只有字段名 ⇒ **一次只改一个分支**（跨分支拼接不可归因）；
//   · B-5 原 `acpsEndpoint.close()`（异步，R-a）已随 ACPs 面移除（2026-11-14）⇒ 该盲区条目失效。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// 【L1 拆分后】`apply` 语义升级为「宿主真实装配形态」= engine 行 → panel 行两行齐备（见 helper 头注）：
//   `rt.apiDispose` 由 panel 的 `build()` 回填（只 apply engine 行时 HTTP 面按契约 fail-loud 不装，该字段不写）。
//   【批 `punky-topic-migrate-20261202`】`rt.panelStream` 已随 topic 装配扶正面板行而**删除**（`rt` 不再持有
//   面板行产物，越界零残留）⇒ 本注释不再提它，冻结集见下方 `RT_FIELDS_16` 与 `WRITE_SETS.dispose`。
import { applyEngineAndPanel as apply } from './helpers/panel-row.mjs';
import { createStore } from '../lib/state/store.js';
import { writeRuntime, assemblyCtxEffect } from './helpers/gate-fixture.mjs';

const PKG_ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const INDEX_JS = path.join(PKG_ROOT, 'lib', 'index.js');
const INDEX_SRC = fs.readFileSync(INDEX_JS, 'utf8');

const CONFIG_PATH = '/api/dsh-punky-swarm/config';
const TRUSTED_HEADERS = { host: '127.0.0.1:3080', 'sec-fetch-site': 'same-origin', origin: 'http://127.0.0.1:3080' };

// ── rt 冻结字段集（plan/scope.md §3.1；集合相等判据）────────────────────────────
//   原 20 项；ACPs 面整体移除（2026-11-14）连带删掉 `acpsEndpoint` 字段 ⇒ 19 项（判据本身不放宽）。
//   【批 `punky-topic-migrate-20261202` · 用户裁决 A/B 落地】topic/SSE 能力整块扶正到面板行
//   （`lib/panel/topic-assembly.js`），引擎行 `rt` 退出该能力面 ⇒ 三字段**真删除**、19 → **16**：
//     · `topicRuntime`   —— 运行时归面板行（面板 `apply` 内经 `ctx.effect` 释放）
//     · `topicAttachUn`  —— hub 前缀订阅句柄归面板行的装配记账（`setHub`/`clearHub`）
//     · `panelStream`    —— 面板行产物不再挂在引擎 `rt` 上（D-2-b：越界零残留）
//   这不是「放宽」：字段是真减了，判据跟着改正是它**守对了**（冻结集存在的意义就是跟实现同步）。
const RT_FIELDS_16 = [
  'hotConfig', 'watchTimer', 'sweepTimer', 'heartbeat', 'heartbeatRef',
  'watchInstalledCfg', 'apiDispose', 'trajectory', 'verifyMount',
  'governanceHook', 'governanceInstalledCfg',
  'dispatchReg', 'autoSettle', 'autoSettleEnabled', 'laneWake',
  'lastRatchetJson',
];

// 【2026-10-31 遗留收口 · 冻结滞后修正】**装配写集** = 上表 16 项 + `capabilities`（共 17）。
//
// 为什么两个常量而不是改上表：上表服务的是**两条不同判据** ——
//   · `T-1 ①` = `createRuntimeState` 的 **base 字面量键集**（`capabilities` 不在 base 里，运行期才赋值）；
//   · `T-2b/T-3b/T-4b` = **装配完成后**实际写到的字段集（含 `capabilities`）。
//   把上表改大/改小会让 `T-1 ①` 直接红（base 字面量确实只有 16 个键）。
//
// 由来（既有欠债，非本轮引入）：G1 declare 批在 `lib/index.js` 装配末尾新增
//   `rt.capabilities = capabilityReport(...)` 作为「缺能力可见」的**主回显面**
//   （该批的 AC-5 / C6b / C7 用例都断言它在场），但**未同步更新本文件的冻结数**
//   ⇒ 当时全文 `rt.*` 赋值实测 35 处（当时本表 20 个字段贡献 34 处）与冻结 34 不符、装配写集实测 21 项与冻结 20 不符。
//   逐字段核对（`grep -oE "rt\.[a-zA-Z]+ =" lib/index.js | sort | uniq -c`）确认**多出的唯一非 base 字段就是
//   `capabilities`**，无其他漂移 ⇒ 属**冻结滞后**，不是新增缺陷。修正方式 = 冻结数跟上实现，判据本身不放宽。
const RT_FIELDS_ASSEMBLED_17 = [...RT_FIELDS_16, 'capabilities'];

// ── 八写集冻结集（p1 §3.2 可判核心 + dispose；②③④ 见 T-3 的 log-level 段）───────────
//   【批 `punky-topic-migrate-20261202`】dispose 写集 4 → **2**：`topicAttachUn` / `panelStream` 两字段真删除
//   ⇒ 释放面只剩 `watchTimer` / `sweepTimer` 两项置空（hub / 运行时的释放已归面板行 `ctx.effect`）。
const WRITE_SETS = {
  '⑤ governance': ['governanceHook', 'governanceInstalledCfg'],
  '⑥ autoSettle': ['autoSettle', 'laneWake', 'autoSettleEnabled'],
  'dispose': ['watchTimer', 'sweepTimer'],
};

function freshRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'punky-w7f-surface-'));
}

/** 有界等待（禁裸 sleep；谓词满足即返回，超时返回 false 由调用方判红）。 */
async function waitFor(predicate, { timeoutMs = 5000, intervalMs = 25 } = {}) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (predicate()) return true;
    if (Date.now() >= deadline) return false;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
}

/** 写 runtime.json（与 fixture 同一落盘形态；热更触发源 = fs.watch 防抖 300ms）。 */
const writeRuntimeJson = (root, overlay) => writeRuntime(root, overlay);

/**
 * 深合并一行 overlay 后再落盘。
 * ⚠ 必须用它（而不是直接 `writeRuntimeJson`）**串联多个窗口**：`writeRuntime` 是**整文件覆盖**
 *   （`fs.writeFileSync(JSON.stringify(overlay))`）⇒ 第二窗口若只写自己的键，第一窗口的关闭会被
 *   静默回滚，于是「上一分支恢复」会在本窗口多写一次他分支字段 —— 那会伪装成「双写」（B-1/B-7 的同族坑）。
 *   本 lane 首轮即踩中：② 关 trajectory 后，④ 只写 verify ⇒ trajectory 被重新打开 ⇒ ④ 窗口序列成
 *   `['trajectory','verifyMount']`（实测）。**这不是产品缺陷，是测试夹具用法**。
 */
function deepMerge(base, patch) {
  for (const [k, v] of Object.entries(patch)) {
    if (v && typeof v === 'object' && !Array.isArray(v)
      && base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) {
      deepMerge(base[k], v);
    } else base[k] = v;
  }
  return base;
}

const watchRemountLines = (calls) => calls.info.filter((l) => l.includes('hot config: watch engine'));
const govRemountLines = (calls) => calls.info.filter((l) => l.includes('hot config: governance hook'));
const autoSettleLines = (calls) => calls.info.filter((l) => l.includes('hot config: auto-settle'));
const ratchetWarns = (calls) => calls.warn.filter((l) => l.includes('hot config: 棘轮') || l.includes('ratchet'));

/** 多重集相等（字段名多重集；顺序敏感的场景另用 deepEqual）。 */
const MULTISET_EQUAL = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

function getConfig(routes) {
  const route = routes.find((r) => r.path === CONFIG_PATH);
  assert.ok(route, '阳性前置：/config 路由须已注册');
  let status = 0, body = null;
  const res = { writeHead(s) { status = s; }, end(b) { body = JSON.parse(b); } };
  route.handler({ url: CONFIG_PATH, method: 'GET', headers: TRUSTED_HEADERS }, res);
  assert.equal(status, 200, 'GET /config 须 200');
  return body;
}

/** 取走并清空该窗口的写序列（每个分支窗口前清一次：B-1/B-7 —— 窗口外不归因）。 */
const takeSeq = (ctx) => (ctx.rtWriteLog ?? []).splice(0);

// ══════════════════════════════════════════════════════════════════════════════════════
// T-1 L1 静态写集（AC-2 / AC-3；源码面，不跑运行期）
//   阳性对照：字段集非空 + 每个扫描窗口内 `rt.*` 写点计数 > 0（否则「集合相等」在没扫到任何东西时也成立）。
// ══════════════════════════════════════════════════════════════════════════════════════
test('T-1 L1 静态写集：rt 字段集恰 16、八写集与冻结集集合相等、apply 内旧 let 残留 0', () => {
  // ① `createRuntimeState` 的 base 字面量键集 == 16 项冻结集
  const baseStart = INDEX_SRC.indexOf('const createRuntimeState = (onWrite) => {');
  assert.ok(baseStart > 0, '阳性前置：createRuntimeState 定义须在场');
  const baseSeg = INDEX_SRC.slice(baseStart, baseStart + 1200);
  const baseObj = baseSeg.slice(baseSeg.indexOf('const base = {'), baseSeg.indexOf('};', baseSeg.indexOf('const base = {')));
  const keys = [...baseObj.matchAll(/([A-Za-z_$][\w$]*)\s*:\s*null/g)].map((m) => m[1]);
  // 已删断言（D 夹具自证/冗余）：邻近 :141 的更强断言已覆盖同一职能 —— 原文 "assert.ok(keys.length > 0, '阳性前置：base 字面量须能扫出键（否则「集合相等」空转）');"
  // 【删计数】原 `keys.length === 20` 与下一行**集合相等完全冗余**（同集合必同规模）。
  //   更强断言 = 下一行 `deepEqual(keys.sort(), RT_FIELDS_16.sort())`：集合身份相等且能点名差集。
  //   ⇒ 删计数不削弱鉴别力：漏一字段仍由下一行红（态② 已实跑取证）。
  assert.deepEqual([...keys].sort(), [...RT_FIELDS_16].sort(), 'rt 字段集须与冻结 16 项集合相等');

  // ② seam 四要素（d1 §5 接口约定硬要求）
  // P4-b 不可改造（在位 Leader 裁定）：期望值来自**源码形态**（"唯一实现/单点定义"契约），匹配结果只有次数、无身份面；无处可取 identity ⇒ 归 P4-b。
  // map 出身份即原文 = 第二真源，matchAll 位置仍是运行时。保留计数。
  // 【批 punky-criteria-trim-20261201 · lane e1-text · F1 站点 `:164`/`:168`/`:169`】plan 判「改造」，
  //   与上述在位 P4-b 裁定（**保留计数**）冲突 ⇒ 本 lane 取折中且不越权：判据对象与**计数语义一字不改**，
  //   只摘掉三条的**文本形态锁**（空白 / 引号 / 换行重排不再假红）。语义变异（去掉早退、多出第二个 Proxy、
  //   删掉 rtWriteLog 读取位）仍红。冲突已登 `exec/e1-text-gap.md` 交 audit 裁决，未静默改判。
  assert.equal((INDEX_SRC.match(/if\s*\(\s*typeof\s+onWrite\s*!==\s*['"]function['"]\s*\)\s*return\s+base\s*;/g) ?? []).length, 1,
    'seam 早退须恰 1 处（生产零路径的唯一证据；空白/引号样式不限）');
  // P4-b 不可改造（Leader 裁定）：同上，保留计数；本次仅形态无关化。
  assert.equal((INDEX_SRC.match(/new\s+Proxy\s*\(/g) ?? []).length, 1, 'new Proxy( 须恰 1 处（空白样式不限）');
  assert.match(INDEX_SRC, /\brtWriteLog\b/, 'seam 读取位须在场（标识符词边界，不锁出现处数）');

  // ③ apply 内旧 `let <句柄>` 残留 == 0（AC-2；B-4 的兜底）
  const applyStart = INDEX_SRC.indexOf('export const apply = (ctx, config = {}) => {');
  const applySrc = INDEX_SRC.slice(applyStart);
  const HANDLES = RT_FIELDS_16.filter((f) => f !== 'hotConfig' && f !== 'heartbeatRef'); // heartbeatRef 不是 let 句柄
  const residual = HANDLES.filter((h) => new RegExp('let\\s+' + h + '\\b').test(applySrc));
  assert.deepEqual(residual, [], 'apply 内旧 let 句柄残留须为 0（实测 ' + JSON.stringify(residual) + '）');

  // ④ 分支窗口静态写集（在**各自工厂体内**扫 `rt.<field> =`）
  const fnBody = (signature) => {
    const s = INDEX_SRC.indexOf(signature);
    assert.ok(s > 0, '阳性前置：工厂须在场：' + signature);
    // 取到下一个顶层 `\n};` 或 `\nexport ` 之前的文本（工厂体）
    const rest = INDEX_SRC.slice(s);
    const end = rest.indexOf('\n};');
    return end > 0 ? rest.slice(0, end) : rest;
  };
  const writesIn = (body) => [...body.matchAll(/\brt\.([A-Za-z_$][\w$]*)\s*=/g)].map((m) => m[1]);
  const uniq = (arr) => [...new Set(arr)].sort();

  const setters = fnBody('const createAutoSettleRemounter =');
  const setterWrites = uniq(writesIn(setters));
  assert.ok(setterWrites.length > 0, '阳性前置：⑥ 工厂内须扫出写点');
  assert.deepEqual(setterWrites, [...WRITE_SETS['⑥ autoSettle']].sort(),
    '⑥ 静态写集须 == {autoSettle, laneWake, autoSettleEnabled}（实测 ' + JSON.stringify(setterWrites) + '）');

  const rel = fnBody('const releaseAll = (rt) => {');
  const relWrites = uniq(writesIn(rel));
  assert.ok(relWrites.length > 0, '阳性前置：releaseAll 内须扫出写点');
  assert.deepEqual(relWrites, [...WRITE_SETS.dispose].sort(),
    'dispose 静态写集须 == 2 项置空（实测 ' + JSON.stringify(relWrites) + '）');

  const remount = fnBody('const mountRemounters = (');
  const remountWrites = uniq(writesIn(remount));
  assert.ok(remountWrites.length > 0, '阳性前置：mountRemounters 内须扫出写点');
  // ① 与 ⑤ 共用本工厂（B-1：静态不可按分支拆 ⇒ 只断言并集；分支归属由 T-3 的运行期序列给出）
  assert.deepEqual(remountWrites,
    ['governanceHook', 'governanceInstalledCfg', 'heartbeat', 'watchInstalledCfg', 'watchTimer'].sort(),
    '①∪⑤ 静态写集须 == 5 项（实测 ' + JSON.stringify(remountWrites) + '）');

  const hot = fnBody('const mountHotConfigRuntime = (');
  const hotWrites = uniq(writesIn(hot));
  assert.ok(hotWrites.length > 0, '阳性前置：mountHotConfigRuntime 内须扫出写点');
  // ⓪②③④：③（topic 启/停）整段已归面板行 ⇒ 写集 6 → 4（`topicAttachUn` / `topicRuntime` 两字段真删除）
  assert.deepEqual(hotWrites,
    ['hotConfig', 'lastRatchetJson', 'trajectory', 'verifyMount'].sort(),
    '⓪②④ 静态写集须 == 4 项（实测 ' + JSON.stringify(hotWrites) + '）');

  // ⑤ 全文写点面：**绑功能**（字段集语义），不再锚固定条数
  //   【F06 收口 · 2026-11-29】原判据 = `assert.equal(allWrites, 38)` + 逐批手改数字的注释链
  //   （34 → 35 → 40 → 38）。这是「数量绑实现规模」的教科书形态：
  //     · 合法增删写点 ⇒ 假红（每次都要人肉改数字，「把锤子换个位置」）；
  //     · 真缺陷（**写出冻结集外的字段**= 第二个 rt 真源）⇒ 数字仍是 38 ⇒ 假绿。
  //   ⇒ 改为两条语义判据（不写任何条数）：
  //     ① 每个写点字段都必须是**已冻结字段**（⊆：出现集合外字段 = 第二个 rt 真源）；
  //     ② 装配面字段 `capabilities` 必须有写点（⊇ 的代表点：它在 base 之外、只能由装配写）。
  //     （「死字段」不在此处判：`heartbeatRef` 由 base 字面量一次性建位、无装配写点，属既有形态；
  //       它由 T-1 ① 的「base 键集 ≡ 冻结 19 项」覆盖，硬塞进本条会变成假红。）
  const writeFields = [...new Set([...INDEX_SRC.matchAll(/\brt\.([A-Za-z_$][\w$]*)\s*=/g)].map((m) => m[1]))].sort();
  assert.deepEqual(writeFields.filter((f) => !RT_FIELDS_ASSEMBLED_17.includes(f)), [],
    '写点字段必须是已冻结字段（出现集合外字段 = 第二个 rt 真源）。实测 = ' + JSON.stringify(writeFields));
  assert.ok(writeFields.includes('capabilities'),
    '装配面字段 `capabilities` 必须有写点（它是「装配完成后写到的字段」这一面的代表点）');
});

// ══════════════════════════════════════════════════════════════════════════════════════
// T-2 L2 运行期痕迹（AC-5 / AC-6 / AC-7 / P-8 / P-9①）—— **未覆盖**（缺口 GAP-B-07）
//   阳性对照（原声明）：清账前先断言「装配后 preCount=1 / subagent-end>0 / liveTimers≥1 / 热更 2/2 触发」。
//   ⚠ 2026-11-29 定性：本条与 T-3 的判据位是**运行期写序列**（`ctx.rtWriteLog` 由引擎 `createRuntimeState`
//     的写代理灌入），驱动它 **必须跑 `apply()`**；本环境无宿主 SDK（`@deepseek-ai/dsh-tools` 未装 ⇒
//     `apply()` 抛 `HOST_SDK_UNBOUND`）⇒ **未覆盖**。按规格 §降声明 L69 的第三出口：**保留声明 + 显式标注
//     缺口编号**（不删声明、不静默降级、不以登记换绿）。降声明三条件之①（他处等价覆盖）不成立：
//     全仓无任何套件驱动过运行期写序列（`grep -rl 'rtWriteLog' test/` 只命中本文件）。
//   预置保留（零使用是已知事实，不是遗漏）：`apply` / `assemblyCtxEffect` / `freshRoot` / `waitFor` /
//     `writeRuntimeJson` / `deepMerge` / `watchRemountLines` / `govRemountLines` / `autoSettleLines` /
//     `ratchetWarns` / `getConfig` / `takeSeq` / `CONFIG_PATH` / `TRUSTED_HEADERS` —— 一旦宿主 SDK 就位，
//     T-2/T-3 的用例体可直接落在这套夹具上（夹具形状即真实装配形态）。
// ══════════════════════════════════════════════════════════════════════════════════════
// ══════════════════════════════════════════════════════════════════════════════════════
// T-3 六分支写序列（L3 核心；窗口 = 一次只改一个分支 —— B-1/B-7）—— **未覆盖**（同上 GAP-B-07）
//   每条「序列相等」的阳性对照 = 同一窗口「序列非空」+ 期望多重集本身非空。
//   判据自证面（多重集比较器有牙）**已由下方 T-4 覆盖**（该条不依赖装配，可判）。
// ══════════════════════════════════════════════════════════════════════════════════════
// ══════════════════════════════════════════════════════════════════════════════════════
// T-4 可证伪性自证 + D-1 回归（cordis 无 sink 时取值不得抛）
//   ① 判据自证：多重集比较器对「多一项 / 少一项」必翻假（否则 T-3 的相等断言不可证伪）；
//   ② D-1 回归：`impl-w7f.md §8 D-1` —— d1 原式 `typeof ctx?.rtWriteLog?.push === 'function'` 在
//      cordis Context 上**直接抛错**（`cannot get property "rtWriteLog" without inject`），首版被
//      `auditlog-mount` 抓出 11 红；现实现改为 try/catch 取值守卫。本用例用「未声明属性即抛」的
//      伪 Context 钉住它：**无 sink 时取值不得抛**，且装配不得因此中断。
// ══════════════════════════════════════════════════════════════════════════════════════
test('T-4 判据自证：多重集比较器对多写/漏写必翻假（否则 T-3 不可证伪）', () => {
  const want = ['governanceHook', 'governanceInstalledCfg'];
  assert.equal(MULTISET_EQUAL(want, ['governanceHook', 'governanceInstalledCfg']), true, '自证阳性：同集须相等');
  assert.equal(MULTISET_EQUAL(want, ['governanceHook', 'governanceInstalledCfg', 'watchTimer']), false,
    'V-1 双写自证：多一项须判不等（否则「双写」抓不住）');
  assert.equal(MULTISET_EQUAL(want, ['governanceHook']), false, 'V-2 漏写自证：少一项须判不等');
  assert.equal(MULTISET_EQUAL(want, ['governanceInstalledCfg', 'governanceHook']), true, '多重集口径：顺序不敏感');
  // 顺序敏感的序列断言（deepEqual 形态）对换序必翻假
  assert.notDeepEqual(['watchTimer', 'heartbeat'], ['heartbeat', 'watchTimer'], '顺序敏感判据须能分辨换序');
});

