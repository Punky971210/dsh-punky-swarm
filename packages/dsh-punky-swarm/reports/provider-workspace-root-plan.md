# 产物根迁入宿主工作区 · provider 能力方案

> 状态：**已搁置（不实施）**｜提出：2026-12-01｜裁决：2026-12-01 用户四条件——① 宿主不开放的能力暂时不做；② 反解（session 目录名 → 工作区路径）本身不可靠；③ 存量 artifacts **不迁移**；④ 等宿主开放工作区 API 再议。
> 保留本文件只为记录「已排查过宿主能力面」这一结论，**不得作为待办**。`~/.dsh` 体积治理改走「用户手动清 `archive`」+「`verify` 小文件写放大单独评估」。

## 一、问题

插件产物根现为 `~/.dsh/punky-preset/sessions/<sessionId>/artifacts/`，与宿主的会话目录 `~/.dsh/sessions/--<workspace>--/<sessionId>/` **平行存在**，导致两个后果：

1. **`~/.dsh` 体积失控**：`punky-preset` 实测 **9,855.6 MB / 540,324 文件**，是整个 `~/.dsh` 的最大项（第二 `profiles` 1,741 MB、第三 `recovery` 1,391 MB）。
2. **脱离宿主管理**：宿主的清理 / 配额 / 归档机制覆盖的是 `~/.dsh/sessions/`，管不到 `~/.dsh/punky-preset/`。

实测构成（`punky-preset/sessions` 9,585.1 MB）：

| 子目录 | 体积 | 文件数 | 状态 |
|---|---:|---:|---|
| ~~`archive`~~ **已不存在** | ~~6,665.7 MB~~ | ~~335,525~~ | **该读数已失效（2026-12-05 核实）**：`archive` 目录在盘上已被清理（`ls ~/.dsh/punky-preset/` ⇒ 仅 `config governance sessions verify`），原文「死数据」的判断成立、存量已消失 |
| `artifacts` | 2,859.8 MB | 47,345 | 活的产物根（本方案对象） |
| `batches` / `worktrees` / `mailbox` / `.locks` | 57.8 MB | 5,224 | 引擎状态，量小 |

另有 `punky-preset/verify` **254.5 MB / 145,332 文件**（`mountVerify` 证据捕获，单独评估）。

## 二、现状：产物根怎么来的

单点推导链（全部收敛在 `lib/state/batch-paths.js`）：

```
config.root（缺省 '~/.dsh/punky-preset'，见 **lib/index.js:1406**（2026-12-05 订正；原注 :1442 实为启动恢复安装点））
  └─ sessionsDir   = <root>/sessions
       └─ sessionDirOf(sid)    = <sessionsDir>/<sid>
            └─ artifactsDirOf(sid, bid) = <sessionDir>/artifacts/<bid>
```

`config.root` 是**静态配置**（不在热更白名单 `ALLOWED_TOP_KEYS` 内 ⇒ 改它需重启）。

## 三、宿主侧现状：为什么现在并不过去

| 探查面 | 实测 | 结论 |
|---|---|---|
| `DSH_*` 环境变量 | `DSH_HOME` / `DSH_SESSION_ID` / `DSH_PROFILE_DIR` / `DSH_INSTALL_DIR` / `DSH_NODE_EXECUTABLE` / `DSH_PROFILE` / `DSH_SHELL` / `DSH_WEB_URL` | **无工作区路径** |
| `ctx.get` 已知服务 | `agents` / `agentTeams` / `punkySwarmTools` / `subagents` / `tools` / `webServer`（`serviceOf`） | **无 workspace / session 路径服务** |
| `provider-dsh` 从 ctx 取 | `ctx.effect` / `ctx.get` / `ctx.logger` / `ctx.provide` / `ctx.subagents` / `ctx.tools` | 同上 |
| 宿主 SDK 白名单 | `{ defineTool, validateArgs, Logger }`（`host-sdk.js`，禁第四导出） | **无路径 API** |
| 宿主 session 目录内容 | 仅 `session.v4.jsonl.zstd`（例：529,639 B） | 宿主 session 目录**不是**工作区文件的存放处 |
| 宿主 session 目录**命名** | `~/.dsh/sessions/--D-AI_Workspace-DSH-DSH--/<uuid>/` | **宿主按工作区编码分组** ⇒ 信息存在但未开放 |

⇒ **结论**：宿主目前不向插件暴露「当前会话属于哪个工作区」，但该信息在磁盘上可反解（目录编码）。

## 四、方案：provider 新增 `workspaceDirOf(ctx)` 能力

### 4.1 能力归属

在 `lib/provider-dsh/` 新增一个文件（如 `workspace.js`），导出：

```js
export function workspaceDirOf(ctx, { home = null } = {})
// → { ok: true, dir: '<abs path>', source: 'host-service'|'session-index'|'config' }
// → { ok: false, reason: 'workspace-unresolved:<detail>' }   // fail-closed，不猜
```

**为什么放在 provider**：`provider-dsh` 是「`lib/**` 内唯一承载宿主 specifier 的文件」面（`host-sdk.js` 头注原文），从宿主取值属它的职责；引擎侧只经端口 / 函数调用消费，不直接碰宿主。

### 4.2 三级取值策略（逐级 fail-closed）

| 级 | 来源 | 条件 | 结果标记 |
|---|---|---|---|
| ① | 宿主服务 / ctx | 若将来宿主暴露 workspace 服务（`ctx.get('workspace')` 或 SDK 新增），直接取 | `source: 'host-service'` |
| ② | **session 索引反解** | 扫 `~/.dsh/sessions/*/`，找含当前 `DSH_SESSION_ID` 的目录 ⇒ 解 `--<encoded>--` 还原路径；还原后须 `existsSync` 校验 | `source: 'session-index'` |
| ③ | 显式配置 | `config.root` 或新增 `config.workspaceDir` | `source: 'config'` |

**任一级取不到 ⇒ 返回 `ok:false`**，由调用方决定：`fallback 到 ~/.dsh/punky-preset`（保持现状）或 **fail-closed 拒建批**（更严格）。

编码反解规则（从实测样本归纳，需在实施时用更多样本验证）：

```
D:\AI_Workspace\DSH\DSH  →  --D-AI_Workspace-DSH-DSH--
盘符后的 ':' → '-'；路径分隔符 '\' → '-'；整体前后各加 '--'
```

⚠ **这条规则是从 3 个样本归纳的，不足以成为判据**。实施前须：枚举 `~/.dsh/sessions/` 下全部目录名，与已知工作区列表双向核对，并给出**多义性检测**（若两个不同路径编码成同一串 ⇒ 报 `workspace-unresolved:ambiguous-encoding`，不得任选其一）。

### 4.3 产物根改造

`lib/state/batch-paths.js` 的基址来源改为：

```
root = provider.workspaceDirOf(ctx).dir + '/.punky'      // 新形态：产物跟工作区走
      ?? config.root                                      // 兼容：显式配置
      ?? '~/.dsh/punky-preset'                            // 兜底：保持现状
```

按工作区落盘后，路径形如 `D:\AI_Workspace\DSH\DSH\.punky\sessions\<sid>\artifacts\<batch>/`，**宿主管不管理它另说，但用户能在工作区里看见、能随仓库一起清理**。

### 4.4 改造点清单（预估）

| 文件 | 改动 | 风险 |
|---|---|---|
| `lib/provider-dsh/workspace.js`（新） | 三级取值 + 编码反解 + 多义性检测 | 中（反解规则须先验证） |
| `lib/state/batch-paths.js` | 基址来源改为可注入 | **高**（全部产物路径的根） |
| `lib/index.js`（`apply` 内 root 解析处 :1442） | 接 provider 能力 | 中 |
| `lib/schema.js` / `cordis.patch.yml` | 新增 `workspaceDir` 配置键（若走 `source:'config'`） | 低 |
| 受影响测试 | 所有假定 `~/.dsh/punky-preset` 为根的夹具 | **高**（数量待摸） |

**未摸清项**：有多少测试硬编码了产物根路径 —— 实施前须先普查（这是最大的未知量）。

## 五、迁移与风险

| 项 | 内容 |
|---|---|
| **存量数据** | 2,859.8 MB 产物在旧根。迁移策略三选一：①不迁（新批走新根，旧批保持可读）②一次性搬移（停机窗口）③旧根只读挂载 |
| **不可逆面** | 改产物根后，**历史批的产物路径全部变化** ⇒ `log_export` / 面板 / 审计若按绝对路径记录，会断链 |
| **回滚** | 保留 `config.root` 配置项 ⇒ 可一键回旧根（新增配置键，不删旧键） |
| **验收前置** | 编码反解必须先有 ≥20 个样本的双向验证，且能检出多义 |

## 六、建议的实施顺序

1. **先做零风险的**：编码反解 + 多义性检测的**只读探针**（不改任何落盘），验证规则可靠性；
2. **普查**：`grep` 全仓硬编码 `~/.dsh/punky-preset` 的测试与夹具，出数量与清单；
3. **再改 provider 能力**（新文件，不动既有面）；
4. **最后改 `batch-paths.js` 基址**（一步高风险改动，须单独提交 + 全量回归）；
5. 存量数据迁移**单独一批**，不在同批做。

## 七、验收标准（草案）

- [ ] 反解探针：对 `~/.dsh/sessions/` 全部目录，能解出可用路径且与 `existsSync` 一致；多义样本能被检出并报 `ambiguous-encoding`
- [ ] `workspaceDirOf` 三级取值各有一个可达构造 + 一个失败构造（fail-closed 不猜）
- [ ] `batch-paths.js` 改基址后，**全部测试通过**（普查出的硬编码须同批改）
- [ ] 旧根仍可通过 `config.root` 指定 ⇒ 回滚路径可执行
- [ ] 新批次产物落在 `<workspace>/.punky/...` 且 `~/.dsh/punky-preset/sessions` **不再增长**
