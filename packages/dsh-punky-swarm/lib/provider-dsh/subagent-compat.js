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

// 向后兼容层：宿主 subagent 通道的**旧形状**适配（不绑定内核版本号，只按宿主对象实际提供的方法/载荷形状适配）。
//   对位关系（`lib/provider-dsh/agent.js` 是唯一消费面，引擎侧不直接触达本层）：
//     · 新宿主主路径 = `startActivation` 扁平 spec（`agent.js#spawn` 直接构造，不经本层）；
//     · 旧 `start` 信封 = `rt.start(provider, request)`，request 携带 `toolFilter` / `persona` / `maxDepth`
//       （旧通道的按次收窄与人格承载面）；
//     · 旧嵌套 `startActivation` spec = `{ provider, label, signal, delivery, request: {...}, name? }`
//       （扁平 spec 读空错时的回退形状）。
//   本层只做形状构造与调用，不做形态探测/版本判断；探测与路由归 `agent.js`。

// 宿主读 `spec.parent` / `spec.request` 取到 undefined 的原生 TypeError 文案（旧嵌套 spec 的读空错）。
const LEGACY_SPEC_SHAPE_MISMATCH = /Cannot read properties of undefined \(reading '(?:id|parent|request)'\)/;

/** 旧 `start` 信封的 request 形状（`toolFilter` / `persona` / `maxDepth` 可选键各按存在与否带上）。 */
export function buildLegacyStartRequest({ label, signal, parent, prompt, toolFace, persona, maxDepth } = {}) {
  return {
    label,
    signal,
    parent,
    prompt,
    ...(toolFace !== undefined ? { toolFilter: toolFace } : {}),
    ...(persona !== undefined ? { persona } : {}),
    ...(maxDepth !== undefined ? { maxDepth } : {}),
  };
}

/** 旧通道：`rt.start(provider, request)`（按次收窄信封）。 */
export async function startViaLegacyRequest(rt, provider, input) {
  return rt.start(provider, buildLegacyStartRequest(input));
}

/** 旧嵌套 `startActivation` spec 形状：request 内嵌，顶层只留 provider/label/signal/delivery/name。 */
export function buildLegacyNestedActivationSpec({ provider, label, request, signal, delivery, name } = {}) {
  return {
    ...(typeof name === 'string' && name.length > 0 ? { name } : {}),
    provider,
    label,
    request,
    signal,
    delivery,
  };
}

/** 旧通道：嵌套 spec 的 `rt.startActivation(...)`（扁平 spec 读空错回退时调用）。 */
export async function startViaLegacyNestedActivation(rt, input) {
  return rt.startActivation(buildLegacyNestedActivationSpec(input));
}

/** 宿主报「扁平 spec 读空（旧嵌套形状读取）」时返回 true（仅用于选择旧嵌套回退，不吞其他错误）。 */
export function isLegacySpecShapeError(message) {
  return LEGACY_SPEC_SHAPE_MISMATCH.test(String(message ?? ''));
}
