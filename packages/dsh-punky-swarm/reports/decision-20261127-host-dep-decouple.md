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

## 五、后续裁决（S-1：叫停测试桩）

甲′ 落地后实测：删掉宿主解析钩子即新增红 **121 条**（`apply` 装配 / 热更 remount / boot overlay / 多 ctx 钩子族），它们测的是**引擎装配行为**，但只有宿主在场才能跑。

工程侧曾提出「测试专用最小宿主桩」（`defineTool` 恒等 + `Logger` 壳，不做 DSL 编译）以保留这 121 条。**用户裁决：叫停桩，删 121 条。**

| 项 | 数值 |
|---|---|
| 本批首次净损（6 件真集成：auditlog-mount 20 / intervention-throttle 37 / -assembly 3 / mcp-data-plane 12 / preset-tool-scope 2 / write-provenance 14） | **88** |
| 本批二次净损（S-1 裁决：撤桩后删宿主依赖族） | **121** |
| **本批累计净损** | **209 = 88 + 121** |
| 另计：上批 `punky-provider-facade` 已退（assembly-gate 22 + install-smoke-contract 6） | 28 |
| 两批合计 | 237 |
| `test/*.test.js` 文件数 | 290 → **276** |
| 删后全量链 | **exit 0**、新增红 0、登记红 10/10 |

二次净损族分解：**A 装配（apply/boot/路由/disposer）70 ｜ B 热更 remount 16 ｜ D 治理钩子行为（preset/toolban/escalate）7 ｜ E 唤醒寻址与结算副路 25 ｜ F 棘轮注入探针 3**。

**性质声明**：这 121 条是**净损而非转承接**——F-1 `suite_selfcheck` 的四类 check（binding / registry / schema-compile / wake-path）不覆盖上述治理面行为。任何后续产物不得声称「覆盖已由 F-1 补齐」。

## 六、验收口径裁定（a1 四条 blocking 的处置）

| 编号 | 内容 | 处置 |
|---|---|---|
| **G-03** | M-10 未落地：`test/helpers/schema-conformance.mjs` 只读顶层 `required`，作者面 spec 的必填写在 `properties[k].required` ⇒ 25 件工具对「缺必填键」失明，波及 6 文件 / 21 处断言；F-1 不承接 | **已修**（Leader 直改，≤15 行）：按宿主编译语义先提升 `properties[k].required` 再走统一判据。双向验证：作者面 spec 缺必填键 ⇒ `value.difficulty is required`；已编译形态不受影响 |
| **G-04** | AC-6 判据写「文件数差集 −6」，实测 −14 | **接受为 deviation**：−6 为首次退役，另 −8 为二次退役（用户 S-1 裁决授权），判据文案按「−6（首退）+ −8（S-1 授权）」理解，不回改代码 |
| **G-01 / G-02** | AC-4/AC-5 需真宿主读数：本机 `node_modules/@deepseek-ai` 是悬空链接、`vendor/` 已删不可恢复、`suite_selfcheck` 不在已启动会话的工具面内 | **降为 followup（显式，不静默过门）**。取数步骤：重启宿主或新开会话 ⇒ 调用 `suite_selfcheck` ⇒ 期望 `exitCode=0` 且 `binding/registry/schema-compile/wake-path` 四类均有读数；或用 `GET /mcp tools/list` 核对 30 件工具 |

**措辞上限（硬约束）**：在 G-01/G-02 取到读数之前，任何产物对该面的表述只能是「**静态面已归零，宿主内未测量**」；禁写「已彻底解耦」「宿主面已验证」「完全隔离」。

## 七、真机自检读数（F-14 / F-15 闭合）

宿主重启后 `suite_selfcheck` 已进入工具面，实测两态：

| 调用 | 读数 |
|---|---|
| 缺省调用 | **`exitCode=0`**（宿主内自检通过）｜`binding=pass registry=pass schema-compile=pass wake-path=pass`｜`specs=30` |
| 反向对照 `sample:["batch_status"], probeArgs:{limit:1.5}` | **`exitCode=1`**（未通过）｜`schema-compile=fail`，其余三条 pass｜`specs=30` |

⇒ **真机面证据成立**：静态面归零（`lib/**` 零宿主 import）＋宿主内自检通过（四类 check 全 pass），且校验通道有牙（非法实参即判 fail，非恒绿）。

§六 的措辞上限随之**部分解除**：可表述为「生产装配已解耦宿主包，且宿主内自检通过」；仍**不得**表述为「治理面覆盖无损」——209 条净损是净损，F-1 四类 check 不覆盖装配/热更/钩子行为。

## 八、签署

| 角色 | 内容 |
|---|---|
| 用户裁决 | D-1..D-4（2026-11-27 会话内作出） |
| Leader 门禁裁决 | 净损登记方式、`deps-direction` 棘轮净增 1 条（`A3:10→11`）、`fixture-team-ledger:73` 悬挂条目清理 |
| 验收 | 批 `punky-provider-facade`：AC 13/14 通过、0 blocking；批 `punky-engine-pure-spec`：G-03 修复后通过、G-01/G-02 显式降为 followup、verdict = pass / blocking 0 |
