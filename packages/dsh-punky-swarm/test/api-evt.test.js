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

// api.js 事件读端字面量收敛回归
//
// 【2026-11-16 瘦身 · 用户裁决 S1/S2/S3】原四条断言里有三条是**源码文本断言**（把 api.js /
//   event-types.js 读回来做 `includes`），判据的对象是「源码长得像不像」而不是「跑起来对不对」。
//   按判别规则「能写出等价行为断言 ⇒ 属实现绑定，可清或改；写不出 ⇒ 属架构约束，保留」处理：
//
//   · S3（原 `:36`，断言常量定义的**写法** `export const EVT_MEMBER_SETTLED = 'member.settled';`）
//     ⇒ **已改为值断言**：import 真源，断言 `EVT.EVT_MEMBER_SETTLED === 'member.settled'`。
//       写法随便改（加类型标注、换引号、拆行）都不会再假红，值一变立刻红。
//   · S2（原 `:33`，断言 import 路径字面量 `from '../state/event-types.js'`）
//     ⇒ **已删除**：本文件 import 真源即证明该路径可解析；值断言已经把「常量从哪来」的事实固定住，
//       再对路径字符串做断言属重复且易腐（拆文件即假红）。
//   · S1（原 `:31`，断言 api.js 源码含 `EVT.EVT_MEMBER_SETTLED`）
//     ⇒ **已改写为行为断言**（2026-11-17）：落在 `test/api-batch-keys.test.js` 的 **P-4** ——
//       用 handler 夹具驱动 `/api/dsh-punky-swarm/batch`，断言**可观察响应键** `upgrades[lane]`，
//       并带三重对照（2 次必须 false / `from` 非 review 必须 false / lane 态不符必须 false）。
//       ⇒ 本文件的那条文本断言已删除（它断言的是「源码里有这个引用」，不是「行为对」）。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as EVT from '../lib/state/event-types.js';

const apiSrc = fs.readFileSync(new URL('../lib/panel/api.js', import.meta.url), 'utf8');

test('api.js:86 收敛：无裸 member.settled 字面量比较（源码面仅剩的 1 条形状约束）', () => {
  // 裸字面量断言（允许出现在注释/说明文字，但事件比较处不得有字符串字面量比较）
  const bareComparisons = apiSrc.match(/e\.type\s*===\s*'[^']+'/g) ?? [];
  assert.deepEqual(bareComparisons, [], '事件读端无裸字面量比较（实际: ' + JSON.stringify(bareComparisons) + '）');
});

test('event-types.js: member.settled 的**值**（不是写法）', () => {
  // S3：import 真源直接断言值 —— 写法怎么改都不会假红，值一变立刻红。
  assert.equal(EVT.EVT_MEMBER_SETTLED, 'member.settled', 'member.settled 常量值必须为 "member.settled"');
  // S2 删除后的事实保留：命名空间导入可解析即证明常量源是 `lib/state/event-types.js`。
  assert.equal(typeof EVT.EVT_MEMBER_SETTLED, 'string', '常量必须由 event-types.js 以字符串导出');
});
