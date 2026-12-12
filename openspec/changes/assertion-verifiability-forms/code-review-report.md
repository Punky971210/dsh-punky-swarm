# 代码评审报告 · assertion-verifiability-forms（补评）

> **方法**：sdflow-code-review（阶段三形态，**A 档 Leader 亲做**——实现面仅 1 处正则扩表 +10/−2 行，多镜扇出成本不成比例，故按 `assign_check` 判 A 档不建批）。
> **对象**：`lib/tools/handoff-assert-guard.js` 的 `COMMAND_TOKEN_RE` 由 5 值扩为 8 值 ＋ `specs/handoff-assertion/spec.md` 两条 Requirement ＋ `test/handoff-assert-guard.test.js` 纯增 2 例（V-6/V-7）。
> **判据源**：`code-review-base.md` CR-01..CR-12 ＋ 本 change 四件套。

## 0. 降级与边界声明

| 项 | 读数 |
|---|---|
| `SDFLOW_HOST` | `unknown`（`resolve-models.sh`：CLAUDECODE/CODEX_THREAD_ID 均未设置） |
| 执行位 | **Leader 亲做**（`step1 mode="main-session"`），**非多镜扇出**，存在自查偏置 |
| `metrics.enabled` | `false`（`openspec/config.yaml:91`）⇒ 不落 `lens-metric` / `ref-check` 锚行 |
| 跨模型第二意见 | **缺席**（`SDFLOW_VOICE_RUNNER` 为空） |
| 历史镜 | 跳过（diff 无 rename、无 ≥200 行既有文件改动） |
| 诚实地基 | 本报告是**补评**：该 change 的 12 条任务在 `tasks.md` 里已带读数并提交 `81bd7ec`，此前只缺独立评审载体 |

## 1. Step1 · scope 审计

**改动面（`git diff origin/main..HEAD` 中属于本 change 的部分）**：

| 文件 | 行数 | 归属 |
|---|---|---|
| `lib/tools/handoff-assert-guard.js` | +10 / −2 | 词表 5→8 ＋ 取向注释 |
| `openspec/changes/assertion-verifiability-forms/specs/handoff-assertion/spec.md` | 新增 | 两条 Requirement（各带 Scenario） |
| `test/handoff-assert-guard.test.js` | 纯增（V-6/V-7） | 未入库（`.gitignore:89`） |

**SCOPE-CREEP = 0**：改动的三个落点全部落在 `tasks.md` 的 1.1 / 1.2 / 1.3 / 1.4 与 2.x 验收项内。
**Non-Goals 守住**：`tasks.md §3` 明列「否定式判定 / 收紧读数形态 / Goodhart 自审」三条**已裁定不做**，实测 diff 未触及（`COMMAND_TOKEN_RE` 只扩白名单、未改为否定式）。

**完成度五态（12 条）**：

| 段 | 条目 | 态 | 依据 |
|---|---|---|---|
| §1 实现 | 1.1–1.4 | **DONE** | `tasks.md:7-14` 每条带「命令 ⇒ 读数」；1.1 的正则字面与 diff 逐字一致 |
| §2 验收 | 2.1–2.5 | **DONE** | 2.1 单测 pass 24（实测复跑 24/24）、2.2 反向对照 `echo hi ⇒ 读数` 判不可核、2.3 红线三文件 diff 空、2.4 `validate --strict` valid、2.5 提交后 `npm test` GREEN/newRed[] |
| §3 未做 | 3.1–3.3 | **DONE（已裁定不做）** | 勾选语义=「已裁定不做」，非「已实现」 |

**NOT DONE / CHANGED / PARTIAL / UNVERIFIABLE = 0。**

## 2. 判据核查（CR-01..CR-12）

| CR | 三态 | 一句话实质 ＋ 锚点 |
|---|---|---|
| CR-01 错误处理 | 通过 | 扩表只改正则字面，判定分支与返回码未动（`handoff-assert-guard.js:125` 前后文）；`unverifiable` 路径不变 |
| CR-02 错误路径完整 | 通过 | 四条路径实测：正例（`curl`/`gh`/`web_fetch` 三形态 ok:true）/ 反例（`echo`、纯文本 ok:false）/ 既有 `文件:行` 仍 ok:true / 空断言仍拒（2.2 读数） |
| CR-03 nil 安全 | 通过 | 未新增解引用；正则 `test()` 入参仍由上游 `typeof` 收口 |
| CR-04 资源清理 | 通过 | 纯字符串判定，零 IO/句柄 |
| CR-05 并发 | 通过 | 无共享可变状态；`Object.freeze` 常量面未动 |
| CR-06 类型转换 | 通过 | 无强转 |
| CR-07 日志可观测 | 通过 | 拒绝路径的 `reason` / `code` 字段未变，既有观测面不退化 |
| CR-08 魔法数字 | 通过 | 词表是命名常量 `COMMAND_TOKEN_RE`，非散落字面量 |
| CR-09 测试质量 | 通过 | V-6 正例 3 形态、V-7 反例 2 形态；**反例在场**证明扩表未放行任意文本（非恒绿）；实测 24/24 pass |
| CR-10 注入 | 通过 | 正则本身无 `eval`/动态构造；词表是字面量联合 |
| CR-11 枚举完备性 | 通过 | 本 change 唯一的枚举（命令词表）扩了 8 值，唯一消费点就是 `COMMAND_TOKEN_RE` 本身（`grep -rn "COMMAND_TOKEN_RE" lib/` ⇒ 仅定义与使用各一处）；无第二个 allowlist 需同步 |
| CR-12 测试被削弱 | 通过 | 测试**纯增**（既有 22 例未被改写，实测 24 = 22+2） |

## 3. 边界语义实测（自证判据有牙）

`node --input-type=module -e` 直测正则（`⇒` 恒成立，读数为是否命中）：

| 输入 | 期望 | 实测 |
|---|---|---|
| `node --test x ⇒ 1` | 命中 | 命中 |
| `mycurl x ⇒ 1` | **不**命中（前界保护） | 不命中 |
| `github.com ⇒ 1` | **不**命中（后界保护） | 不命中 |
| `curl -fL u ⇒ 1` | 命中 | 命中 |
| `gh pr view ⇒ 1` | 命中 | 命中 |
| `webfetch x ⇒ 1` | **不**命中（`web_fetch` 需下划线） | 不命中 |
| `中文gh 命令 ⇒ 1` | 命中（前界非 ASCII） | 命中 |

⇒ 前后界语义与原 5 值版**逐字同形**，未引入「任意文本放行」。

## 4. Findings

| # | 严重度 | 现象 ⇒ 后果 | 裁决 | 锚点 |
|---|---|---|---|---|
| **A-1** | FYI | `gh` 是唯一 2 字符词条，中文/标点作前界时会命中（实测 `中文gh 命令` ⇒ 命中）⇒ 正文里提一句「用 gh 做证据」即被算作命令形态 | **采纳（不阻塞）** | `handoff-assert-guard.js:125`；该宽松面与「外部命令只作兜底」的取向一致，且 `gh` 本就是真命令 |
| **A-2** | FYI | 词表仍是**枚举式**，将来新增命令仍需改码 ⇒ 同一类误伤会重演（proposal 已登记「先扩表」为阶段策略） | **采纳（不阻塞）** | `proposal.md:4-6` 已登记；`design.md` D1 明确本轮不改否定式 |
| **A-3** | FYI | 本报告是 A 档 Leader 亲做、单镜无扇出 ⇒ 缺独立冷视角纠偏 | **如实登记** | 见 §0；与 intent-scope 批的多镜评审不可比 |

**blocking = 0**；**裁掉 0**；**既有 0**；**defer 0**。

## 5. 残余风险与未验证面

1. **单镜自查偏置**：本报告由 Leader 亲做（A 档），无 fresh 子代理独立视角；与此前 intent-scope 批的四镜扇出不同级。
2. **跨模型第二意见缺席**（host=unknown、VOICE_RUNNER 空）。
3. **`test/` 不入库**（`.gitignore:89`）：24/24 pass 只承诺本机可复跑，不承诺干净克隆可复跑。
4. **未重跑全链 `npm test`**：2.5 的 GREEN 读数是提交 `81bd7ec` 时取得的，本次补评未重跑（避免与本批 lib 改动未提交状态混淆）；推送前的合并验证会重跑。

## 6. 结论

**verdict = approve，blocking = 0。** 改动面窄（单正则词表 5→8）、判据有牙（反例在场）、测试纯增、零红线触碰。三条 FYI 均不阻塞发布。
