# `scripts/` 在役脚本台账

> **本目录只放「现在还在用」的脚本。** 一次性工具的归宿是 `_archive/<批次>/`，不是这里。
> 台账建立于 2026-11-16（用户裁决 Q-1 = B，`scripts/audit/` 12 个零入口脚本归档）。
>
> **建台账的理由**：本目录曾有 37 个脚本，其中 15 个零外部入口、无一份文档说明「哪个是活的、多久跑一次、谁负责、何时退役」。结果是一次性审计工具与常设判据混居，产出文档都消失了脚本还在。**台账的字段里「状态」比「定位」重要**——它回答的是「这件东西还会被跑吗」。

---

## 一、台账（26 个 / 8873 行）

状态枚举：

| 状态 | 含义 | 改坏了谁会知道 |
|---|---|---|
| `自动化` | 挂在 CI 或 `npm test` 链路上，**每次提交必跑** | CI / `npm test` 红 |
| `有入口·需手动` | `package.json` 有 script，但**没人自动跑** | 不知道，除非有人想起来跑 |
| `test 依赖` | 被 `test/` import 或 spawn | `npm test` 红 |
| `库模块` | 不是入口，被上面几类消费 | 消费者红 |
| `手动·常设` | 不接线，但周期性会用（改架构 / 改 panel 段 / 改规范时） | 不知道 |
| `手动·未接线` | 有设计意图，从未接线，也无明确复跑时机 ⇒ **本目录里此类应逐步清零** | 不知道 |
| `模板` | 不是判据，是「写这类判据时照着改」的起点 | — |

> **这张表的第三列是本台账的重点，不是第二列。** 一个判据的价值取决于「它坏了谁会知道」。
> 全仓真正的 `自动化` 只有 1 个：`evidence-guard.mjs`（挂在 `npm test` 末尾钩子）。
> CI（`.github/workflows/ci.yml`）另跑 `gen-root-pkg.mjs --check`，那是根 `package.json` 同步检查，不属于本目录。

### 1.1 自动化与有入口需手动（5 个）

| 脚本 | 行 | 定位 | 触发 | 状态 |
|---|---|---|---|---|
| `evidence-guard.mjs` | 711 | 用例覆盖完整性（目标集 ≡ 完成事件集） | **`npm test` 末尾钩子** | `自动化` |
| `audit/fragility.mjs` | 1535 | 脆点扫描（F-path / F-line / F-list / F-count 四族）+ `--selftest` 判别力自证 | `npm run fragility` / `fragility:selftest` | `有入口·需手动` ⚠ **当前自测红，见 §5** |
| `neighbor-scan.mjs` | 570 | 运行期 `.length/.size` 的邻位身份（F1/F2/F3） | `npm run quantity:scan` | `有入口·需手动` |
| `smoke/host-smoke.mjs` | 417 | 宿主级生效冒烟 | `npm run smoke:host` | `有入口·需手动` |
| `arch-check.mjs` | 277 | 架构越界门（`.punky/arch.yml` 白名单外新增跨域依赖即拒，棘轮口径） | 手动 | `手动·常设` |

> `arch-check.mjs` 例外说明：它是唯一「有完整 fail-closed 设计但**用户裁定不进 CI**」的门——理由是插件结构尚未定型，架构白名单还会大改。改 `lib/` 的跨域依赖后必须手跑一次。

### 1.2 test 依赖（8 个）

| 脚本 | 行 | 定位 | 触发 | 状态 |
|---|---|---|---|---|
| `baseline-snapshot.mjs` | 244 | 测试基线 CLI（`--check` 断言零漂移） | 手动 + test spawn | `test 依赖` |
| `check-spec-accounting.mjs` | 150 | 规格记账门：plan 派下的规格检查在验收里**要么有读数、要么显式记未执行+原因** | `check-spec-accounting.test.js` | `test 依赖` |
| `check-vocab-counts.mjs` | 266 | 词表计数两侧**运行期**核算（本件不写任何期望码数） | 3 个 test | `test 依赖` |
| `readings-consistency.mjs` | 666 | runner 与 guard 的用例数恒等式 | 2 个 test | `test 依赖` |
| `replay-verify.mjs` | 229 | 事件重放校验 CLI 薄壳（唯一写盘点，裁决逻辑在纯函数） | `replay-verify.test.js` | `test 依赖` |
| `selfcheck-install.mjs` | 206 | 安装三面**只读**自检 | 2 个 test | `test 依赖` |
| `smoke-install.mjs` | 586 | 安装冒烟 | `install-smoke-contract.test.js` | `test 依赖` |
| `audit/dup-similarity.mjs` | 232 | 测试夹具重复度（同函数名顶层定义两两比函数体） | 2 个 test | `test 依赖` |

### 1.3 库模块（7 个，不是入口，改它们要想清消费者）

| 脚本 | 行 | 定位 | 消费者 | 状态 |
|---|---|---|---|---|
| `baseline-snapshot-core.mjs` | 471 | 测试基线核心（纯函数） | 9 个 test import | `库模块` |
| `lib/source-face.mjs` | 147 | 源件扫描面单点（`lib/**` 哪些算源） | `check-vocab-counts` + 2 个 test | `库模块` |
| `smoke/lib/support.mjs` | 314 | 冒烟支持库 | `checks-{k,s,x}` | `库模块` |
| `smoke/lib/checks-s.mjs` | 301 | 冒烟检查 S 组 | `host-smoke` | `库模块` |
| `smoke/lib/checks-x.mjs` | 271 | 冒烟检查 X 组（H-13 删除处、H-14 修复处） | `host-smoke` | `库模块` |
| `smoke/lib/checks-k.mjs` | 228 | 冒烟检查 K 组（H-02 常红留痕处） | `host-smoke` | `库模块` |
| `smoke/isolate.preload.mjs` | 115 | 宿主冒烟隔离 preload（`node --import`，与 `test/helpers/isolated-home.preload.mjs` 同契约的第二实现） | `host-smoke` | `库模块` |
| `tool-face-diff.mjs` | 210 | 工具面差异（只读、不写盘、不调 git） | `tool-face-audit.mjs` import | `库模块` |

### 1.4 手动工具（4 个）

| 脚本 | 行 | 定位 | 何时跑 | 状态 |
|---|---|---|---|---|
| `asset-ratio.mjs` | 86 | **判据资产 vs 生产资产的非阻断读数**（只报数，不设阈值、不阻断、不落盘） | 想看「这仓有多少代码在检查另外多少代码」时；趋势观察用 | `手动·常设` |
| `assemble-panel.mjs` | 127 | 把 `lib/panel/*.js` 19 段拼装成 `lib/client.js` bundle | **改任何 panel 段之后必须跑**（`panel-render.test.js` 的 T-S1 断言段↔bundle 逐字节一致） | `手动·常设` |
| `speclang-validate.mjs` | 167 | SpecLang 机械校验器的 **node 薄壳**（定位 rb 原件、找 ruby、透传参数与退出码；**薄壳不是第二校验器**） | 校验 SpecLang 规范文件时 | `手动·常设` |
| `id-anchor-count.mjs` | 178 | id 锚定计数**模板**（整行锚定 `^\s*- id: <id>\s*$`，**禁子串匹配**——前缀同族 id 会假阳） | 需要数某 id 在名单里出现几次时，照此改 | `模板` |
| `tool-face-audit.mjs` | 169 | 工具面止损判据执行器（H-1 / H-2 / H-3），落 `reports/tool-face-audit.json` | ⚠ 无明确复跑时机 | `手动·未接线` |

---

## 二、新增脚本的准入规则（防回流）

本台账是为了防止 2026-11-16 归档的那 12 个重演。新增脚本提交前自查三条：

1. **写不出「何时跑」就不要提交。** 台账表里的「触发 / 何时跑」列写不出来，说明它还没有明确使命——先放进 `_archive/<批次>/`，等真要用再移回来。
2. **一次性工具直接进 `_archive/`，不进 `scripts/`。** 判据：它的产出是一次性的（一份报告、一份清单），跑完就没有下一次。
3. **新增后必须在本台账登记一行。** 未登记的在役脚本 = 下一份技术债。

配套口径：**判据资产比例的非阻断读数**见 `scripts/asset-ratio.mjs`（只报数，不设阈值、不阻断）。

---

## 三、已归档

| 批次 | 文件 | 行 | 说明 |
|---|---|---|---|
| `scripts-cleanup-20261115` | 10 | 2055 | 冗余同步脚本 + 一次性探针 |
| `scripts-cleanup-20261116` | 12 | 2356 | `scripts/audit/` 零入口审计工具链 + 自述一次性工具 |

---

## 四、当前资产比例（读数由 `scripts/asset-ratio.mjs` 产出）

| 面 | 文件 | 行数 | 相对 `lib/` |
|---|---|---|---|
| `lib/`（生产） | 194 | 35499 | 1.000 |
| `test/`（判据） | 300 | 75341 | 2.122 |
| `scripts/`（判据工具链，在役） | 26 | 8873 | 0.250 |
| 判据合计 | 326 | 84214 | **2.372** |
| 生产占全仓代码 | — | — | **29.7%** |

口径注记：`lib/` 的 35499 行含 95 行冻结头（19 个弃用面文件 × 5 行）——**是注释不是逻辑**，与归档前的 35404 行差额即此。
归档前为 `scripts/` 37 文件 11140 行、判据/生产 **2.443**。
复算：`node scripts/asset-ratio.mjs`（口径：排除 `_archive` / `out` / `node_modules`，行数按 `\n` 计数）。

---

## 五、已知红与陈旧引用（2026-11-16 侦查发现，**未修**）

### 5.1 `npm run fragility:selftest` 当前红 —— 预存在，非本批造成

**读数**（可重跑）：

```
cd packages/dsh-punky-swarm && npm run fragility:selftest      # ⇒ exit=1
  正样本 12/13 · 负样本 5/5 · 干扰项 7/7
  按族：F-path 3/3 · F-line 2/3 · F-list 3/3 · F-count 3/3 · F-count-prose 1/1
  FAIL SP-5: 期望 severity=P3，实测=P2；期望 status=at-risk，实测=stale-out-of-range
```

**对照组**（证明与 2026-11-16 归档动作无关）：在 `HEAD` = `08d23fb` 的干净 worktree 上跑同一命令，得到**完全相同**的读数与 exit=1。

**根因**：`SP-5` 样本的内联文本是

```
//   **不是**失败也不是成功；上层（`lib/engine/dispatch.js:1333-1335`）据此**不写 member.dispatch**
```

F-line 判据会把这个 `路径:NNN` 解析成对**真实文件**的引用。而 `lib/engine/dispatch.js` 现在是一个 **80 行的派发面门面（barrel）**——实现已拆到 6 个模块，对外导出面保持 40 名不变。于是 `1333-1335` 从「at-risk（余量小）」恶化成「stale-out-of-range（越界）」，自测按预置期望判红。

**这不是样本过期，是样本忠实反映了真实世界已恶化。** 同类陈旧行号引用仓内共 **8 处**，全部指向 80 行文件的不存在行号：

| 位置 | 引用 | 状态 |
|---|---|---|
| `test/ac16-push-unconfirmed.test.js:8` | `dispatch.js:1333-1335` | 越界 |
| `test/ac16-push-unconfirmed.test.js:20` | `dispatch.js:1294` | 越界 |
| `test/ac16-push-unconfirmed.test.js:23` | `dispatch.js:1186` | 越界 |
| `test/dispatch-form-pairing.test.js:138` | `dispatch.js:1148`（canNarrow） | 越界 |
| `test/f1-dispatch-activation-gate.test.js:121` | `dispatch.js:1148`（canNarrow） | 越界 |
| `test/f1-dispatch-activation-gate.test.js:252` | `dispatch.js:948-960`（探针簇） | 越界 |
| `scripts/smoke/lib/checks-s.mjs:113` | `dispatch.js:1234` / `:1240` | 越界 |
| `scripts/smoke/host-smoke.mjs:232` | `dispatch.js:1075` / `:1085` | 越界 |

**为什么一直没人发现**：`fragility` 有 npm script 入口（`npm run fragility`），但**不在 CI、不在 `npm test` 链路** ⇒ 改坏了没人知道。这正是本台账第三列要回答的问题。

**修法候选**（需裁决，勿擅自动手）：
- **A**：把 8 处注释改成指向拆分后模块的真实位置（需逐处核实逻辑落点，`canNarrow` 等符号在 `lib/engine/` 下已搜不到）
- **B**：把 8 处引用改成不带行号的符号名引用（如 `lib/engine/dispatch-core.js` 的 `xxxOf()`），永久免于漂移
- **C**：把 `SP-5` 样本改成不依赖真实文件行数的合成目标（改判据本身，治本但需重新设计 F-line 自测）

推荐 **B**：行号引用是天然易腐的，符号名引用抗漂移；A 只是把下一次腐化推迟。

### 5.2 其他已知红

| 项 | 读法 | 状态 |
|---|---|---|
| `H-02`（冒烟） | `npm run smoke:host` | 预存在常红：`apply()` 对缺 guard/panel 行的裸配置告警。用户 2026-11-15 裁决「不动行为，仅留痕」 |

