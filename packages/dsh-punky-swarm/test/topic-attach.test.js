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

// topic 触发源装配级单测——`hub.attachTopic('swarm.')` 装配调用点语义验证。
//
// 【批 `punky-topic-migrate-20261202` 改写】旧版本件复刻的是 `lib/index.js#installTopicRuntime` 的引擎行
//   装配序列（建 hub → 建 rt → `sink.emit` 手工接 store 的 onStateChange → `hub.attachTopic`）。该函数已整段
//   删除、topic 装配扶正到面板行（`lib/panel/topic-assembly.js`）⇒ 旧复刻对象**已不存在**，继续复刻会得到
//   「照着源码里没有的流程恰好通过」的假绿。现改按**面板行装配序列**复刻（唯一真形态）：
//     ① `installPanelTopic({ctx, readConfig, ports:{store,config}})` —— R1 建运行时时机 + R3 store 状态事件接线
//        + R4/R5 热更对账（生产调用点 = `lib/panel/index.js#apply`）；
//     ② hub 的**唯一**出生点接线 `assembly.setHub(hub)`（生产调用点 = `lib/panel/surface.js#build`）—— R2
//        `attachTopic('swarm.')` 的唯一调用点。
//   `ports` 替身与真实端口逐处同构（`lib/index.js#createStorePort.onStateChange` 的多播 + `corePort('config')`
//   的 read/subscribe 形），不复制任何生产实现；`root` 经 `readConfig()` 注入临时目录（与引擎行同一口径，
//   禁落到真实 `~/.dsh/punky-preset`）。
//
//   A1 装配级链路：topic 能力开 ⇒ store.setMember 状态事件 → hub 收到 SSE 推送帧（触发源①低延迟通道激活）
//   A2 缺省关零接线：hub 出生即 setHub 但能力未开 → 状态事件零推送（fs.watch 单通道形态不变）
//   A3 退订对称：释放后状态事件不再推送（store 端口退订 + hub 前缀订阅退订）
//   A4 handler 透传：attachTopic(prefix, handler) 自定义 handler 收 (topic, payload)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStore } from '../lib/state/store.js';
import { createStreamHub } from '../lib/panel/stream.js';
import { installPanelTopic } from '../lib/panel/topic-assembly.js';
import { emitTopic } from '../lib/panel/topic.js';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-attach-'));
const S = 'sess-a';
const B = 'b1';

// 伪 SSE res：捕获 write 帧（writeRes 需要 write 返回 true）
function fakeRes() {
  const frames = [];
  const res = {
    frames,
    destroyed: false,
    writableEnded: false,
    writeHead() {},
    flushHeaders() {},
    write(chunk) { frames.push(String(chunk)); return true; },
    end() {},
    on() {},
  };
  return res;
}

// 复刻**面板行装配序列**（批 `punky-topic-migrate-20261202` 后的唯一形态，见文件头）：
//   ① installPanelTopic(...)：能力开 ⇒ R1 建运行时并 start + R3 接 store 状态事件；能力关 ⇒ 全零路径
//   ② assembly.setHub(hub)：hub 出生点接线（R2 attachTopic 的唯一调用点，生产在 surface.js#build）
// `attach` 参数沿用旧签名，语义变为「能力开关（= config.capabilities.topic.enabled）」。
function assemble({ attach = true } = {}) {
  const cfg = { root, capabilities: { topic: { enabled: attach } } };
  const hub = createStreamHub({ root, logger: null });
  const storeSubs = new Set();
  const store = createStore(root, {
    // 与生产同构：createStore 只收**单函数**，多播落在实参处（lib/index.js#createEngineStore）
    onStateChange: (ev) => { for (const cb of storeSubs) { try { cb(ev); } catch { /* 隔离（端口同构） */ } } },
  });
  const ports = {
    store: {
      onStateChange: (cb) => { storeSubs.add(cb); return () => storeSubs.delete(cb); },
    },
    // 热更面替身（本件不驱动翻转用例；面板侧热更行为判据在 test/hot-config.test.js）
    config: { read: () => cfg, subscribe: () => () => {} },
  };
  const disposers = [];
  const ctx = { effect: (fn) => { disposers.push(fn); }, logger: null };
  const assembly = installPanelTopic({ ctx, readConfig: () => cfg, ports });
  assembly.setHub(hub);                       // ② 无条件接线（与生产一致：能力关时 setHub 自 no-op）
  return { hub, store, assembly, un: () => assembly.dispose() };
}

function makeBatch(store, batchId) {
  const wavePlan = { team: 'generic', wavePlan: [{ wave: 1, tasks: [{ id: 'x', cmd: 'x' }] }] };
  store.createBatch(S, { batchId, wavePlan });
  return batchId;
}

function batchFramesOf(res) {
  return res.frames.filter((f) => f.includes('event: batch'));
}

test('M1-A1 装配级链路：topic.enabled=true 装配模式 → store.setMember → hub 收到 SSE 推送帧', () => {
  const { hub, store, un } = assemble();
  const res = fakeRes();
  const st = hub.subscribe(S, null, res);
  assert.equal(st.ok, true, 'hub 订阅握手成功');
  const bid = makeBatch(store, B);
  store.setMember(S, bid, 'x', 'running');
  const frames = batchFramesOf(res);
  assert.equal(frames.length, 1, 'member.settled 状态事件经 attachTopic 路由推送 1 帧（batch 摘要）');
  const data = JSON.parse(frames[0].split('\n').find((l) => l.startsWith('data: ')).slice(6));
  assert.equal(data.sessionId, S, '帧携带 sessionId');
  assert.equal(data.batchId, B, '帧携带 batchId');
  assert.ok(typeof data.eventCount === 'number' || data.eventCount === null, '帧携带 eventCount（读批次文件或 null）');
  assert.ok(data.updatedAt, '帧携带 updatedAt');
  un();
  hub.dispose();
});

test('M1-A2 enabled=false 零接线：hub 出生即 setHub 但能力未开 → 状态事件零推送（fs.watch 单通道形态）', () => {
  const { hub, store, assembly } = assemble({ attach: false });
  // 接线面读数：能力关 ⇒ 运行时未建、hub 前缀订阅未接（setHub 走 no-op ⇒ AC-12「缺省零路径」的行为面）
  const st = assembly.state();
  assert.equal(st.enabled, false, '读点返回 enabled=false');
  assert.equal(st.started, false, '运行时未建（createTopicRuntime 零调用）');
  assert.equal(st.attached, false, 'hub 未接线（attachTopic 零调用）');
  const res = fakeRes();
  hub.subscribe(S, 'b2', res);
  const bid = makeBatch(store, 'b2');
  store.setMember(S, bid, 'x', 'running');
  assert.equal(batchFramesOf(res).length, 0, '未接线 ⇒ emitTopic 无 hub 订阅者 ⇒ 零 batch 推送');
  // 心跳/握手帧仍在（SSE 连接本身不受 topic 开关影响）
  assert.ok(res.frames.some((f) => f.includes('event: heartbeat')), '心跳帧照常（hub 随 webServer 挂载）');
  hub.dispose();
});

test('M1-A3 退订对称：释放后状态事件不再推送（store 端口退订 + hub 前缀订阅退订）', () => {
  const { hub, store, assembly, un } = assemble();
  const res = fakeRes();
  hub.subscribe(S, 'b3', res);
  const bid = makeBatch(store, 'b3');
  store.setMember(S, bid, 'x', 'running');
  assert.equal(batchFramesOf(res).length, 1, '接线态：状态事件推送');
  un();                                   // = assembly.dispose()（唯一释放点，生产由 ctx.effect 调）
  assert.equal(assembly.state().disposed, true, '释放已记账');
  assert.equal(assembly.state().attached, false, 'hub 前缀订阅记账已清');
  assert.equal(assembly.state().started, false, '运行时已停');
  // 退订后新订阅者零推送（新事件不再路由）
  const res2 = fakeRes();
  hub.subscribe(S, 'b3', res2);
  store.setMember(S, bid, 'x', 'review');
  assert.equal(batchFramesOf(res2).length, 0, '释放后零推送');
  hub.dispose();
});

test('M1-A4 handler 透传：attachTopic(prefix, handler) 自定义 handler 收 (topic, payload)', () => {
  const hub = createStreamHub({ root, logger: null });
  const got = [];
  const un = hub.attachTopic('swarm.', (topic, payload) => got.push({ topic, payload }));
  emitTopic('swarm.member.settled.' + S + '.b4', { sessionId: S, batchId: 'b4', lane: 'x', to: 'running' });
  assert.equal(got.length, 1, '前缀订阅命中');
  assert.equal(got[0].topic, 'swarm.member.settled.' + S + '.b4');
  assert.equal(got[0].payload.sessionId, S);
  assert.equal(got[0].payload.batchId, 'b4');
  un();
  hub.dispose();
});
