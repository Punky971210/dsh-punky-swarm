# 归档脚本（2026-12-01 · 批 `punky-criteria-trim-20261201`）

> **本目录只作历史留档，不维护、不建议运行。**
> 在役脚本见 `scripts/README.md`。本目录内容若与在役实现不一致，**以在役实现为准**。
> 归档目录**不入发布包**（`package.json` 的 `files` 含 `!scripts/_archive`），仅存于仓库。

## 归档件

| 原路径 | 行 | 判据编号 | 归档理由 |
|---|---:|---|---|
| `scripts/dev/probe-writegate-assembly.mjs` | **139** | `AC-WC-14` | **零接线 + 一次性验收探针**；判据面已被更强的自动载体承接（见下） |

## ① 原用途

验「`governance.hook.writePathGuard` **缺省配置**（不写该键）下，护栏装配态的**上报形状**」：
走真实装配路径 `guardRowApply` → `guard` 端口 `mount()`，读 `assemblyReport()` 的实际上报值。

判据 8 条：

| 组 | 编号 | 判什么 |
|---|---|---|
| 缺省档（A） | `AC-WC-14①` | `report.phase === 'disabled'` |
| | `AC-WC-14②` | `report.writePath.disabled === true`（**有意关闭，不是故障**） |
| | `AC-WC-14③` | 三个 `fs/*-intent` 监听**一个都不挂** |
| | `AC-WC-14④` | `writePath.installed=false` 且 `handle.installed` 同值（关闭态禁谎报）、`inert=false`（关闭 ≠ 拒绝装配） |
| | `AC-WC-14⑤` | 零 `warn`（关闭不是半装配） |
| | `AC-WC-14⑥` | 留一条 `info`（如实告知已关闭） |
| 对照组（B） | `CTL-1` / `CTL-2` | 显式 `writePathGuard.enabled:true` ⇒ 三监听真挂上、`installed=true` 且 `disabled=false` |

退出码三值口径（与 `scripts/evidence-guard.mjs` 同源）：`0` 全过 / `1` 有偏离 / `2` 无法测量。
自身零副作用：`root` 用 `fs.mkdtempSync(os.tmpdir())`，`finally` 内 `rmSync` 自清；不读真 `runtime.json`。

## ② 为什么退役（两条，任一即足；此处两条同时成立）

**其一 · 零接线（机读读数，八面全零）**
批内对 `scripts/` 在役 31 件做过一次八消费面接线扫描（`package.json` / `test/**` / `lib/**` / `.github/**` / `.punky/**` / `scripts/README.md` / `docs/**` / `reports/**`），覆盖字面量路径与 `path.join` 分段拼接两种形态：

| 消费面 | 命中 |
|---|---|
| `package.json`（`scripts` 段 5 条） | 0 |
| `test/**` | 0 |
| `lib/**` | 0 |
| `.github/**` / `.punky/**` | 0 |
| `scripts/README.md` 台账 | **0（从未登记）** |
| `docs/**` / `reports/**` | 0 |

⇒ 它是 31 件里**唯一**八面全零命中的一件：没有 `npm` script、没有 test 引用、没有文档入口、连台账都没登记过一行。
按 `scripts/README.md` §二 准入规则第 3 条（「未登记的在役脚本 = 下一份技术债」），它属登记前就该进 `_archive/` 的形态。

**其二 · 判据面已被更强的载体承接（退役不丢判据）**
同一判据面在 `test/governance-assembly-mount.test.js` 有**更强**的实现：

| 探针判据 | test 侧承接处 |
|---|---|
| `report.phase='disabled'` / `writePath.disabled=true` / `installed=false` | `AC-WC-6/AC-WC-7 disabled 档`（`:210`，断言 `:222` `:243`） |
| 经真实 `port.mount` 后的 `assemblyReport` 读数 | `AC-WC-6 disabled 档（真实挂载路径）`（`:236`） |
| 三监听零挂载 | 同上（「总线零 fs 监听」） |
| 对照组（缺省关 vs 显式开，唯一变量） | `STATIC_CFG` 与缺省配置**只差开关这一个值**（`:63` / `:67` 注释明定） |
| 缺省值两处不得分裂 | `test/writegate-config-switch.test.js:71–79`（缺省 `false` + 冻结） |

差别只在**载体强弱**：test 面随 `npm test` 自动跑（改坏了 `npm test` 红）；本探针无任何入口（改坏了没人知道）。
⇒ 保留探针不增加判据强度，只增加维护面。

**唯一不在 test 覆盖内的视角**（如实登记，不夸大）：本探针是**另起进程**的装配，test 是同进程内 `port.mount`。
但探针自己在口径边界里已声明「**不是**宿主进程当下的装配态」，且指出真正的端到端读数应由「`write` 写仓内成功」证（D12 若在役必拒）——即该「独立进程」视角**不构成独立判据价值**。

⚠ **不得**把它记成「无牙」：它有 `CTL-1`/`CTL-2` 对照组、有三值退出码，写法是合格的。退役的是它的**接线与冗余性**，不是否定它的写法。

## ③ 为什么是「归档」而不是「删除」

用户裁决口径：**退役 ≠ 删除**。恢复命令：

```powershell
# 看原件
git show <本批提交sha>~1:scripts/dev/probe-writegate-assembly.mjs
# 真移回在役面（先确认判据面确无 test 承接，否则只是多一份冗余）
git checkout <本批提交sha>~1 -- scripts/dev/probe-writegate-assembly.mjs
```

## ④ 将来若要复跑，命令怎么拼

⚠ **归档位不能原地直跑**（实测，见下）—— 因为它 `import` 用的是**相对包根的固定层数** `../../lib/…`，而归档位比原位**深了一级**。

**实测失败读数**（归档时点，可重跑）：

```powershell
node scripts/_archive/punky-criteria-trim-20261201/probe-writegate-assembly.mjs
# ⇒ Error [ERR_MODULE_NOT_FOUND]: Cannot find module
#   'file:///…/packages/dsh-punky-swarm/scripts/lib/guard/index.js'
#   解析到了 scripts/lib/guard/index.js（不存在）—— 层级错位一级
```

原因：原位置 `scripts/dev/x.mjs` 上溯两级 = 包根；归档位 `scripts/_archive/<批>/x.mjs` 上溯两级 = `scripts/`。

**复跑法 1（推荐，零改动）**：复制回原位再跑 —— 已实测通过

```powershell
cd packages/dsh-punky-swarm
Copy-Item scripts/_archive/punky-criteria-trim-20261201/probe-writegate-assembly.mjs scripts/dev/ -Force
node scripts/dev/probe-writegate-assembly.mjs     # ⇒ PROBE: GREEN（全部判据通过），exit 0
# 跑完删掉临时副本
```

**复跑法 2（想原地跑）**：把文件内两处 `import` 的前缀补一级 —— `'../../lib/…'` → `'../../../lib/…'`（`lib/guard/index.js`、`lib/core-ports.js` 各一处），改完可原地跑。**但这会改归档原件**，与「归档件保留当时原样」冲突，故不推荐。

**读数口径**（两种跑法都适用）：

| 项 | 值 |
|---|---|
| 输出 | `JSON`（`readings` + `checks` 全量）＋ 末行 `PROBE: GREEN（全部判据通过）` / `PROBE: RED（失败 id 列表）` / `PROBE: UNMEASURABLE` |
| 退出码 | `0` 全过 / `1` 有偏离 / `2` 无法测量（PowerShell 取 `$LASTEXITCODE`） |
| 期望读数 | **8/8 通过**（`AC-WC-14①–⑥` + `CTL-1`/`CTL-2`），exit **0** —— 归档时点实测值 |
| 环境依赖 | 无。不读 `runtime.json`、不读环境变量；`root` 用 `fs.mkdtempSync(os.tmpdir())` 自清（0w：不写真实主目录） |

> 归档时点实测：复跑法 1 得 `PROBE: GREEN（全部判据通过）`、exit `0` ⇒ **脚本本体健康**，失败仅因目录深一级，不是代码腐坏。

## ⑤ 三处台账同步情况

| # | 位置 | 结果 |
|---|---|---|
| 1 | `scripts/README.md` | ✅ 已办 —— §三「已归档」加一行；§四资产比例按 `asset-ratio.mjs` 实测重算 |
| 2 | `docs/criteria-ledger.md`（`gitignore` 排除，本地件） | ✅ **无需改** —— 全文对该件**零命中**（实读 27,745 B 全文 grep） |
| 3 | `scripts/audit/fragility-registry.json` | ✅ **无需改** —— 全文对该件**零命中**（同上实读 grep） |

（第 2、3 处 Leader 要求「自己 grep 核一遍，不能信『没有』」——已实核，确为零命中，故无改动作。）
另：`fragility.mjs` 的 `SCAN_SKIP_DIRS` 含 `_archive` ⇒ 归档本不会被扫成 `P1`，`--check` 不受影响。

## 本批统计

**1 文件 / 139 行**。归档后 `scripts/` 在役面（`scripts/asset-ratio.mjs` 口径，不含 `_archive`/`out`）：**31 → 30 件**、**13,039 → 12,900 行**。
`npm pack --dry-run` 发布面实测 **342 → 341 文件**（−1，恰为该件退出发布包；`unpackedSize` 4,294,597 → 4,288,277 = −13,320 B），`scripts/` 入包件数 34 → 33，`_archive` 仍**零入包**（`!scripts/_archive` 生效）。
⚠ 「files 数应不变」的预期不成立且**不应**成立：归档必然把该件从发布面减去；若 files 仍 342，反而说明 `_archive` 排除失效或文件没真移走。
