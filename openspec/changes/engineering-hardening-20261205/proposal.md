# Proposal · 工程硬化（网 → 门 → 账 → 定点形式化）

> **状态：PARKED（2026-12-05 用户决定搁置）**。本 change 立的是「方案与判据」，**不实施任何改动**；
> 恢复时按本文第四节的阶段顺序执行，无需回看会话。
>
> 起因：早期开发缺工程规范，积累较多「脏需求」（需求无载体、变更无门、回归无网）。
> 范围：仅本仓（`packages/dsh-punky-swarm` / 蟛蜞插件）。`punky-edu` 与 `punky-edu-agent` **不在本 change 范围**。
> 定稿日：2026-12-05 ｜ 本仓 HEAD：`f181a70`

## Why

本仓的工程底座并不缺：已有 `ci.yml`、281 个测试文件、`openspec/{changes,specs,schemas,workflow}` 骨架、
以及 `scripts/fragility*` 这几个现成质量脚本。真正缺的是两件与「制度是否生效」有关的事：

1. **变更没有门。** `openspec/` 存在，但「新变更是否必须先过 `sdflow-spec` → `sdflow-spec-review` → `sdflow-ship`」
   没有强制点。没有强制点，规范就退化为建议。
2. **历史变更没有 as-built 记录。** 已完成批次只留提交信息：当初要什么、现在是否还成立，无人可答。
   这正是「脏需求」的生成机制——**需求不落载体，就只能在代码与记忆之间漂移**。

因此本 change 的顺序预设不可换：

```
网（CI + 测试基线）→ 门（变更门禁）→ 账（需求台账）→ 定点形式化（SpecLang）
```

理由逐层：**没有网，门是假安全**（gate 绿而产物烂，恰是 sdflow 自身的盲区——它不判断产物质量）；
**没有门，账记不住**（台账无从挂载到变更生命周期）；**没有账，形式化选不准对象**
（会在早已废弃的需求上写形式化契约，白证一场）。

## What Changes

**本 change 目前不改变任何东西**：只立方案与判据。逐面声明：

| 面 | 本 change 的动作 |
|---|---|
| 源码 / 配置 / 脚本 | **无**。`packages/dsh-punky-swarm/**` 零字节改动 |
| 运行时行为 | **无**。不新增、不移除、不修改任何行为、事件、工具面、配置缺省 |
| 外部面 | **无**。不写 `~/.sdflow/**`、不写 `~/.agents/**`、不写宿主 preset |
| 判据源 | 本仓实测读数（2026-12-05）：898 文件 / 249.3 MB / 281 测试 / `ci.yml` 1 条 / openspec 83 个跟踪文件 |

## 一、诊断读数（本仓，2026-12-05 实测）

| 项 | 读数 |
|---|---|
| 文件数（排除 `node_modules` / `dist` / `.git`） | 898 |
| 体积 | 249.3 MB |
| 扩展分布 | `.js`=484、`.md`=240、`.mjs`=85、`.json`=24、`.yaml`=20 |
| 测试文件 | 281 |
| CI | `.github/workflows/ci.yml`（1 条） |
| OpenSpec | `openspec/{changes,specs,schemas,workflow}` + `config.yaml` + `INDEX.md` |
| package.json scripts | `test, fragility, fragility:check, fragility:selftest` |
| `docs/` 是否入库 | **否**：`.gitignore:36` `docs/*`（注释：development docs & meta, not published），`docs/` 跟踪文件数为 0 |

最后一行有实际操作含义：**本仓的可提交文档只能落在 `openspec/` 下**（或仓根），放 `docs/` 永远进不了库。

## 二、阶段与判据

### 阶段 2｜设门（本仓先做）

1. `bash setup.sh`（刷 `~/.sdflow/hack` 脚本与软链）→ `bash sdflow-init update`（对齐规则集）。
2. **仅对新增变更**走 `/sdflow-spec → /sdflow-spec-review → /sdflow-ship`。
3. **禁止**给已归档的历史 change 补 spec：既有锚行与 `RERUN_STALE` 判定会把它标成陈旧报告，且属造假账。

**判据（可红可绿）**：构造「未过设计门即进入实现」的状态，`ship_gate.py` 必须拒绝并给 blocker 清单。
此判据不通过 = 本阶段未完成。

### 阶段 3｜记账（收益最大、成本最低）

台账每行一条需求：`来源 ｜ 现状（文件:行）｜ 是否还成立 ｜ 处置（保留/删除/合并）｜ 证据`

1. 只登记与判死，**不重写**。目标是判死大部分脏需求——删掉的需求比补写的规格值钱。
2. 每行必须带代码锚点（`文件:行`），否则一个月后无人能复核。
3. 首轮 ≤30 条，跑通一轮再扩。

**判据**：产出「判死条目数 / 总条目数」与逐行锚点；无锚点行不计入。

### 阶段 4｜定点形式化（SpecLang，仅 3–5 处）

候选（本仓）：`gate` 裁决逻辑与成员状态迁移表——该处曾出现 `GATE_MEMBER_REQUIRES_C` 类误判，
且 `pre_condition` / `post_condition` 与实现天然对应。

1. 按 `speclang-template.yaml` 写六个核心段（`feature_context` / `modularity_design` / `behavioral_contracts` /
   `ui_layout` / `reuse_and_boundary` / `traceability_and_validation`）。
2. `ruby validate_speclang_mechanical.rb <spec.yaml>` 过 MC-1..MC-4（**先机械后语义**，顺序颠倒会白证）。
3. `speclang-hoare-check` 产出逐 Obligation 推理报告。

**判据**：报告必须指出「实现与契约不符」的具体 `文件:行`。若只能全 PASS，说明选错对象或契约写得太松。

## 三、四条反模式

1. **无 CI 就铺 sdflow** —— gate 绿 = 假安全感。
2. **用 SpecLang 覆盖全仓** —— 规格维护成本会立刻超过代码本身。
3. **回溯给历史批补规格** —— 造假账，且会被 `RERUN_STALE` 标穿。
4. **把临时探针目录当测试夹具** —— 探针要转成正式 fixture 或丢弃。

## 四、恢复条件与未验项（诚实声明）

- **两个脚本均从未实际运行过**：sdflow 的 `ship_gate.py`、SpecLang 的 `validate_speclang_mechanical.rb`。
  接门前必须各跑一次确认它们真能红——否则本节所有判据都只是纸面约定。
- **待确认**：本仓是否存在部署脚本直接引用仓内 `backend/.venv`（若有，任何 `git rm -r --cached` 类操作前需先改 venv 重建）。
- **未纳入本 change**：`punky-edu`（2.29 GB，含 1.5 GB `_scratch`、7,605 个被提交的 `pyc`、无 CI）与
  `punky-edu-agent`（openmaic fork，6 条 workflow、按 `*.test.*`/`*.spec.*` 统计 1,176 个测试文件）另行安排。
