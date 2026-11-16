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
//     ⇒ **暂时保留，改写未完成**：该常量的唯一消费点是 `/api/dsh-punky-swarm/batch` handler 内联的
//       `upgrades` 推导（`lib/panel/api.js:112`），写等价行为断言需要驱动该 handler（造 batch + 事件流
//       + 假 req/res）。在拿到那套夹具之前**不删**——删了只剩「无裸字面量比较」一条，而它会在
//       「api.js 干脆不做这个判断」时恒绿，比保留更弱。
//     TODO(S1)：补 handler 级夹具后改为「3 次 review→running 的 settled 事件 ⇒ upgrades[lane]=true」。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as EVT from '../lib/state/event-types.js';

const apiSrc = fs.readFileSync(new URL('../lib/panel/api.js', import.meta.url), 'utf8');

test('api.js:86 收敛：无裸 member.settled 字面量比较（源码面唯一剩下的活口，见文件头 S1）', () => {
  // 裸字面量断言（允许出现在注释/说明文字，但事件比较处不得有字符串字面量比较）
  const bareComparisons = apiSrc.match(/e\.type\s*===\s*'[^']+'/g) ?? [];
  assert.deepEqual(bareComparisons, [], '事件读端无裸字面量比较（实际: ' + JSON.stringify(bareComparisons) + '）');
  // S1 未完成改写的过渡锁：常量的消费点必须在场（比原来更窄——只锁这一个引用，不锁整行文本）
  assert.ok(apiSrc.includes('EVT.EVT_MEMBER_SETTLED'), 'api.js 引用 EVT.EVT_MEMBER_SETTLED（S1 改写前的过渡锁）');
});

test('event-types.js: member.settled 的**值**（不是写法）', () => {
  // S3：import 真源直接断言值 —— 写法怎么改都不会假红，值一变立刻红。
  assert.equal(EVT.EVT_MEMBER_SETTLED, 'member.settled', 'member.settled 常量值必须为 "member.settled"');
  // S2 删除后的事实保留：命名空间导入可解析即证明常量源是 `lib/state/event-types.js`。
  assert.equal(typeof EVT.EVT_MEMBER_SETTLED, 'string', '常量必须由 event-types.js 以字符串导出');
});
