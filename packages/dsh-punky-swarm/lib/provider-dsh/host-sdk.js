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

// ─────────────────────────────────────────────────────────────────────────────
// 宿主 SDK 门面 —— `lib/**` 内**唯一**承载宿主包 specifier 的文件（批 `punky-provider-facade`）
//
// 存在理由：引擎此前在 13 个加载点（12 个 `lib/tools/*.js` + `lib/auditlog/sink-format.js`）静态 import
//   两个宿主包（包名见下方 `HOST_SDK_SPECIFIERS`）⇒ 裸检出（`node_modules` 空、无回退钩子）下任何
//   `import('./lib/index.js')` 都抛 `ERR_MODULE_NOT_FOUND`。本文件把这两个加载点收成一处，
//   **且只在宿主 boot 时求值** ⇒ 引擎的静态加载面不再依赖宿主包。
//
// 导出面**恰三件**（禁第四导出；错误类不导出，业务侧按 `err.code` 判，禁按 message 文本判）：
//   · `HOST_SDK_SPECIFIERS` —— 冻结数组，恰 2 项、顺序固定（`dsh-tools` 前 / `cordis` 后）；**唯一 specifier 真源**
//     （禁在任何别处硬编码第二份包名）。
//   · `loadHostSdk()`       —— 绑定入口。**幂等**（已绑定恒短路）、**失败不缓存**（宿主晚就绪可重试）。
//     路径①同步快路径 `createRequire(import.meta.url)(spec)`（Node ≥22.12 的 `require(esm)`；实测
//     `module.registerHooks` 的解析钩子对 `require` 同样生效）；路径②兜底为**变量形态** `import(spec)`
//     （非字面量：`deriveHostDepSpecifiers()` 的四类加载形态只认字面量 ⇒ 本文件不计入静态加载面）。
//   · `hostSdk()`           —— 取值器。未绑定**立即抛** `HOST_SDK_UNBOUND`；禁返回 `null`/`undefined`、
//     禁隐式触发加载（fail-fast，禁静默降级）。
//
// 约束（逐条可机核）：
//   · 无 TLA、模块求值期零宿主求值 ⇒ 干净环境 `import('./lib/tools/core.js')` / `import('./lib/index.js')` 成功。
//   · 绑定对象是**冻结白名单** `{ defineTool, validateArgs, Logger }`：不透传整个宿主模块
//     （`export *` / 展开全禁），白名单 = 消费点的符号集；多一个符号即须改本表。
//     【批 `punky-engine-pure-spec`】+1 = `validateArgs`（取源 `dsh-tools/src/schema.ts:479-481`）：
//     引擎产纯 spec 后，「DSL 能否编译 + 实参是否合法」的**唯一宿主口径**就是它
//     （`parameterSchemaSpecToJsonSchema(spec) → validateJsonSchemaValue`），供宿主内自检在
//     **不跑 `execute`** 的前提下拿违例清单。**缺席不抛**（见 `pickHost`）：宿主旧版本没导它时
//     降级为 `null` ⇒ 调用方判 `unmeasurable`（未测量 ≠ 绿），而不是让整个插件装不上。
//   · 唯一调用点 = `lib/index.js#apply` 首行 + `lib/provider-dsh/host-bind.js#hostFace().adapt`
//     （`createTools` 自本批起**不再**首行绑定 —— 「构造产 spec、使用才绑」）；
//     禁在工具 `execute`、事件回调、watch 定时器内调用。
//   · `apply` 必须保持**同步**（40+ 处测试以同步形态取 disposer）⇒ 同步快路径是技术前提，不是性能优化。
//
// 绑定的副作用（显式登记，勿当隐式魔术）：把宿主 `Logger.format` 交给 auditlog 的渲染取值器
//   （`lib/auditlog/sink-format.js#setHostLoggerFormat`），使已绑定态的审计行与内核渲染**逐字等价**。
//   为什么方向是「provider → auditlog」而不是 auditlog import 本门面：`test/deps-direction.test.js` 的棘轮
//   对 `lib/**`（除 `index.js` / `provider-dsh/**`）**新增** `provider-dsh/` 依赖判红，
//   而 auditlog 白名单净增会突破 plan AC-13 的「净增 ≤ 1 条」。provider 依赖 engine 是本仓既有方向。
// ─────────────────────────────────────────────────────────────────────────────

import { createRequire } from 'node:module';
import { setHostLoggerFormat } from '../auditlog/sink-format.js';

/** 宿主外部依赖 specifier（**唯一真源**；冻结 + 恰 2 项 + 顺序固定）。 */
export const HOST_SDK_SPECIFIERS = Object.freeze(['@deepseek-ai/dsh-tools', '@deepseek-ai/cordis']);

/** 未绑定拒码（业务侧按 `code` 判，禁按 message 文本判）。 */
const HOST_SDK_UNBOUND = 'HOST_SDK_UNBOUND';

/** 未绑定错误（**不导出**：AC-1 要求导出面恰三件，识别靠 `code`）。 */
class HostSdkUnboundError extends Error {
  constructor(detail) {
    super('[dsh-punky-swarm] 宿主 SDK 未绑定（code=' + HOST_SDK_UNBOUND + '）：需要 '
      + HOST_SDK_SPECIFIERS.join(' 与 ') + '；修复：须在宿主 boot 首行调用 `loadHostSdk()`'
      + '（`lib/index.js#apply` / `lib/tools/register.js#createTools` 已内置，勿在工具 execute 内调用）'
      + (detail ? '｜cause: ' + detail : ''));
    this.name = 'HostSdkUnboundError';
    this.code = HOST_SDK_UNBOUND;
    this.specifiers = [...HOST_SDK_SPECIFIERS];
  }
}

/** 本文件的同步 require 句柄（`require(esm)` 快路径；模块求值期零宿主求值）。 */
const REQUIRE_FROM_HERE = createRequire(import.meta.url);

/** 已绑定的白名单对象（`{ defineTool, validateArgs, Logger }`，冻结）。 */
let bound = null;
/** 已绑定态的短路 Promise（幂等：同一引用）。 */
let boundPromise = null;
/** 进行中的绑定尝试（并发去重；失败即清空 ⇒ 允许重试）。 */
let inFlight = null;
/** 最近一次绑定的失败原因（供未绑定错误的 cause 面与诊断）。 */
let lastCause = null;

/** 从两个宿主模块里取**白名单三符号**并冻结（多一个符号即须改本表）。 */
function pickHost(modules, origin) {
  const dshTools = modules[0];
  const cordis = modules[1];
  const defineTool = dshTools?.defineTool;
  if (typeof defineTool !== 'function') {
    throw new HostSdkUnboundError(HOST_SDK_SPECIFIERS[0] + ' 已解析但未导出 defineTool（loader=' + origin + '）');
  }
  // `validateArgs` **缺席不抛**（与 `defineTool` 的 fail-fast 不同）：它是自检面的增强口径，
  // 不是插件能否装上/注册的前提。缺席 ⇒ `null` ⇒ 调用方判 `unmeasurable`（exitCode 2），不冒充绿。
  const validateArgs = typeof dshTools?.validateArgs === 'function' ? dshTools.validateArgs : null;
  const Logger = (cordis && typeof cordis === 'object' && cordis.Logger) ? cordis.Logger : null;
  return Object.freeze({ defineTool, validateArgs, Logger });
}

/** 落定绑定：置状态 + 把宿主渲染器交给 auditlog（本文件是唯一写入方）。 */
function adopt(host) {
  bound = host;
  boundPromise = Promise.resolve(host);
  inFlight = null;
  lastCause = null;
  const logger = host.Logger;
  // 转接而非直传：`Logger.format` 是静态方法，经 `logger.format(...)` 调用可保持 `this === Logger`。
  setHostLoggerFormat(
    logger && typeof logger.format === 'function' ? (context, message) => logger.format(context, message) : null,
  );
  return host;
}

/** 路径②：变量形态 `import()`（非字面量 ⇒ 不进派生器的静态加载面）。 */
function loadByDynamicImport() {
  const attempt = (async () => {
    const modules = [];
    for (const spec of HOST_SDK_SPECIFIERS) modules.push(await import(spec));
    return adopt(pickHost(modules, 'import()'));
  })();
  // 内部持一份「已处理」引用：调用方即便忽略返回值也不会产生 unhandledRejection；
  // 真拒绝语义仍经 await/`.then` 暴露给调用方（不吞错）。
  attempt.catch(() => {});
  attempt.then(
    () => {},
    (cause) => {
      if (inFlight === attempt) inFlight = null;   // 失败**不缓存** ⇒ 宿主晚就绪后可重试
      lastCause = cause;
    },
  );
  return attempt;
}

/**
 * 绑定宿主 SDK（幂等；同步快路径优先，失败回退变量形态 `import()`）。
 * @returns {Promise<{defineTool: Function, validateArgs: Function|null, Logger: object|null}>} 已绑定/正在绑定的 Promise（已绑定恒同一引用）
 */
export function loadHostSdk() {
  if (boundPromise) return boundPromise;
  if (inFlight) return inFlight;
  try {
    // 路径①：同步快路径 —— `apply` 得以保持同步（见文件头）。
    adopt(pickHost(
      [REQUIRE_FROM_HERE(HOST_SDK_SPECIFIERS[0]), REQUIRE_FROM_HERE(HOST_SDK_SPECIFIERS[1])],
      'require(esm)',
    ));
    return boundPromise;   // adopt 已置 boundPromise ⇒ 幂等口径 = **同一 Promise 引用**
  } catch (syncCause) {
    lastCause = syncCause;
    inFlight = loadByDynamicImport();
    return inFlight;
  }
}

/**
 * 取已绑定的宿主白名单对象（**同步**、**不触发加载**）。
 * @returns {{defineTool: Function, validateArgs: Function|null, Logger: object|null}}
 * @throws {Error} `err.code === 'HOST_SDK_UNBOUND'`（未绑定；`cause` 面含失败原因）
 */
export function hostSdk() {
  if (bound === null) {
    const detail = lastCause ? String(lastCause?.code ?? lastCause?.message ?? lastCause) : '';
    const error = new HostSdkUnboundError(detail);
    if (lastCause) error.cause = lastCause;
    throw error;
  }
  return bound;
}
