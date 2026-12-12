# 发布记录 · `dsh-punky-swarm@0.6.5`（2026-12-10）

## 一、结论（三条可核读数）

| 项 | 读数 | 核法 |
| --- | --- | --- |
| GitHub `main` | **`215ec34`**（`chore(release): 0.6.5`），快进自 `6c2731d` | `git ls-remote origin refs/heads/main` |
| npm 版本 | `0.6.5`，`dist-tags.latest = 0.6.5` | `npm view dsh-punky-swarm version` |
| tarball 一致性 | `dist.shasum = 79bb038076561901d081cfa14b121256166e5274`，与 `npm publish` 输出逐字相同 | `npm view dsh-punky-swarm@0.6.5 dist.shasum` |

**传播延时实测**：`npm publish` 回 `+ dsh-punky-swarm@0.6.5` 之后，registry 的 `GET /dsh-punky-swarm/0.6.5` 仍 **404 约 4 分钟**（49 次轮询），但 `npm view` 走另一路径**当场可见**。
⇒ 判落地的唯一口径仍是 **shasum 一致**，不是「立刻 200」。这与此前登记的「发布有传播延时，别误诊为权限问题」一致。

## 二、推送形态（按 2026-12-07 裁决执行）

- **不推本地开发提交**：本地 `slim/publish-surface-20261207` 上 28 个提交**一个都没推**。
- **从 `origin/main`（`6c2731d`）压成单提交**：`git checkout --detach <本地树> → git reset --soft origin/main → commit`，得 `215ec34`，**165 文件 / +17,590 −1,063**。
- 单提交内容 = 代码改动（`lib/` `presets/` `skills/` `cordis.patch.yml`）+ CHANGELOG 0.6.5 + 版本三处同形（`packages/*/package.json`、`package-lock.json` 的 `version` 与 `packages[""].version`、根派生 `package.json`）。
- **两处入库例外随本次一并上线**：`openspec/**`（此前 `origin/main` 上**没有**，是 544c063 之后才入库的）与 `.punky/arch.yml`。两者都不进 `package.json#files`，不进 tarball。

## 三、发布面冒烟（四判据，全部读真 tarball）

| # | 判据 | 期望 | 实测 |
| --- | --- | --- | --- |
| ① | 无禁入前缀（`test/` `docs/` `scripts/` `plan/` `reports/` `baselines/` `openspec/`） | 0 行 | **0**；反向对照同命令换 `lib/` ⇒ **205**（判据不空转） |
| ② | 运行时资产齐备 | 7 项全在 | `lib 205` / `skills 93` / `presets 15` 条目；`cordis.patch.yml` `puncat.jpg` `LICENSE` `README.md` `package.json` 全在 |
| ③ | 根文件命中 | 5 | **5** |
| ④ | 三入口导出面 | `.` / `./panel` / `./guard` 均有 `apply|inject|name` | 三入口全 `function/object/string` |

- tarball：`dsh-punky-swarm-0.6.5.tgz`，**1.2 MB 打包 / 3.7 MB 解包 / 319 件**。
- 仓内禁入前缀的**跟踪面**：`git ls-files | grep -E '^(scripts|docs)/|packages/dsh-punky-swarm/(test|docs|plan|reports|scripts|baselines)/'` ⇒ **0 行**。
- 线上包端到端复验（干净目录 `npm i dsh-punky-swarm@0.6.5`）：版本 `0.6.5`、三入口 ok、`lib/engine/guidance.js` 在包内、`role_guide` 模块不存在。

## 四、本地与远端的形态差异（下次发布前必须先读这一节）

| 面 | 远端 `main` | 本地 `slim/publish-surface-20261207` |
| --- | --- | --- |
| 提交历史 | 一个压平提交 `215ec34` | 原始 28 个开发提交 + `85d9467` |
| 树内容 | ＝ 本地树的快照（含 `openspec/**` `.punky/**`）**＋ 版本 0.6.5 与 CHANGELOG 新节** | 版本仍是 0.6.4、CHANGELOG 无 0.6.5 节 |
| 分叉 | — | 与 `main` 无共同父（`main` 是压平提交），**不可 ff** |

⇒ 下次发版的正确做法仍是「从 `origin/main` 起新分支 → 用本地树覆盖 → 单提交 → 快进」，不要尝试把本地 28 个提交 ff 上去。

## 五、判据（可重跑）

```bash
# 1 远端落点
git ls-remote origin refs/heads/main            # ⇒ 215ec3493ac36d376e63197c10af486fd00f97fe
# 2 npm 版本与 latest
npm view dsh-punky-swarm version                # ⇒ 0.6.5
# 3 tarball 与发布输出同 shasum
npm view dsh-punky-swarm@0.6.5 dist.shasum      # ⇒ 79bb038076561901d081cfa14b121256166e5274
# 4 发布面三判据（任一非期望即发布面破）
cd packages/dsh-punky-swarm && npm pack --silent
tar -tzf dsh-punky-swarm-0.6.5.tgz | grep -cE '^package/(test|docs|scripts|plan|reports|baselines|openspec)/'   # ⇒ 0
tar -tzf dsh-punky-swarm-0.6.5.tgz | grep -cE '^package/(cordis.patch.yml|puncat.jpg|LICENSE|README.md|package.json)$'  # ⇒ 5
# 5 端到端装
mkdir -p /tmp/v65 && cd /tmp/v65 && npm init -y && npm i dsh-punky-swarm@0.6.5 && node --input-type=module -e "const r=await import('dsh-punky-swarm');console.log(typeof r.apply)"
```
