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

// test/deps-direction.test.js —— **依赖方向棘轮**（批 `punky-deps-direction-20261102` · lane `impl` · 方案 α）
//
// 一句话判据（spec §D-1）：
//   `lib/**`（**排除** `lib/index.js` 与 `lib/provider-dsh/**`）内 `from '…provider-dsh/…'` 的
//   (file, symbol) 集合 **≡ 白名单集合**（**双向相等**）。
//
// 为什么需要它：本批方向是「**引擎不依赖 provider**」。但实测有 9 处 import / 17 行 `create*Port(...)` 调用
//   仍在引擎侧直构 provider 端口。经论证改造只能消 2/9（`data-plane-server` + `api`，剩 7 处**结构不可消**：
//   需 per-call `presetFor` / `exec.agent`，或属注册动作现场）＝收益有限；**真正的风险面是「将来新增第 10/11 处」**。
//   ⇒ 立棘轮：新增必须显式提交理由；且**白名单只许减不许增**（spec R-5）。
//
// ⚠⚠ **A4 警示（必读，勿把本判据读成「重复创建/调用都无害」）** ⚠⚠
//   「**重复创建端口无害**」**不得**延伸为「**重复调用无害**」。四个 `create*Port` 是纯工厂（无模块级状态），
//   但**端口方法**里有**累积副作用**的方法：
//     · `registerTool` —— 对同一工具名重复调用 ⇒ **重复注册**（后写覆盖或双份登记，取决于宿主）
//     · `installGuard`  —— **追加**式挂 guard ⇒ 对同一目标重复调用 ⇒ 同一拦截**跑 N 遍**
//     · `mountRoute`    —— 对同一 route 重复挂 ⇒ 重复路由 / 重复 dispose
//   **现状实测无此 bug**（各调用注册的是**不同**目标），但**机制上允许误写** ⇒
//   不要把本判据的「多处直构被白名单放过」误读为「多处调用安全」。要看调用语义，别看 import 数量。

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG_ROOT = path.resolve(HERE, '..');
const LIB = path.join(PKG_ROOT, 'lib');

/** 排除面（spec §D-1）：装配根允许依赖 provider；provider 自身当然读自己。 */
const isExempt = (relFromLib) => {
  const posix = relFromLib.split(path.sep).join('/');
  return posix === 'index.js' || posix.startsWith('provider-dsh/');
};

/**
 * 扫出源码里**注释**与**字符串字面量**的区间（返回 `{start,end}` 列表）。
 *
 * 用途：判据只认 `import` **语句**（R-7）。做法 = 在**原文**上跑 import 正则，然后**跳过起点落在
 * 注释/字符串区间内**的匹配 —— 而不是先把字符串内容抹掉再匹配（那样 import 的**路径**也会被抹掉 ⇒ 零命中，
 * 本文件第一版就是这样，被 D-1 的「实测面非空」前置当场抓到）。
 */
export function maskedSpans(src) {
  const s = String(src ?? '');
  const spans = [];
  let i = 0;
  let mode = 'code';
  let start = -1;
  while (i < s.length) {
    const c = s[i];
    const n = s[i + 1];
    if (mode === 'code') {
      if (c === '/' && n === '/') { mode = 'line'; start = i; i += 2; continue; }
      if (c === '/' && n === '*') { mode = 'block'; start = i; i += 2; continue; }
      if (c === "'" || c === '"' || c === '`') { mode = c; start = i; i += 1; continue; }
      i += 1; continue;
    }
    if (mode === 'line') {
      if (c === '\n') { spans.push({ start, end: i }); mode = 'code'; }
      i += 1; continue;
    }
    if (mode === 'block') {
      if (c === '*' && n === '/') { spans.push({ start, end: i + 2 }); mode = 'code'; i += 2; continue; }
      i += 1; continue;
    }
    // 字符串 / 模板串
    if (c === '\\') { i += 2; continue; }
    if (c === mode) { spans.push({ start, end: i + 1 }); mode = 'code'; i += 1; continue; }
    i += 1; continue;
  }
  if (mode !== 'code' && start >= 0) spans.push({ start, end: s.length });
  return spans;
}

/** 文本版（保留给可读性/后续复用）：注释与字符串内容替换为空格，长度不变。 */
export function codeOnly(src) {
  const s = String(src ?? '');
  const chars = s.split('');
  for (const sp of maskedSpans(s)) {
    for (let k = sp.start; k < sp.end; k += 1) if (chars[k] !== '\n') chars[k] = ' ';
  }
  return chars.join('');
}

const inAnySpan = (spans, index) => spans.some((sp) => index >= sp.start && index < sp.end);

/**
 * 抽出一个文件里 **import 语句** 引用的 `provider-dsh/**` 符号。
 *
 * @returns {Array<{file:string, line:number, symbol:string, target:string}>} `file` = lib 相对 posix 路径
 */
export function importsOf(src, fileRelFromLib) {
  const original = String(src ?? '');
  const spans = maskedSpans(original);
  const lines = original.split('\n');
  const lineStart = (n) => { let off = 0; for (let k = 0; k < n; k += 1) off += lines[k].length + 1; return off; };
  const out = [];
  const file = fileRelFromLib.split(path.sep).join('/');

  for (let i = 0; i < lines.length; i += 1) {
    // 语句级起点：行首（可含缩进）就是 `import`
    if (!/^\s*import\b/.test(lines[i])) continue;
    if (inAnySpan(spans, lineStart(i))) continue;   // R-7：注释里的同形文本不算
    // **按语句**累积到 `from '…'` 为止（不跨到下一条语句 ⇒ 防「第一条 import 吞掉后面所有 from」）
    let text = '';
    let j = i;
    for (; j < lines.length && j < i + 60; j += 1) {
      text += lines[j] + '\n';
      if (/\bfrom\s*(['"])[^'"]*\1/.test(text)) break;
    }
    const m = text.match(/^\s*import\s+([\s\S]*?)\s+from\s*(['"])([^'"]*)\2/);
    if (!m) { i = j; continue; }
    const target = m[3];
    const line = i + 1;
    i = j;
    if (!target.includes('provider-dsh/')) continue;  // 非本判据对象
    const clause = m[1];
    // 具名导入 `{ a, b as c }` ⇒ 取导入名（`as` 左侧）
    const named = clause.match(/\{([\s\S]*?)\}/);
    const symbols = [];
    if (named) {
      for (const part of named[1].split(',')) {
        const t = part.trim();
        if (!t) continue;
        const name = t.split(/\s+as\s+/)[0].trim();
        if (name) symbols.push(name);
      }
    } else {
      // 默认导入 / 命名空间导入（本仓目前未用，留可见处理，避免静默漏判）
      const def = clause.trim();
      if (def && !def.startsWith('*')) symbols.push(def);
    }
    for (const symbol of symbols) out.push({ file, line, symbol, target });
  }
  return out;
}

/** 递归扫一棵 `lib/` 树（**可指向临时目录** ⇒ 可达构造复用同一实现，不另建第二套判据）。 */
export function scanTree(libRoot) {
  const found = [];
  const walk = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, ent.name);
      if (ent.isDirectory()) { walk(abs); continue; }
      if (!/\.(js|ts)$/.test(ent.name)) continue;
      const rel = path.relative(libRoot, abs);
      if (isExempt(rel)) continue;
      found.push(...importsOf(fs.readFileSync(abs, 'utf8'), rel));
    }
  };
  walk(libRoot);
  return found;
}

const keyOf = (e) => e.file + ':' + e.symbol;

/**
 * **双向相等**（spec §D-3）：
 *   · `added` = 实测有、白名单无 ⇒ **新增依赖**（判红）
 *   · `stale` = 白名单有、实测无 ⇒ **过期白名单**（也判红 —— 防「靠留白名单掩盖已消除的依赖」）
 */
export function diffAgainstWhitelist(found, whitelist) {
  const foundKeys = new Set(found.map(keyOf));
  const wlKeys = new Set(whitelist.map(keyOf));
  const added = [...foundKeys].filter((k) => !wlKeys.has(k)).sort();
  const stale = [...wlKeys].filter((k) => !foundKeys.has(k)).sort();
  return { added, stale, ok: added.length === 0 && stale.length === 0 };
}

/**
 * 白名单（**只许减不许增**，spec R-5）。每条 4 字段：`file` / `symbol` / `class` / `reason`。
 * `class`：**A1** = 可改（有注入面，本批保留，为 β 提供可检索靶面）｜**A3** = 显式例外（结构不可消）。
 */
export const WHITELIST = [
  // ── A1（可改，本批不改；β 落地后应删这几条）────────────────────────────
  // 【L1 拆分后】三条 A1 的 `file` 键随文件迁移改名（`api.js` → `panel/api.js`、`mcp/**` → `panel/mcp/**`）；
  //   条目数、class 构成与 reason 均不变 —— 棘轮防的是「无意新增依赖」，搬家不是新增。
  { file: 'panel/api.js', symbol: 'createHttpPort', class: 'A1', reason: '纯依赖 ctx 的工厂；本模块已有 deps 注入面（createApi(ctx, deps)）⇒ 可改「注入优先 + 回落直构」，本批不改' },
  { file: 'panel/mcp/data-plane-server.js', symbol: 'createToolsPort', class: 'A1', reason: '纯依赖 ctx；模块已有 deps 参数（installMcpDataPlane(ctx, deps)）⇒ 可改注入优先，本批不改' },
  { file: 'panel/mcp/data-plane-server.js', symbol: 'createHttpPort', class: 'A1', reason: '同上（同一模块的 HTTP 面直构点）' },
  // ── A3（显式例外：需 per-call 参数 或 属注册动作现场）────────────────────
  { file: 'engine/dispatch-core.js', symbol: 'createAgentPort', class: 'A3', reason: 'agentPort 需 per-call presetFor（热更配置）⇒ 结构不可预装配；⑤E 拆分后由 dispatch-core.js 持有' },
  { file: 'tools/host-surface.js', symbol: 'createRosterPort', class: 'A3', reason: 'rosterPort 需 per-call agent 凭据（exec.agent）⇒ 不可预装配' },
  // 【2026-11-06 新增 · 批 punky-engine-fix2-20261106 · F-8 返工】用户口径：「roster 不是加载时读的，
  //   是实时读的，provider 只是给入口」⇒ 本处与上面 `tools/host-surface.js` 那条**同 class 同理由**，
  //   是 A3 模式在「建批路径」上的**首个消费者**（此前该路径不读 roster，故这条依赖第一次被触及）。
  //   ⚠ 不属「新增依赖方向」：`createRosterPort` 在引擎侧原已有两处（`tools/host-surface.js` 在册判定、
  //   `bridge/dispatch-register.js` 派发对账），棘轮防的是「无意新增」，本处是**同模式的有意复用**。
  { file: 'tools/wave-plan-tools.js', symbol: 'createRosterPort', class: 'A3', reason: '建批期按 exec.agent 现取宿主名册（roster 实时读、不可预装配）；与 tools/host-surface.js 同理由' },
  { file: 'bridge/dispatch-register.js', symbol: 'createRosterPort', class: 'A3', reason: '同上：对账期按 exec.agent 现取凭据' },
  { file: 'tools/register.js', symbol: 'createToolsPort', class: 'A3', reason: '属**注册动作现场**（registerTool）；预装配只是把 create 挪位置，不减少依赖' },
  { file: 'tools/tier-gate.js', symbol: 'createToolsPort', class: 'A3', reason: '同上：installGuard 属装配动作现场（且该方法是**追加**式，见文件头 A4 警示）' },
  { file: 'tools/write-provenance-guard.js', symbol: 'createToolsPort', class: 'A3', reason: '同上：installGuard 现场' },
  { file: 'tools/swarm-comms.js', symbol: 'createAgentPort', class: 'A3', reason: '需 per-call agent 会话（唤醒目标可每次不同）⇒ 不可预装配' },
  // 【2026-11-18 新增 · N-2 干预节流守卫】两条与上面**同 class 同理由**，是既有模式的**同族复用**而非新方向：
  //   棘轮防的是「无意新增依赖」，本处是守卫面唯一能落地的地方（`installGuard` 必须在装配动作现场）。
  //   ⚠ 本次是本批**唯一一处棘轮放宽**，已在报告 §B-3 显式登记并待用户确认。
  { file: 'tools/intervention-throttle-guard.js', symbol: 'createToolsPort', class: 'A3', reason: '同 tools/write-provenance-guard.js：installGuard 属装配动作现场（不构造 port 就无法注册守卫）' },
  { file: 'tools/intervention-throttle-guard.js', symbol: 'createRosterPort', class: 'A3', reason: '同 bridge/dispatch-register.js：name→worker 会话须按 exec.agent 现取名册（`send_message` 只给名字，无 lane/batchId）' },
  // 【2026-11-27 新增 · 宿主 SDK 门面绑定】本批**唯一一处净增**（Leader 门禁签收，非用户裁决面）：
  //   宿主依赖收敛到 lib/provider-dsh/host-sdk.js 后，工具工厂仍需一个「取宿主」的单点；
  //   仓内约 120 处夹具以 createTools(ctx,{store,root}) 直调、不传 host ⇒ 纯注入不可行，须留回落入口。
  // 【2026-11-27 · 批 punky-engine-pure-spec · M-23】**符号改名，条数不变（净增仍 0）**：
  //   工具文件改产纯 spec 后，「取宿主」不再是 `defineTool` 而是整个**适配面**（`adapt`/`validate`/`bound`），
  //   provider 侧对应导出改名 `bindHostSdk` → `hostFace`（plan §S-3「导出恰 1 符号」）。
  //   本仓判据比对的是 (file, **import 的符号名**)，故此处填 `hostFace`；
  //   引擎侧导出名 `hostAdapter()`（`tools/host-binding.js`）不是 import 符号，不进本表。
  { file: 'tools/host-binding.js', symbol: 'hostFace', class: 'A3', reason: '宿主**适配面**单点（spec→宿主 tool 的唯一调用点）：`hostAdapter()` 里转 `hostFace()`；未绑定态在 `adapt()` 上抛 HOST_SDK_UNBOUND（构造产 spec、使用才绑）' },
];

// ── D-2：白名单结构可审计（4 字段 + class 值域 + reason 非空）────────────────────────────
test('D-2 白名单每条 4 字段、class ∈ {A1,A3}、reason 非空', () => {
  for (const e of WHITELIST) {
    assert.deepEqual(Object.keys(e).sort(), ['class', 'file', 'reason', 'symbol'],
      '条目字段须恰为 {file, symbol, class, reason}；实际=' + JSON.stringify(e));
    assert.ok(['A1', 'A3'].includes(e.class), 'class 只许 A1/A3；实际=' + e.class);
    assert.equal(typeof e.reason === 'string' && e.reason.length >= 8, true,
      'reason 须非空且可读（禁「不知道就加白名单」）；实际=' + JSON.stringify(e.reason));
    assert.equal(e.file.includes('\\'), false, 'file 须用 posix 分隔（可审计、跨平台一致）');
  }
  // 分类构成（spec §D-6：A1=3 / A3=7 的**符号级**构成；β 落地后 A1 应减到 0 ⇒ 本断言随之收紧）
  assert.deepEqual({
    A1: WHITELIST.filter((e) => e.class === 'A1').length,
    A3: WHITELIST.filter((e) => e.class === 'A3').length,
  }, { A1: 3, A3: 11 }, '分类构成须为 A1=3 / A3=11（β 后 A1 应归零；A3 演进：2026-11-06 建批期 roster 实读 +1 ⇒ 8；2026-11-18 N-2 干预节流守卫 +2 ⇒ 10；2026-11-27 宿主 SDK 门面绑定单点 +1 ⇒ 11）');
});

// ── D-1 / D-3：**双向相等**（本判据的主体）──────────────────────────────────────────────
test('D-1/D-3 实测集合 ≡ 白名单集合（双向相等）：既无新增依赖，也无过期白名单', () => {
  const found = scanTree(LIB);
  assert.ok(found.length > 0, '夹具前提：实测面非空（否则双向相等会因两侧皆空而假绿）');
  const { added, stale, ok } = diffAgainstWhitelist(found, WHITELIST);
  assert.deepEqual(added, [],
    '**新增依赖**：以下 (file:symbol) 在实测中 import 了 provider-dsh 但白名单没有 —— '
    + '本批方向是「引擎不依赖 provider」，新增须显式提交理由（白名单只许减不许增）：' + JSON.stringify(added));
  assert.deepEqual(stale, [],
    '**过期白名单**：以下条目已不在实测面里 —— 必须删除，不得靠留白名单掩盖已消除的依赖：' + JSON.stringify(stale));
  assert.equal(ok, true, '双向相等必须成立；added=' + JSON.stringify(added) + ' stale=' + JSON.stringify(stale));
});

// ── 可达构造 ①：白名单**外**的 import ⇒ 必红（真扫一棵临时 lib 树）────────────────────────────
test('D-4① 白名单外的 import ⇒ 判据必红（真实扫描：临时 lib 树）', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-deps-dir-'));
  try {
    fs.mkdirSync(path.join(dir, 'tools'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tools', 'newcomer.js'),
      "import { createToolsPort } from '../provider-dsh/tools-http.js';\nexport const x = 1;\n", 'utf8');
    const found = scanTree(dir);
    assert.equal(found.length, 1, '夹具前提：临时树恰命中 1 条 import；实际=' + JSON.stringify(found));
    const { added, ok } = diffAgainstWhitelist(found, WHITELIST);
    assert.equal(ok, false, '白名单外 ⇒ **必须判红**');
    assert.deepEqual(added, ['tools/newcomer.js:createToolsPort'], '须点名 file:symbol；实际=' + JSON.stringify(added));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ── 可达构造 ②：**注释里**的 import 字样 ⇒ 不得误报（codeOnly 生效）──────────────────────────
test('D-4② 注释/字符串里的同形 import ⇒ 不得误报（只判 import 语句）', () => {
  const samples = [
    "// import { createToolsPort } from '../provider-dsh/tools-http.js';\nexport const a = 1;\n",
    "/* import { createAgentPort } from '../provider-dsh/agent.js'; */\nexport const b = 2;\n",
    "export const c = \"import { createRosterPort } from '../provider-dsh/roster.js'\";\n",
    "export const d = `x: import { createHttpPort } from '../provider-dsh/tools-http.js'`;\n",
  ];
  for (const [i, src] of samples.entries()) {
    const found = importsOf(src, 'tools/sample' + i + '.js');
    assert.deepEqual(found, [], '样本 ' + i + '：注释/字符串里的 import 字样**不得**被计入实测面；实际=' + JSON.stringify(found));
    assert.equal(diffAgainstWhitelist(found, []).ok, true, '样本 ' + i + '：空实测面对空白名单 ⇒ 无违规（证明「不误报」不是因为全局 stale 被掩盖）');
  }
  // 反向对照：**真** import 必须被计入（否则上面的「不误报」可以用「恒不识别」蒙过去）
  const real = importsOf("import { createToolsPort } from '../provider-dsh/tools-http.js';\n", 'tools/real.js');
  assert.deepEqual(real.map((r) => r.symbol), ['createToolsPort'], '真 import 必须被识别（反假绿）');
});

// ── 可达构造 ③：变异 —— 删掉「实测集合」比对改成恒 0 ⇒ ① 必红 ─────────────────────────────
test('D-5 变异：把比对逻辑改成恒 0 违规 ⇒ D-4① 的构造必须失去判别力（必红）', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-deps-mut-'));
  try {
    fs.mkdirSync(path.join(dir, 'tools'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tools', 'newcomer.js'),
      "import { createToolsPort } from '../provider-dsh/tools-http.js';\n", 'utf8');
    const found = scanTree(dir);

    // 变异体：删掉比对，恒报「无违规」（= 判据被架空）
    const mutatedDiff = () => ({ added: [], stale: [], ok: true });
    assert.equal(mutatedDiff(found, WHITELIST).ok, true,
      '变异体在**同一输入**下报绿 ⇒ 说明 D-4① 的红完全依赖真实比对逻辑（不是环境噪声）');

    const real = diffAgainstWhitelist(found, WHITELIST);
    assert.equal(real.ok, false, '真实比对在同输入下报红 ⇒ 两结论**必须不同**（相同 ⇒ 判据无鉴别力）');
    assert.notDeepEqual({ ok: mutatedDiff(found, WHITELIST).ok }, { ok: real.ok },
      '变异体与真实判据结论必须不同（相同则说明比对逻辑可被删除而不被发现）');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ══ D-6..D-9：`PEER_LEAVES` 机器棘轮 ══════════════════════════════════════════════════════════
//
// 批 `punky-audit-fix-20261202`（lane `e5-topic`；闭合 `punky-topic-migrate-20261202` 的 `A1-MUST-3`）。
//
// 缺口的形态（实测）：`PEER_LEAVES` —— 墙内**允许跨墙引用**的 core 冻结叶子清单 —— 此前**只存在于注释**
//   （`lib/guard/wiring.js:22`、`lib/governance/receipt-model.js:10`、`lib/panel/surface.js:26`、
//   `lib/panel/mcp/data-plane-server.js:20`），`test/` 侧**零命中**。注释不随代码走：谁都可以加一条跨墙
//   import 而不被任何判据发现，注释里的清单与真实边集可以长期漂移。
// ⇒ 本棘轮把注释**升格为可机核的边集**：`lib/panel/**` 每一处**跨墙相对 import** 的 (file, leaf) 边
//   **双向相等**于下表显式清单（`added` = 实测有白名单无 ⇒ 判红；`stale` = 白名单有实测无 ⇒ 也判红）。
//   方法学与 D-1/D-3 同源：**白名单只许减不许增**，新增边须显式提交理由。
//
// 口径（为什么不写成计数字面量）：判据的判据对象是**边的身份**（哪个文件的哪个墙外叶子），不是条数 ——
//   条数相等但边全换过的白名单完全可能，那样的「相等」等于没判。

const PANEL = path.join(LIB, 'panel');

/**
 * 抽出一个文件里**全部相对 import**（含副作用 `import './x.js'`）的说明符。
 * 注释 / 字符串里的同形文本不计（复用 `maskedSpans` ⇒ 与 D-1 同一条「只判 import 语句」口径）。
 * @returns {Array<{target:string, line:number}>}
 */
export function relImportsOf(src) {
  const original = String(src ?? '');
  const spans = maskedSpans(original);
  const lines = original.split('\n');
  const lineStart = (n) => { let off = 0; for (let k = 0; k < n; k += 1) off += lines[k].length + 1; return off; };
  const out = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (!/^\s*import\b/.test(lines[i])) continue;
    if (inAnySpan(spans, lineStart(i))) continue;
    let text = '';
    let j = i;
    for (; j < lines.length && j < i + 60; j += 1) {
      text += lines[j] + '\n';
      if (/\bfrom\s*(['"])[^'"]*\1/.test(text)) break;                             // 带 from 子句
      if (/^\s*import\s*(['"])[^'"]*\1\s*;?\s*$/.test(lines[j])) break;            // 副作用 import
    }
    const withFrom = text.match(/^\s*import\s+[\s\S]*?\bfrom\s*(['"])([^'"]*)\1/);
    const sideEffect = text.match(/^\s*import\s*(['"])([^'"]*)\1/);
    const m = withFrom ?? sideEffect;
    if (!m) { i = j; continue; }
    out.push({ target: m[2], line: i + 1 });
    i = j;
  }
  return out;
}

/**
 * 一个 panel 文件的**跨墙边**：只认相对说明符，且解析后逃出 `panel/**` 的那些。
 * `leaf` = 目标在 `lib/` 下的相对 posix 路径（`../state/x.js` ⇒ `state/x.js`），即 PEER_LEAVES 的键形态。
 */
export function panelCrossWallEdgesOf(src, fileRelFromPanel) {
  const file = String(fileRelFromPanel ?? '').split(path.sep).join('/');
  const out = [];
  for (const { target } of relImportsOf(src)) {
    if (!target.startsWith('.')) continue;              // 裸包名（node: / 三方）不属墙与 PEER_LEAVES 面
    const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(file), target));
    if (!resolved.startsWith('../')) continue;           // 同墙（panel/**）不是跨墙边
    out.push({ file, leaf: resolved.slice(3) });
  }
  return out;
}

/** 扫一棵 `panel/` 树（**可指向临时目录** ⇒ 可达构造复用同一实现，不另建第二套判据）。 */
export function scanPanelEdges(panelRoot) {
  const found = [];
  const walk = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, ent.name);
      if (ent.isDirectory()) { walk(abs); continue; }
      if (!/\.(js|mjs|ts)$/.test(ent.name)) continue;
      found.push(...panelCrossWallEdgesOf(fs.readFileSync(abs, 'utf8'), path.relative(panelRoot, abs)));
    }
  };
  walk(panelRoot);
  return found;
}

const edgeKeyOf = (e) => e.file + ' -> ' + e.leaf;

/** 边集**双向相等**：`added` = 新增跨墙边（判红）｜`stale` = 过期白名单（判红，防留白掩盖已消除的边）。 */
export function diffEdges(found, whitelist) {
  const foundKeys = new Set(found.map(edgeKeyOf));
  const wlKeys = new Set(whitelist.map(edgeKeyOf));
  const added = [...foundKeys].filter((k) => !wlKeys.has(k)).sort();
  const stale = [...wlKeys].filter((k) => !foundKeys.has(k)).sort();
  return { added, stale, ok: added.length === 0 && stale.length === 0 };
}

/**
 * `PEER_LEAVES` 的**机器形态**：`lib/panel/**` 现存跨墙边逐条在册（每条 = 一个「墙内文件 → core 叶子」边）。
 * 纪律：**只许减不许增**。新增一条边 = 墙内又多了个对外依赖 ⇒ 必须先论证它属「端口面」或「core 冻结叶子」，
 *   并在此处登记理由（这正是此前只写在注释里、没人核的那件事）。删除边时**同步删表**（否则 `stale` 判红）。
 */
export const PANEL_LEAVES = [
  // ── 端口层：契约 §S-4.1 明列的墙内唯一合法跨墙面 ─────────────────────────────────────────
  { file: 'api.js', leaf: 'core-ports.js', reason: '端口层（契约 §S-4.1）：墙内取 core 的单点，`corePort`/`hasCorePort` 的唯一来源' },
  { file: 'index.js', leaf: 'core-ports.js', reason: '同上：薄入口登记 `panelSurface` 端口 + 催挂 `httpSurface` 都要它' },
  { file: 'surface.js', leaf: 'core-ports.js', reason: '同上：装配体取 `config`/`store` 端口' },
  { file: 'topic-assembly.js', leaf: 'core-ports.js', reason: '同上：R3/R4 接线前先 `hasCorePort` 判在场（端口缺席则不订阅）' },
  // ── 事件 / 状态 / schema 叶子：无状态纯读，墙上不受限 ─────────────────────────────────────
  { file: 'api.js', leaf: 'state/event-types.js', reason: '事件类型常量**单点**（禁墙内自建第二份字面量，§P-6 同精神）' },
  { file: 'stream.js', leaf: 'state/batch-feed.js', reason: 'SSE 增量读面的唯一实现（事件索引导航），墙内不自建第二份' },
  { file: 'index.js', leaf: 'schema.js', reason: '入口 B 的 loopback 配置解析 `resolveMcpLoopbackConfig` 唯一定义在 core schema' },
  // ── mailbox（topic 面 B 档债务：经 `panel/topic.js` 转手，mailbox 实现零改动）──────────────
  { file: 'api.js', leaf: 'comms/mailbox.js', reason: 'B 档债务（契约 §S-4.1）：mailbox 读取面经 `panel/topic.js` 转手，实现零改动' },
  { file: 'topic.js', leaf: 'comms/mailbox.js', reason: '同上：topic 发布落 mailbox broadcast（`send` 唯一调用点）' },
  { file: 'topic.js', leaf: 'comms/mailbox-paths.js', reason: '同上：mailbox 落点路径单点（禁墙内重算 path 拼法）' },
  // ── 墙外共享叶子（mcp / webui 的「墙外共享叶子一律 ../../」口径）──────────────────────────
  { file: 'mcp/data-plane-server.js', leaf: 'engine/suite.js', reason: '常驻工具名清单 `RESIDENT_TOOL_NAMES` 是引擎侧单点（墙内复制即漂移）' },
  { file: 'mcp/data-plane-server.js', leaf: 'governance/host-tools.js', reason: '宿主工具交集豁免清单 `HOST_INTERSECT_EXEMPT` 是治理面单点' },
  { file: 'webui/runtime-config.js', leaf: 'governance/preset-loader.js', reason: '预设装载器（配置校验口径单点，墙内不得另立一套）' },
  { file: 'webui/runtime-config.js', leaf: 'hot/config-watch.js', reason: '热更监视装配（watch 能力读数唯一来源）' },
  // ── provider 直构点：A1 类（可改未改，与 D-2 白名单同一批条目同源）─────────────────────────
  { file: 'api.js', leaf: 'provider-dsh/tools-http.js', reason: 'A1：`createHttpPort` 直构点（同 D-2 白名单 `panel/api.js:createHttpPort`；本模块有 deps 注入面，可改注入优先，本批不改）' },
  { file: 'mcp/data-plane-server.js', leaf: 'provider-dsh/tools-http.js', reason: 'A1：同上（`createToolsPort`/`createHttpPort` 的同一模块直构点，同 D-2 白名单两条）' },
];

// ── D-6：白名单结构可审计（3 字段 + 路径形态 + reason 非空）─────────────────────────────────
test('D-6 PANEL_LEAVES 每条 3 字段、file 在 panel 内、leaf 是 lib 相对 posix、reason 非空', () => {
  const seen = new Set();
  for (const e of PANEL_LEAVES) {
    assert.deepEqual(Object.keys(e).sort(), ['file', 'leaf', 'reason'],
      '条目字段须恰为 {file, leaf, reason}；实际=' + JSON.stringify(e));
    assert.equal(typeof e.reason === 'string' && e.reason.length >= 8, true,
      'reason 须非空且可读（禁「不知道就加白名单」）；实际=' + JSON.stringify(e.reason));
    for (const k of ['file', 'leaf']) {
      assert.equal(e[k].includes('\\'), false, k + ' 须用 posix 分隔（可审计、跨平台一致）；实际=' + e[k]);
      assert.equal(e[k].startsWith('/') || e[k].includes('..'), false, k + ' 不得是绝对路径 / 含 `..`；实际=' + e[k]);
    }
    assert.equal(e.leaf.startsWith('panel/'), false, 'leaf 必须是**墙外**目标（同墙相对路径不是跨墙边）；实际=' + e.leaf);
    const key = edgeKeyOf(e);
    assert.equal(seen.has(key), false, '同一条边不得重复登记：' + key);
    seen.add(key);
  }
  assert.equal(PANEL_LEAVES.length > 0, true, '夹具前提：白名单非空（否则双向相等会因两侧皆空而假绿）');
});

// ── D-7：实测边集 ≡ 白名单边集（本判据的主体）────────────────────────────────────────────────
test('D-7 lib/panel/** 跨墙边集 ≡ PANEL_LEAVES（双向相等）：既无新增跨墙边，也无过期白名单', () => {
  const found = scanPanelEdges(PANEL);
  assert.equal(found.length > 0, true, '夹具前提：实测面非空（否则双向相等会因两侧皆空而假绿）');
  const { added, stale, ok } = diffEdges(found, PANEL_LEAVES);
  assert.deepEqual(added, [],
    '**新增跨墙边**：以下 `panel/文件 -> core 叶子` 在实测里存在但 PANEL_LEAVES 未登记 —— '
    + '墙内新增对外依赖须显式提交理由（只许减不许增）：' + JSON.stringify(added));
  assert.deepEqual(stale, [],
    '**过期白名单**：以下边已不在实测面里 —— 必须删除，不得靠留白名单掩盖已消除的依赖方向：' + JSON.stringify(stale));
  assert.equal(ok, true, '双向相等必须成立；added=' + JSON.stringify(added) + ' stale=' + JSON.stringify(stale));
});

// ── D-8：可达构造 —— 白名单外的跨墙边 ⇒ 必红；同墙 / 注释里的同形文本 ⇒ 不得误报 ──────────────
test('D-8 可达构造：白名单外的跨墙 import ⇒ 判据必红；同墙 import 与注释里的同形文本 ⇒ 不得误报', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-panel-edges-'));
  try {
    fs.mkdirSync(path.join(dir, 'mcp'), { recursive: true });
    // ① 白名单外的跨墙边（新增一条 `panel/mcp/x.js -> governance/kernel.js`）⇒ 必红
    fs.writeFileSync(path.join(dir, 'mcp', 'newcomer.js'),
      "import { createGovernanceKernel } from '../../governance/kernel.js';\nexport const x = 1;\n", 'utf8');
    const found = scanPanelEdges(dir);
    assert.deepEqual(found.map(edgeKeyOf), ['mcp/newcomer.js -> governance/kernel.js'],
      '夹具前提：临时树恰命中 1 条跨墙边；实际=' + JSON.stringify(found.map(edgeKeyOf)));
    const { added, ok } = diffEdges(found, PANEL_LEAVES);
    assert.equal(ok, false, '白名单外的跨墙边 ⇒ **必须判红**');
    assert.deepEqual(added, ['mcp/newcomer.js -> governance/kernel.js'], '须点名 file -> leaf；实际=' + JSON.stringify(added));

    // ② 同墙（`./` / `../` 但不逃出 panel/）与注释/字符串里的同形文本 ⇒ **不得**计入实测面
    fs.writeFileSync(path.join(dir, 'mcp', 'samewall.js'),
      "import { a } from '../api.js';\n"
      + "// import { b } from '../../governance/kernel.js';\n"
      + "/* import { c } from '../../../lib/engine/suite.js'; */\n"
      + "export const s = \"import { d } from '../../governance/config.js'\";\n", 'utf8');
    assert.deepEqual(panelCrossWallEdgesOf(fs.readFileSync(path.join(dir, 'mcp', 'samewall.js'), 'utf8'), 'mcp/samewall.js'), [],
      '同墙 `../api.js` 与注释/字符串里的跨墙同形文本**都不得**被计入跨墙边（防「一律判红」式误报）');
    // 反向对照：真跨墙 import 必须被计入（否则上面的「不误报」可以用「恒不识别」蒙过去）
    assert.deepEqual(
      panelCrossWallEdgesOf("import { e } from '../../governance/config.js';\n", 'mcp/real.js').map((e) => e.leaf),
      ['governance/config.js'], '真跨墙 import 必须被识别（反假绿）');
    // ③ 副作用 import（无 from 子句）同属判据对象
    assert.deepEqual(
      panelCrossWallEdgesOf("import '../../governance/kernel.js';\n", 'mcp/side.js').map((e) => e.leaf),
      ['governance/kernel.js'], '副作用 import 也是跨墙边（漏判即盲区）');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ── D-9：变异 —— 把边集比对改成恒真 ⇒ D-8 的构造必须失去判别力（证判据有牙）──────────────────
test('D-9 变异：比对逻辑改成恒真 ⇒ D-8 的构造必须失去判别力（必红）', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-panel-mut-'));
  try {
    fs.mkdirSync(path.join(dir, 'api.js'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'api.js', 'ghost.js'),
      "import { k } from '../../governance/kernel.js';\n", 'utf8');
    const found = scanPanelEdges(dir);
    const mutated = () => ({ added: [], stale: [], ok: true });          // 变异体：判据被架空
    assert.equal(mutated(found, PANEL_LEAVES).ok, true, '变异体在同一输入下报绿');
    assert.equal(diffEdges(found, PANEL_LEAVES).ok, false, '真实比对在同输入下报红 ⇒ 结论必须不同（相同 ⇒ 判据无鉴别力）');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
