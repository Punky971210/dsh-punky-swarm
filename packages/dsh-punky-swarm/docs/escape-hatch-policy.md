# 逃生舱（escape hatch）政策 —— 本仓不建

- 适用仓：`packages/dsh-punky-swarm`
- 裁定来源：蓝批 `punky-g3-b3-design-2026-10-31` 的 `plan/p2-pack-b3-design.md` §2.6 / §2.7（已 approve）
- 快照：原始取数 HEAD `dc75bc5`；**本版锚点已全部改为「现存路径 + 符号名」**（订正于 `@e5beb63`，2026-11-29 批 `punky-fix-ag-20261129`，AG-01/AG-09）。行号只在**实测仍命中**处保留并与符号名双写；`lib/api.js` / `lib/mcp/**` / `lib/acps/**` **均已不存在**，见 §3.1 迁移映射。
- 性质：**策略文档**，不含实现。本文件只声明边界，不引入任何代码面。

---

## 1. 裁定

**本仓不建逃生舱** —— 不提供「任意 URL ＋ 任意 body 直通到内部执行面」的通道（无论叫 escape hatch、bypass、admin passthrough 还是 debug invoke）。

理由的核心是**入口数量**：本仓的数据/治理入口已经明确为两处（§3），再加一个"任意直通"就是**第三个入口**，而它恰恰不承担判据。

## 2. 三条理由

| # | 理由 | 本仓事实（锚点） |
|---|---|---|
| **R-1** | **新建即新增绕过面**：本仓已有 MCP 薄包装与 HTTP 端点面，再开"任意直通"= 第二个（第三个）入口，而门禁判据只挂在前两个入口上 | 端点面注册口 = `lib/panel/api.js` 的 `createApi()` 内 `register()`（经 `createHttpPort(ctx).mountRoute(...)` 端口层，**不是**裸 `ctx.webServer.register`；后者在 `lib/**` 内只剩 2 处注释提及）；MCP 面 = `lib/panel/mcp/data-plane-server.js` 的 `MCP_PATH`（`'/mcp'`）＋ `installMcpDataPlane()` 内的 `httpPort.mountRoute({ method:'POST', path: MCP_PATH, handler })`；判据真源 `lib/state/gates/**` |
| **R-2** | **蓝图 C4 的意图（限 `/api` 下 ＋ 限 JSON body）已由现有路径等效达成** | 见 §3 三行（逐行给路径） |
| **R-3** | **零依赖纪律**：逃生舱若要"任意 body 解析/转发"就需要通用校验或代理库；本仓 `package.json` 的 `dependencies` 键**不存在**（生产零依赖），此纪律不得为通道而破 | `package.json`（无 `dependencies` 键）；现有 JSON 解析为手写 `readJsonBody()`：`lib/panel/api.js` 的 `readJsonBody()` |

## 3. 等效达成（蓝图要求 → 本仓实际路径）

| 蓝图要求 | 本仓实际路径 | 锚点 |
|---|---|---|
| **限 `/api` 下** | 插件 HTTP 面全部经 `createHttpPort(ctx).mountRoute(...)` 端口层注册（`lib/panel/api.js` 的 `register()`；端口实现 `lib/provider-dsh/tools-http.js` 的 `createHttpPort()`），且路径固定前缀 `/api/dsh-punky-swarm/*`（另有 `/.well-known/aip` 只读发现面与 `/mcp` 协议面） | 注册口 `lib/panel/api.js` 的 `register()`；MCP 面 `lib/panel/mcp/data-plane-server.js` 的 `MCP_PATH`（`'/mcp'`）＋ `installMcpDataPlane()` 的 `mountRoute({method:'POST', path: MCP_PATH})` |
| **限 JSON body** | 请求体只经手写 `readJsonBody()` 解析（`POST` 面），解析失败归 400；MCP 侧同样先读 body 再 `JSON.parse`，失败 ⇒ `-32700`/`-32600` | `lib/panel/api.js` 的 `readJsonBody()`（定义 + 2 个调用点）｜`lib/panel/mcp/data-plane-server.js` 的 `frameResultOf()`（帧解析）＋ `rpcError()`（错误码载体） |
| **受控调用** | ① **写工具**必经写族溯源守卫（缺 L1 `sourceRunId` ⇒ 拒，返回字符串 `source-run-id-missing:`）；② **执行型工具**必经难度门禁；③ **MCP** 只有唯一派发点（`tools.execute(...)`，必过宿主 `tools/pre-execute` → guard 链），且非 loopback 请求直接拒 | ① `lib/tools/write-provenance-guard.js` 的 `installWriteProvenanceGuard()`／`writeProvenanceDecision()`／前缀常量 `SOURCE_RUN_ID_MISSING`；guard 通道 = `lib/provider-dsh/tools-http.js` 的 `installGuard()`（内部即宿主 `ctx.tools.guard`）｜② `lib/tools/tier-gate.js` 的 `installDifficultyGuard()`｜③ 唯一派发点 = `lib/provider-dsh/tools-http.js` 的 `invokeTool()` 内 `await tools.execute(batch)`；loopback 判定 `lib/panel/mcp/data-plane-server.js` 的 `isLoopback()`（白名单常量 `LOOPBACK_ADDRESSES`），非 loopback 拒在该 handler 首行 `if (!isLoopback(req))` |

### 3.1 迁移映射（`dc75bc5` → `e5beb63`，2026-11-29 批 `punky-fix-ag-20261129` 实核）

三个原锚文件**在 `@e5beb63` 上已不存在**；HTTP 面整体下沉到 `lib/panel/**`，宿主能力改经端口层（`lib/provider-dsh/tools-http.js`）。实核命令：

```powershell
cd packages/dsh-punky-swarm
foreach ($p in 'lib/api.js','lib/mcp','lib/acps','lib/panel/api.js','lib/panel/mcp') { "$p = $(Test-Path $p)" }
# => lib/api.js = False ; lib/mcp = False ; lib/acps = False ; lib/panel/api.js = True ; lib/panel/mcp = True
```

| 原锚（`dc75bc5`） | 现状 | 现存落点（符号锚） |
|---|---|---|
| `lib/api.js:47`（`ctx.webServer.register` 唯一注册口） | 文件已删，HTTP 面迁至 `lib/panel/api.js` | `lib/panel/api.js` 的 `createApi()` 内 `register()` → `createHttpPort(ctx).mountRoute(...)`（端口实现 `lib/provider-dsh/tools-http.js` 的 `createHttpPort()`）。`ctx.webServer.register` 在 `lib/**` 内**仅 2 处注释提及**：`lib/panel/mcp/data-plane-server.js` 的 JSDoc 与 `lib/panel/mcp/loopback-listener.js` 的段注释 |
| `lib/api.js:247` / `:378`（`function readJsonBody`） | 同迁 `lib/panel/api.js` | `lib/panel/api.js` 的 `readJsonBody()`（定义点 ＋ 2 个调用点）。⚠ **本批同批次 `e2-wiring` 在该文件新增了装配态出口，定义点行号当场从 358 漂到 394 ⇒ 行号锚不可用，一列只给符号名** |
| `lib/mcp/data-plane-server.js:42`（`MCP_PATH = '/mcp'`） | 迁至 `lib/panel/mcp/data-plane-server.js` | 同文件 `MCP_PATH` 常量；注册处 = `installMcpDataPlane()` 的 `httpPort.mountRoute({ method:'POST', path: MCP_PATH, handler })`；另有 `lib/panel/index.js` 的 `path: MCP_PATH` 路由表项 |
| `lib/mcp/data-plane-server.js:261`（`method:'POST', kind:'exact', path:'/mcp'`） | 同上 | 同上（`kind:'exact'` 的精确路径判定现由端口层 `mountRoute` 承担，入口 B 自判路径见下） |
| `lib/mcp/data-plane-server.js:183`（唯一 `ctx.tools.execute`） | **该形态已不存在**（`ctx\.tools\.execute\(` 在 `lib/**` 0 命中） | 唯一派发点 = `lib/provider-dsh/tools-http.js` 的 `invokeTool()` 内 `await tools.execute(batch)`（`tools.execute(` 全 `lib/**` **1 命中**） |
| `lib/mcp/data-plane-server.js:93`（loopback 判定） | 同上文件，位置变 | 同文件 `isLoopback()` ＋ 白名单常量 `LOOPBACK_ADDRESSES`（`['127.0.0.1','::1','::ffff:127.0.0.1']`） |
| `lib/mcp/data-plane-server.js:228`（非 loopback 拒） | 同上文件，位置变 | 同文件 handler 首行 `if (!isLoopback(req))` → `sendJson(res, 200, rpcError(null, -32600, 'invalid request: loopback only'))` |
| `lib/mcp/data-plane-server.js:236-243`（帧解析与错误码） | 同上文件，位置变 | 同文件 `frameResultOf()`（帧解析）+ `rpcError()`（错误帧构造）；错误码 `-32700`/`-32600` 在该段返回 |
| `lib/mcp/loopback-listener.js:95` / `:155` / `:99-101` | 迁至 `lib/panel/mcp/loopback-listener.js`，**三条平移后逐条命中** | `http.createServer(...)` / `server.listen(port, MCP_LOOPBACK_HOST, ...)` / `if (url !== routePath) return sendJson(res, 404, ...)`（非 `routePath` 即 404） |
| `lib/acps/server.js`（ACPs 对外 mTLS 监听点） | **已移除**（该面 `411b99a` 整面删除；本文件 §6 ⑤ 已自述监听面 3 → 2，属**有意删除**，不是欠账） | —（无需落点；历史留档见 §6 ⑤ 下方说明） |
| `lib/tools/write-provenance-guard.js:95` / `:99` / `:60` | 文件仍在，行号已漂（现 87 行） | 同文件 `installWriteProvenanceGuard()` / `writeProvenanceDecision()` / 前缀常量 `SOURCE_RUN_ID_MISSING`；`ctx.tools.guard` 通道 = `lib/provider-dsh/tools-http.js` 的 `installGuard()` |
| `lib/tools/tier-gate.js:133` / `:141` | 文件仍在，行号已漂 | 同文件 `installDifficultyGuard()`；`ctx.tools.guard` 通道同上 |

## 4. 将来准入三条件（**可判定门槛**，缺一不得开工）

若日后确有需要新增受控通道，**必须先满足**下列三条（每条给出机核方式，均可脚本判定 —— **不接受"看起来可行"式的口头结论**）：

| # | 门槛 | 机核方式（期望读数） |
|---|---|---|
| **A-1** | **判据先行**：该通道对应的判据条目必须**先**存在于判据真源，且本政策同步更新 | `grep -rn "<通道名>" lib/state/gates/ \| wc -l` ≥ 1（**先落判据，后写通道**） |
| **A-2** | **入口归一**：通道必须注册在既有 `mountRoute` 端口面并落 `/api` 前缀，且只接受 JSON body；**不得**新起监听 | `grep -rnE "\.listen\(\|createServer\(" lib/ \| wc -l` **不增长**（当前 = 2，全部在 `lib/panel/mcp/loopback-listener.js`，见 §6）；且不出现 `path:` 不以 `/api` 开头的**写**入口 |
| **A-3** | **不得自建第二套判据**：通道内不得实现判据/策略（只能调用判据真源） | `grep -cE "gateDecision\|judge\|matchToolBan" <新文件>` = **0**（且其调用必须落在 `lib/state/gates/**` 或既有 `ctx.tools.guard` 链路） |

> 三条门槛的**目的**是让"新增"这件事必须**付出可见成本**（先写判据、复用入口、不自造策略），而不是禁止一切演进。

## 5. 禁两头留

**不得同时**（a）在本文件声明"本仓不建"**且**（b）在仓内留下半成品逃生舱（例如：注册了通道但默认关闭的开关、未接线的 handler、注释掉的直通分支、"仅测试用"的 passthrough）。

判据：`git grep -nE "escape.?hatch\|passthrough\|bypass" -- lib/` 为 **0**，且不存在"声明关闭但有实现"的通道文件。**要建就整条建（含 §4 三条件），不建就一行不留。**

## 6. 「本仓当前不存在此机制」的机核方式

```bash
# ① 名称面：代码里没有这个机制（期望 0）
grep -rniE "escape.?hatch" lib/ test/ scripts/ | wc -l

# ② 文档面：除本文件自身外没有别处谈论它（期望 0；本文件是自指，必须排除）
grep -rniE "escape.?hatch" docs/ --exclude=escape-hatch-policy.md | wc -l

# ③ 派发唯一性（口径已于 @e5beb63 变更）：
#   旧口径 grep "ctx\.tools\.execute(" 期望 1 —— **该形态已不存在**（lib/** 0 命中）。
#   新口径 grep "tools\.execute(" 期望 1，唯一处 = lib/provider-dsh/tools-http.js 的 invokeTool()
grep -rn "tools\.execute(" lib/ | wc -l
# ④ 另一条 execute 通道：agent 端口（非 MCP 工具派发），期望 1，且只有 lib/provider-dsh/agent.js 的 spawn
grep -rn "toolFace\.execute(" lib/ | wc -l
# ⑤ 监听面清点（当前 2，全部在 lib/panel/mcp/loopback-listener.js；一旦增长须解释新入口）
grep -rnE "\.listen\(|createServer\(" lib/ | wc -l
```

**读数（`@e5beb63` 实测，2026-11-29 批 `punky-fix-ag-20261129`）**：① **0** ｜ ② **0** ｜ ③ **1**（`lib/provider-dsh/tools-http.js` 的 `invokeTool()` 内 `await tools.execute(batch)`）｜ ④ **1**（`lib/provider-dsh/agent.js` 的 `spawn` 内 `await toolFace.execute({...})`，属 **agent 端口**，不是 MCP 工具派发）｜ ⑤ **2**（ACPs 面移除后由 3 降为 2，见下方说明）。

> **旧读数留档（HEAD `dc75bc5`）**：③ 原记 **1**（`lib/mcp/data-plane-server.js:183` 的 `ctx.tools.execute(...)`）、④ 原记 **0**（同口径下「无绕过注册表的直调」）。
> `@e5beb63` 上 `lib/mcp/**` 已整体下沉到 `lib/panel/mcp/**`，派发经 `createToolsPort(ctx)` 端口层，形态由 `ctx.tools.execute(...)` 变成 `tools.execute(batch)`
> ⇒ ③④ 的**读数与口径同时变了**，不是「多了一个入口」。`ctx.tools.execute(` 形态 0 命中不代表「派发点消失」，判据主体是 ③ 的 `tools.execute(` 唯一性。

> ⚠ **方法学声明（必读）**：上面的 ① 是「**这个词不存在**」的证据，**不是**「**已收敛/无等价旁路**」的证据 —— 0 命中只能否定"有个叫 escape hatch 的东西"，不能否定"有个不叫这个名字的旁路"。
> 因此"无等价旁路"必须靠 ③④⑤ 三条**结构证据**支撑：派发点唯一、另一条 execute 通道可点名、监听面可清点。
> 并且 ⑤ 的 **2 个监听点不是 0**：`lib/panel/mcp/loopback-listener.js` 的 `http.createServer(...)`（:95，实测命中）＋ `server.listen(port, MCP_LOOPBACK_HOST, ...)`（:155，实测命中，恒绑 `MCP_LOOPBACK_HOST = 127.0.0.1`）—— 这是**MCP 专用 loopback 端点**，只接受单一路径（`if (url !== routePath)` 即 404，见 :99-101，实测命中）＋ JSON body，且端口冲突不迁移不自愈 ⇒ **不是"任意 URL ＋ 任意 body 直通"**。它的存在被如实登记在此，而不是被"本仓无逃生舱"一句话掩盖。
> 【已移除（2026-11-14）】⑤ 原为 **3** 个监听点，另 1 项属 ACPs 对外 mTLS 端点（`lib/acps/server.js`：`https.createServer` + `server.listen`，由 `lib/index.js` 调用，URL 集固定为 `GET /.well-known/acs.json` / `GET /health` / `POST /acps/rpc`）。ACPs 面整体删除后该端点不复存在，读数随之由 3 降为 2；上述历史留档以备回溯。**该面属有意删除、不是欠账**（`Test-Path lib/acps` = False）。

## 7. 与蓝图的关系

蓝图 C4 描述的是**受控出口**（限路径、限 body）而非"免判据出口"。本仓以「固定路径集 ＋ JSON body 解析 ＋ guard 链单点派发」实现同一意图；**不新增第三条入口**即为本政策的全部要求。

---

*本文件为策略声明，随 §4 门槛或 §6 读数变化而更新；任何实现变更须另开批次并在此文件登记。*
