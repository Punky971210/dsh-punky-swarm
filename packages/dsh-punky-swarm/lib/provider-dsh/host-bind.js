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

// lib/provider-dsh/host-bind.js —— **spec → 宿主 tool 的唯一适配实现**（provider 侧；批 `punky-engine-pure-spec`）
//
// 为什么单独成文件而不是塞进 `host-sdk.js`：门面的导出面被 AC-1 钉死为**恰三件**
//   （`HOST_SDK_SPECIFIERS` / `loadHostSdk` / `hostSdk`），再导出一个「适配并取值」的组合入口即越界。
// 为什么放在 `provider-dsh/**`：适配是 provider 自己的职责（引擎产出 spec、宿主执行 spec）；
//   本文件同时 import 门面两个符号，而引擎侧的新增依赖面只算**一处**
//   （`tools/host-binding.js:hostFace`）—— `test/deps-direction.test.js` 对 `provider-dsh/**` 的出入边豁免，
//   故这里不产生第二份白名单条目。
//
// 导出面**恰 1 个**符号（`hostFace`）：多一个就突破 `deps-direction` 白名单的「净增 ≤ 1 条」与
//   plan §S-3「引擎侧单点、provider 侧单文件」的双重约束。引擎侧只经 `tools/host-binding.js#hostAdapter`
//   取到同一个 face 对象。
//
// 三件能力的语义（禁互相冒充）：
//   · `bound()`        —— 只**问**绑定态，不触发加载、不抛错（诊断面）。
//   · `adapt(spec)`    —— spec → 宿主 `ToolDefinition`。**唯一**调用宿主 `defineTool` 的地方。
//     未绑定 ⇒ 抛 `HOST_SDK_UNBOUND`（fail-fast：不返回空对象、不自造默认实现、不返回半成品 tool）。
//   · `validate(spec, args)` —— DSL 编译性 + 实参校验的**唯一宿主口径**（`validateArgs(spec.parameters, args)`，
//     取源 `dsh-tools/src/schema.ts:479-481`）。宿主未导出该符号 ⇒ 返回 `null`
//     （调用方判 `unmeasurable`，**不得**拿 `null` 当绿）。

import { loadHostSdk, hostSdk } from './host-sdk.js';

/** spec 形态拒码（业务侧按 `code` 前缀判，禁按 message 全文判）。 */
const TOOL_SPEC_INVALID = 'TOOL_SPEC_INVALID';

/**
 * 适配前形态断言（fail-closed：宁可在边界上炸，不产半成品 tool）。
 *
 * 三条禁止形态（plan §S-1「spec 上禁止出现的形态」）：
 *   ① `parameters` 已是编译后 JSON Schema（顶层 `type:'object'` + 数组 `required`）——作者面 DSL 不会有顶层 `type`；
 *   ② spec 自带 `validate`（编译/校验闭包归宿主，引擎不持有、不复制）；
 *   ③ 缺 `name` / 缺 `execute`（不成其为一件工具）。
 *
 * @param {unknown} spec 待适配的候选 spec
 * @returns {object} 同一个引用（断言通过）
 * @throws {Error} message 以 `TOOL_SPEC_INVALID` 起首
 */
function assertAdaptable(spec) {
  const fail = (why) => {
    const error = new Error(TOOL_SPEC_INVALID + ': ' + why);
    error.code = TOOL_SPEC_INVALID;
    throw error;
  };
  if (spec === null || typeof spec !== 'object') fail('spec 必须是对象（收到 ' + typeof spec + '）');
  if (typeof spec.name !== 'string' || spec.name.length === 0) fail('缺非空字符串 name');
  if (typeof spec.execute !== 'function') fail(spec.name + ' 缺 execute 函数（spec 必须是可执行的裸处理器）');
  // ⚠ 判据必须比到**值**，不能只比键在场：`swarm_report` / `swarm_cc` 的 DSL 里有一个**名叫 `type`
  //   的入参属性**（`type: { type: 'string', required: true, enum: [...] }`）⇒ `'type' in parameters` 恒真。
  //   宿主编译产物是**字符串** `type: 'object'`，作者面 DSL 里同名属性是**对象** ⇒ 用严格等值区分。
  if (spec.parameters !== null && typeof spec.parameters === 'object' && spec.parameters.type === 'object') {
    fail(spec.name + ' 的 parameters 已是编译后 JSON Schema（顶层 type:\'object\'），引擎只产作者面 DSL');
  }
  if ('validate' in spec) fail(spec.name + ' 自带 validate —— 编译与实参校验归宿主，引擎不持有');
  return spec;
}

/**
 * 取宿主适配面（**唯一**适配实现；导出面 = 本文件的全部）。
 *
 * @returns {{bound: () => boolean, adapt: (spec: object) => object, validate: (spec: object, args: unknown) => (string[]|null)}}
 *   `bound` 只读探针；`adapt` 产宿主 `ToolDefinition`；`validate` 产违例清单（空数组 = 合法，`null` = 宿主未导出该口径）
 */
export function hostFace() {
  return {
    /** 绑定态探针（不触发加载、不抛错）：`true` = 已绑定（或绑定失败但原因不是 UNBOUND）。 */
    bound() {
      try {
        hostSdk();
        return true;
      } catch (e) {
        // `HOST_SDK_UNBOUND` = 真未绑定；其它异常说明门面里已绑定的对象本身有问题 ⇒ 不冒充「未绑定」。
        return e?.code === 'HOST_SDK_UNBOUND' ? false : true;
      }
    },

    /**
     * spec → 宿主 `ToolDefinition`（**全仓唯一**调用宿主 `defineTool` 的地方）。
     *
     * 适配器 = `defineTool(spec)` **恒等调用**：spec 与宿主 `DefineToolOptions` 同形 ⇒ 零字段映射。
     *
     * 绑定时机：本方法是「**使用才绑**」的拐点（`createTools` 不再 fail-fast）。先发起绑定再取值，
     * 与改造前 `createTools` 首行的 `bindHostSdk()` 走**同一条**路径（同步快路径优先、失败回退变量形态
     * `import()`），区别只是时点从「构造」搬到「适配」。真解不出宿主 ⇒ `hostSdk()` 抛
     * `HOST_SDK_UNBOUND`（唯一合法出口，禁静默降级）。
     *
     * @param {object} spec 纯 spec（`toolSpec(...)` 的返回值）
     * @returns {object} 宿主注册表就绪的 `ToolDefinition`（`validate` 闭包由宿主在构造时建好）
     * @throws {Error} `TOOL_SPEC_INVALID`（形态不合格）｜`HOST_SDK_UNBOUND`（宿主不可得）
     */
    adapt(spec) {
      assertAdaptable(spec);
      // 绑定的拒绝语义只经 `hostSdk()` 暴露：`loadHostSdk()` 内部已挂「已处理」引用 ⇒ 忽略返回值
      // 也不会产生 unhandledRejection（真原因随 `HOST_SDK_UNBOUND` 的 `cause` 面给出）。
      loadHostSdk().catch(() => {});
      return hostSdk().defineTool(spec);
    },

    /**
     * DSL 编译性 + 实参校验的**唯一**宿主口径（在**不跑 execute** 的前提下给违例清单）。
     *
     * @param {object} spec 纯 spec（只读其 `parameters` DSL）
     * @param {unknown} args 待校验实参（可畸形）
     * @returns {string[]|null} 违例清单（空数组 = 合法）；宿主未导出 `validateArgs` ⇒ `null`（未测量，不冒充绿）
     */
    validate(spec, args) {
      const fn = hostSdk().validateArgs;
      return typeof fn === 'function' ? fn(spec?.parameters, args) : null;
    },
  };
}
