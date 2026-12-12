# Tasks · 可核性判定形态

> 回填口径：每条勾选同行带**读数**（命令 ⇒ 期望读数）。提交 `81bd7ec`；回填前的全量回归在 READOUT 面收口（见 2.5）。

## 1. 实现

- [x] 1.1 `lib/tools/handoff-assert-guard.js` 的 `COMMAND_TOKEN_RE` 扩为 8 值：`node|npm|Select-String|grep|git|curl|gh|web_fetch`，边界语义不变
      — 读数：`sed -n '110,160p' lib/tools/handoff-assert-guard.js` ⇒ `const COMMAND_TOKEN_RE = /(?:^|[^A-Za-z0-9_-])(node|npm|Select-String|grep|git|curl|gh|web_fetch)(?=$|[^A-Za-z0-9_-])/;`（前后界 `[^A-Za-z0-9_-]` 与原 5 值版逐字同形）
- [x] 1.2 文件头补取向声明：交接物优先「仓内可重跑对象」（`node --test …` / 仓内脚本 / `文件:行`），外部命令只作兜底
      — 读数：同文件 `COMMAND_TOKEN_RE` 上方注释块含「【取向】交接物**优先锚定仓内可重跑对象**」与「外部命令只作兜底——放行 ≠ 鼓励」两义
- [x] 1.3 `specs/handoff-assertion/spec.md` 落两条 Requirement（词表 8 值 / 取向声明）
      — 读数：`grep -n '^### Requirement' openspec/changes/assertion-verifiability-forms/specs/handoff-assertion/spec.md` ⇒ `:10` 命令类形态词表恰为八值、`:25` 仓内可重跑对象优先，外部命令兜底（各带 Scenario）
- [x] 1.4 测试纯增：V-6（`curl`/`gh`/`web_fetch` 三形态各 1 正例）、V-7（`echo` 与纯文本 2 反例）
      — 读数：`grep -n 'V-6\|V-7' test/handoff-assert-guard.test.js` ⇒ `:394` V-6、`:410` V-7；既有 22 例未被改写（纯增）

## 2. 验收

- [x] 2.1 `node --test test/handoff-assert-guard.test.js` ⇒ pass 计数增加 2 例、fail 0
      — 读数：`node --test test/handoff-assert-guard.test.js` ⇒ `pass 24 / fail 0`（扩表前 22 例，+2 = V-6/V-7）
- [x] 2.2 反向对照：`echo hi ⇒ 读数` 仍判不可核（证明扩表未放行任意文本）
      — 读数：`assertionVerdictOf([{claim:'c',verify:'echo hi ⇒ 读数'}], {perItemBytes:400,perBlockBytes:4000})` ⇒ `ok:false / code:GATE_HANDOFF_ASSERTION_UNVERIFIABLE / reason:unverifiable`；同批三形态正例 `curl|gh|web_fetch … ⇒ 读数` 均 `ok:true`、`lib/lock.js:117` 亦 `ok:true`、纯文本「详见上文」`ok:false`（对照组在场，非空转）
- [x] 2.3 `git diff --stat -- lib/state/store.js lib/state/store/member-gates.js lib/comms/inject-budget.js` ⇒ 空输出
      — 读数：`git diff --stat 627d2f4 -- <三个文件>` ⇒ 空输出（红线面零改动，实质等价且覆盖整条提交链）
- [x] 2.4 `openspec validate assertion-verifiability-forms --strict` ⇒ valid
      — 读数：`openspec validate assertion-verifiability-forms --strict` ⇒ `Change 'assertion-verifiability-forms' is valid`（rc=0）
- [x] 2.5 提交后复跑 `npm test` ⇒ `newRed: []`
      — 读数：提交 `81bd7ec` 后 `npm test` ⇒ `READOUT … "failNames":[],"newRed":[],"registeredHit":[],"exitCode":0`，段表 6 行全 `exit=0`（并发相 271 件 / 串行相 12 件 / 新增红 0），结论 `GREEN（exit=0）`

## 3. 未做（显式排除 — 勾选表示「已裁定不做」，不是「已实现」）

- [x] 3.1 否定式（黑名单）判定 —— 用户裁决「先扩表」，见 design D1
- [x] 3.2 收紧「期望读数」形态（可判真假约束）—— 用户裁决「本轮不加」
- [x] 3.3 Goodhart 度量自审 —— 用户裁决不采纳（与 sdflow 审计不同类）
