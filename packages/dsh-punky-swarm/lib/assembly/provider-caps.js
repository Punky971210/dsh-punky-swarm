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

// 宿主 provider 能力位「必实现 / 可选」两栏契约表（单点）。
//
// 与 `lib/assembly/schema.js` 的 `CAPABILITY_REGISTRY` **并列而不同源**，禁止并表：
//   · registry = 本插件自己的开关（`capabilities.*`，有缺省值可合并）；
//   · 本表 = 宿主必须给我什么（`required`：缺失即 throw，不降级）/ 可选给什么（`optional`：缺则按 `onUnavailable` 降级或拒派）。
//   两表共用「单点读取 + consumers 声明」风格，但语义、缺省合并规则、消费点完全不同。
//
// 表项即后续不变量的形态模板，五项缺一即不可照用：
//   · `key`            稳定短键（全表唯一）；`readoutOf` 以它作能力位快照的读取键；
//   · `probe`          探针形态：`caps.<key>`（`<key>` 须在 `lib/provider-dsh/**` 的读取面出现）或
//                      `host.<service>[.<member>]`（必须配 `probeEvidence` 给出可 grep 的落点）；
//                      ⚠ 证据面口径（如实）：机检按**原文文本**匹配，`caps.<key>` 直读 ∪ `contractOf('<key>')`
//                        表读的**并集**，且**注释里的提及同样计入** ⇒ 「在文本里提过」即可满足 C-1。
//                        当前表无假绿（`depthLimit` 有真实代码位），但**向本表追加 `caps.*` 键前须先收口该通道**
//                        （批 punky-wave1-declaration-20261125 的 audit gap-list `G-1`，探针 A1-caps-scope.mjs）；
//   · `probeEvidence`  `{ file, symbol }`：`file` 为包根相对路径，`symbol` 须在该文件文本中出现
//                      （比较时去空白后做子串匹配，容忍跨行与引号内空格）；
//   · `onUnavailable`  闭集：`throw`（必供面缺失即抛）/ `reject`（拒派，不以弱换强）/ `degrade-with-hint`（降级 + 提示）；
//   · `consumers`      包根相对路径数组（非空）；可带 `#symbol` 后缀，机检只校文件那一半。
//
// 机检单点 = `scripts/check-provider-caps.mjs`（caps.* 探针必须在场 / host.* 探针须有可 grep 证据 / consumers 文件在场）。

export const PROVIDER_CAPS = Object.freeze({
  // 宿主必供入口（缺失即 throw，不降级）：没有它就没有派发面，降级只会把「不可用」伪装成「已派发」。
  required: Object.freeze([
    Object.freeze({
      key: 'tools-execute',
      probe: 'host.tools.execute',
      probeEvidence: { file: 'lib/provider-dsh/agent.js', symbol: "serviceOf(ctx, 'tools')" },
      onUnavailable: 'throw',
      consumers: Object.freeze(['lib/provider-dsh/agent.js']),
    }),
  ]),

  // 能力位门控项（缺则按 `onUnavailable` 处置；每项给出降级后 worker 侧的实际形态）。
  optional: Object.freeze([
    Object.freeze({
      key: 'subagents-entry',
      probe: 'host.subagents',
      probeEvidence: { file: 'lib/provider-dsh/agent.js', symbol: "serviceOf(ctx, 'subagents')" },
      // 派发主路径降级：`spawned:false` + 仅发句柄（firstLine 交直派形态），不静默当成已派发。
      onUnavailable: 'degrade-with-hint',
      consumers: Object.freeze(['lib/provider-dsh/agent.js', 'lib/engine/dispatch-core.js']),
    }),
    Object.freeze({
      key: 'depthLimit',
      probe: 'caps.depthLimit',
      // 降级：`depthVia='none'` ⇒ 请求里不带 `maxDepth`（宁可不带，也不静默丢能力）。
      onUnavailable: 'degrade-with-hint',
      consumers: Object.freeze(['lib/provider-dsh/agent.js', 'lib/engine/dispatch-core.js']),
    }),
    Object.freeze({
      key: 'toolFilter',
      // 宿主能力位快照里**没有** `toolFilter` 这个键（实测 `caps.*` 真键只有 depthLimit），
      // 承载面是「按次收窄通道形态」⇒ 探针落 `host.form.narrow`，用 probeEvidence 钉住可 grep 的落点。
      // 写成 `caps.toolFilter` 会凭空造第二个真源，机检必红。
      probe: 'host.form.narrow',
      probeEvidence: { file: 'lib/provider-dsh/agent.js', symbol: 'narrowVia' },
      onUnavailable: 'reject',
      consumers: Object.freeze(['lib/engine/dispatch-core.js', 'lib/provider-dsh/agent.js']),
    }),
    Object.freeze({
      // 【批 `layer-guidance-impl-20261208` · lane `impl` · b3-channel】层级指引的**通道承载能力位**。
      //   声明口径（设计 §2.3）：provider 只供通道 —— `system` 态靠 `persona` 字段承载，
      //   承载点在 `lib/provider-dsh/agent.js` 的 `start` 表单（`persona` 直传宿主 `request`）；
      //   `activation` 表单不承载 persona ⇒ 首版**不做** `preset` 态（Q3=A 延后）。
      //   ⚠ 本项只做**注册期声明**（能力位契约表 + 机检 C-1/C-2/C-3），**不**充当运行期降级判据：
      //     `host.*` 探针没有能力位快照可读（`readoutOf` 对它恒 `unknown`）⇒ 降级是否发生**只由真调用失败决定**
      //     （`lib/engine/dispatch-core.js#dispatchLaneCore` 的 catch 分支），不得读快照推断。
      key: 'layerGuidance',
      probe: 'host.form.persona',
      probeEvidence: { file: 'lib/provider-dsh/agent.js', symbol: 'persona' },
      onUnavailable: 'degrade-with-hint',
      consumers: Object.freeze(['lib/engine/guidance.js', 'lib/engine/dispatch-core.js', 'lib/provider-dsh/agent.js']),
    }),
  ]),

  // 门禁回执单点：两码均**既有**（本表不新增任何码、不改文案）。字段名必须是 `code`
  //   —— 词表机检扫的是源码里的 `code: 'GATE_…'` 字面量，改名会让该码从发射面消失。
  gates: Object.freeze({
    capabilityUnavailable: Object.freeze({
      code: 'GATE_DISPATCH_CAPABILITY_UNAVAILABLE',
      receiptPrefix: 'provider 能力位不足（toolFilter/depthLimit）⇒ 拒派，不以弱换强：',
      // 判定语义 = **子串包含（大小写不敏感）**，不是等值：`capabilit` 要能命中 `capability`/`capabilities`。
      // 三 token 逐字迁自改前的能力位判定正则，集与大小写口径都不变。
      hints: Object.freeze(['capabilit', 'toolFilter', 'depthLimit']),
    }),
    providerInvalid: Object.freeze({
      code: 'GATE_DISPATCH_PROVIDER_INVALID',
      receiptPrefix: 'provider 不可解析（检查 config.dispatch.provider）：',
    }),
  }),
});

/** 按稳定短键取表项（先 `required` 后 `optional`；未登记 ⇒ undefined）。 */
export function contractOf(key) {
  if (typeof key !== 'string' || key.length === 0) return undefined;
  return PROVIDER_CAPS.required.find((e) => e.key === key)
    ?? PROVIDER_CAPS.optional.find((e) => e.key === key);
}

/**
 * 读能力位快照的**唯一判据**（严格等于语义，禁退化成真值判断）：
 *   · 快照里该键为 `undefined`（或快照缺失/非对象）⇒ `'unknown'`；
 *   · **严格等于** `false` ⇒ `'unavailable'`；
 *   · 其余（含 `0` / `null` / `'false'`）⇒ `'available'`。
 * ⚠ 写成 `!caps[key]` / `Boolean(caps[key])` 会把 `0` 从可用翻成不可用 —— 那是行为变更，不是形态改造。
 * 语义仅对 `caps.<key>` 形态的探针成立；`host.*` 探针没有能力位快照可读（恒 `'unknown'`）。
 */
export function readoutOf(entry, caps) {
  if (!entry || typeof entry !== 'object' || typeof entry.key !== 'string') return 'unknown';
  const snapshot = caps !== null && typeof caps === 'object' ? caps : null;
  const value = snapshot === null ? undefined : snapshot[entry.key];
  if (value === undefined) return 'unknown';
  if (value === false) return 'unavailable';
  return 'available';
}

/**
 * 把宿主/适配层的原始错误文本归到**能力位门禁**（命中 ⇒ 返回门禁记录，未命中 ⇒ undefined）。
 * 判定语义与表内 `hints` 一致：子串包含、大小写不敏感、任一命中即算命中。
 */
export function capabilityGateOf(raw) {
  const gate = PROVIDER_CAPS.gates.capabilityUnavailable;
  if (typeof raw !== 'string' || raw.length === 0) return undefined;
  const haystack = raw.toLowerCase();
  return gate.hints.some((h) => haystack.includes(h.toLowerCase())) ? gate : undefined;
}
