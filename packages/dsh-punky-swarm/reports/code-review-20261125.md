# 代码评审报告 · 引擎本轮迭代（除 Wave 3 外全部改动）

- 评审对象：`D:\dsh\Punky-multi-agent-engine`，分支 `refactor/quality-20261108`，HEAD `6b7d804`，工作树干净
- 范围：`git diff 8117e2b..6b7d804` —— 6 个提交 / 91 文件 / +5915 / −146
- 索引：codegraph 588 文件·9611 节点（`sync` 至 HEAD）；code-review-graph `built_at_sha=6b7d804`、`head_matches_build=true`
- 评审方法：sdflow-code-review 三镜（领域 / 对抗 / 历史）+ 主审（Leader）逐条机械复现
- 日期：2026-11-25

## 结论：有条件通过

计数 **block 0 / major 3 / minor 5 / nit 2**。

一句话：四道新门的骨架（纯函数单点、门序、拒态零写入、写面唯一、幂等/不变量）做得扎实，历史坑也被显式继承；但有 3 条 major 属同一族病——**判据面漏一格 / 消费点没同步**，正是本轮各批要根治的那类「静默放行」。其中 F-2 会让「关掉能力位」直接使 `handoff_submit` 全挂，F-1 会让一句 plan 层认领把 exec 守卫绕过。

**主审复核口径**：10 条 finding 全部由主审独立复现（探针/读码/计数），未采信子代理自述；子代理的 3 条 dismissed 经复核认可。

## Findings（按严重度）

| ID | 级别 | 位置 | 复现读数（主审独立） | 裁决 |
|---|---|---|---|---|
| F-1 | major | `lib/state/owns-coverage.js:124` `ownsOfTasks` | `tasks=[{p1,plan,owns:['backend/x.py']},{e1,exec}]` + 台账 ⇒ exec 门 `ok:true, blocking:[]`；audit 层同样放行 | **采纳·修** |
| F-2 | major | `lib/tools/handoff-assert-guard.js:86` `assertThresholdsOf` | `{enabled:false, perItemBytes:3072, perBlockBytes:12288}` ⇒ 仍拒 `GATE_HANDOFF_ASSERTION_TOO_LONG`；裸 `{enabled:false}` ⇒ **裸 TypeError**（非 `GATE_*`） | **采纳·修**（比报告更严重） |
| F-3 | major | `lib/state/gates/acceptance-coverage.js:88` + `store/member-gates.js:303` | `acceptance-waiver:<任意非空>` 放行并把事件记为 `EVT_HUMAN_DECISION`；`HUMAN_EVIDENCE_RE` 在同仓是更严的先例 | **采纳·修**（本项由 Leader 引入） |
| F-4 | minor | `lib/tools/owns-tools.js:162` | 属主门只在 record/clear；scan 分支 `commitBatch` 写事件 + `updatedAt`（`:233`） | **采纳·修**（主审独立亦发现） |
| F-5 | minor | `lib/state/vocabulary.json:6` | `counts.gateCodes=69`，实测 72；基线 `8117e2b` 是 64/64 自洽 | **采纳·修**（一行） |
| F-6 | minor | `lib/state/store/member.js:91` | 文案仍称「merged 不受 note 要求约束」，与 `GATE_SETTLE_EMPTY_OUTPUT` 直接相反 | **采纳·修**（本项由 Leader 引入的漂移） |
| F-7 | minor | `lib/tools/handoff-assert-guard.js:117` | 默认 `perBlockBytes/3 = 4096 > perItemBytes 3072` ⇒ block-share 判据永不决定性（3073 只命中 per-item，4097 才两条同现） | **缓**（登记；修需在装配层加关系式） |
| F-8 | minor | `test/owns-dispatch-gate.test.js:254` | C443 以真实 `~/.dsh/.../batches/{p-b,p-c,p-d}.json` 为前提，缺失即 `t.skip` ⇒ 换机/CI 恒跳过 | **缓/修**（fixture 化） |
| F-9 | nit | `lib/tools/owns-tools.js:250` | `clearOwns` 在台账不存在时 `wrote:false`，note 仍称「已删」 | **采纳·修**（一行三元） |
| F-10 | nit | `lib/tools/owns-tools.js:61` | `specPath` → `readFileSync` 无路径约束；同机同权、失败已降级 | **不必修** |

## 病根（一句话）

三条 major 与两条 minor 是同一族：**新加的判据面各漏一格**（layer 维度、能力位开关维度、人工裁决归属维度、属主门模式维度、计数同步维度、文案消费点维度）。说明「加门」这件事本身的失败模式（判据面完备性）还没有自己的机检覆盖——这恰好是下一轮迭代最值得做的元层改进。

## 三镜自评（摘要）

- **领域镜**：base `CR-01..CR-12` 全过；主力产出在 `CR-11`（枚举/消费点完备）。`domains/llm.md` 两条：被判对象（note / assertions / acceptance / gap-list）全是 agent 产出，四门都在做形状校验，方向正确；`CR-LLM-02` 文案与实现逐句对照发现 F-7 口径偏差。
- **对抗镜**：三角度均给了具体构造。并发竞态三条构造均证伪（门是纯函数、`commitBatch` CAS）；资源泄漏逐文件核（全同步短生命周期读、无新增定时器/订阅）；错误路径是本轮重点，产出 F-1/F-2/F-4/F-7。
- **历史镜**：`wave-plan.js` 的「归一化算完不落盘」有两处前科（`dada5f0`、`3629ccb`），本轮 `normalizeOwns` 三处同时做到，**历史教训被正确继承**，不记 finding；`member.js` 的 F-6 为本轮引入的漂移（基线段已在，本轮只在下游加门未同步文案）；`vocabulary.json` 的 F-5 是本轮引入的算术漂移。

## 诚实边界

- 子代理未独立复跑全量测试（主审已跑：2742 测 / 2732 pass / 0 fail / 6 skip；`evidence-guard` GREEN；`fragility --check` 未登记 P1=0；冒烟 12 PASS / 1 FAIL(H-02 既有)）。
- 规格原文 `plan/infra-speclang.yaml` 不在仓内（在批次产物根），故 F-1 的「exec 独占认领」意图判断由代码自述反推。
- `check-skill-frontmatter.mjs`（558 行）只读了头 75 行 + 失败码约定；`check-provider-caps.mjs` 未读 `--selftest` 反例构造。
- 6 个新增大测试文件未逐行读；机械扫 `\.skip|\.todo|\.only|xfail` 只命中 F-8 一处条件 skip。
- sdflow 原生档位解析不可用（`resolve-models.sh` 依赖 WSL bash，本机不可执行）⇒ 按 host=unknown 语义改为「单线子代理 + 主审裁决」，未宣称原生多档编排。

## 建议的修复集（待裁决）

**方案 A（推荐）— 独立小硬化批**：修 F-1、F-2、F-3、F-4、F-5、F-6、F-9（≈25 行 + 4 条对照组用例），独立提交、不动 Wave 3。理由：F-2 是运营面陷阱（关能力位 = 工具全挂）、F-1 是守卫可绕过，都不该等；其余五条都是一行级同步。
**方案 B — 并入 Wave 3**：省一次批开销，但会让 Wave 3 的交付掩盖掉「修既有缺陷」这件事的可追溯性。
**方案 C — 只修 F-1/F-2**，其余登记技术债台账。
