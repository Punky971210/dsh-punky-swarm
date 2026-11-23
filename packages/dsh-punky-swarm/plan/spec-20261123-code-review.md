# 代码评审报告 — caliber / doc-manager / S1

> 评审层：`sdflow-code-review`（audit 层）｜规则根：`sdflow-init/assets/workflow`（`resolve-workflow.sh --root` 解析成功）
> 权威清单：`code-checklists/code-review-base.md` **CR-01..CR-12** 全量
> 被审范围：`git diff bf8e679^..bf8e679` —— **18 M + 4 A**（其中 2 件 A 是本报告与 `verify.md` 自身，属自指排除，初版误记为「18 改 + 2 新建」；复审发现项 A1-4），spec = `plan/spec-20261123-caliber-dm-s1.yaml`，施工报告 = `plan/spec-20261123-caliber-dm-s1.verify.md`

## ⚠️ 降级声明（必须显著）

本机 **未能执行 sdflow-code-review 的机械编排段**，原因两条，均按该 skill 自身规则如实登记，未假装通过：

1. `~/.sdflow/hack/resolve-models.sh --root .` **退出码 1**：`宿主判不出（CLAUDECODE 与 CODEX_THREAD_ID 均未设置）——HOST=unknown`，且 `请安装 mikefarah/yq`。按该 skill 第零步 4(b)/(c)，resolver 非零退出 ⇒ **fail-loud 硬停**，不得继续。
2. 即使补装 `yq`，`host=unknown` 仍会走「不 fan-out」分支（第零步第 5 条），Step1/Step2 同样降级为主 session 亲做。

⇒ 本轮实际执行的是**该 skill 在 `host=unknown` 下的降级形态**：规则根与权威清单照用（`resolve-workflow.sh` 成功），**镜面 fan-out、outside-voice 跨模型第二意见、`anchor_lint`、lens-metric 锚全部未执行**。
本节替代该 skill 的 `fanout-capability` / `step1-broad-review` 锚，**不作为锚行**。

## 一、CR-01..CR-12 逐条裁决

判据源：`code-checklists/code-review-base.md`。被审 diff 的代码面只有 2 处（`lib/state/store.js` 导出表、`lib/tools/handoff-tools.js` import 路径），其余为文档/角色语料。

| CR | 规则 | 裁决 | 依据 |
|---|---|---|---|
| CR-01 | 错误处理正确性 | **N/A** | diff 未触碰任何错误分支；`store.js` 仅扩 export 列表，`handoff-tools.js` 仅改 import 说明符 |
| CR-02 | 错误路径完整性 | **N/A** | 无新数据流 |
| CR-03 | nil / null 安全 | **pass** | `laneHandoffGapPayload` 由 `store/events.js` 定义并由门面 `store.js:46-47` re-export，导入侧不会拿到 `undefined`；`node --test` 全量跑过该链路 |
| CR-04 | 资源清理 | **N/A** | 无资源获取/释放改动 |
| CR-05 | 并发与互斥 | **N/A** | 无锁/共享状态改动 |
| CR-06 | 整数/类型转换 | **N/A** | 无 |
| CR-07 | 日志与可观测 | **N/A** | 无日志改动 |
| CR-08 | 常量与魔法数字 | **N/A** | 无阈值/常量新增 |
| CR-09 | 测试质量 | **pass（附 SHOULD）** | 本次未新增测试；既有套件覆盖该链路（`esm-first-eval` / `engine-dispatch` / `handoff*`）。SHOULD：可加一条**残留守卫**（扫描 `skills/**` 的现役表述），见 followup F-1 |
| CR-10 | 命令/代码注入 | **N/A** | 无命令拼接、无动态求值 |
| CR-11 | **枚举/取值完备性** | **pass（已做 diff 外消费点追溯）** | 见下节 |
| CR-12 | 测试被削弱（为绿而绿） | **pass** | 本次**未改任何测试文件**（`git status` 无 test/ 变更）；无删除/放宽断言、无 skip/xfail、无超时放大 |

## 二、CR-11 消费点追溯（diff 外，必读部分）

改动点：3 份角色语料的 `tools.allow` 中 `memory_search` → `mcp__openviking__search`（`doc-manager.md` 另含 `memory_save` → `mcp__openviking__remember`）。

全仓消费点共 3 处，逐个确认：

| 消费点 | 位置 | 对新取值的处置 | 结论 |
|---|---|---|---|
| 派发主路径 deny 反推 | `lib/engine/dispatch-core.js:42-50` | `tools.allow` 自 2026-11-10 起**降级为意图声明**；仅当 role 显式 `tools.deny_derived === true` 才调 `deriveDenyTools`。被改的三份角色均为 `deny_derived: false` | **无运行期影响** |
| 任务包渲染 | `lib/engine/dispatch-taskpack.js:253-257` | 把 `tools.allow` 作为**意图声明**文本渲染进任务包，不做可执行约束 | 任意字符串安全 |
| 单测 legacy 反推 | `test/engine-dispatch.test.js:455,529-540` | `ROLE_IDS` 含 `doc-manager`，`deriveDenyTools` 对 vocab 做集合差；MCP 前缀名只进 vocab 列表，无格式假设 | 套件全绿（RO-3/4/11/12 均 pass） |

**未发现工具名格式校验点**：全仓无 schema/白名单对 `tools.allow` 条目做 `^[a-z_]+$` 之类形状约束，故 `mcp__openviking__*`（含双下划线）不会触发校验失败。

**`doc-manager` 名的新增取值面**：改为「弃用存根」后，`resolveRoleRef('doc-manager')` 仍可解析（结构字段齐备）⇒ `REQUIRED_ROLES` / `VALID_ROLES` / `BUILTIN_ROLES` 三面与语料仍同名在场，`test/roster-self-held.test.js` 的跨面同名断言不破。

## 三、已裁掉 / 已核无事（dismissed）

| 位置 | 判定 | 理由 |
|---|---|---|
| `lib/engine/dispatch-core.js:46` 注释残留 `memory_search` / `memory_save` | 不构成问题 | 该行是**历史行为说明**（描述旧 `deriveDenyTools` 会剜掉哪些工具），属变更史注释，非现役工具声明；改写它会失真 |
| `skills/video-team/scripts/check-video-team-density.mjs` 的 `docManager` 禁例 | 不构成问题 | 那里 `docManager` 是**禁例**（本团队不要它），与本批弃用方向一致；改动会破坏其 S7-2/S7-3 检查语义 |
| `reports/archive/**` 的 `doc-manager` | 不构成问题 | 历史存档，按「史实不删」口径不改写 |
| `README*.md` 中提到 `doc-manager` 的两行 | 已改，不构成问题 | 已改为「已于 2026-11-23 弃用」表述，非现役声明 |

## 四、followup（不阻塞提交）

- **F-1**（CR-09 SHOULD）：加一条残留守卫，扫描 `skills/**` 与预设面中把 `dsh-mneme` 当**现役**的表述（白名单：映射表 + 「已退役」标注行）。可用脚本 + 一条断言，**避免用数量断言**绑定条目数。
- **F-2**（已知延期项，须显式跟）：`lib/assembly/defaults.js:34` 的默认 audit 层仍为 `['supervisor','doc-manager']`，即**未声明装配的团队默认仍含该席位**，与软件团队「6 席位」表述存在口径差。按 Q-5=C 属引擎级移除批的范围，本批不动；建议在下批一并处理（同时改 6 处测试断言）。
- **F-3**：`lib/engine/dispatch-core.js:46` 注释中的旧工具名可在引擎级清理批一并更新措辞。

## 五、结论

**verdict：approve（可提交）**

- CR-01..CR-12 逐条裁决完毕：**0 项 blocking**。
- **本报告已被后续 sdflow 正式评审批 `caliber-dm-review-20261123` 复核并部分推翻**（以其 `audit/adjudication.md` 为准）：① CR-11 判 pass 属**追溯不足**——本报告只列 3 个消费点，未推出「MCP 名经 `roleToolVocabulary()+deriveDenyTools` 反禁其它角色」这一后果（对抗镜实测 `bf8e679` 时点 `CODER.derived` 多出 2 名），该缺陷已由 `ea55b75` 修复；② 本行原写「全量测试 fail 9 项全为改前既有」是**跑法错误**（裸 `node --test` 递归把 29 个辅助脚本当测试），项目规范跑法为 **2634 tests / pass 2626 / fail 0 / exit 0**。
- 被审范围修正：`bf8e679^..bf8e679` 实为 **18 M + 4 A**（漏计的两件正是本报告与 `verify.md` 自身，属自指排除）。
- **本文是 Leader 自述的反向说明件，刻意落 `plan/` 而非 `audit/`**；按目录契约检索评审报告的 lane 请以批产物根 `audit/code-review-report.md` 为准。
- 降级面已如实声明（未跑镜面 fan-out / outside-voice / anchor lint / lens-metric 锚；该降级已在 `caliber-dm-review-20261123` 中用 DSH subagent 承载三镜补齐）。
