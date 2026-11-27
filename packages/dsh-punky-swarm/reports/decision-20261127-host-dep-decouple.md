# 裁决留据 · 宿主依赖解耦与测试退役（2026-11-27）

> 位置：`packages/dsh-punky-swarm/reports/`｜性质：**仓内独立裁决记录**（此前只存在于批产物 `exec/e2-retire.md` 的自述中）
> 关联批：`punky-provider-facade`（provider 门面）｜前置批：`punky-dep-link-audit` / `-repair` / `punky-exit-signal`

## 一、裁决来源

用户于 2026-11-27 就「宿主依赖是否继续 vendor」作出方向裁决，并在本批实施过程中就两处事实修正重新裁决：

| 编号 | 裁决内容 | 原口径 | 修正后 |
|---|---|---|---|
| D-1 | 宿主依赖归属 | 落在测试基建（vendor 闭包） | **完全归属 `lib/provider-dsh`**，与引擎功能隔离 |
| D-2 | vendor 取舍 | 保留 vendor 闭包 | **目标：完全不 vendor**（当前按落地阶段推进） |
| D-3 | 测试退役目标 | — | **目标 = 甲：8 个宿主相关测试最终全部退役** |
| D-4 | 本批退役范围 | 丙：先退「纯契约」的 2 件 | 经实测修正后**仍退役这 2 件**，`assembly-gate` 改为**直接删**（不做迁移） |

## 二、事实澄清（修正了 Leader 的原始清单）

| 文件 | 原判 | 实测 |
|---|---|---|
| `test/install-smoke-contract.test.js` | 纯契约、直引宿主包 | 全文只 import `node:*`，**零宿主依赖**；入名单仅因 `:78` 构造样本字符串被文本级扫描命中 |
| `test/assembly-gate.test.js` | 纯契约 | `:27` 真 import 宿主 DSL，含 22 个用例（20 条零宿主门禁 + 2 条 T9 DSL） |

⇒ 本批退役属**净损**，用户知情并接受。

## 三、净损登记（28 条用例，不迁移）

| 文件 | 用例数 | 构成 | 去向 |
|---|---|---|---|
| `test/assembly-gate.test.js` | 22 | 20 条零宿主门禁用例 + 2 条 T9 DSL | 不迁移；如需覆盖，由 F-1 宿主内探针承接 |
| `test/install-smoke-contract.test.js` | 6 | 6 条 I-7 结构契约 | 不迁移；同上 |

逐条用例名与断言要点见 `artifacts/punky-provider-facade/exec/e2-retire.md`。

## 四、承接与约束

1. **承接方**：F-1「宿主进程内探针」——在宿主进程内验证工具注册与装配契约，替代上述 28 条的覆盖意图。
2. **约束**：任何产物**不得**在此基础上宣称「已彻底解耦/不再依赖宿主」——本机尚未跑 `npm run smoke:host`（见批内 H-4）。
3. 若后续需要恢复上述覆盖，须新建批次并配套宿主探针，不得直接恢复依赖 vendor 的测试形态。

## 五、签署

| 角色 | 内容 |
|---|---|
| 用户裁决 | D-1..D-4（2026-11-27 会话内作出） |
| Leader 门禁裁决 | 净损登记方式、`deps-direction` 棘轮净增 1 条（`A3:10→11`）、`fixture-team-ledger:73` 悬挂条目清理 |
| 验收 | `audit/gap-list.md`（批 `punky-provider-facade`）：AC 13/14 通过、0 blocking，条件项以本文件解除 |
