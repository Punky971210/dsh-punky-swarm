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

// 蟛蜞模式治理工具聚合注册入口（core 11 ＋ lane/worktree 工具族 + 可选能力组；可选组按装配键
import { createCoreTools, installDifficultyGuard } from './core.js';
import { hostAdapter } from './host-binding.js';
import { createToolsPort } from '../provider-dsh/tools-http.js';
import { installWriteProvenanceGuard } from './write-provenance-guard.js';
import { installInterventionThrottle } from './intervention-throttle-guard.js';
// L1 拆分（批 `punky-panel-split-20261114`）：`/mcp` 的**两个创建点**与入口 B（自建 loopback）已整体迁到
//   `lib/panel/**`（入口 A → `lib/panel/surface.js#build`；入口 B → `lib/panel/index.js#apply`）。
//   本文件**不得**再留任何一个创建点：分居两侧会让同一 webServer 实例注册两次 `/mcp`
//   ⇒ 宿主抛 `webserver: duplicate exact route "/mcp"`（该失败模式是实测，不是推断）。
import { createLaneTools } from './lane-tools.js';
import { createLogTools } from './log-tools.js';
import { buildToolCatalog, engineVersion } from '../aip/tool-descriptor.js';
import { buildAgentCatalog } from '../aip/agent-descriptor.js';
import { resolveAssembly, DEFAULT_ASSEMBLY } from '../assembly.js';
import * as aipFormat from '../comms/aip-format.js';
import { readCapability } from '../assembly/schema.js';

export function createTools(ctx, deps) {
  // 【本批语义变化（批 `punky-engine-pure-spec`，plan §S-4 变化 1）】`createTools` **不再** fail-fast：
  //   原先「构造即绑」⇒ 裸检出（无宿主闭包）连工具对象都造不出来；现在「**构造产 spec、使用才绑**」——
  //   本函数全程不触碰宿主，`tools` 是 28 件纯 spec（数据），可直接读 catalog、可在无宿主进程里加载。
  //   `HOST_SDK_UNBOUND` **不消失**，只是把 fail-fast 点从「构造」搬到 `register()` / `adapt()`。
  // ── 三守卫的安装依赖宿主 `tools` 服务 ────────────────────────────────────────────────
  //   缺陷：`tools` 服务在本插件 `apply` 期**可能尚未 ACTIVE**（该服务自身有延迟激活依赖链；
  //   引擎行 inject=[] 先跑）⇒ `createToolsPort(ctx).available === false` ⇒
  //   `installGuard()` 返回 false、三守卫静默全不装。
  //   修法：`tools` 未就绪时用 cordis `ctx.inject(['tools'], …)` 延迟到服务就绪再装；
  //   旧宿主 / 测试夹具（工具面已就绪或无 inject API）仍走同步路径，行为逐字不变。
  const installGuards = (hostCtx) => {
    installDifficultyGuard(hostCtx, deps);
    installWriteProvenanceGuard(hostCtx, deps);
    // 【N-2】干预节流守卫（约束兼增强）：`send_message` 前算目标 lane 状态，
    //   observe 缺省开（落 `intervention.observed` 快照，零行为变更）/ enforce 缺省关（真拒须显式开启）。
    //   解析不到 lane ⇒ fail-open 放行（只对本批 dispatch 出去的成员生效）。
    installInterventionThrottle(hostCtx, deps);
  };
  if (typeof ctx.inject === 'function' && createToolsPort(ctx).available !== true) {
    ctx.inject(['tools'], (hostCtx) => { installGuards(hostCtx); });
  } else {
    installGuards(ctx);
  }
  //   ⚠ `deps.dispatchIndex` 不可序列化（Map 实例）⇒ 只走 JS 侧装配（`lib/index.js` 直传），yml 静态块不适用。
  //   【本批】不再向三族工厂注入宿主符号（`hostDeps` / `deps.host` 已成孤儿并删除）：引擎不持宿主编译产物。
  const tools = [
    ...createCoreTools(ctx, deps),
    ...createLaneTools(ctx, deps),
    ...createLogTools(ctx, deps),
    //   本处只保留**语义判据**：两次装载的工具名差集恒 = `['log_export']`，且裸配置里它必须缺席（证明该开关是真开关）。
  ];

  // 生成器只读遍历 tools，不替换、不包装任何已注册工具对象（红线：既有工具契约不变）。
  const aipEnabled = readCapability(deps?.config, 'aip')?.enabled === true;
  let catalog = null;
  let agentCatalog = null;

  /** 生成 AIP 目录（幂等）。**不绑在注册上**：引擎要在挂 `/tools`、`/discover` 前就读到它，
   *  而注册已移到 preset 行（丙：装配隔离）——目录与注册时序解耦，谁先谁后都不影响读数。 */
  const buildCatalog = () => {
    if (!aipEnabled || catalog !== null) return catalog;
    catalog = buildToolCatalog(tools, { version: engineVersion(), config: deps?.config });
    const aipCfg = deps?.config?.aip ?? {};
    const assembly = resolveAssembly(aipCfg.team ?? 'punky-preset', deps?.config?.assembly) ?? DEFAULT_ASSEMBLY;
    const { owner, skillMeta, endPoints, securitySchemes, capabilities, defaultInputModes, defaultOutputModes } = aipCfg;
    agentCatalog = buildAgentCatalog(assembly, {
      version: engineVersion(),
      generatedAt: new Date().toISOString(),
      owner, skillMeta, endPoints, securitySchemes, capabilities, defaultInputModes, defaultOutputModes,
    });
    return catalog;
  };

  /**
   * 注册到**目标 ctx 所属的 scope 层**。
   *
   * 宿主语义（`@deepseek-ai/dsh-tools`）：`tools.register()` 落入**调用方** ctx 的 scope 层，
   *   不是进程全局 ⇒ 传 preset 组合里那一行的 ctx，工具就只对该 preset 的 agent（及其派生 worker）可见。
   * 缺省目标 = 构造本工具集时的 ctx（同进程单 scope 用法与单测）。
   *
   * @param {object} [targetCtx] 承接注册的 ctx（决定工具落在哪个 scope 层）
   * @param {{only?: string[]}} [options] `only` = 只注册名单里的名字（缺省全量）
   * @returns {() => void} 聚合 disposer —— **必须挂到 ctx.effect**，否则热重载对同层重复注册会抛
   *   `tool "X" is already registered`（宿主 tools/index.js:385）。
   */
  const register = (targetCtx = ctx, { only } = {}) => {
    buildCatalog();
    const allow = Array.isArray(only) ? new Set(only) : null;
    // 【本批】`register()` 是「使用才绑」的时点：`tools` 是纯 spec，宿主只在这里把 spec 变成可执行 tool。
    //   先**全量适配**再逐个注册 ⇒ 未绑定态在**任何注册发生之前**抛 `HOST_SDK_UNBOUND`
    //   （与改造前 `createTools` 首行 fail-fast 的可观测语义等价：零注册、不留半截注册面）。
    const host = hostAdapter();
    const registrable = tools.filter((t) => !allow || allow.has(t.name)).map((t) => host.adapt(t));
    const disposers = [];
    for (const definition of registrable) {
      const d = createToolsPort(targetCtx).registerTool(definition);
      if (typeof d === 'function') disposers.push(d);
    }
    return () => {
      for (const d of disposers) {
        try { d(); } catch { /* 已释放 / 宿主已卸载：幂等 */ }
      }
    };
  };

  return {
    tools,
    register,
    buildCatalog,
    get catalog() { return catalog; },
    get agentCatalog() { return agentCatalog; },
    // api.js 只读端点消费（缺省传入时端点不附投影，既有行为不变；红线：不改 mailbox 存储）
    get aipFormat() { return aipFormat; },
  };
}
