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

// punky-fix-p2-20261023 · A1-P2-01（ESM 环 / 首求值 TDZ）的**长期防线 guard**（tester 落）。
//
// ── RED 基线（补丁前 `8d7815b` 形态，必红）────────────────────────────────────────────
//   对 `8d7815b` 的 `lib/watch/heartbeat/primitives.js` 做**首求值**（独立进程 `import()`）会抛：
//     ReferenceError: Cannot access 'REASON_BLIND_RUN_UPSTREAM_NEVER_READY' before initialization
//   栈顶 = `lib/watch/heartbeat/notice.js`（该模块在**模块顶层**用 `primitives.js` 的 `const`
//   构造 `new Set([...])`）。同一矩阵在补丁前是 **13/14 OK**（仅 `primitives` 抛），补丁后 **14/14 OK**。
//   ⇒ 本文件的两组断言在补丁前必红，是标准 RED→GREEN 构造（不是「恒真套话」）。
//
// ── 为什么是**长期**防线（不是一次性验收）────────────────────────────────────────────
//   拆环后**仍有 1 个 SCC / 8 模块**（`watch/heartbeat/{activity,context,evidence,longrun,primitives,
//   stalled,state-surface}.js` + `watch/lane-heartbeat.js`）。它当前之所以不崩，**仅因**残余边全部指向
//   聚合器 `lane-heartbeat.js` 的**函数声明**（ESM 实例化期即初始化 ⇒ 首求值不读其值）。
//   任一条件被破坏即回到 TDZ 崩溃面：
//     ① 环内模块在**模块顶层**读另一环内模块的 `const` / `let`；
//     ② 环内导出改成 `const` 箭头函数（不再是函数声明）；
//     ③ 新增「叶子模块反向 import 聚合器」的边。
//   ⇒ **14 个模块的首求值清单不得缩减**（缩一个就少一个可触发入口的护栏）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
// 批 `punky-engine-pure-spec` / lane `e2-retire`：宿主依赖解析钩子已随 vendor 链整链删除
// ⇒ 子进程 argv **不再**注入 `--import <hook>`。判据不受影响：`lib/**` 已零宿主静态 import
//   （AC-1 / PF-1·PF-2 守卫），裸子进程即可装载本矩阵的 14 个入口 —— 若哪天又出现静态宿主
//   import，红的是「装载失败」而不是本用例要判的 TDZ，仍属真红。

const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LIB = path.join(PKG_ROOT, 'lib');

/** 首求值矩阵的**冻结清单**（14 个入口；不得缩减 —— 见文件头「长期防线」）。 */
const FIRST_EVAL_MODULES = Object.freeze([
  'lib/index.js',
  'lib/watch/lane-heartbeat.js',
  'lib/watch/heartbeat/primitives.js',
  'lib/watch/heartbeat/notice.js',
  'lib/watch/heartbeat/context.js',
  'lib/watch/heartbeat/activity.js',
  'lib/watch/heartbeat/evidence.js',
  'lib/watch/heartbeat/longrun.js',
  'lib/watch/heartbeat/stalled.js',
  'lib/watch/heartbeat/state-surface.js',
  'lib/watch/heartbeat/scan.js',
  'lib/watch/heartbeat/replay.js',
  'lib/state/gates.js',
  'lib/wave-plan.js',
]);

/** 首求值矩阵的**棘轮基线**（只锁「不得缩减」，不锁「恰好多少」）。
 *  语义见文件头「长期防线」：少一个入口就少一条可触发 TDZ 的护栏 ⇒ 只许保持、不许删。
 *  合法演进（新增首求值入口）请只加在上面的 `FIRST_EVAL_MODULES`，**不要**动本基线。
 */
const FIRST_EVAL_BASELINE = Object.freeze([
  'lib/index.js',
  'lib/watch/lane-heartbeat.js',
  'lib/watch/heartbeat/primitives.js',
  'lib/watch/heartbeat/notice.js',
  'lib/watch/heartbeat/context.js',
  'lib/watch/heartbeat/activity.js',
  'lib/watch/heartbeat/evidence.js',
  'lib/watch/heartbeat/longrun.js',
  'lib/watch/heartbeat/stalled.js',
  'lib/watch/heartbeat/state-surface.js',
  'lib/watch/heartbeat/scan.js',
  'lib/watch/heartbeat/replay.js',
  'lib/state/gates.js',
  'lib/wave-plan.js',
]);
// ── 【⑨-2 · 2026-11-09 显式升级：残余环已归零】────────────────────────────────────────
// 本 guard 原本冻结「1 个 SCC / 8 模块 / 24 条环内边 / 1 条外部入边」——那 8 个成员**全部在 watch 域**。
// ⑨-2 把它们拆掉了：判定原语下沉 `heartbeat/verdict.js`、判定本体下沉 `heartbeat/judge.js`、
// `laneStateOf` 等谓词直连真源 `state/lane-state.js`，`lane-heartbeat.js` 只留装配与 re-export。
// ⇒ 全仓静态 ESM 环数 = 0（实测）。
// 按本文件头「长期防线」的升级协议：**成员集/边集变化必须由本 guard 显式升级**，故三张冻结表翻为空，
// 并把原 8 个成员另存为 `FORMER_SCC_MEMBERS` —— 它们是 TDZ 风险集中区，首求值清单必须继续覆盖
// （否则「从清单里删掉一个环成员」这类退化就失去了判据，见 A2-G14 ③ R6 构造）。
/** 残余环的冻结成员集（⑨-2 之后为空：全仓无环）。 */
const RESIDUAL_SCC = Object.freeze([]);

/** 残余环的 SCC 个数（⑨-2 之后为 0；与成员集断言互补）。 */
const RESIDUAL_SCC_COUNT = 0;

/** ⑨-2 拆环**之前**的环成员（8 模块，已排序）。它们不是环成员了，但仍是 TDZ 风险集中区：
 *  首求值清单必须继续覆盖它们 —— 这是「清单缩水」判据在无环世界里的等价落点。 */
const FORMER_SCC_MEMBERS = Object.freeze([
  'watch/heartbeat/activity.js',
  'watch/heartbeat/context.js',
  'watch/heartbeat/evidence.js',
  'watch/heartbeat/longrun.js',
  'watch/heartbeat/primitives.js',
  'watch/heartbeat/stalled.js',
  'watch/heartbeat/state-surface.js',
  'watch/lane-heartbeat.js',
]);

// ── A2-G14 强化用的常量面（批 punky-fix-house-20261023 / h5-tester）──────────────────
// `KNOWN_DYNAMIC_EDGES` = 全 lib 中**动态 import** 形态的已知边（证动态分支不是死码）。
// 冻结值来源：本文件落地时对 `9aba643`+本批工作树的实测（边集 24 / 入边 3 / 动态边 1）。
// 改这些常量 = 显式声明「环的形状变了」，必须在 commit message 写明理由（见规格 R-H）。
//
// 【A 类改写 · TA-F04 / S7-03 · 已删两张冻结空表】原 `RESIDUAL_SCC_EDGES` / `RESIDUAL_SCC_INBOUND` 在
//   ⑨-2 拆环后翻空，唯一用途是与「由空成员集派生的空边集」比较（空==空恒真，扫描器失效时也绿）。
//   两张表已删，判据面改由 A2-G14 ① 的**阳性前置**（构造非空边集自证谓词可判 + 真实边集非空）承担；
//   历史值（边集 24 / 外部入边 3）与两条已消除的入边（`index.js -> watch/lane-heartbeat.js`、
//   `tools/query-tools.js -> watch/lane-heartbeat.js`）保留在此供复核。
/** 已知动态 import 边（全 lib 唯一一处：`lib/tools/lane-tools.js` 的 `await import('../watch/lane-heartbeat.js')`）。 */
const KNOWN_DYNAMIC_EDGES = Object.freeze([]); // B1：全 lib 已无动态 import 边（唯一一处随工具组装段删除）

/** 在**独立子进程**里首求值一个模块（同进程会命中 ESM 模块缓存 ⇒ 掩盖 TDZ）。 */
function firstEvalInChild(rel) {
  const url = pathToFileURL(path.join(PKG_ROOT, rel)).href;
  try {
    const out = execFileSync(process.execPath, [
      '--input-type=module', '-e',
      `import(${JSON.stringify(url)}).then(() => console.log('OK'))`,
    ], { cwd: PKG_ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return { ok: out.includes('OK'), stderr: '' };
  } catch (e) {
    const stderr = String(e?.stderr ?? e?.message ?? e);
    return { ok: false, stderr: stderr.split('\n').filter(Boolean).pop() ?? stderr };
  }
}

// ── 静态 ESM 图 + Tarjan SCC（边 = 静态 import/export-from 的相对说明符）──────────────
const EDGE_RE = /(?:^|\n)\s*(?:import|export)\s+(?:[^'"();]*?\s+from\s+)?['"]([^'"]+)['"]/g;

function walkJs(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkJs(p, out);
    else if (e.isFile() && e.name.endsWith('.js')) out.push(p);
  }
  return out;
}

function buildGraph() {
  const files = walkJs(LIB);
  const ids = new Map(files.map((f, i) => [f, i]));
  const names = files.map((f) => path.relative(LIB, f).split(path.sep).join('/'));
  const graph = files.map(() => new Set());
  for (const [i, f] of files.entries()) {
    const src = readFileSync(f, 'utf8');
    EDGE_RE.lastIndex = 0;
    let m;
    while ((m = EDGE_RE.exec(src)) !== null) {
      const spec = m[1];
      if (!spec.startsWith('.')) continue;
      let abs = path.resolve(path.dirname(f), spec);
      if (!abs.endsWith('.js')) abs += '.js';
      const j = ids.get(abs);
      if (j !== undefined && j !== i) graph[i].add(j);
    }
  }
  return { files, names, graph };
}

function tarjanScc(graph) {
  const n = graph.length;
  const idx = new Array(n).fill(-1);
  const low = new Array(n).fill(0);
  const onStack = new Array(n).fill(false);
  const stack = [];
  const sccs = [];
  let counter = 0;
  const strongconnect = (v) => {
    idx[v] = counter;
    low[v] = counter;
    counter += 1;
    stack.push(v);
    onStack[v] = true;
    for (const w of graph[v]) {
      if (idx[w] === -1) {
        strongconnect(w);
        low[v] = Math.min(low[v], low[w]);
      } else if (onStack[w]) {
        low[v] = Math.min(low[v], idx[w]);
      }
    }
    if (low[v] === idx[v]) {
      const comp = [];
      let w;
      do {
        w = stack.pop();
        onStack[w] = false;
        comp.push(w);
      } while (w !== v);
      if (comp.length > 1) sccs.push(comp);
    }
  };
  for (let v = 0; v < n; v += 1) if (idx[v] === -1) strongconnect(v);
  return sccs;
}

// ── A2-G14 ② · 动态 `import('…')` 边（本批新增面；上面的 `EDGE_RE`/`buildGraph` **零改动**）──
// `EDGE_RE` 只认**静态** import ⇒ `import('…')` 形态的边在图里「隐身」：把环内一条静态返边改写成
// `await import('./x.js')` 后，成员集不变、静态边集变小、而结构断言「看不见这条边消失了」。
// `buildGraphWithDynamic()` = 在 `buildGraph()`（既有实现，逐字复用）之上**补扫**动态形态，
// 返回 `{ names, graph, edges }`；`edges` 逐条带 `kind`（static / dynamic），供边集冻结与「动态独有边」断言使用。
/** 动态 `import('…')` / `await import("…")` 形态（前置非 `.`/标识符字符，避免误吃 `foo.import(`）。 */
const DYNAMIC_IMPORT_RE = /(?:^|[^.\w$])import\s*\(\s*['"]([^'"]+)['"]/g;

function buildGraphWithDynamic() {
  const base = buildGraph();
  const { files, names, graph } = base;
  const ids = new Map(files.map((f, i) => [f, i]));
  const edges = [];
  for (const [i, f] of files.entries()) {
    const src = readFileSync(f, 'utf8');
    for (const [re, kind] of [[EDGE_RE, 'static'], [DYNAMIC_IMPORT_RE, 'dynamic']]) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(src)) !== null) {
        const spec = m[1];
        if (!spec.startsWith('.')) continue;
        let abs = path.resolve(path.dirname(f), spec);
        if (!abs.endsWith('.js')) abs += '.js';
        const j = ids.get(abs);
        if (j === undefined || j === i) continue;
        if (kind === 'dynamic') graph[i].add(j); // 静态边已由 buildGraph 加入（幂等 add 亦可，此处只补动态）
        edges.push({ from: names[i], to: names[j], kind });
      }
    }
  }
  return { files, names, graph, edges };
}

test('A1-P2-01 / AC-8 · 首求值矩阵：14 个入口逐个独立进程 import 全 OK（RED 基线 = primitives 抛 TDZ）', () => {
  // ── 单调棘轮（取代 `FIRST_EVAL_MODULES.length === 14`）────────────────────
  // 本断言的语义是「清单**不得缩减**」（注释自陈 + `:362` 反向构造注释「长度仍 14 ⇒ 长度断言仍绿」），
  // 不是「恰好 14」。改断：棘轮基线 14 集 ⊆ 清单 ⇒ 删任一入口在此红且**点名**；清单可多于基线（态①不红）。
  {
    const listed = new Set(FIRST_EVAL_MODULES);
    const shrunk = FIRST_EVAL_BASELINE.filter((m) => !listed.has(m));
    assert.deepEqual(shrunk, [], '首求值清单不得缩减（点名缺失入口）：' + JSON.stringify(shrunk));
    assert.ok(FIRST_EVAL_MODULES.length >= FIRST_EVAL_BASELINE.length,
      '首求值清单规模不得低于棘轮基线 ' + FIRST_EVAL_BASELINE.length
      + '（实测 ' + FIRST_EVAL_MODULES.length + '；新增入口不触红，缩减才红）');
  }
  assert.ok(FIRST_EVAL_MODULES.includes('lib/watch/heartbeat/primitives.js'), 'TDZ 根因入口必须在清单内');
  assert.ok(FIRST_EVAL_MODULES.includes('lib/watch/lane-heartbeat.js'), '聚合器入口必须在清单内');

  const bad = [];
  for (const rel of FIRST_EVAL_MODULES) {
    const r = firstEvalInChild(rel);
    if (!r.ok) bad.push(rel + ' ⇒ ' + r.stderr);
  }
  assert.deepEqual(bad, [], '全部 14 个入口的首求值都必须不抛（任一抛 = 环内顶层读未初始化绑定）');
});

test('A1-P2-01 / AC-8 · 冷加载冒烟：包入口 import 成功且 inject 声明面不被环破坏', async () => {
  const m = await import('../lib/index.js');
  assert.equal(typeof m.apply, 'function', 'lib/index.js 必须导出 apply');
  assert.equal(m.name, 'dsh-punky-swarm', 'name 声明');
  // 【P0-3 门禁解冻 · 批 `punky-adapter-p0-20261031`】原断言把 inject **逐字冻结**为
  //   `['tools','webServer','subagents']` —— 那是**宿主服务名清单**。provider 拆分后引擎行
  //   inject 内宿主服务名必须为 0（J4'-a），三键会迁到 provider 行 ⇒ 该冻结先把拆分批判红。
  //   语义等价改写（本用例的真命题是「声明面不被环破坏」）：只核
  //   ① 结构合法（数组 / 每键非空字符串 / 无重复）② 由**单一来源标识符**驱动（禁手写数组字面量）。
  //   反向可控：把 inject 写成 `['tools','tools']`、`[1,2]`、或 `['a','b']` 字面量 ⇒ 本断言均红。
  assert.equal(Array.isArray(m.inject), true, 'inject 必须是数组（宿主归一化为 name→config 映射，逐名 required）');
  assert.equal(m.inject.every((k) => typeof k === 'string' && k.length > 0), true,
    'inject 每个键必须是非空字符串；实际=' + JSON.stringify(m.inject));
  assert.equal(new Set(m.inject).size, m.inject.length, 'inject 不得含重复键；实际=' + JSON.stringify(m.inject));
  const injectDeclLine = (readFileSync(path.join(PKG_ROOT, 'lib', 'index.js'), 'utf8').match(/^export const inject = .*$/m) ?? [''])[0];
  assert.match(injectDeclLine, /^export const inject = [A-Za-z_$][\w$]*;$/,
    'inject 必须由**单一来源标识符**驱动（键集是装配面契约，须单点；禁在手写数组字面量里逐键枚举）；实际=' + JSON.stringify(injectDeclLine));
});

test('A1-P2-01 / AC-8 · 静态 ESM 环：全仓 SCC 数 = 0（BEFORE = 2 SCC / 13 模块 → 1 SCC / 8 → **0**）', () => {
  // 【A 类改写 · TA-F04 / S7-03】⑨-2 拆环后 `RESIDUAL_SCC` 翻空 ⇒ 原来的
  //   `assert.deepEqual(members, [...RESIDUAL_SCC].sort())` 在「上一行已断 `sccs.length === 0`」的前提下
  //   **恒真**（同集合必同规模），更要紧的是它对「判据自身坏掉」全盲：依赖扫描器不再认边 / SCC 检测器
  //   恒报无环时，两侧仍同为 `[]`，全件 7 例照样全绿（实跑读数见 `exec/workset-a.md`）。
  //   现判据加**三条阳性前置**，使「结果为空」不再是唯一的可判面：
  //     ① 检测器有鉴别力 —— 对构造的 2 环必须报出该 SCC（检测器恒报空 ⇒ 红）；
  //     ② 扫描器有产出 —— 被测边集必须非空（正则失配 / 图恒空 ⇒ 红）；
  //     ③ 被比集合逐项在场 —— 拆环前的 8 个环成员必须仍在被测静态图中（图缩水 ⇒ 红）。
  //   图用 `buildGraphWithDynamic()`（与 A2-G14 共享同一构建器；A2-G14 ② 已断「两种口径的 SCC 数一致」）。
  const { names, graph, edges } = buildGraphWithDynamic();
  assert.deepEqual(
    tarjanScc([new Set([1]), new Set([0])]).map((c) => [...c].sort((a, b) => a - b)),
    [[0, 1]],
    '阳性前置①：SCC 检测器必须把构造的 2 环报成 1 个 SCC（检测器恒报空 ⇒ 本处红）',
  );
  assert.equal(edges.length > 0, true, '阳性前置②：被测静态边集必须非空（依赖扫描器失效 ⇒ 本处红）');
  const missingFormer = FORMER_SCC_MEMBERS.filter((m) => !names.includes(m));
  assert.deepEqual(missingFormer, [],
    '阳性前置③：拆环前的 8 个环成员必须仍在被测静态图中（图缩水 ⇒ 红）：' + JSON.stringify(missingFormer));
  const sccs = tarjanScc(graph);
  assert.equal(sccs.length, RESIDUAL_SCC_COUNT,
    '⑨-2 之后全仓必须无环（0 个 >1 的 SCC）；环一旦回来，本条会逐成员点名：'
    + JSON.stringify(sccs.map((c) => c.map((i) => names[i]))));
});

test('A1-P2-01 / REVERSE · SCC2 四模块两两不成环（证明 handoffGate* 下沉真的切断了环，而非巧合）', () => {
  const { names, graph } = buildGraph();
  const byName = new Map(names.map((nm, i) => [nm, i]));
  const scc2 = ['state/gates.js', 'state/gates/entry.js', 'state/gates/handoff.js', 'wave-plan.js'];
  const ids = scc2.map((nm) => {
    const i = byName.get(nm);
    assert.notEqual(i, undefined, '模块必须在场：' + nm);
    return i;
  });
  // 逐对：不存在「a 可达 b 且 b 可达 a」的两两互达（同属一个 SCC 的充要条件）
  const reach = (from, to) => {
    const seen = new Set();
    const q = [from];
    while (q.length) {
      const v = q.pop();
      if (v === to) return true;
      if (seen.has(v)) continue;
      seen.add(v);
      for (const w of graph[v]) q.push(w);
    }
    return false;
  };
  for (let a = 0; a < ids.length; a += 1) {
    for (let b = a + 1; b < ids.length; b += 1) {
      const ab = reach(ids[a], ids[b]);
      const ba = reach(ids[b], ids[a]);
      assert.equal(ab && ba, false, 'SCC2 成员不得两两互达：' + scc2[a] + ' / ' + scc2[b]);
    }
  }
});

// ── A2-G14 · 三处真缺口强化（批 punky-fix-house-20261023 / lane h5-tester）────────────
// 既有 4 例守的是「成员集 + 首求值」，本组补的是**结构侧的边集与覆盖面**。三例各自带
// **可达的失败构造**（$TEMP 整包副本内做，仓库零改动），逐条写在用例注释里 —— 禁止恒真断言。

test('A2-G14 ① · 环边集：诱导子图 0 条 + 外部入边 0 条（⑨-2 归零；谓词自证 + 新增任何返边必红）', () => {
  // 反向构造（在 `$TEMP` 的**整包副本**内改，真仓零改动；可重跑命令见 `exec/workset-a.md`）：
  //   R-A｜把依赖扫描件（测试件自己的 `EDGE_RE`）换成永不匹配 ⇒ **阳性前置②红**（真实边集为空）；
  //        ⑨-2 之前的空表形态在同一构造下**全绿** ⇒ 本改写消掉的正是这个假绿面。
  //   R-B｜把 `tarjanScc` 的 `comp.length > 1` 改成 `> 99999`（检测器恒报无环）⇒ 本条前置与
  //        AC-8 例的阳性前置①均红（证明「无环」不再不可区分于「检测器坏掉」）。
  //   R-C（对照组）｜副本 lib 里人造 `batch-paths.js ↔ store/batch.js` 2 环 ⇒ 本条前置红（真缺陷照抓）。
  const { names, graph, edges } = buildGraphWithDynamic();
  const sccs = tarjanScc(graph);
  assert.equal(sccs.length, RESIDUAL_SCC_COUNT, '前置：全仓无环（⑨-2 升级；成员集另由 AC-8 例独立钉住）');
  const members = new Set(sccs.flatMap((s) => s.map((i) => names[i])));
  const pairs = (pred, edgeList = edges) => [...new Set(edgeList.filter(pred).map((e) => e.from + ' -> ' + e.to))].sort();

  // 【A 类改写 · TA-F04 / S7-03】⑨-2 后 `members` 是空集 ⇒ 下面两个谓词**恒取空集**，与两张冻结空表
  //   （`RESIDUAL_SCC_EDGES` / `RESIDUAL_SCC_INBOUND`）比较就是空==空；构造证明：把依赖扫描器改成「永不认边」，
  //   本组仍全绿（两侧读数见 `exec/workset-a.md`）。现判据改为「谓词可判 + 实测为空（点名）」：
  //   ① 阳性前置（构造**非空**被比集合 + 逐项在场）—— 对 `{a↔b}` 环 + 一条 `c→b` 外部入边，
  //      两个谓词必须各自报出该报的边（谓词恒返空 ⇒ 红）；
  //   ② 实测 —— 真实边集必须非空（扫描器失效 ⇒ 红）；环内诱导边集与外部入边集必须为空（非空则点名）。
  const CYCLE_SAMPLE = [{ from: 'a', to: 'b' }, { from: 'b', to: 'a' }, { from: 'c', to: 'b' }];
  const MEMBER_SAMPLE = new Set(['a', 'b']);
  assert.deepEqual(pairs((e) => MEMBER_SAMPLE.has(e.from) && MEMBER_SAMPLE.has(e.to), CYCLE_SAMPLE), ['a -> b', 'b -> a'],
    '阳性前置①a：成员诱导子图谓词必须在构造环上报出两条边（谓词恒返空 ⇒ 红）');
  assert.deepEqual(pairs((e) => !MEMBER_SAMPLE.has(e.from) && MEMBER_SAMPLE.has(e.to), CYCLE_SAMPLE), ['c -> b'],
    '阳性前置①b：外部入边谓词必须在构造样例上报出那条入边 c -> b（谓词恒返空 ⇒ 红）');
  assert.equal(edges.length > 0, true, '阳性前置②：真实静态+动态边集必须非空（依赖扫描器失效 ⇒ 红）');
  const inCycle = pairs((e) => members.has(e.from) && members.has(e.to));
  const inbound = pairs((e) => !members.has(e.from) && members.has(e.to));
  assert.deepEqual(inCycle, [], '环成员诱导子图的边集必须为空（非空则点名）：' + JSON.stringify(inCycle));
  assert.deepEqual(inbound, [], '环的外部入边集必须为空（非空则点名）：' + JSON.stringify(inbound));
});

test('A2-G14 ② · 动态 import 边纳入：静态扫不到的 `import(…)` 边必须在图上（防「改动态即隐身」）', () => {
  // 反向构造（`$TEMP` 整包副本内）：
  //   R4｜把环内一条静态边改写成动态形态（如 `activity.js` 的 `import ... from './context.js'` →
  //       `const m = await import('./context.js');`）⇒ 本组与 ① 均仍绿（边还在图上）
  //       ⇒ 证明「改动态」不再隐身；同时在副本内加一条**全新**动态边
  //       （`scan.js` 里 `await import('./lane-heartbeat.js')`）⇒ ① 的外部入边断言红。
  //   R5｜把 `buildGraphWithDynamic()` 里的 `[DYNAMIC_IMPORT_RE, 'dynamic']` 一项删掉
  //       （= 回退成本批前的缺口形态）⇒ 下方「动态独有边」断言必红（`[]` ≠ 1 条）。
  const dyn = buildGraphWithDynamic();
  const stat = buildGraph();
  const key = (e) => e.from + ' -> ' + e.to;
  const statSet = new Set(dyn.edges.filter((e) => e.kind === 'static').map(key));
  const dynSet = new Set(dyn.edges.map(key));
  const onlyDynamic = [...dynSet].filter((k) => !statSet.has(k)).sort();

  assert.deepEqual(
    onlyDynamic,
    [...KNOWN_DYNAMIC_EDGES].sort(),
    '动态分支必须补上静态正则漏掉的那些边（本仓唯一一处：tools/lane-tools.js 的 await import(../watch/lane-heartbeat.js)）',
  );
  // 【⑨-2 升级】原断言「动态边的落点必须是环内聚合器」在环归零后失去对象（已知动态边现为空集）。
  //   等价落点 = 「不得出现未登记的动态边」（上方 deepEqual 已钉住）+「两种口径 SCC 数一致」（下方）。
  assert.deepEqual([...KNOWN_DYNAMIC_EDGES], [],
    '本仓已无动态 import 边；一旦新增必须登记到 KNOWN_DYNAMIC_EDGES（否则上方 onlyDynamic 断言会红）');
  // 含动态边后 SCC 结构不得变化（若变化说明动态分支把不存在的环算了进来 ⇒ 假红）
  assert.equal(tarjanScc(dyn.graph).length, tarjanScc(stat.graph).length, '含动态边的 SCC 数必须与静态口径一致');
});

test('A2-G14 ③ · 首求值清单覆盖：清单 ⊇ 拆环前成员（⑨-2 后仍须覆盖 TDZ 集中区；缩水必红）', () => {
  // 反向构造（`$TEMP` 整包副本内）：
  //   R6｜把 `FIRST_EVAL_MODULES` 里的 `'lib/watch/heartbeat/activity.js'` 换成
  //       `'lib/mailbox-paths.js'`（**长度仍 14** ⇒ AC-8 例的长度/必含项断言仍绿）
  //       ⇒ **本条红**（环成员 activity.js 不在清单内）⇒ 证本条独立于长度断言。
  //   R7｜在 `RESIDUAL_SCC` 追加 `'state/store/lifecycle.js'`（清单内无此入口）⇒ 本条亦红
  //       （新成员漏进首求值清单的形态）。
  const { names, graph } = buildGraph();
  const sccs = tarjanScc(graph);
  assert.equal(sccs.length, RESIDUAL_SCC_COUNT, '前置：全仓无环（⑨-2 升级）');
  const members = sccs.flatMap((s) => s.map((i) => names[i]));
  const missing = members.filter((m) => !FIRST_EVAL_MODULES.includes('lib/' + m));
  assert.deepEqual(missing, [], '环成员必须全部出现在首求值清单内（清单缩水 ⇒ 少一个可触发入口的护栏）');

  // 【⑨-2 升级】环归零后「清单 ⊇ 环成员」会退化为空判据 ⇒ 判据面换成「清单 ⊇ 拆环前的环成员」
  //   （FORMER_SCC_MEMBERS = TDZ 风险集中区）。R6 构造（从清单删掉一个 watch 入口）在本行仍判红。
  const uncovered = FORMER_SCC_MEMBERS.filter((m) => !FIRST_EVAL_MODULES.includes('lib/' + m));
  assert.deepEqual(uncovered, [],
    '拆环前的 8 个环成员必须继续留在首求值清单内（TDZ 风险集中区；清单缩水在此点名）');

  // 反向自证（【A 类改写 · TA-F04 / S7-03】原形态两侧皆空 ⇒ `deepEqual([], [])` 恒等成立）：
  //   现役环成员为空 ⇒「清单 ⊇ 现役成员」没有对象，故判据面改成「派生式可判 + 实测为空」：
  //   ① 阳性前置 —— 同一派生式在**构造的非空成员样例**上必须精确命中（既不许缺，也不许冒充）；
  //   ② 实测 —— 真实结果必须为空（现役无环 ⇒ 清单里不得有条目冒充现役环成员，非空则点名）。
  const COVER_SAMPLE = ['watch/heartbeat/activity.js'];
  const coverOf = (mods) => FIRST_EVAL_MODULES.filter((p) => p.startsWith('lib/') && mods.includes(p.slice('lib/'.length)));
  assert.deepEqual(coverOf(COVER_SAMPLE).sort(), ['lib/watch/heartbeat/activity.js'],
    '阳性前置：现役成员覆盖派生式必须在构造的非空成员样例上精确命中（派生式失效 ⇒ 红）：'
    + JSON.stringify(coverOf(COVER_SAMPLE)));
  const covered = coverOf(RESIDUAL_SCC);
  assert.deepEqual(covered, [], '现役环成员为空 ⇒ 清单中不得有条目冒充现役环成员（非空则点名）：'
    + JSON.stringify(covered));
});
