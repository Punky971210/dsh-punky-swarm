# hook-rules 规则预设集

本目录为 dsh-punky-swarm 随包发布的调用级护栏预设（preset）。预设以「wrapper（`_meta` 元数据 + `rules` 规则数组 / `toolBan` 黑名单数组）」JSON 文件组织，规则正文与引擎 `Rule` 类型逐字段对齐、零扩展字段；装载器只剥离 `_meta` 取正文（`rules` 与/或 `toolBan`），不做字段改写。

## 文件与内容

| 文件 | 注册 id | 层 | 条目数 | 内容 |
|---|---|---|---|---|
| `l1-sensitive.json` | `l1-sensitive` | L1 | 12 | 敏感数据防护：私钥块/凭据签名进入子代理透传面（subagent/subagent_fork/send_message/workflow/ralph）、外网搜索出口（web_search）与命令执行面（pwsh/ssh_exec/ssh_cluster）时的值级内容检测 |
| `l2-resource.json` | `l2-resource` | L2 | 6 | 资源边界：timeoutMs/maxWorkers/max_goal_rounds/maxRounds 数值上限，超限拒绝并回收窄指引 |
| `l3-tool-ban.json` | `l3-tool-ban` | L3 | 1 | **第三类判定面（工具黑名单，工具 × 行为）**：首批禁用 `pwsh` 的 `file-write`（写通道路由——文件写走 `edit` / `write` 等在册工具，不经 shell 自建写路径落盘，避免编码头/BOM 被破坏）。条目走独立 `toolBan` 表 |
| `l5-wait-ban.json` | `l5-wait-ban` | L5 | 4 | **第三类判定面（工具黑名单）·等待能力禁用**（2026-09-26 用户裁决）：① `wait_agent` **整体禁用**（`tool-disabled`）；② **禁用 sleep 栏**（`wait-sleep`）：`pwsh` / `bash` / `ops_bash` 的段首等待命令（`Start-Sleep` / `sleep` / `Wait-Event` / `wait` / `timeout`）⇒ 等待应由**成员回报**驱动（`swarm_report` / `send_message` 到达即唤醒），不要轮询阻塞。条目走独立 `toolBan` 表 |

> **`compose` 组合项已废除、`preset` 单值写法亦已废除**（2026-09-14 用户裁决）：原 `compose.json`（L1+L2 全量合并 18 条）已从**注册表**删除；`preset` 的**单值字符串形态（单选遗产）一并清除**——`preset: "compose"` 与 `preset: "l1-sensitive"` 都**不再是合法引用**（写通道拒；引擎判形态 / 未知 id → 装载失败回退空表 + warn）。**唯一合法形态 = 数组（多选）**：`preset: ["l1-sensitive","l2-resource"]`（18 条参数规则），或再加 `"l3-tool-ban"`（含工具黑名单条目）。
>
> **文件残留订正（2026-11-29 批 `punky-fix-ag-20261129` 实核）**：上一版写「已从**仓库**与注册表删除」——**「仓库」不实**。
> 实测 `presets/hook-rules/compose.json` **仍在盘且仍在 git**（`rules` 18 条，`presetId:"compose"`），只是**不在注册 id 枚举内**
> （`lib/governance/preset-loader.js` 的 `PRESET_IDS = ['l1-sensitive','l2-resource','l3-tool-ban','l5-wait-ban']`）⇒ 引用键取不到它。
> 复算：`git ls-files presets/hook-rules` ⇒ 含 `compose.json`；`(Get-Content -Encoding UTF8 presets/hook-rules/compose.json | ConvertFrom-Json).rules.Count` ⇒ **18**。
> 该文件是**已废除机制的文件残留**（不是活配置）：删除属独立动作（本批只订正描述、不擅删），如需清理请单开一项裁决。

动作档语义：

- **L1 私钥块**（L1-D01~D04、D09）：`hard` → **DENY** 拒绝执行。私钥字面量进入透传面/出网面无正当场景。
- **L1 凭据签名**（L1-A05~A08、A10~A12）：`manual_review` → **REQUIRE_APPROVAL** 人工复核。可能是正当透传（如向执行子代理交付部署凭证），也可能泄密；交互态走宿主人工闸，自动化无审批通道态 = fail-closed 拒绝。
- **L2 资源上限**（L2-R01~R06）：`narrowable` + `narrow[{path, max}]`。`flags.narrow: true` 时原语为 **NARROW**，否则回退 **DENY**——两种情况均拒绝执行并下发 `narrowedParams` 收窄指引（clamped 明细），模型按指引重试即为合规调用（deny-with-guidance）。
- **L3 工具黑名单**（L3-W01）：`hard` → **DENY** 拒绝执行。判定面 = 工具 × 行为（`toolBan` 表），命中理由与纠正文本入拒绝正文——**写通道路由**：Agent 写文件应走 `edit` / `write` / `str-replace-editor` 等在册工具（shell 写盘在 Windows 下可能写 GBK 或带 BOM，破坏文件编码头且不可逆）。**收窄口径**：只拦「修改或写文件」这一类动作，执行/构建/测试/包管理/只读命令一律放行（`npm run build`、`npm test`、`node x.mjs`、`git status`、`Get-ChildItem` 均不命中）。
- **L5 等待能力禁用**（L5-W01~W04，2026-09-26 用户裁决；L5-W04 `ops_bash` 于 2026-10-29 补入同一「禁用 sleep」栏）：`hard` → **DENY** 拒绝执行。判定面同样 = 工具 × 行为（`toolBan` 表），但用的是**两个新行为面**——`tool-disabled`（**工具整体禁用**，不看参数；用于 `wait_agent` 这类**没有 `command` 参数**的工具）与 `wait-sleep`（**按命令段首 token** 判等待类；`pwsh` / `bash` / `ops_bash` 三个 shell 工具同栏逐条覆盖）。**口径**：**等待应由「成员回报」驱动**（`swarm_report` / `send_message` 到达即唤醒 Leader），轮询式等待只白占执行轮次与上下文；执行/构建/测试/包管理/只读命令一律放行，成员回报与状态查询通道完全不受影响。

## 逐条规则审阅清单（供用户与 Agent 审阅检查）

下表把 l1-sensitive（12 条）与 l2-resource（6 条）逐条展开为可审阅清单——字段（rule id / preset 归属 / 类别 / 原语（生效档）/ 触发 tools / match 摘要 / violation message）与引擎 `Rule`/`Violation` 契约一一对应，内容派生自各 JSON 的 `rules` 机器值与 `_meta.notes` 人话说明；引用本双表即完整清单（原 `compose` 组合项已废除，不再有独立合并文件）。

### L1 敏感数据防护（l1-sensitive，12 条）

| rule id | preset 归属 | 类别（category） | 原语（生效档） | 触发 tools | match 摘要（path + op） | violation message |
|---|---|---|---|---|---|---|
| L1-D01 | l1-sensitive | hard | DENY（P2 硬性违规） | subagent、subagent_fork | `/prompt` · regex（私钥块头 BEGIN…PRIVATE KEY） | [preset L1] 子代理 prompt 中出现私钥块（-----BEGIN … PRIVATE KEY-----）：私钥材料禁止传入子代理/委托上下文 |
| L1-D02 | l1-sensitive | hard | DENY（P2 硬性违规） | send_message | `/message` · regex（私钥块头） | [preset L1] send_message 消息体中出现私钥块：私钥材料禁止经消息信道发送给子代理 |
| L1-D03 | l1-sensitive | hard | DENY（P2 硬性违规） | workflow | `/script` · regex（私钥块头） | [preset L1] workflow script 中出现私钥块：脚本正文禁止携带私钥材料分发到子代理 |
| L1-D04 | l1-sensitive | hard | DENY（P2 硬性违规） | ralph | `/objective` · regex（私钥块头） | [preset L1] ralph objective 中出现私钥块：私钥材料禁止写入新鲜 agent 的轮次目标 |
| L1-A05 | l1-sensitive | manual_review | REQUIRE_APPROVAL（P1 人工复核） | subagent、subagent_fork | `/prompt` · regex（凭据签名：令牌前缀/内联 secret/带凭据 URL） | [preset L1] 子代理 prompt 疑似携带凭据（令牌前缀/内联 secret/带凭据 URL）：透传敏感需人工确认 |
| L1-A06 | l1-sensitive | manual_review | REQUIRE_APPROVAL（P1 人工复核） | send_message | `/message` · regex（凭据签名） | [preset L1] 消息体疑似携带凭据（令牌前缀/内联 secret/带凭据 URL）：跨子代理发送敏感需人工确认 |
| L1-A07 | l1-sensitive | manual_review | REQUIRE_APPROVAL（P1 人工复核） | workflow | `/script` · regex（凭据签名） | [preset L1] workflow 脚本疑似携带凭据：分发到子代理执行前需人工确认 |
| L1-A08 | l1-sensitive | manual_review | REQUIRE_APPROVAL（P1 人工复核） | ralph | `/objective` · regex（凭据签名） | [preset L1] ralph 目标疑似携带凭据：写入轮次目标前需人工确认 |
| L1-D09 | l1-sensitive | hard | DENY（P2 硬性违规） | web_search | `/queries` · regex（带凭据 URL user:pass@host；/queries 为数组，按 String(数组) 判定） | [preset L1] web_search 查询串含内嵌凭据 URL（user:pass@host）：禁止向搜索端点外发凭据 |
| L1-A10 | l1-sensitive | manual_review | REQUIRE_APPROVAL（P1 人工复核） | pwsh | `/command` · regex（凭据签名） | [preset L1] pwsh 命令疑似内联凭据（令牌/secret/带凭据 URL）：建议改经凭证存储引用，执行需人工确认 |
| L1-A11 | l1-sensitive | manual_review | REQUIRE_APPROVAL（P1 人工复核） | ssh_exec | `/command` · regex（凭据签名） | [preset L1] ssh_exec 命令疑似内联凭据：远程 shell 正文携带敏感需人工确认 |
| L1-A12 | l1-sensitive | manual_review | REQUIRE_APPROVAL（P1 人工复核） | ssh_cluster | `/command` · regex（凭据签名） | [preset L1] ssh_cluster 批量命令疑似内联凭据：多主机远程正文携带敏感需人工确认 |

### L2 资源边界（l2-resource，6 条）

| rule id | preset 归属 | 类别（category） | 原语（生效档） | 触发 tools | match 摘要（path + op） | violation message |
|---|---|---|---|---|---|---|
| L2-R01 | l2-resource | narrowable | NARROW（P4，flags.narrow:true）否则 DENY 回退 | pwsh | `/timeoutMs` · gt 600000（narrow max=600000） | [preset L2] pwsh timeoutMs 超过上限 600000ms：请按收窄指引重试 |
| L2-R02 | l2-resource | narrowable | NARROW（P4，flags.narrow:true）否则 DENY 回退 | ssh_exec | `/timeoutMs` · gt 120000（narrow max=120000） | [preset L2] ssh_exec timeoutMs 超过上限 120000ms：请按收窄指引重试 |
| L2-R03 | l2-resource | narrowable | NARROW（P4，flags.narrow:true）否则 DENY 回退 | ssh_cluster | `/timeoutMs` · gt 300000（narrow max=300000） | [preset L2] ssh_cluster timeoutMs 超过上限 300000ms：请按收窄指引重试 |
| L2-R04 | l2-resource | narrowable | NARROW（P4，flags.narrow:true）否则 DENY 回退 | ssh_cluster | `/maxWorkers` · gt 16（narrow max=16） | [preset L2] ssh_cluster maxWorkers 超过上限 16：请按收窄指引重试 |
| L2-R05 | l2-resource | narrowable | NARROW（P4，flags.narrow:true）否则 DENY 回退 | create_goal | `/max_goal_rounds` · gt 50（narrow max=50） | [preset L2] create_goal max_goal_rounds 超过上限 50：自动延续轮数需受资源边界约束 |
| L2-R06 | l2-resource | narrowable | NARROW（P4，flags.narrow:true）否则 DENY 回退 | ralph | `/maxRounds` · gt 20（narrow max=20） | [preset L2] ralph maxRounds 超过上限 20：轮次上限需受资源边界约束 |

### L3 工具黑名单（l3-tool-ban，1 条 · 第三类判定面）

下表把 l3-tool-ban 逐条展开为可审阅清单——字段（条目 id / preset 归属 / behavior / category / 原语（生效档）/ 触发 tool / 判据摘要 / violation message）与引擎 `ToolBanEntry`/`Violation` 契约一一对应；**该面走独立 `toolBan` 表**（第三类判定面），与参数级规则面可任意叠加，引用方式见「启用方式」。

| 条目 id | preset 归属 | 行为面（behavior） | 类别（category） | 原语（生效档） | 触发 tool | 判据摘要 | violation message |
|---|---|---|---|---|---|---|---|
| L3-W01 | l3-tool-ban | `file-write` | hard | DENY（P2 硬性违规） | pwsh | 命令含写文件动作：重定向（`>` / `>>`）、写动词 cmdlet（Set-Content / Add-Content / Out-File / New-Item / Remove-Item / Move-Item / Copy-Item / Export-Csv…）、落盘参数（`-OutFile` / `find -exec`）、段首写命令名（rm / mv / cp / del / mkdir / touch / tee / chmod…）。执行 / 构建 / 测试 / 包管理 / 只读命令**放行** | [preset L3] pwsh 命令含文件写动作（重定向 / 写动词 cmdlet / 写命令名）：文件写请走 edit / write 等在册工具（shell 写盘可能写入 GBK 或带 BOM，破坏文件编码头） |

**判定链与边界（如实标注）**：引号掩码（引号内的 `>` 与 cmdlet 名不参与判定，`Select-String -Pattern "Set-Content"` 不误拦）→ 剥离流合并与空设备丢流（`2>&1` / `2>$null` / `2>/dev/null` / `> /dev/null` / `>NUL` 不算落盘；2026-12-16 补）→ 全串写指示符 → 分段取段首写命令名 → 其余放行；未闭合引号 fail-closed（按写文件处理）。**这是启发式、非沙箱**：别名（`sc` / `ni` / `ri` / `mi`）、脚本文件（`pwsh -File x.ps1`）、转义参数、编码方式可绕过；**引号内命令**类（`Invoke-Expression "Set-Content …"` / `& "Set-Content" …` / `powershell -EncodedCommand <b64>`——不需 node/python 即可写盘，属「姐姐洞」）与「内联解释器写」（`node -e "fs.writeFileSync(...)"` / `python -c "open(...,'w')"`，含动态拼 API 名与 `child_process` 二次落盘）**均不覆盖**（实测：判定面漏判 9/11、硬缺口 8，探针见批 `punky-r1-and-holes-20261129` 的 `plan/probes/probe-hole-b-inline-write.mjs`）——本面只收敛「无意识地用 shell 写盘代替 edit/write」这一主路径，**不承诺**等价于 OS 级隔离或编码安全（真正的编码保证来自 edit/write 工具链本身）。

### L5 等待能力禁用（l5-wait-ban，4 条 · 第三类判定面）

下表把 l5-wait-ban 逐条展开为可审阅清单——字段与 `ToolBanEntry`/`Violation` 契约一一对应；**该面同样走独立 `toolBan` 表**，与 L1/L2 参数规则面、L3 写通道面**可任意叠加**（id 前缀互不重叠）。

| 条目 id | preset 归属 | 行为面（behavior） | 类别（category） | 原语（生效档） | 触发 tool | 判据摘要 | violation message |
|---|---|---|---|---|---|---|---|
| L5-W01 | l5-wait-ban | `tool-disabled` | hard | DENY（P2 硬性违规） | `wait_agent` | **工具整体禁用**（不看参数）；用于**没有 `command` 参数**的工具——走 `file-write` 会因「命令为空」而放行，故需独立行为面 | [preset L5] `wait_agent` 已被护栏整体禁用（用户裁决 2026-09-26）：**等待应由「成员回报」驱动**——成员完成/失败后会主动回报（`swarm_report` / `send_message` 到达即唤醒 Leader），轮询式等待只白占执行轮次与上下文；需要推进时用 `send_message` 派活，用 `batch_status` / `log_export` / 产物根 glob 查状态 |
| L5-W02 | l5-wait-ban | `wait-sleep` | hard | DENY（P2 硬性违规） | pwsh | 段首为等待/休眠命令：`start-sleep` / `sleep` / `wait-event` / `wait-process` / `wait-job` / `wait-service` / `timeout`。执行 / 构建 / 测试 / 包管理 / 只读命令**放行** | [preset L5] pwsh 命令含 sleep / 等待动作（Start-Sleep / sleep / Wait-Event / Wait-Process / Wait-Job / timeout 等）：**不要用 sleep 或轮询阻塞执行**——需要等成员或事件时依赖回报通道（`swarm_report` / `send_message`），不要自造等待循环 |
| L5-W03 | l5-wait-ban | `wait-sleep` | hard | DENY（P2 硬性违规） | bash | 段首为等待/休眠命令：`sleep` / `wait` / `timeout`。其余**放行** | [preset L5] bash 命令含 sleep / 等待动作（sleep / wait / timeout 等）：**不要用 sleep 或轮询阻塞执行**——需要等成员或事件时依赖回报通道（`swarm_report` / `send_message`），不要自造等待循环 |
| L5-W04 | l5-wait-ban | `wait-sleep` | hard | DENY（P2 硬性违规） | ops_bash | 段首为等待/休眠命令：`sleep` / `wait` / `timeout`。其余**放行**（与 L5-W03 同一「禁用 sleep」栏，仅工具名不同） | [preset L5] ops_bash 命令含 sleep / 等待动作（sleep / wait / timeout 等）：**不要用 sleep 或轮询阻塞执行**——需要等成员或事件时依赖回报通道（`swarm_report` / `send_message`），不要自造等待循环 |

**判定链与边界（如实标注）**：与 L3 同构（引号掩码 → 剥流合并 → 分段取段首 token → 其余放行；未闭合引号 fail-closed）。**这是启发式、非沙箱**：别名、脚本文件（`pwsh -File x.ps1`）、**内联解释器**（`node -e "setTimeout(...)"` / `python -c "time.sleep(5)"`）**不在列**——本面只收敛「直调 `wait_agent`」与「shell 里直接 sleep / 等待」**两条主路径**，不承诺阻断所有等待形态。**不受影响的通道**：成员回报（`swarm_report` / `send_message`）与状态查询（`batch_status` / `log_export` / `handoff_view`）。

**行为面枚举（2026-09-26 扩面）**：`file-write`（L3）｜`tool-disabled`（L5-W01）｜`wait-sleep`（L5-W02/W03/W04）。三个值同步登记于 `lib/governance/config.js` 的 `TOOL_BAN_BEHAVIORS`，判定实现见 `lib/guard/tool-ban.js` 的 `judgeBehavior`。

> **路径锚订正（2026-11-29 批 `punky-fix-ag-20261129`）**：本行原写 `lib/governance/config.ts` 与 `lib/governance/tool-ban.ts` —— **两个 `.ts` 文件都不存在**
> （TS 双载体已随批 B1「取消 TS 双载体」整体删除）。现存落点：`TOOL_BAN_BEHAVIORS` @`lib/governance/config.js`（411 行）、
> `judgeBehavior` @`lib/guard/tool-ban.js`（注意目录由 `governance/` 迁到 `guard/`）。
> 实核：`Select-String -Path lib/governance/config.js -Pattern 'TOOL_BAN_BEHAVIORS'`；`Select-String -Path lib/guard/tool-ban.js -Pattern 'function judgeBehavior'`。

## 启用方式

预设为**可选启用**片段，出厂规则表保持空（零拦截）。两种启用写法：

1. **引用键（推荐）**：`governance.hook.preset` 配置注册 id 或注册 id 数组（注册 id 共四项：`l1-sensitive` / `l2-resource` / `l3-tool-ban` / `l5-wait-ban`）——
   `"preset": ["l1-sensitive", "l2-resource"]`（18 条参数规则叠加）、`"preset": ["l1-sensitive", "l2-resource", "l3-tool-ban"]`（再叠加工具黑名单），或再加 `"l5-wait-ban"`（再叠加等待能力禁用）。
   **组合由多选 / 数组引用表达**（原 `compose` 组合项已废除——该 id 不再是合法引用）；四类规则集 id 互不重叠（L1/L2 走 rules 面、L3/L5 走 toolBan 面），任意叠加不会被装载层唯一性校验拒。
   **注意**：preset 文件是随包资产，注册 id 在进程 boot 时装载一次——**新增/修改 preset 文件后需重启宿主一次**方可被引用键识别。
2. **整表粘贴（无 preset 装载能力时的过渡）**：将目标文件的 `rules` 数组整体写入 `governance.hook.rules`（`toolBan` 条目写入 `governance.hook.toolBan`）。
3. **热加载（推荐用于第三类判定面）**：把 `toolBan` 条目直接写入 `<root>/config/runtime.json` 的 `governance.hook.toolBan`——`governance.hook` 任一生效子键变化即 dispose + 重挂，**免重启即时生效**：

```json
{ "governance": { "hook": { "toolBan": [ { "id": "L3-W01", "tool": "pwsh", "behavior": "file-write", "code": "L3-W01", "category": "hard", "message": "[preset L3] pwsh 命令含文件写动作：文件写请走 edit / write 等在册工具" } ] } } }
```

启用 L2 时建议同时设 `flags: { narrow: true }` 使原语语义清晰；不开也成立（回退 DENY + 指引照给）。

## 分级上线建议

1. 先上 **L2**（资源上限：数值判定、无内容判断，交互/自动化均安全）；
2. 再上 **L1-A 组**（manual_review：交互态人工复核、自动化态拒绝，风险可见可控）；
3. 最后上 **L1-D 组**（hard DENY：严格护栏）。
4. **L3 / L5**（第三类判定面，工具 × 行为）**可独立上线**：两者与 L1/L2 的参数规则面**并行不悖**（走独立 `toolBan` 表）⇒ 也可先只上 L3/L5 观察工具面反应；建议先 L3（写通道路由，只拦写动作）再 L5（等待能力禁用，属**负向约束**），每步单独观察拒绝收据再扩面。

每步用专用会话观察拒绝收据（reason/ruleRefs/attemptedParams/narrowedParams）再扩面。

## 上限调整指引

L2 数值上限为声明式规则值：调整即改对应规则的 `match.value`（超限判据，gt 严格大于，等值不命中）与 `narrow[].max`（钳制收敛目标，含等号）。两处须同步，否则出现「判定超限却钳制不到上限」的不一致。改后建议同步更新 `_meta.notes` 中对应说明。

## 多档同现语义

同一次调用命中多条**不同类别**规则时，裁决档位按引擎分类序：**hard > manual_review > narrowable**：

- 含 `hard` → DENY（hard 最优先）；
- 否则含 `manual_review` → REQUIRE_APPROVAL；
- 仅 `narrowable` → `flags.narrow` 开为 NARROW、关则回退 DENY（均带收窄指引）。

`narrowedParams` 仅在 NARROW 或 DENY 含 narrowable 时填充；**REQUIRE_APPROVAL 命中时即使同调用另有 narrowable 违规，也不下发钳制指引**——资源边界由人工闸裁决替代（人工放行 = 知情接受超限）。`flags.narrow` 只影响「纯 narrowable 裁决」档位；有 hard/manual_review 在场时档位优先，narrow 旗标不改变档位。

## 防误拦说明

- 全部规则**显式携带工具白名单**（见各文件 `_meta.tools`），无缺省=全工具的内容规则。白名单仅覆盖内容/资源面工具（共 10 个：subagent、subagent_fork、send_message、workflow、ralph、web_search、pwsh、ssh_exec、ssh_cluster、create_goal）。
- 治理/编排类工具（看板、批次/成员/信箱/日志/心跳等注册工具及只读查询工具）**不在任何规则的白名单内**（结构性排除）——其参数即使含相似文本也不命中。
- 每条规则锚定具体参数 path（如 `/prompt`、`/command`、`/timeoutMs`），不使用根 path。
- 正则无大小写旗标，规则正则自含大小写容忍（如 `[Pp]assword`）。

## 边界

- 覆盖范围 = 参数级**内容值**（L1 敏感数据）与**资源数值上限**（L2）+ 第三类**工具 × 行为**判定（L3 写通道路由：shell 命令是否在改/写文件；L5 等待能力禁用：`wait_agent` 直调 + shell（`pwsh` / `bash` / `ops_bash`）里的 sleep/等待）。本地文件写读工具（`write` / `edit` / `read`）与路径面归宿主沙箱管理，本预设不设规则——**L3 恰恰是把写操作引导回这些在册工具**；**L5 恰恰是把「等」引导回成员回报通道**。
- **L3 / L5 与执行引擎无关**：其判定实现在护栏内（`lib/guard/tool-ban.js` 的 `judgeBehavior`），**不 import / 不修改** `lib/tools/readonly.js`（后者是任务难度门禁「只读侦察面」在执行侧使用的共享判定，服务于「评估前能否跑侦察命令」这一另一个问题）；两处判定各自独立、互不影响。（路径锚订正见上文「行为面枚举」段下方注。）
- 只拒绝不改写：宿主参数输入只读，命中即拒绝 + 收据 reason 给模型纠正文本，不做内容消毒替换。
- escalation（违规计数升级）出厂关闭；开启后 DENY/NARROW 在默认计入子集内，阈值/窗口由部署方自定。
