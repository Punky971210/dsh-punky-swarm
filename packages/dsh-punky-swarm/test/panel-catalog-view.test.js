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

// test/panel-catalog-view.test.js —— 只读端点接线（批 punky-panel-wire-c-20261205）的**行为级**测试。
//
// 接线对象（服务端一字不动，只加消费方）：
//   GET /api/dsh-punky-swarm/governance/assembly → 装配节（conversation.view）
//   GET /api/dsh-punky-swarm/tools / /agents    → 能力目录（settings.section）
// 三个端点全部**条件注册**（lib/panel/api.js:203 / :220 / :326）⇒ 404 是「本进程未启用该面」的正常读数，
//   与 500/坏 JSON/形状不符（读取失败）必须**分成两句文案**，且两者都不得抛错、不得白屏。
//
// 手法（与 test/panel-render.test.js 同源）：marker 抽段 → `new Function` 拼接求值 → 直接调用组件函数。
//   本件自带一个**极简 hooks 运行时**（useState/useEffect + 元素树走查），只为把「挂载后渲染出什么文本」
//   变成可断言的事实——比正则翻源码强：它真跑了 `readonlyGet` → `assemblyViewOf/catalogViewOf` → 渲染。
//   ⚠ 内联样式/宿主元素一律不进入判据：只取元素树里的**文本**。
//
// 判据纪律：**不写数量断言**（不核「必须恰好 N 个工具」这类由仓库内容决定的条数）；
//   只核「键存在且类型正确 / 文案来自真实读数 / 该出现的出现、该缺席的缺席」。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..');
const client = fs.readFileSync(path.join(repo, 'lib', 'client.js'), 'utf8').replace(/\r\n/g, '\n');

/** 段文本抽取（与 client-sync / panel-render 同法：marker → 下一 marker｜外壳尾）。 */
function segmentOf(name) {
  const marker = '// ===== [panel-segment] ' + name + '.js =====';
  const start = client.indexOf(marker);
  assert.ok(start >= 0, '前提：client.js 缺失段标记 ' + marker + '（先跑 node scripts/assemble-panel.mjs）');
  const rel = client.slice(start + marker.length);
  const nextMarker = rel.indexOf('// ===== [panel-segment]');
  if (nextMarker >= 0) return client.slice(start, start + marker.length + nextMarker);
  const SHELL_TAIL = '  }\n});\n';
  assert.ok(client.endsWith(SHELL_TAIL), '前提：client.js 缺外壳尾');
  return client.slice(start, client.length - SHELL_TAIL.length);
}

// main.js 段尾是工厂的 `module.exports = …; return module.exports;`（外层闭包收尾）——
//   在本件的 new Function 体里会把后续段一刀截断，故求值时剥掉，改由本件显式 return 取值。
const MAIN_BODY = segmentOf('main').replace(/module\.exports = \{ apply, inject \};\s*return module\.exports;\s*$/, '');

// ── 极简 hooks 运行时 ────────────────────────────────────────────────────────
let curInst = null;
let dirty = false;
let instances = new Map();

function createElement(type, props, ...children) {
  const p = Object.assign({}, props || {});
  if (children.length === 1) p.children = children[0];
  else if (children.length > 1) p.children = children;
  return { type: type, props: p };
}
const ReactStub = { createElement: createElement, Fragment: Symbol('Fragment') };

function useStateStub(init) {
  const inst = curInst;
  const idx = inst.cursor++;
  if (idx >= inst.slots.length) inst.slots[idx] = typeof init === 'function' ? init() : init;
  return [inst.slots[idx], (v) => {
    const next = typeof v === 'function' ? v(inst.slots[idx]) : v;
    if (next !== inst.slots[idx]) { inst.slots[idx] = next; dirty = true; }
  }];
}
function useEffectStub(fn) {
  const inst = curInst;
  if (!inst.effectsRan) inst.pending.push(fn);
}

// 段求值：panel-model（纯逻辑）+ locales（真 tt）+ theme（真 T）+ widgets + main + gov-config。
//   theme/locales 用真段（零 DOM 依赖），故断言里的文案与设计令牌都来自生产代码本身。
const SEG = new Function(
  'React', 'useState', 'useEffect',
  segmentOf('panel-model') + segmentOf('locales') + segmentOf('theme') + segmentOf('widgets')
  + MAIN_BODY + segmentOf('gov-config')
  + '\n;return { assemblyViewOf: assemblyViewOf, catalogViewOf: catalogViewOf, fmtCount: fmtCount,'
  + ' tt: tt, zh: zh, GovernanceAssemblyCard: GovernanceAssemblyCard,'
  + ' CapabilityCatalog: CapabilityCatalog, GovernanceSection: GovernanceSection,'
  + ' readonlyGet: readonlyGet };'
)(ReactStub, useStateStub, useEffectStub);

const { tt } = SEG;

function instOf(node) {
  // 键 = 组件名 + 区分性 prop（本件树下 GovCard / CatalogSection 是唯一的两处复用点）
  const p = node.props || {};
  const key = String((node.type && node.type.name) || 'anon') + '|' + String(p.kind || p.titleKey || p.title || '');
  if (!instances.has(key)) instances.set(key, { slots: [], pending: [], effectsRan: false, cursor: 0 });
  return instances.get(key);
}

function renderNode(node) {
  if (node === null || node === undefined || node === true || node === false) return null;
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(renderNode).filter((x) => x !== null);
  if (node && typeof node.type === 'function') {
    const inst = instOf(node);
    const prev = curInst;
    curInst = inst;
    let out;
    try { out = node.type(node.props || {}); } finally { curInst = prev; }
    return renderNode(out);
  }
  const p = (node && node.props) || {};
  const kids = p.children === undefined ? [] : [].concat(p.children);
  return { tag: node && node.type, children: kids.map(renderNode).filter((x) => x !== null) };
}

function textsOf(tree, out = []) {
  if (tree === null || tree === undefined) return out;
  if (typeof tree === 'string') { out.push(tree); return out; }
  if (Array.isArray(tree)) { for (const t of tree) textsOf(t, out); return out; }
  for (const c of tree.children || []) textsOf(c, out);
  return out;
}

/** 挂载一个组件并跑到状态稳定（effect 只跑一次，与组件里 `[]` / `[kind]` 依赖同义），返回渲染文本。 */
async function mount(Comp, props) {
  instances = new Map();
  dirty = true;
  let tree = null;
  const tick = () => new Promise((r) => setTimeout(r, 0));
  for (let pass = 0; pass < 6; pass++) {
    dirty = false;
    for (const inst of instances.values()) inst.cursor = 0;
    curInst = null;
    tree = renderNode(createElement(Comp, props));
    for (const inst of instances.values()) {
      if (inst.effectsRan) continue;
      inst.effectsRan = true;
      for (const fn of inst.pending) fn();
    }
    await tick();
    if (!dirty) break;
  }
  return textsOf(tree).join(' ');
}

/** fetch 桩：url → 响应读数（status/body）；未登记路径一律 404（模拟条件注册未启用的真实形态）。 */
function stubFetch(table) {
  const hit = (url) => {
    for (const key of Object.keys(table)) {
      if (String(url).indexOf(key) >= 0) return table[key];
    }
    return { status: 404, body: { error: 'not found' } };
  };
  globalThis.fetch = async (url) => {
    const r = hit(url);
    if (r.reject) throw new Error('network down');
    return {
      ok: r.status >= 200 && r.status < 300,
      status: r.status,
      json: async () => {
        if (r.badJson) throw new SyntaxError('bad json');
        return r.body;
      }
    };
  };
}
function unstubFetch() { delete globalThis.fetch; }

// ═════════════════════ ① 装配态归一（纯函数） ═════════════════════
// 失败条件：三态判错，或把「端点没给」的字段补成 false/空串这类假值。

test('A-1 装配态 404 ⇒ unavailable，500/网络/坏 JSON ⇒ error（两者不混同）', () => {
  const unavail = SEG.assemblyViewOf({ state: 'unavailable', status: 404, data: null });
  assert.equal(unavail.state, 'unavailable');
  assert.equal(unavail.report, null, '404 不得产出任何装配读数（无数据即无事实）');
  for (const res of [
    { state: 'error', status: 500, data: null },
    { state: 'error', status: null, data: null },
  ]) {
    const v = SEG.assemblyViewOf(res);
    assert.equal(v.state, 'error');
    assert.equal(v.report, null);
  }
  // 形状不符也降级为 error（不是 unavailable：端点在场、答案不可用）
  for (const bad of [null, [], { phase: '' }, { noPhase: 1 }, { phase: 42 }]) {
    assert.equal(SEG.assemblyViewOf({ state: 'ok', status: 200, data: bad }).state, 'error',
      'ok 但形状不符 ⇒ 必须 error；实际数据=' + JSON.stringify(bad));
  }
  assert.equal(SEG.assemblyViewOf(undefined).state, 'error', '取件结果缺失不得当成 ok');
});

test('A-2 四键体逐项搬运；无快照体（UNASSEMBLED_REPORT）如实报 inert', () => {
  const full = SEG.assemblyViewOf({
    state: 'ok', status: 200,
    data: {
      hook: { installed: true, inert: false, reason: null },
      writePath: { installed: false, disabled: true, missing: ['lane.write'], },
      phase: 'disabled', configSource: 'runtime.json'
    }
  });
  assert.equal(full.state, 'ok');
  assert.deepEqual(full.report.hook, { installed: true, inert: false, reason: null });
  assert.deepEqual(full.report.writePath, { installed: false, disabled: true, missing: ['lane.write'] });
  assert.equal(full.report.phase, 'disabled');
  assert.equal(full.report.configSource, 'runtime.json');

  // lib/panel/api.js#UNASSEMBLED_REPORT 的逐字形状（无装配快照 ⇒ phase:'inert'，不是伪报 ok）
  const inert = SEG.assemblyViewOf({
    state: 'ok', status: 200,
    data: {
      hook: { installed: false, inert: true, reason: 'no-assembly-snapshot' },
      writePath: { installed: false, disabled: false, missing: [] },
      phase: 'inert', configSource: 'default'
    }
  });
  assert.equal(inert.report.phase, 'inert');
  assert.equal(inert.report.hook.inert, true);
  assert.equal(inert.report.hook.reason, 'no-assembly-snapshot');
  assert.deepEqual(inert.report.writePath.missing, []);
});

test('A-3 缺字段不补假值：布尔位缺 ⇒ null（不是 false）；字符串缺 ⇒ null；非字符串 missing 丢弃', () => {
  const v = SEG.assemblyViewOf({
    state: 'ok', status: 200,
    data: { hook: { installed: false }, writePath: { missing: ['ok', 42, '', null] }, phase: 'partial' }
  });
  assert.equal(v.report.hook.installed, false);
  assert.equal(v.report.hook.inert, null, '端点没给 inert ⇒ null（false 是「没被拒装」的事实，不可代填）');
  assert.equal(v.report.hook.reason, null);
  assert.equal(v.report.writePath.installed, null);
  assert.deepEqual(v.report.writePath.missing, ['ok'], 'missing 只留非空字符串');
  assert.equal(v.report.configSource, null, 'configSource 缺 ⇒ null（不拿 default 兜底冒充端点读数）');
  // 整个 hook / writePath 段缺席 ⇒ 该面为 null（渲染层据此不出该行）
  const bare = SEG.assemblyViewOf({ state: 'ok', status: 200, data: { phase: 'inert' } });
  assert.equal(bare.report.hook, null);
  assert.equal(bare.report.writePath, null);
});

// ═════════════════════ ② 目录归一（纯函数） ═════════════════════
test('C-1 目录归一：count 取端点数字（缺省 null，不拿 entries.length 冒充）；name 非字符串的元素丢弃', () => {
  const ok = SEG.catalogViewOf({
    state: 'ok', status: 200,
    data: {
      count: 2,
      tools: [
        { name: 'batch_status', toolId: 'dsh.punky-swarm.batch_status', description: '读批次' },
        { name: 'gate_status' },
        { name: 42 },          // 无名元素 ⇒ 丢弃（不补占位名）
        { toolId: 'x' }        // 无 name ⇒ 丢弃
      ],
      generatedAt: '2026-12-05T00:00:00.000Z'
    }
  }, 'tools');
  assert.equal(ok.state, 'ok');
  assert.equal(ok.count, 2, 'count 是端点读数原样');
  assert.deepEqual(ok.entries.map((e) => e.name), ['batch_status', 'gate_status']);
  assert.equal(ok.entries[0].toolId, 'dsh.punky-swarm.batch_status');
  assert.equal('toolId' in ok.entries[1], false, '端点没给 toolId ⇒ 该键不得出现（不补空串）');
  assert.equal(ok.entries[1].description, undefined);
  assert.equal(ok.generatedAt, '2026-12-05T00:00:00.000Z');

  // count 缺 / 非数字 ⇒ null（entries 照常给，两者分开如实呈现）
  const noCount = SEG.catalogViewOf({ state: 'ok', status: 200, data: { tools: [{ name: 'a' }] } }, 'tools');
  assert.equal(noCount.count, null);
  assert.deepEqual(noCount.entries.map((e) => e.name), ['a']);
});

test('C-2 目录三态与形状：404⇒unavailable、500⇒error、列表键类型不符⇒error；agents 用数组键 agents + aic 标识', () => {
  assert.equal(SEG.catalogViewOf({ state: 'unavailable', status: 404, data: null }, 'tools').state, 'unavailable');
  assert.equal(SEG.catalogViewOf({ state: 'error', status: 500, data: null }, 'agents').state, 'error');
  for (const bad of [null, {}, { tools: 'nope' }, { tools: null }, []]) {
    assert.equal(SEG.catalogViewOf({ state: 'ok', status: 200, data: bad }, 'tools').state, 'error',
      'ok 但列表键不是数组 ⇒ error；实际=' + JSON.stringify(bad));
  }
  const agents = SEG.catalogViewOf({ state: 'ok', status: 200, data: { count: 1, agents: [{ name: 'coder', aic: 'team.exec.coder' }] } }, 'agents');
  assert.equal(agents.state, 'ok');
  assert.equal(agents.entries[0].aic, 'team.exec.coder');
  assert.equal('toolId' in agents.entries[0], false, 'agents 元素不带 toolId');
  // 交叉否认：用 tools 口径读 agents 体 ⇒ 列表键不存在 ⇒ 形状不符（不同 kind 不互相兼容）
  assert.equal(SEG.catalogViewOf({ state: 'ok', status: 200, data: { agents: [{ name: 'coder' }] } }, 'tools').state, 'error');
});

// ═════════════════════ ③ 渲染层（真组件 + fetch 桩） ═════════════════════
test('R-1 装配节 404 ⇒ 渲染「未启用」一句，不抛错、不渲染任何字段', async () => {
  stubFetch({ '/governance/assembly': { status: 404, body: { error: 'not found' } } });
  try {
    const text = await mount(SEG.GovernanceAssemblyCard, {});
    assert.ok(text.indexOf(tt('assembly.title')) >= 0, '标题必须渲染（节本身在场）');
    assert.ok(text.indexOf(tt('readonly.unavailable')) >= 0, '404 必须落到「未启用」文案');
    assert.equal(text.indexOf(tt('readonly.error')), -1, '404 不得说成「读取失败」（未启用 ≠ 故障）');
    assert.equal(text.indexOf(tt('assembly.phase')), -1, '404 时不得渲染任何字段行');
  } finally { unstubFetch(); }
});

test('R-2 装配节 ok ⇒ 四键逐项落地；500 ⇒ 只说「读取失败」', async () => {
  stubFetch({
    '/governance/assembly': {
      status: 200,
      body: {
        hook: { installed: true, inert: false, reason: null },
        writePath: { installed: false, disabled: false, missing: ['lane.write', 'tool.ban'] },
        phase: 'partial', configSource: 'static'
      }
    }
  });
  try {
    const text = await mount(SEG.GovernanceAssemblyCard, {});
    assert.ok(text.indexOf(tt('assembly.hook')) >= 0, 'hook 行必须渲染');
    assert.ok(text.indexOf(tt('assembly.writePath')) >= 0, 'writePath 行必须渲染');
    assert.ok(text.indexOf(tt('assembly.installed')) >= 0, 'installed:true ⇒ 「已装」');
    assert.ok(text.indexOf(tt('assembly.notInstalled')) >= 0, 'writePath.installed:false ⇒ 「未装」');
    assert.ok(text.indexOf(SEG.fmtCount(tt('assembly.missing'), 2)) >= 0, 'missing 明细条数按端点数组长度插值');
    assert.ok(text.indexOf('partial') >= 0, 'phase 值原样呈现（不译、不加工）');
    assert.ok(text.indexOf('static') >= 0, 'configSource 值原样呈现');
    assert.equal(text.indexOf(tt('readonly.unavailable')), -1);
    assert.equal(text.indexOf(tt('readonly.error')), -1);
  } finally { unstubFetch(); }

  stubFetch({ '/governance/assembly': { status: 500, body: { error: 'boom' } } });
  try {
    const text = await mount(SEG.GovernanceAssemblyCard, {});
    assert.ok(text.indexOf(tt('readonly.error')) >= 0, '500 ⇒ 读取失败文案');
    assert.equal(text.indexOf(tt('readonly.unavailable')), -1, '500 不得说成「未启用」');
    assert.equal(text.indexOf(tt('assembly.phase')), -1, '失败时无字段行（不补假值）');
  } finally { unstubFetch(); }
});

test('R-3 能力目录：工具 ok + 智能体 404 ⇒ 工具项与计数落地、智能体段只出「未启用」', async () => {
  stubFetch({
    '/tools': {
      status: 200,
      body: {
        count: 2,
        tools: [{ name: 'batch_status', toolId: 'dsh.punky-swarm.batch_status', description: '读批次状态' }, { name: 'gate_status' }],
        generatedAt: '2026-12-05T00:00:00.000Z'
      }
    },
    '/agents': { status: 404, body: { error: 'not found' } }
  });
  try {
    const text = await mount(SEG.CapabilityCatalog, {});
    assert.ok(text.indexOf(tt('catalog.title')) >= 0, '目录卡标题在场');
    assert.ok(text.indexOf(tt('catalog.tools.title')) >= 0);
    assert.ok(text.indexOf(tt('catalog.agents.title')) >= 0, '两个小节相邻并列');
    assert.ok(text.indexOf('batch_status') >= 0, '工具名必须渲染');
    assert.ok(text.indexOf('gate_status') >= 0);
    assert.ok(text.indexOf('dsh.punky-swarm.batch_status') >= 0, '端点给了 toolId 就渲染 toolId');
    assert.ok(text.indexOf('读批次状态') >= 0, '端点给了 description 就渲染 description');
    assert.ok(text.indexOf(SEG.fmtCount(tt('catalog.count'), 2)) >= 0, '计数取端点 count');
    assert.ok(text.indexOf(tt('readonly.unavailable')) >= 0, '智能体段的 404 单独降级');
  } finally { unstubFetch(); }
});

test('R-4 能力目录：端点在场但形状不符 / 空数组 ⇒ 分别落到「读取失败」与「0 项」，不抛错', async () => {
  stubFetch({
    '/tools': { status: 200, body: { count: 0, tools: [] } },
    '/agents': { status: 200, body: { agents: 'nope' } }
  });
  try {
    const text = await mount(SEG.CapabilityCatalog, {});
    assert.ok(text.indexOf(tt('readonly.empty')) >= 0, '工具列表为空 ⇒ 「0 项」');
    assert.ok(text.indexOf(tt('readonly.error')) >= 0, '智能体体形状不符 ⇒ 「读取失败」');
    assert.ok(text.indexOf(SEG.fmtCount(tt('catalog.count'), 0)) >= 0, 'count=0 也照端点读数渲染（readonly.empty 与计数不互斥）');
  } finally { unstubFetch(); }
});

test('R-5 网络 reject ⇒ 「读取失败」（不抛错）；settings.section 包装层在配置页失败时仍渲染目录', async () => {
  stubFetch({ '/governance/assembly': { reject: true } });
  try {
    const text = await mount(SEG.GovernanceAssemblyCard, {});
    assert.ok(text.indexOf(tt('readonly.error')) >= 0, 'fetch reject ⇒ 读取失败文案（组件不得抛错）');
  } finally { unstubFetch(); }

  // 配置页 GET /config 也失败（无对应桩 ⇒ 404）时，目录卡仍须在场（GovernanceSection 薄包装的存在理由）
  stubFetch({ '/tools': { status: 200, body: { count: 1, tools: [{ name: 'batch_status' }] } } });
  try {
    const text = await mount(SEG.GovernanceSection, {});
    assert.ok(text.indexOf(tt('catalog.tools.title')) >= 0, '配置页降级时目录工具节仍渲染');
    assert.ok(text.indexOf('batch_status') >= 0);
    assert.ok(text.indexOf(tt('readonly.unavailable')) >= 0, '配置页 404 与智能体 404 各自如实报读');
  } finally { unstubFetch(); }
});
