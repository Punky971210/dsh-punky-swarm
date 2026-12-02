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
（删代码）        （23 个 lib 模块要迁移）      （尚未开始，用户主导）
```

跳过中间任何一层去删，都会撞在 23 个引用模块上。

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
| 测试覆盖 | **13 个测试文件** + `test/helpers/watch-fixture.mjs`（2026-11-29 订正，原记「12 个」为腐化读数。现算：`(Select-String -Path test/*.test.js -Pattern 'lib/watch' \| Select-Object -ExpandProperty Filename \| Sort-Object -Unique).Count` ⇒ `13`；helper 另核 `Test-Path test/helpers/watch-fixture.mjs` ⇒ `True`。⚠ 该数随测试面增长，**复算取命令现值，勿引用任何写死的数**） |
| 禁令 | ❌ 不加新功能 ／ 🔶 **不扩测试**（2026-11-29 **部分解除**，见下「例外登记」，范围仅限两处声明面补体）／ ❌ 不修非阻断级缺陷（**仅允许阻断级修复**） |
| 删除前置 | ① 新监控架构设计就绪 ② mailbox 替代方案落地 ③ 引用模块全部迁移完成 |

#### ⚠ 例外登记 · 2026-11-29 部分解冻（**只撤「不扩测试」这一条**）

> 本节是冻结面**唯一真源**上的解冻登记 —— `## 四、解冻与删除的程序` 第 1 条要求「先改本节，说明为什么弃用裁定变化、谁批准的」。
> 它与「删除」无关：三条删除前置一条未满足，`lib/watch/**` 仍在 `lib/index.js` 装配链路上。

| 项 | 内容 |
|---|---|
| ① 批准人 | **用户**（2026-11-29 在本会话裁定：允许为该两处声明面补用例体） |
| ② 生效日期 | **2026-11-29**（批 `punky-guard-writeface-20261129`，lane `workset-unfreeze`） |
| ③ 解除范围 | **只撤「不扩测试」**，且只覆盖下表两处声明面：允许在 `test/watch-state-surface-red.test.js` 为 `RS-1` / `RS-9` 补**用例体**（补体，**不删段头**）。**实现零改动**（`lib/watch/**` 仍禁改） |
| ④ 保留的禁令 | ❌ **不加新功能** ／ ❌ **不修非阻断级缺陷**（仅允许阻断级修复）—— 两条**逐字保留、未解除** |
| ⑤ 未撤的冻结形态 | 19 个冻结文件的 4 行短头**一条未撤**（`## 四` 第 1 条的后半句未执行）；`mailbox`（§2.2）与 `aip`（§2.3）两面的「不扩测试」**未解除** |

**补体清单（本次解冻的全部对象，超出即越界）**：

| 段头 | 文件内符号锚 | 补的判据 |
|---|---|---|
| `RS-1` | `test/watch-state-surface-red.test.js#RS-1` | 非 running 态（pending / review / idle）必须出现在**探针输出**（`createLaneHeartbeat(...).status()` → `lib/watch/heartbeat/state-surface.js#deriveStateFields`） |
| `RS-9` | `test/watch-state-surface-red.test.js#RS-9` | D6 悬挂成员在探针输出的可见性 + 不受 24h 僵尸过滤（`lib/watch/heartbeat/verdict.js#isStaleBatch` 的阈值**不参与** `dangling` 判定） |

**为什么弃用裁定没变，却解除了这一条禁令**（三分理由，缺一都不足以解除）：

1. **裁定未变，冻的是「投资」不是「观测」**：2026-11-15 的裁定是「已决定弃用、暂时搁置」。三条删除前置一条未满足，本面仍在 `lib/index.js` 装配链路上并被 `batch_status` 派生视图消费 ⇒ 对在役面零判据，等于「在役代码无人看」。
2. **补的不是新能力**：两处补体只断言**已在役行为**的输出字段（`state` / `reason` / `dangling`），不新增行为、不改实现（`lib/watch/**` 零改动）。「不扩测试」的立法目的是阻止「为一个已弃用能力继续写新测试」，不是阻止「给在役行为补一条能变红的判据」。
3. **缺口在冻结下不可关闭**：两处段头长期以「未覆盖 + 归属」挂账（缺口 GAP-B-08 / GAP-B-09），在禁令下这两条缺口**只能记着、不能关** —— 这正是本仓「判据存在而无人维护」的同一病根。解冻它们是关缺口，不是加投资。

**解冻不连带**：`scripts/audit/fragility.mjs` 与其 registry 的 `watch` 子串命中为 **0**，故不连带任何 fragility 登记；`baselines/run-baseline.json` 的用例数会因补体而变，重冻按批内 Q-4=B 于本批合并后**单点执行**（不在 exec lane 写域）。

#### ⚠ 渗透点清单 —— 删本目录 ≠ 删 heartbeat 能力

`heartbeat` 作为概念渗透到 `lib/` 内共 **26 个文件**，其中 **12 个不在 `lib/watch/` 下**（面内 14 = 26 − 12）：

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
| `lib/state/event-types.js` | 心跳事件类型登记（`:75` 注释引用 `` `watch/heartbeat#laneEventActivity` ``，非 import） |
| `lib/tools/intervention-throttle-guard.js` | **真实静态 import 方**：`:66` `import { stintRunningSinceOf } from '../watch/heartbeat/primitives.js';`、`:67` `import { lastCheckpointTsOf } from '../watch/heartbeat/verdict.js';` |
| `lib/tools/query-tools.js` | **真实静态 import 方**：`:35` `import { stintRunningSinceOf } from '../watch/heartbeat/primitives.js';` |

这 12 个文件**不在冻结范围**（它们是活代码，只是含心跳相关字段/调用）。删 `lib/watch/` 时必须逐个处理它们，否则装配断链 —— 其中 **2 个是真实静态 `import` 方**（见上表标注），删面内件会在 **ESM 链接期**炸，且炸点离改动点很远（`lib/tools/` 面）。

**两处真实静态 `import` 的原文（逐条可 grep，锚 = `文件:行`）**：

```js
// lib/tools/intervention-throttle-guard.js:66
import { stintRunningSinceOf } from '../watch/heartbeat/primitives.js';
// lib/tools/intervention-throttle-guard.js:67
import { lastCheckpointTsOf } from '../watch/heartbeat/verdict.js';
// lib/tools/query-tools.js:35
import { stintRunningSinceOf } from '../watch/heartbeat/primitives.js';
```

> **订正留痕（2026-12-02 · 批 `punky-debt-fix-20261202` / lane `e2-docs`）**：
> 本小节原记「渗透面 14 件、其中 9 件面外」，2026-12-02 机检复算订正为「**26 件 / 12 件面外**」。
> 复算口径（`lib/**/*.js` 全文含 `heartbeat` 子串）：`Get-ChildItem lib -Recurse -File -Filter *.js | Where-Object { (Get-Content -Encoding UTF8 $_.FullName -Raw) -match 'heartbeat' }` ⇒ `Count = 26`；再去掉 `lib/watch/` 前缀 ⇒ `12`。
> **原读数为何错**：那个 14 不是算出来的，是从 `### 2.1` 标题行的**冻结面件数**借来的（`lib/watch/heartbeat/` 13 + `lib/watch/lane-heartbeat.js` 1），被误当成**渗透面**总数 —— 两个「14」同数不同物、恰好重合，于是只把当时枚举到的 9 条记成「面外 9 件」便收工。
> 这组读数**自身即自相矛盾**：面外 9 件 ＋ 面内 14 件 ≥ 23 ＞ 14 ⇒「渗透面 14」在算术上不可能成立；写成 `26 = 14 ＋ 12` 后才自洽。**故这不是口径差，是取数错位。**
> **不得再借**：本文件内「14」有两种含义 —— `### 2.1` 标题行的 14 ＝ **面内件数**（本批未改，仍为 14）；**渗透面总数 ＝ 26**。凡引用数字须指明是哪一面。
> **同源对账**：`openspec/specs/frozen-surfaces/spec.md` 的 `Requirement: heartbeat 渗透面 26 件，其中 12 件在冻结面外` 已按 26 / 12 定稿，本处与其**逐值一致**（两侧互斥即新患）。
> **残留不一致（本批禁改，登记 followup）**：14 个冻结文件的 4 行短头（`lib/watch/**` 内每件第 3 行）仍写「heartbeat 渗透到 `lib/` 内 14 个文件，9 个不在本目录」—— 该面属 `C-1` 禁改面（`lib/**`），须由后续批以 `FROZEN-FIX:` 通道订正；短头本身已指明「⇒ `docs/frozen-surfaces.md`」为真源，故先改真源侧不损其指针语义。

### 2.2 mailbox（3 文件 / **268 行** @`e5beb63`）

| 项 | 内容 |
|---|---|
| 文件 | `lib/comms/mailbox.js`(202) · `lib/comms/mailbox-paths.js`(23) · `lib/mailbox-paths.js`(43) |
| 裁定 | 同 2026-11-15 |
| 装配现状 | **被 23 个 `lib/` 模块引用**（@`e799098` 实测；上一版记 22）——这是 watch 删除的**硬前置**，顺序不可颠倒 |
| 测试覆盖 | ~24 个测试文件 |
| 禁令 | 同上 |
| 删除前置 | ① 新监控架构就绪 ② **mailbox 替代方案落地** ③ 23 个引用模块迁移完成 |

引用方全清单（**23 个**，不含自身 3 个；口径 = `lib/**/*.js` 全文含 `mailbox` 子串的文件，命令见本节末）：`lib/client.js` · `lib/index.js` · `lib/assembly/schema.js` · `lib/bridge/trajectory.js` · `lib/engine/dispatch.js` · `lib/engine/dispatch-taskpack.js` · `lib/panel/topic.js` · `lib/panel/topic-assembly.js` · `lib/guard/write-path-guard.js` · `lib/hot/config-watch.js` · `lib/panel/api.js` · `lib/panel/batch-detail.js` · `lib/panel/locales.js` · `lib/panel/main.js` · `lib/panel/stream.js` · `lib/state/event-types.js` · `lib/tools/register.js` · `lib/tools/swarm-comms.js` · `lib/watch/lane-heartbeat.js` · `lib/watch/heartbeat/activity.js` · `lib/watch/heartbeat/context.js` · `lib/watch/heartbeat/longrun.js` · `lib/watch/heartbeat/stalled.js`

> 复算：`Get-ChildItem lib -Recurse -File -Filter *.js | Where-Object { (Get-Content -Encoding UTF8 $_.FullName -Raw) -match 'mailbox' }` ⇒ **26 个文件**；减去自身 3 件 ⇒ **23 个引用方**。
> （上一版清单漏列的两条：`lib/panel/topic.js` 是 **rename 迁入**（`R096`，自 `lib/comms/topic.js`，提交 `6b499b2`）—— 上一版把它当作「新件」，实为 rename；`lib/guard/write-path-guard.js` 为**真新件**（`git log --diff-filter=A` ⇒ `5bd0d4f`，无 rename 前身）。此外本批复算再补 `lib/panel/topic-assembly.js` 一条 —— 它随同一次迁移落地（`6b499b2` 新建文件），旧清单与旧计数均未含它。）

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

`lib/comms/` 4 个文件里只有 2 个属冻结面：

| 文件 | 行（@`e5beb63`） | 状态 |
|---|---|---|
| `mailbox.js` | 202 | ❄ **冻结** |
| `mailbox-paths.js` | 23 | ❄ **冻结** |
| `aip-format.js` | 111 | ✅ 在役（AIP 消息格式） |
| `inject-budget.js` | 127 | ✅ 在役（注入预算） |

> **`topic.js` / `topic-runtime.js` 已迁出**（批 `punky-topic-migrate-20261202`，提交 `6b499b2`）：
> 两件归入 `lib/panel/`，装配责任由引擎行移至 panel 行 —— `lib/index.js` 不再装配 topic，
> `lib/panel/topic-assembly.js` 的 `installPanelTopic` 接管。迁移后 `lib/comms/` 由 6 件减为 4 件，
> 本表原 `topic-runtime.js | 61` 与 `topic.js | 98` 两行随之删除。相关判据：
> `test/topic{,-attach,-wiring}.test.js` 已改指 `lib/panel/`，`capabilities.topic` 键路径保留但归属
> 迁入 panel 配置面（`lib/panel/topic-assembly.js:59` 为唯一读点）。

`lib/mailbox-paths.js`（**43 行** @`e5beb63`，lib 根）属冻结面——它是 mailbox 落盘根的单一派生点。

---

## 四、解冻与删除的程序

1. **解冻**（要恢复投入）：先改本节，说明为什么弃用裁定变化、谁批准的；再撤掉 19 个文件的短头。（**2026-11-29 已发生一次「部分解冻」**：只撤 watch 面的「不扩测试」、只覆盖两处声明面补体，登记在 `## 二 · 2.1` 的「例外登记」；**短头一条未撤、本节流程未走完** ⇒ 这不构成「本面已解冻」的通行结论。）
2. **删除**（彻底移除）：三条前置全部满足后，按 `scripts/_archive/` 的既有两段式——**先移归档再删**，并在 `scripts/_archive/<批次>/README.md` 登记理由与证据。
3. **违反禁令的改动**：若因阻断级缺陷必须修冻结面，在提交信息里注明 `FROZEN-FIX:` 前缀与阻断理由。

---

## 五、这份登记自身的生命周期

**它不该长期存在。** 它的价值在于把「弃用的未决状态」显式化；一旦新监控架构设计落地、mailbox 替代方案明确，本文件应当被实际的删除动作取代，而不是继续挂着。

若 6 个月后本文件仍在且无人改动，说明「新监控架构」这件事本身被搁置了——那时应当重新评估「弃用」这个裁定是否还成立（要么恢复维护，要么想办法先解掉 mailbox 依赖）。
