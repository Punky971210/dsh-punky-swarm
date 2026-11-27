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

// lib/tools/spec.js —— 工具**纯 spec** 的形态入口（零依赖、零宿主 import；批 `punky-engine-pure-spec`）
//
// 为什么是**恒等函数**而不是映射层：一件 spec 就是宿主 `defineTool(options)` 的入参对象本身
//   （宿主 `DefineToolOptions`，取源 `vendor/host-deps/…/@deepseek-ai/dsh-tools/src/schema.ts:484-546`）。
//   任何字段映射（改名 / 补默认 / 嵌套重排）都是**永久漂移税**：宿主加字段、本仓映射层忘跟，
//   症状出现在两者都自称正确的地方。恒等调用把这类缺陷归零 ⇒ `toolSpec(x) === x`。
//
// 它同时是**源码面的唯一切块标记**（不是装饰）：两处按源码切块的判据
//   （`test/suite-consistency-and-hot.test.js#staticModeGateDecls`、
//    `test/f2-dispatch-desc-and-docs.test.js#jsonBlockAfter`）原先靠 `defineTool({` 定位
//   「一件工具定义」的边界；`defineTool(` 从工具文件消失后，这个边界标记必须搬到本符号上。
//
// 红线（逐条可机核）：
//   · 本文件**不 import 任何东西**（尤其宿主包），也不做任何 schema 编译 ——
//     DSL 的**作者**是引擎（工具文件里继续写字面量），**编译 + validate** 归宿主
//     （`parameterSchemaSpecToJsonSchema` / `valueSchemaSpecToJsonSchema` / `validateArgs`）。
//   · `lib/**` 内禁新增任何 DSL→JSON Schema 实现（唯一既有例外 `lib/aip/tool-descriptor.js#toInputParam`
//     的 `required` 提升属 AIP 投影，本批不改其语义）。
//   · 本文件不判「spec 是否可编译」——那是宿主的职责；这里只给**形态**探针。

/**
 * 把一件工具定义声明为**纯 spec**（身份函数：零拷贝、零改名、零默认值填充）。
 *
 * @template T
 * @param {T} spec 与宿主 `DefineToolOptions` 同形的对象字面量
 *   （`name` / `description` / `parameters` DSL / `output.schema` DSL / `output.render` / `execute` …）
 * @returns {T} **同一个引用**（`toolSpec(x) === x`，恒等性有用例与对拍读数保证）
 */
export function toolSpec(spec) {
  return spec;
}

/**
 * spec 形态探针（适配层 / 自检的入口断言）。
 *
 * **只判形态，不判编译性**：一个 spec 可以不引宿主而存在，但只有宿主能把它变成可执行 tool。
 *
 * @param {unknown} x 待判对象
 * @returns {boolean} 是否为「像一件 spec」：有非空字符串 `name` 与函数 `execute`
 */
export function isToolSpec(x) {
  return Boolean(x) && typeof x.name === 'string' && x.name.length > 0 && typeof x.execute === 'function';
}
