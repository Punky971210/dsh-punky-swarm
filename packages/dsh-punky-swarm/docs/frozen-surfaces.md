# 已弃用面 · 冻结登记（2026-11-16）

> **本文件是冻结面的唯一真源。** 19 个被冻结文件的头部只有 4 行短头，完整说明在这里。
> 这么做是刻意的：**19 份完整副本 = 19 个维护点**，每次裁定变化要改 19 处——那正是本仓
> 「判据太多而无人维护」的病根。单点真源 + 短头指针，改一处生效。
>
> 被冻结的文件头统一含 `【已弃用面 · 冻结中】` 字样，可用 `grep -rl` 定位。

---

## 一、为什么冻结，而不是删除

用户 2026-11-15 裁定：**「watch、heartbeat、mailbox 暂时搁置，这些都是旧设计，新引擎预计会使用新的监控架构，目前还没有设计，但旧内容已经决定弃用。」**

裁定是「弃用」，但**弃用 ≠ 可以现在删**。原因有三层，逐层是下一层的硬前置：

```
割掉这块能力  ←─  mailbox 替代方案落地      ←─  新监控架构设计就绪
（删代码）        （21 个 lib 模块要迁移）      （尚未开始，用户主导）
```

跳过中间任何一层去删，都会撞在 21 个引用模块上。

**冻结的目的不是「留着以后再说」，是停止继续投资。** 在此之前它们的实际状态是「无人认领但持续吸走注意力」——改 `lib/` 里任何与心跳相关的逻辑，都得先读懂这 1,941 行；每次跑测试，12 个测试文件在维护一个已裁定弃用的能力；而没有任何标记说明「这里不要再投入了」。冻结把这个状态**显式化**。

---

## 二、三个冻结面

> **规模读数口径与锚点（2026-11-29 批 `punky-fix-ag-20261129` 重算 · AG-01）**：本节所有「N 行」均为 `@e5beb63` 的**唯一口径**读数
> （`行数 = '\n' 计数 +（末尾无换行时 +1）`；等价手工复核 `(Get-Content -Encoding UTF8 <f>).Count`）。
> 复算（逐文件求和）：`Get-ChildItem <dir> -Recurse -File -Filter *.js | ForEach-Object { (Get-Content -Encoding UTF8 $_.FullName).Count } | Measure-Object -Sum`。
> 上一版的 `1874 / 230 / 186` 等值是更早时点的读数，已订正为现值（差额来自代码在役演进，不是口径差）。

### 2.1 watch / heartbeat（14 文件 / **1,941 行** @`e5beb63`）

| 项 | 内容 |
|---|---|
| 目录 | `lib/watch/**`（`lib/watch/heartbeat/` 13 个 + `lib/watch/lane-heartbeat.js`） |
| 裁定 | 2026-11-15，见上 |
| 装配现状 | 仍在 `lib/index.js` 装配链路上（唯一生产引用方） |
| 测试覆盖 | 12 个测试文件 + `test/helpers/watch-fixture.mjs` |
| 禁令 | ❌ 不加新功能 ❌ 不扩测试 ❌ 不修非阻断级缺陷（**仅允许阻断级修复**） |
| 删除前置 | ① 新监控架构设计就绪 ② mailbox 替代方案落地 ③ 引用模块全部迁移完成 |

#### ⚠ 渗透点清单 —— 删本目录 ≠ 删 heartbeat 能力

`heartbeat` 作为概念渗透到 `lib/` 内共 **14 个文件**，其中 **9 个不在 `lib/watch/` 下**：

| 文件 | 为什么相关 |
|---|---|
| `lib/index.js` | 装配入口（watch 引擎在此挂载） |
| `lib/state/batch-feed.js` | 心跳事件进批次流 |
| `lib/schema.js` | 心跳状态字段进 schema |
| `lib/assembly/schema.js` | 装配期 schema 同步 |
| `lib/panel/api.js` | 面板读心跳数据 |
| `lib/panel/main.js` | 面板展示 |
| `lib/panel/stream.js` | SSE 推送心跳帧 |
| `lib/client.js` | panel bundle（段产出副本） |
| `lib/mailbox-paths.js` | 心跳落盘路径 |

这 9 个文件**不在冻结范围**（它们是活代码，只是含心跳相关字段/调用）。删 `lib/watch/` 时必须逐个处理它们，否则装配断链。

### 2.2 mailbox（3 文件 / **268 行** @`e5beb63`）

| 项 | 内容 |
|---|---|
| 文件 | `lib/comms/mailbox.js`(202) · `lib/comms/mailbox-paths.js`(23) · `lib/mailbox-paths.js`(43) |
| 裁定 | 同 2026-11-15 |
| 装配现状 | **被 22 个 `lib/` 模块引用**（@`e5beb63` 实测；上一版记 21）——这是 watch 删除的**硬前置**，顺序不可颠倒 |
| 测试覆盖 | ~24 个测试文件 |
| 禁令 | 同上 |
| 删除前置 | ① 新监控架构就绪 ② **mailbox 替代方案落地** ③ 22 个引用模块迁移完成 |

引用方全清单（**22 个**，不含自身 3 个；口径 = `lib/**/*.js` 全文含 `mailbox` 子串的文件，命令见本节末）：`lib/client.js` · `lib/index.js` · `lib/assembly/schema.js` · `lib/bridge/trajectory.js` · `lib/engine/dispatch.js` · `lib/engine/dispatch-taskpack.js` · `lib/comms/topic.js` · `lib/guard/write-path-guard.js` · `lib/hot/config-watch.js` · `lib/panel/api.js` · `lib/panel/batch-detail.js` · `lib/panel/locales.js` · `lib/panel/main.js` · `lib/panel/stream.js` · `lib/state/event-types.js` · `lib/tools/register.js` · `lib/tools/swarm-comms.js` · `lib/watch/lane-heartbeat.js` · `lib/watch/heartbeat/activity.js` · `lib/watch/heartbeat/context.js` · `lib/watch/heartbeat/longrun.js` · `lib/watch/heartbeat/stalled.js`

> 复算：`Get-ChildItem lib -Recurse -File -Filter *.js | Where-Object { (Get-Content -Encoding UTF8 $_.FullName -Raw) -match 'mailbox' }` ⇒ **25 个文件**；减去自身 3 件 ⇒ **22 个引用方**。
> （本批新增了 `lib/comms/topic.js` 与 `lib/guard/write-path-guard.js` 两条——上一版清单漏列。）

### 2.3 aip（2 文件 / **199 行** @`e5beb63`）

| 项 | 内容 |
|---|---|
| 文件 | `lib/aip/agent-descriptor.js`(112) · `lib/aip/tool-descriptor.js`(87) |
| 裁定 | 2026-11-16 Q-2=A（加冻结头）；删留本身沿用 2026-11-14「先搁置，等 ACPs 重新规划时再议」 |
| 历史 | ACPs 面已于 `411b99a`（2026-11-14）**整面删除**（净删 4503 行），本面是它剩下的尾巴 |
| 装配现状 | `lib/index.js` + `lib/tools/register.js` 引用 |
| 测试覆盖 | 4 个测试文件（`agent-descriptor` / `api` / `discovery` / `tool-descriptor`） |
| 禁令 | 同上 |
| 删除前置 | ACPs 接入重新规划完成（用户明确「之后重新计划接入 ACPs 时再议」） |

#### ⚠ 边界：`lib/comms/aip-format.js` **不在**冻结范围

它是 **AIP 消息格式**（AIP message format），与本面（agent/tool 描述符）是两件事。删除 `lib/aip/` 时不要连带它。

---

## 三、冻结面与在役面的分界（`lib/comms/` 易误判）

`lib/comms/` 6 个文件里只有 2 个属冻结面：

| 文件 | 行（@`e5beb63`） | 状态 |
|---|---|---|
| `mailbox.js` | 202 | ❄ **冻结** |
| `mailbox-paths.js` | 23 | ❄ **冻结** |
| `aip-format.js` | 111 | ✅ 在役（AIP 消息格式） |
| `inject-budget.js` | 127 | ✅ 在役（注入预算） |
| `topic-runtime.js` | 61 | ✅ 在役 |
| `topic.js` | 98 | ✅ 在役 |

`lib/mailbox-paths.js`（**43 行** @`e5beb63`，lib 根）属冻结面——它是 mailbox 落盘根的单一派生点。

---

## 四、解冻与删除的程序

1. **解冻**（要恢复投入）：先改本节，说明为什么弃用裁定变化、谁批准的；再撤掉 19 个文件的短头。
2. **删除**（彻底移除）：三条前置全部满足后，按 `scripts/_archive/` 的既有两段式——**先移归档再删**，并在 `scripts/_archive/<批次>/README.md` 登记理由与证据。
3. **违反禁令的改动**：若因阻断级缺陷必须修冻结面，在提交信息里注明 `FROZEN-FIX:` 前缀与阻断理由。

---

## 五、这份登记自身的生命周期

**它不该长期存在。** 它的价值在于把「弃用的未决状态」显式化；一旦新监控架构设计落地、mailbox 替代方案明确，本文件应当被实际的删除动作取代，而不是继续挂着。

若 6 个月后本文件仍在且无人改动，说明「新监控架构」这件事本身被搁置了——那时应当重新评估「弃用」这个裁定是否还成立（要么恢复维护，要么想办法先解掉 mailbox 依赖）。
