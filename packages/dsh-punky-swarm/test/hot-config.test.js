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

// 热更新运行时单测
//   H1 缺省 {} 零行为变化（快照 = 静态 config 原样；start 不广播）
//   H2 覆盖既有路径生效（runtime.json 覆盖 capabilities.trajectory.enabled → onChange 携带 key/value/config）
//   H3 未知顶层键被拒（保持旧快照，不广播）
//   H4 坏 JSON 保持旧快照（不广播、不抛错）
//   H5 无变化键不广播（防 fs.watch 抖动）
//   H6 启停幂等（重复 start/stop/dispose 无异常）
//   H7 初始 overlay 启动即生效但不广播（重启语义）
//   H8 fs.watch 真实触发路径（防抖后 onChange 生效）
//   H9 deepMerge 导出复用（assembly/schema.js export 语义不变，readCapability 回归）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createConfigWatcher, validateOverlay, ALLOWED_TOP_KEYS } from '../lib/hot/config-watch.js';
import { deepMerge, readCapability } from '../lib/assembly/schema.js';
// 批 punky-topic-migrate-20261202：`capabilities.topic` 的**唯一读点**与装配工厂均已随能力迁入面板行。
import { installPanelTopic, readPanelTopicConfig } from '../lib/panel/topic-assembly.js';
import { writeRuntime } from './helpers/gate-fixture.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function tmpRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'punky-hot-'));
}

// 静态 config（模拟 cordis.patch.yml 宿主合并结果）：含既有 schema 路径
function staticConfig() {
  return {
    root: '~/.dsh/punky-preset',
    capabilities: {
      trajectory: { enabled: true, autoFail: false },
      watch: { enabled: true, scanIntervalMinutes: 1 },
      topic: { enabled: false },
    },
    mailbox: { sweepOnStart: true },
  };
}


test('H1 缺省 {} 零行为变化：无 runtime.json → 快照 = 静态 config 原样；start 不广播', () => {
  const cfg = staticConfig();
  const events = [];
  const watcher = createConfigWatcher({ root: tmpRoot(), config: cfg, onChange: (c) => events.push(c), useWatcher: false });
  const st = watcher.start();
  assert.equal(st.started, true);
  assert.deepEqual(watcher.readSnapshot(), cfg, '快照 = 静态 config 原样（零行为变化）');
  assert.deepEqual(events, [], 'start 不广播');
  watcher.dispose();
});

test('H2 覆盖既有路径生效：reload 应用 capabilities.trajectory.enabled=false → onChange 携带 key/value/config', async () => {
  const root = tmpRoot();
  const cfg = staticConfig();
  const events = [];
  const watcher = createConfigWatcher({ root, config: cfg, onChange: (c) => events.push(c), useWatcher: false });
  watcher.start();
  writeRuntime(root, { capabilities: { trajectory: { enabled: false } } });
  const r = await watcher.reload();
  assert.equal(r.ok, true);
  assert.equal(events.length, 1);
  assert.equal(events[0].key, 'capabilities');
  assert.deepEqual(events[0].config.capabilities.trajectory, { enabled: false, autoFail: false }, 'deepMerge 叠加（autoFail 保留静态值）');
  assert.equal(events[0].config.mailbox.sweepOnStart, true, '未覆盖键保持静态');
  assert.deepEqual(watcher.readSnapshot().capabilities.trajectory, { enabled: false, autoFail: false });
  watcher.dispose();
});

test('H3 未知顶层键被忽略（逐键）：坏键不入快照、不广播；合法键照常生效', async () => {
  const root = tmpRoot();
  const cfg = staticConfig();
  const events = [];
  const watcher = createConfigWatcher({ root, config: cfg, onChange: (c) => events.push(c), useWatcher: false });
  watcher.start();
  writeRuntime(root, { capabilitiesx: { enabled: true } });
  const r = await watcher.reload();
  // 【批 `punky-prerelease-scan` · lane `e3-gate-config-plane` · **D-07 已修 ⇒ 契约变更，非回归**】
  //   旧契约「未知顶层键 ⇒ 整份 `invalid-overlay` 拒」已废止（AC-13 / RQ-7）：整份拒的后果不是
  //   「配置没生效」而是**静默 fail-open**（快照恒缺省 ⇒ 门禁全部解析为缺省关，且用户无法经面板修坏键）。
  //   新口径 = 坏键**只废该键**并点名，合法键照常生效。
  assert.equal(r.ok, true, '逐键口径：坏键不整份拒（AC-13 ①）');
  assert.deepEqual(r.ignored.map((x) => x.key), ['capabilitiesx'], '被忽略的键须逐条点名（AC-13 ②）');
  assert.ok(r.ignored[0].reason.includes('unknown top-level key: capabilitiesx'), '原因须可读：' + r.ignored[0].reason);
  assert.deepEqual(events, [], '坏键不广播');
  assert.deepEqual(watcher.readSnapshot(), cfg, '快照不受坏键污染（本条是本用例的**安全主断言**，逐键后仍保留）');
  // 未知 capabilities 子键：只废该子键，其余子键照常生效（段级不得连带整段失效）
  writeRuntime(root, { capabilities: { topicx: { enabled: true } } });
  const r2 = await watcher.reload();
  assert.equal(r2.ok, true, '坏子键同样逐键处理');
  assert.deepEqual(r2.ignored.map((x) => x.key), ['capabilities.topicx'], '子键粒度点名');
  assert.deepEqual(watcher.readSnapshot(), cfg, '坏子键不得污染快照（其余 capabilities 子键原样）');
  watcher.dispose();
});

test('H4 坏 JSON：保持旧快照零行为变化（不广播不抛错）', async () => {
  const root = tmpRoot();
  const cfg = staticConfig();
  const events = [];
  const watcher = createConfigWatcher({ root, config: cfg, onChange: (c) => events.push(c), useWatcher: false });
  watcher.start();
  const dir = path.join(root, 'config');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'runtime.json'), '{ invalid json !!!');
  const r = await watcher.reload();
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'read-failed');
  assert.deepEqual(events, [], '不广播');
  assert.deepEqual(watcher.readSnapshot(), cfg, '快照不变');
  watcher.dispose();
});

test('H5 无变化键不广播：同内容重复 reload → 零事件（防 fs.watch 抖动）', async () => {
  const root = tmpRoot();
  const cfg = staticConfig();
  const events = [];
  const watcher = createConfigWatcher({ root, config: cfg, onChange: (c) => events.push(c), useWatcher: false });
  watcher.start();
  writeRuntime(root, { capabilities: { topic: { enabled: true } } });
  await watcher.reload();
  assert.equal(events.length, 1);
  // 同内容再 reload：diff 为空 → 不广播
  await watcher.reload();
  assert.equal(events.length, 1, '无变化键不广播');
  watcher.dispose();
});

test('H6 启停幂等：重复 start/stop/dispose 无异常（契约验收⑤）', () => {
  const watcher = createConfigWatcher({ root: tmpRoot(), config: staticConfig(), useWatcher: false });
  assert.doesNotThrow(() => { watcher.start(); watcher.start(); });
  assert.doesNotThrow(() => { watcher.stop(); watcher.stop(); });
  assert.doesNotThrow(() => { watcher.dispose(); watcher.dispose(); });
  // 真实 watcher 路径启停幂等
  const w2 = createConfigWatcher({ root: tmpRoot(), config: staticConfig() });
  assert.doesNotThrow(() => { w2.start(); w2.stop(); w2.start(); w2.stop(); });
});

test('H7 初始 overlay 启动即生效但不广播（重启语义：静态合并后启动）', () => {
  const root = tmpRoot();
  const cfg = staticConfig();
  writeRuntime(root, { capabilities: { watch: { enabled: false } } });
  const events = [];
  const watcher = createConfigWatcher({ root, config: cfg, onChange: (c) => events.push(c), useWatcher: false });
  watcher.start();
  assert.equal(watcher.readSnapshot().capabilities.watch.enabled, false, '初始 overlay 已生效');
  assert.deepEqual(events, [], '启动不广播');
  watcher.dispose();
});

test('H8 fs.watch 真实触发路径：文件级 watch（实施回注——本环境目录级 watch 触发 libuv 断言崩溃，改直 watch 文件）', async () => {
  const root = tmpRoot();
  const cfg = staticConfig();
  const events = [];
  // 预创建 runtime.json（文件级 watch 需文件存在；初始 overlay 启动静默生效）
  writeRuntime(root, { capabilities: { topic: { enabled: false } } });
  const watcher = createConfigWatcher({ root, config: cfg, onChange: (c) => events.push(c), debounceMs: 30 });
  watcher.start();
  await sleep(150); // 等待 watch 建立
  // 变更写入 → 事件 → 防抖后 onChange
  writeRuntime(root, { capabilities: { topic: { enabled: true } } });
  await sleep(600);
  assert.equal(events.length, 1, '文件级 watch 触发后 onChange 收到');
  assert.equal(events[0].config.capabilities.topic.enabled, true);
  // 同内容再写：diff 为空 → 不广播
  writeRuntime(root, { capabilities: { topic: { enabled: true } } });
  await sleep(600);
  assert.equal(events.length, 1, '无变化键经 watch 路径亦不广播');
  watcher.dispose();
});

test('H8b 文件缺失 bootstrap：运行中新建 runtime.json → 存在性轮询发现 → 建 watch + 重读广播', async () => {
  const root = tmpRoot();
  const cfg = staticConfig();
  const events = [];
  const watcher = createConfigWatcher({ root, config: cfg, onChange: (c) => events.push(c), debounceMs: 20, pollMs: 100 });
  watcher.start(); // runtime.json 尚不存在
  assert.deepEqual(watcher.readSnapshot(), cfg, '缺省零行为变化');
  writeRuntime(root, { capabilities: { watch: { enabled: false } } });
  await sleep(700); // 覆盖 pollMs(100) + debounce(20) + 事件处理
  assert.equal(events.length, 1, 'bootstrap 发现文件 → 重读广播');
  assert.equal(events[0].config.capabilities.watch.enabled, false);
  watcher.dispose();
});

test('H9 deepMerge 导出复用：export 语义不变（readCapability 回归 + 覆盖合并）', () => {
  // 【批 punky-topic-migrate-20261202 · 用户裁决 B】`topic` 键已迁出引擎能力注册表，其缺省值唯一源迁
  //   `lib/panel/topic-assembly.js#PANEL_TOPIC_DEFAULTS` ⇒ 引擎侧注册表读点读该键现在**按设计**返回
  //   `undefined`（不是缺陷、不是放宽）。处置 = 改指断言对象（C-8「改指对象」档），**不是删断言**：
  //   · 「键已迁出注册表」本身成为一条**真退役断言**（下方第一条）；
  //   · readCapability 的回归主体改指仍在注册表的键（trajectory / watch），断言语义不变；
  //   · 「topic 默认关 / 显式开」的三态判据改由面板读点 `readPanelTopicConfig` 承判（判据对象换人不换语义）。
  //   替代判据另行落在 `test/assembly-schema.test.js`（9 键注册表）与 `test/topic-wiring.test.js` T1。
  assert.equal(readCapability(staticConfig(), 'topic'), undefined,
    'topic 键已迁出注册表（真退役：注册表里再无该条目）');
  assert.equal(readCapability(staticConfig(), 'trajectory').enabled, true, '注册表读点回归：既有键仍按 path 读出');
  assert.equal(readCapability(staticConfig(), 'watch').enabled, true, '注册表读点回归：同上');
  assert.equal(readCapability({ capabilities: { trajectory: { enabled: false } } }, 'trajectory').enabled, false,
    '缺省合并仍生效（显式值覆盖注册表默认）');
  // 面板读点三态（缺省 / 空对象 / 显式开）—— 与旧 readCapability 三态**同语义**
  assert.equal(readPanelTopicConfig({}).enabled, false, '面板读点缺省 = 关（PANEL_TOPIC_DEFAULTS）');
  assert.equal(readPanelTopicConfig({ capabilities: { topic: {} } }).enabled, false, '面板读点空对象 = 关');
  assert.equal(readPanelTopicConfig({ capabilities: { topic: { enabled: true } } }).enabled, true, '面板读点显式开 = 开');
  // deepMerge 语义：对象递归合并、标量覆盖
  assert.deepEqual(deepMerge({ a: { b: 1, c: 2 } }, { a: { b: 9 } }), { a: { b: 9, c: 2 } });
  assert.deepEqual(deepMerge({ a: 1 }, { a: 2 }), { a: 2 });
  // validateOverlay 允许键集（`topic` 作为 panel 归属键仍在子键白名单内 ⇒ 合法，见 H10 与 governance-hotconfig）
  assert.ok(ALLOWED_TOP_KEYS.has('capabilities'));
  assert.ok(validateOverlay({ capabilities: { topic: { enabled: true } } }).ok);
  assert.equal(validateOverlay([]).ok, false, '数组 overlay 拒绝');
  assert.equal(validateOverlay(null).ok, false);
});

// ══════════════════════════════════════════════════════════════════════════════════════
// H10 热更行为牙（批 punky-topic-migrate-20261202 · 补 R-3「H8 失去的行为牙」）
//   背景：引擎行退出 topic 后，H5/H8 只剩 **plumbing**（overlay 被接受、onChange 携带新快照）；
//     「配置一翻，topic 运行时真的启/停、hub 真的接/断」这条行为判据原在 `lib/index.js#applyConfigChange ③`，
//     该段已删除 ⇒ 必须由**面板行装配工厂**承接，否则热更只剩假绿（R-3）。
//   本用例驱动**真实链路**：真实 `createConfigWatcher`（`useWatcher:false` + `reload()`，与 fs.watch 后同一条
//     mergeAndNotify 路径）→ 真实子键白名单/深合并 → `config` 端口订阅（多播形，与 `portApi.subscribe` 同构）
//     → 真实 `installPanelTopic` 的 `reconcile()`。只有运行时工厂与 hub 用**计数替身**（可注入位，判据即计数）。
// ══════════════════════════════════════════════════════════════════════════════════════
test('H10 热更行为牙：runtime.json 翻 capabilities.topic ⇒ 面板侧 runtime start/stop 各 1 次、hub 接/断各 1 次', async () => {
  const root = tmpRoot();
  const cfg = staticConfig();                   // 静态 config：topic 缺省关
  const subs = new Set();
  // 与 `config` 端口同构：`read()` 读同一快照闭包，`subscribe(cb)` 多播并返回退订
  const configPort = {
    read: () => watcher.readSnapshot(),
    subscribe: (cb) => { subs.add(cb); return () => subs.delete(cb); },
  };
  const watcher = createConfigWatcher({
    root, config: cfg, useWatcher: false,
    onChange: (c) => { for (const cb of subs) { try { cb(c); } catch { /* 隔离（端口同构） */ } } },
  });
  watcher.start();

  // 计数面
  const calls = { start: 0, stop: 0, attached: 0, detached: 0, published: 0 };
  let running = false;
  const fakeRuntime = () => ({
    start() { calls.start += 1; running = true; },
    stop() { calls.stop += 1; running = false; },
    publishStateChange() {},
    publishConfigChanged() { calls.published += 1; },
    isStarted: () => running,
  });
  const fakeHub = {
    attachTopic: () => { calls.attached += 1; return () => { calls.detached += 1; }; },
  };
  const ctx = { effect: () => {}, logger: null };
  const assembly = installPanelTopic({
    ctx,
    readConfig: () => configPort.read(),
    ports: { store: null, config: configPort },   // store 无关本判据；config 走注入的同构端口
    createRuntime: fakeRuntime,
  });
  assert.ok(assembly, '装配工厂在场（ctx.effect 可用）');

  // ① 缺省关：hub 出生点接线亦不接（零路径）
  assert.equal(assembly.setHub(fakeHub), false, '能力关 ⇒ setHub 不接线');
  assert.deepEqual({ ...calls }, { start: 0, stop: 0, attached: 0, detached: 0, published: 0 },
    '缺省关：零启动、零接线、零镜像（AC-12 行为面）');
  assert.equal(assembly.state().started, false);

  // ② 热更翻 true：运行时真启动 + hub 真接线（恰 1 次）
  writeRuntime(root, { capabilities: { topic: { enabled: true } } });
  await watcher.reload();
  assert.equal(calls.start, 1, '翻 true ⇒ runtime.start() 恰 1 次');
  assert.equal(calls.attached, 1, '翻 true ⇒ hub.attachTopic() 恰 1 次');
  assert.equal(assembly.state().started, true, '运行期状态面：started=true');
  assert.equal(assembly.state().attached, true, '运行期状态面：attached=true');

  // ③ 热更翻 false：退订 + 停（各恰 1 次），并镜像发布一次 swarm.config.changed
  writeRuntime(root, { capabilities: { topic: { enabled: false } } });
  await watcher.reload();
  assert.equal(calls.detached, 1, '翻 false ⇒ 接线退订恰 1 次（对称）');
  assert.equal(calls.stop, 1, '翻 false ⇒ runtime.stop() 恰 1 次');
  assert.equal(calls.published, 1, '运行中翻开关 ⇒ publishConfigChanged 镜像恰 1 次（R5）');
  assert.equal(assembly.state().started, false, '运行期状态面：started=false');
  assert.equal(assembly.state().attached, false, '运行期状态面：attached=false');

  // ④ 释放幂等：dispose 后端口退订生效（再 reload 不再动运行时）
  assembly.dispose();
  writeRuntime(root, { capabilities: { topic: { enabled: true } } });
  await watcher.reload();
  assert.equal(calls.start, 1, 'dispose 后配置再翻也不启动（无人订阅 = 零行为）');
  assert.doesNotThrow(() => assembly.dispose(), '重复 dispose 幂等');
  watcher.dispose();
});
