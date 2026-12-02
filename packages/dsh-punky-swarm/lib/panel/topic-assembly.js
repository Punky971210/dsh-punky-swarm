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

// lib/panel/topic-assembly.js —— 面板行的 SSE 状态推送能力**装配工厂**（唯一归属）
//
// 批 `punky-topic-migrate-20261202`（判据源 `plan/topic-contract.md` §S-6 R1..R5、`plan/config-surface.md` C3）：
// 把原先挂在引擎行（`lib/index.js#installTopicRuntime` + `createEngineStore` 的发布钩子容器 +
// `applyConfigChange ③`）的四件责任整块扶正到**墙内**：
//   R1 建运行时 + `start()`          ← 旧 `installTopicRuntime` 的默认关判定
//   R2 `hub.attachTopic('swarm.')`   ← 旧装配点 / 热更分支 / 延迟补接三处（现只在 hub 出生处接一次）
//   R3 store 状态事件 → `publishStateChange` ← 旧 `topicSink` 容器（stateSubs 第一个订阅方）
//   R4/R5 配置热更 `reconcile()` + `swarm.config.changed` 镜像 ← 旧 `applyConfigChange ③` / `onChange ②`
//
// 墙纪律（契约 `plan/topic-contract.md` §S-4）：
//   · 取 `store` / `config` **一律经 `corePort`**，且先 `hasCorePort` 判在场：端口缺席（单行 panel 夹具 /
//     纯 hub 夹具）⇒ **不订阅、不抛**（C-6）；无 `ctx.effect` ⇒ **不建运行时**（无释放保证宁可不装，
//     与入口 B 同纪律 ⇒ 本行 apply 返回 `null`，调用方 `?.` 处理）。
//   · 本文件承载全部装配逻辑，被搬的两件（`./topic.js` / `./topic-runtime.js`）保持零/两行改动
//     ⇒ `git mv` 的 rename 相似度不被打穿（风险 R-9）。
//   · 跨墙 import 边只新增 `./topic.js → ../comms/mailbox{,-paths}.js` 一条（经 `./topic.js` 转手，
//     属 B 档债务口径；mailbox 实现**零改动**，冻结面 P-04 不动）。

import { homedir } from 'node:os';
import { join } from 'node:path';
import { corePort, hasCorePort } from '../core-ports.js';
import { createTopicRuntime } from './topic-runtime.js';

const PANEL_ID = 'dsh-punky-swarm/panel';
/** SSE 主题前缀（`swarm.<type>.<sid>.<bid>`）：hub 前缀订阅与运行时命名同源。 */
const TOPIC_PREFIX = 'swarm.';

/** 缺省能力值：`capabilities` 段 `topic` 子键的**唯一**默认值源（注册表条目已随本批删除）。 */
export const PANEL_TOPIC_DEFAULTS = Object.freeze({ enabled: false });

/**
 * 该能力配置的**唯一读点**（替代引擎行原先经能力注册表读同一子键的 `readCapability` 调用）。
 *
 * 判定口径 fail-closed：只有**显式** `enabled === true` 视为开（旧实现是 truthiness ⇒ 字符串 `'yes'`
 * 也算开）；这是本批登记的**有意收紧**（`plan/topic-contract.md` R-6），默认值取自本文件的
 * `PANEL_TOPIC_DEFAULTS`（不散落 `?? false` / `!== false` 三套写法）。
 * @param {object|null|undefined} config 生效配置快照（panel 行经 `corePort('config').read()` 取）
 * @returns {{enabled: boolean}}
 */
export function readPanelTopicConfig(config) {
  const raw = config?.capabilities?.topic;
  return { enabled: raw?.enabled === true ? true : PANEL_TOPIC_DEFAULTS.enabled };
}

/**
 * 状态根解析：与引擎行**同一口径**（`config.root` 缺省 `~/.dsh/punky-preset`，`~` 展开 `homedir()`）。
 * 运行时只把它用作 mailbox broadcast 的落盘根（`createTopicRuntime` 的 `{root}`），故此处仅在建运行时时求值。
 */
function resolveRootOf(config) {
  const rawRoot = String(config?.root ?? '~/.dsh/punky-preset');
  return rawRoot.startsWith('~') ? join(homedir(), rawRoot.slice(1)) : rawRoot;
}

/**
 * 装配 SSE 状态推送能力（panel 行 `apply` 的唯一调用点；**实现全部在此，入口只调一行**）。
 *
 * @param {object} opts
 * @param {object} opts.ctx       panel 行宿主上下文（需要 `ctx.effect`；缺它 ⇒ 返回 null，不建）
 * @param {() => object} opts.readConfig 生效配置读取函数（每次调用重新取件 ⇒ 热更自然生效）
 * @param {Record<string, object>=} opts.ports 端口注入位（单测用；缺省走 `corePort` + `hasCorePort`）
 * @param {Function=} opts.createRuntime 运行时工厂注入位（单测用；缺省 = `createTopicRuntime`）
 * @returns {{dispose: Function, setHub: Function, clearHub: Function, reconcile: Function,
 *   state: Function}|null}
 */
export function installPanelTopic({ ctx, readConfig, ports = null, createRuntime = createTopicRuntime } = {}) {
  if (typeof ctx?.effect !== 'function') {
    ctx?.logger?.debug?.(`[${PANEL_ID}] SSE 状态推送能力装配跳过：ctx.effect 不可用（无释放保证 ⇒ 不建运行时）`);
    return null;
  }
  const read = typeof readConfig === 'function' ? readConfig : () => ({});
  const log = ctx?.logger ?? null;
  const portOf = (name) => {
    if (ports && ports[name] !== undefined) return ports[name];
    return hasCorePort(name) ? corePort(name) : null;
  };

  let runtime = null;   // 运行时（enabled 时存在）
  let hub = null;       // hub 引用（`build()` 出生时经 `setHub` 记账）
  let hubUn = null;     // hub 前缀订阅的退订句柄（`hub.dispose()` 已清前缀订阅 ⇒ `clearHub` 不重复退订）
  let storeUn = null;
  let configUn = null;
  let disposed = false;

  /** R2 接线：runtime 在且 hub 在且尚未接 ⇒ 接一次（同 hub 重复调 no-op）。 */
  function attachHub() {
    if (!runtime || !hub || hubUn) return false;
    try {
      const un = hub.attachTopic?.(TOPIC_PREFIX);
      hubUn = typeof un === 'function' ? un : null;
    } catch (e) {
      hubUn = null;
      log?.warn?.(`[${PANEL_ID}] SSE 触发源接线失败（已就地收敛）: ` + String(e?.message ?? e));
    }
    return hubUn != null;
  }

  /** 退订接线（只用于「停用」路径；hub 释放路径由 `clearHub` 负责记账清理，见下）。 */
  function detachHub() {
    const un = hubUn;
    hubUn = null;
    if (typeof un === 'function') { try { un(); } catch { /* 已随 hub 释放 */ } }
  }

  /**
   * R1/R4 幂等对账：读生效快照 → 「期望开/关」与「当前有没有运行时」比较 → 只在**变化**时动作。
   * 无变化 ⇒ 仅一条 debug（对齐旧 `applyConfigChange ③` 的「无变化零日志抖动」口径）。
   * @returns {boolean} 是否发生了启/停动作
   */
  function reconcile() {
    if (disposed) return false;
    let desired = false;
    try { desired = readPanelTopicConfig(read()).enabled; } catch { desired = false; }
    if (desired === (runtime !== null)) {
      log?.debug?.(`[${PANEL_ID}] SSE 状态推送能力：无变化（期望态 == 现值）`);
      return false;
    }
    if (desired) {
      try {
        runtime = createRuntime(ctx, { root: resolveRootOf(read()), logger: log });
        runtime.start();
      } catch (e) {
        try { runtime?.stop(); } catch { /* 半建即弃 */ }
        runtime = null;
        log?.warn?.(`[${PANEL_ID}] SSE 状态推送能力：运行时创建失败（已就地收敛）: ` + String(e?.message ?? e));
        return false;
      }
      attachHub();
      log?.info?.(`[${PANEL_ID}] topic capability enabled: topic runtime started (` + TOPIC_PREFIX + '<type>.<sid>.<bid>)');
    } else {
      detachHub();
      try { runtime?.stop(); } catch { /* 隔离 */ }
      runtime = null;
      log?.info?.(`[${PANEL_ID}] topic capability disabled: topic runtime stopped`);
    }
    return true;
  }

  // R2 记账入口：hub 的**唯一**出生点（`lib/panel/surface.js#build`）在它出生那一刻接线 ⇒
  //   天然覆盖「延迟装配 / 重挂 / 热更」三条路径，引擎行不再需要 AC-7 的延迟补接分支。
  function setHub(next) {
    if (disposed || !next) return false;
    if (hub === next) return false;      // 同 hub 重复调 no-op（幂等）
    detachHub();                          // 换 hub：旧接线不可能还活着（旧 hub 已释放），只清记账
    hub = next;
    return attachHub();
  }

  /** hub 已随聚合适配器释放时的记账清理：**不**调退订（`hub.dispose()` 已清前缀订阅，重复调是无意义调用）。 */
  function clearHub() {
    hub = null;
    hubUn = null;
  }

  // R3 store 状态事件接线：端口缺席 ⇒ 不订阅（单行夹具），存在则逐个隔离转发（运行时缺席即短路）。
  const storePort = portOf('store');
  if (storePort && typeof storePort.onStateChange === 'function') {
    try {
      const un = storePort.onStateChange((ev) => {
        if (!runtime) return;
        try { runtime.publishStateChange(ev); } catch { /* 隔离：发布失败不阻断状态机 */ }
      });
      storeUn = typeof un === 'function' ? un : null;
    } catch (e) {
      log?.warn?.(`[${PANEL_ID}] store 状态事件接线失败（已就地收敛）: ` + String(e?.message ?? e));
    }
  }

  // R4/R5 配置热更接线：唯一合法热更面 = `corePort('config').subscribe`（禁直挂引擎行事件，H-CST-4）。
  //   回调顺序对齐旧实现：先镜像发布（`swarm.config.changed`，仅运行时在时），再就地启停对账。
  const configPort = portOf('config');
  if (configPort && typeof configPort.subscribe === 'function') {
    try {
      const un = configPort.subscribe((change) => {
        if (runtime) { try { runtime.publishConfigChanged(change); } catch { /* 隔离 */ } }
        reconcile();
      });
      configUn = typeof un === 'function' ? un : null;
    } catch (e) {
      log?.warn?.(`[${PANEL_ID}] 配置热更接线失败（已就地收敛）: ` + String(e?.message ?? e));
    }
  }

  // R1 首次对账：panel `apply` 即求值（缺省关 ⇒ 零路径：不建运行时、不接 hub、无 started 日志）
  reconcile();

  return {
    reconcile,
    setHub,
    clearHub,
    /** 释放（唯一释放点 = panel 行 apply 登记的 `ctx.effect`）：退订两路 → 停运行时。幂等。 */
    dispose() {
      if (disposed) return;
      disposed = true;
      const su = storeUn; storeUn = null;
      if (typeof su === 'function') { try { su(); } catch { /* 端口已摘 */ } }
      const cu = configUn; configUn = null;
      if (typeof cu === 'function') { try { cu(); } catch { /* 端口已摘 */ } }
      detachHub();
      clearHub();
      try { runtime?.stop(); } catch { /* 隔离 */ }
      runtime = null;
    },
    /** 只读状态面（诊断 / 单测读数用；不参与判定）。 */
    state: () => ({ enabled: readPanelTopicConfig(read()).enabled, started: runtime?.isStarted?.() === true, attached: hubUn != null, disposed }),
  };
}
