# Spec Delta · 交接断言可核性判定形态

## Purpose

定义「对象形态断言可核」的命令类形态边界，并写死「仓内可重跑对象优先、外部命令兜底」的取向，
使研究类批次的外部取证不再被误判为不可核，同时不把「任意文本 + 箭头」放进门。

## ADDED Requirements

### Requirement: 命令类形态词表恰为八值

可核性判据中「命令 ⇒ 期望读数」这一支 SHALL 认下列八个命令 token：`node`、`npm`、`Select-String`、`grep`、`git`、`curl`、`gh`、`web_fetch`；
token 的边界语义 SHALL 保持「前后不得紧邻字母/数字/下划线/连字符」；且 SHALL NOT 认除此之外任意命令。

#### Scenario: 三形态正例

- **WHEN** 提交对象形态断言，`verify` 分别为 `curl -sSL <url> ⇒ 200`、`gh api repos/x/y ⇒ 200`、`web_fetch <url> ⇒ 含 Keyword`
- **THEN** `assertionVerdictOf` SHALL 判为可核（`ok:true`、`code:null`）

#### Scenario: 反例仍被拒

- **WHEN** `verify` 为 `echo hi ⇒ 读数` 或纯文本 `<某句话> ⇒ 读数`
- **THEN** SHALL 仍判不可核（`GATE_HANDOFF_ASSERTION_UNVERIFIABLE`），证明扩表未放行任意文本

### Requirement: 仓内可重跑对象优先，外部命令兜底

交接物的证据形态取向 SHALL 为：优先「仓内可重跑对象」——`node --test <测试文件>`、仓内脚本、`文件:行`；
`curl` / `gh` / `web_fetch` 等**外部命令形态只作兜底**。该取向 SHALL NOT 被读作「外部证据不可核」：判据对兜底形态同样放行，取向句只规定首选。

#### Scenario: 取向句在场且不改变判据

- **WHEN** 读 `lib/tools/handoff-assert-guard.js` 头部注释与本节
- **THEN** SHALL 同时含「优先仓内可重跑对象」与「外部兜底」两义；且判据实现对两类形态均放行（取向句不产生第三条拒码）
