# Proposal · 交接断言「可核性」判定形态：扩表 ＋ 仓内可重跑对象优先

> 意图源：Leader 对 A-1 的需求真实性复核（`openspec/changes/event-schema-and-completion-doctrine/code-review-report.md` 与后续台账 LR-6）＋ 用户裁决（2026-12-12：「先扩表，拟定把交接物定位在可在仓内重跑对象，其他形式只做兜底」）。
> 起因：批 `ext-survey-20261211b` 的三条研究 lane（v1/v2/v7）在 `handoff_submit` 时被**同一枚码**拒：`GATE_HANDOFF_ASSERTION_UNVERIFIABLE`，原因均为证据形态是 `curl …`／`web_fetch …` 而词表只认 `node|npm|Select-String|grep|git`。

## Why

1. **可核性判据只认 5 个命令 token**：`lib/tools/handoff-assert-guard.js:125` 的 `COMMAND_TOKEN_RE` 是**枚举式白名单**；`FILE_LINE_RE`（`:150`）已是开放式放行，因此「白名单」只落在命令这一支。
2. **误伤可复现、且是同一枚码**：三次独立复现（研究类 lane 的外部取证），每次都得靠改写成 `git ls-remote` / `grep` / `文件:行` 才通过——判据把「可核的外部证据」当成了「不可核」。
3. **取向缺失**：现状没有一句话说「交接物应当是什么形态」。研究类批次天然需要外部取证，若不在规范里定「**仓内可重跑对象优先、外部命令只作兜底**」，下一批仍会重演。
4. **与仓内既有取向的关系需澄清**：本仓对「工具限制」已改用 deny list（`l3-tool-ban.json` 的工具黑名单 2026-09-14 裁决、`suite.js` 的 `memberDeny`），但**可核性**不是工具权限，而是「证据能不能被别人重跑」。故本轮**不改否定式判定**（见 design D1）。

## What Changes

| SP | 变更（可判定断言） | 实现锚点 |
|---|---|---|
| SP-01 | `COMMAND_TOKEN_RE` 的 token 集合由 5 值扩为 **8 值**：新增 `curl`、`gh`、`web_fetch`（其余与边界语义不变） | `lib/tools/handoff-assert-guard.js:125` |
| SP-02 | 文件头补一条**取向声明**：交接物应优先锚定「仓内可重跑对象」（`node --test …` / 仓内脚本 / `文件:行`），外部命令（`curl`/`gh`/`web_fetch`）与其它形态**只作兜底** | `handoff-assert-guard.js` 头部注释 |
| SP-03 | `specs/handoff-assertion/spec.md` 落成两条 Requirement：① 命令类形态词表 SHALL 含上述 8 值；② 取向 SHALL 为「仓内可重跑对象优先、外部兜底」，且 SHALL NOT 被读成「外部证据不可核」 | `openspec/changes/assertion-verifiability-forms/specs/handoff-assertion/spec.md` |
| SP-04 | 测试**纯增**：`curl` / `gh` / `web_fetch` 三形态各 1 正例 + `echo` 与纯文本 2 反例（证明扩表未把「任意文本 ⇒ 读数」放进来） | `test/handoff-assert-guard.test.js` 的 V-6 / V-7 |
| SP-05 | 红线：不改读侧 `inject-budget.js` 的切段放行语义、不改「两条路径结论相反」这条 fail-closed 自证、不动写序/八门/IMM/`GATE_*` 码表 | `git diff --stat` 面 |

## Non-Goals

- **不改否定式判定**（黑名单）：会让 `echo x ⇒ 看起来对` 这类通过，判据变松；本轮只扩表。
- **不收紧「期望读数」形态**：用户裁决「本轮不加，只改判定形态」。
- **不动 `FILE_LINE_RE`**：它已是开放式放行，无需改。
- **不引入 Goodhart/度量自审**：用户裁决不采纳（与 sdflow 审计不同类，无法照搬）。

## 影响面与回退

| 面 | 影响 | 回退 |
|---|---|---|
| 写侧拒态 | 命令类断言在原有 5 种命令之外，`curl`/`gh`/`web_fetch` 带「⇒ 非空读数」时由「拒」变「放行」 | 删三个 token 即恢复 |
| 读侧 | 无变化 | — |
| 研究方向 | 研究类 lane 不再被迫改写证据形态 | — |
