/*
Copyright (C) 2025-2026 Punky

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.
*/

// 批 onekey-install-20260927 · lane exec-smoke：**I-6 三面只读自检入口**的判据用例。
//
// 判据面（判据源 `plan/install-spec.md` §验收标准 I-6，逐条对齐）：
//   (a) `scripts/selfcheck-install.mjs` 存在且**只读**（对真实 home 零写入）；
//   (b) `--home <tmp> --json` ⇒ `exit 0` 且 stdout 为合法 JSON，含三面键 + 底层 `results` / `manifest`；
//   (c) **缺口态**：不完整的 home（空目录）⇒ `exit` 非 0 且 JSON 列出缺口项；
//   (d) home **显式可注入**（`--home`），且脚本**不引用 `DSH_HOME`** 作为 home 来源（grep 级断言）。
//
// 污染红线（D-4）：本用例**不对真实 home 写入**。第 1 例是**只读**取证（前后 sha256 守卫），
//   其余各例的 home 一律落在 `os.tmpdir()` 下的自建目录（用例退出即清理）。
//
// 隔离说明（`test/helpers/isolated-home.preload.mjs`）：测试进程内 `os.homedir()` 已被重定向到隔离根，
//   而**真实 home 真源** = `os.userInfo().homedir`（系统账户 API，不受 USERPROFILE / HOME 影响）
//   —— 与 `test/helpers/isolated-home.preload.mjs` 的 `os.userInfo().homedir` 真源面、以及批 `onekey-install-20260927` 的 `exec/failsoft-probe.mjs` 同源口径。本用例的守卫面按后者取。
//
// 【A-6② 残余缺口 · 2026-11-28 · 批 `punky-r-closeout-20261127b` · lane `e4-a3a6`】守卫面下限原先只判**并集**
//   `files > 0`：两面件数极不对称（本机实测 skills 面 13554 件 / preset 面仅 5 件）⇒ preset 面整体消失时
//   并集仍 ≫ 0，守卫照样绿（「单面缺失」静默）。已改为**逐面**下限（每面 >0 + 总数 >0），
//   与本仓 comfyui 集成守卫用例（同批 A-6③「扫描面下限」）同一形态。
//   ⚠ 此处**不得**写出那条用例的文件名：A2-2 静态扫描把 `test/**` 内出现该 token 的行判为引用，
//     写进注释同样是命中（本行首版即因此把 A2-2 打红 —— 注释也是代码面）。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
// 批 `punky-engine-pure-spec` · lane `e2-retire`：自检子进程不继承主进程 `--import`；
//   其模块图（`scripts/selfcheck-install.mjs` → `lib/assets.js`）不触宿主 ⇒ 不再注入宿主面。

const PKG = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)), '..');
const SELFCHECK = path.join(PKG, 'scripts', 'selfcheck-install.mjs');
const REAL_HOME = os.userInfo().homedir;

/** 团队技能指针目录（与判据源 §概述 三面映射 ③ 逐字一致）。 */
const SKILL_NAMES = [
  'punky-teams', 'design-team', 'research-team', 'writing-team',
];

const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

/** 只读快照：给定根下逐文件 sha256 + 聚合 digest（零写入）。 */
function snapshotTree(root) {
  const out = [];
  const walk = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile()) out.push([p, sha(fs.readFileSync(p))]);
    }
  };
  walk(root);
  out.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  return {
    files: out.length,
    digest: sha(Buffer.from(out.map(([p, h]) => h + '\t' + p).join('\n'), 'utf8')),
    entries: out,
  };
}

/** 真实 home 的守卫面：`.agents/skills/**` + `.dsh/.agent-presets/punky-preset/**`（只读）。 */
function realHomeSnapshot() {
  const skills = snapshotTree(path.join(REAL_HOME, '.agents', 'skills'));
  const preset = snapshotTree(path.join(REAL_HOME, '.dsh', '.agent-presets', 'punky-preset'));
  const entries = [...skills.entries, ...preset.entries].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  return {
    files: entries.length,
    digest: sha(Buffer.from(entries.map(([p, h]) => h + '\t' + p).join('\n'), 'utf8')),
    entries,
    // 逐面件数：并集下限会被单面缺失伪造，故两面件数分别透出（由 `faceFloorViolations` 判）。
    faces: { skills: skills.files, preset: preset.files },
  };
}

/**
 * 守卫面下限（**逐面**）：每面 >0 且总数 >0，返**违例名集**而非布尔（违例可诊断）。
 * 为什么不能只判并集：两面件数不对称（skills 万级 / preset 个位数），单面整体缺失时并集仍 >0 ⇒ 静默。
 */
function faceFloorViolations(faces, files) {
  const out = [];
  for (const [face, n] of Object.entries(faces)) {
    if (!(n > 0)) out.push('FACE_EMPTY:' + face);
  }
  if (!(files > 0)) out.push('SCAN_FLOOR:0');
  return out;
}

function mkTmp(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

/** 建「已安装」合成 home：profile manifest 两包齐备（面①②）；资产由自检脚本自身同步（面③）。 */
function syntheticInstalledHome() {
  const home = mkTmp('punky-selfcheck-ok-');
  const profileDir = path.join(home, '.dsh', 'profiles', 'web');
  fs.mkdirSync(profileDir, { recursive: true });
  fs.writeFileSync(path.join(profileDir, 'package.json'), JSON.stringify({
    name: 'dsh-profile-web',
    private: true,
    dependencies: {
      'dsh-punky-swarm': 'file:./dsh-punky-swarm-0.5.0.tgz',
      '@deepseek-ai/dsh-experimental-agent-team-profile': '0.2.x',
    },
    dsh: { profile: { bundles: ['dsh-punky-swarm', '@deepseek-ai/dsh-experimental-agent-team-profile'] } },
  }, null, 2) + '\n', 'utf8');
  return home;
}

function runSelfcheck(args, extraEnv = {}) {
  const r = spawnSync(process.execPath, [SELFCHECK, ...args], {
    cwd: PKG,
    encoding: 'utf8',
    timeout: 120000,
    env: { ...process.env, ...extraEnv },
  });
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '', error: r.error };
}

test('I-6(a) 入口存在且对真实 home 零写入（前后 sha256 逐文件全等）', () => {
  assert.equal(fs.existsSync(SELFCHECK), true, 'scripts/selfcheck-install.mjs 必须存在（I-6(a)）');

  const before = realHomeSnapshot();
  // 下限**逐面**判（并集 >0 会被单面缺失伪造 —— 见文件头 A-6② 注）
  const floors = faceFloorViolations(before.faces, before.files);
  assert.deepEqual(floors, [],
    '守卫面下限违例（逐面 >0 + 总数 >0）：' + floors.join(',')
    + '；实测 faces=' + JSON.stringify(before.faces) + ' 并集=' + String(before.files));
  // 下限函数的正控（自证有牙；对象是**函数对给定输入的名集**，不是本用例自建的缺口数组）：
  //   preset 面清零时并集仍 = skills 件数 > 0 ⇒ 旧并集判据 GREEN，逐面判据须点名该面。
  assert.deepEqual(faceFloorViolations({ skills: 13554, preset: 0 }, 13554), ['FACE_EMPTY:preset'],
    '正控：单面缺失 ⇒ 必红（并集仍 >0 正是旧判据的盲区）');
  assert.deepEqual(faceFloorViolations({ skills: 1, preset: 1 }, 2), [], '正控：两面在场 ⇒ 绿');
  // 对真实 home 跑一次自检（脚本在真实 home 上必须走**只读**分支，不调同步写路径）
  const r = runSelfcheck(['--json']);
  const after = realHomeSnapshot();

  assert.equal(after.digest, before.digest,
    '自检对真实 home 必须零写入（D-4 污染红线）；实测 before=' + before.digest + ' after=' + after.digest
    + ' files=' + String(before.files) + '->' + String(after.files));
  assert.equal(after.files, before.files, '守卫面文件数不得变化（不得新增/删除）');
  assert.equal(r.error, undefined, '自检须可执行（spawn 无错误）：' + String(r.error && r.error.message));
});

test('I-6(b) 已安装 home ⇒ --home <tmp> --json ⇒ exit 0 + 三面键 + results/manifest', () => {
  const home = syntheticInstalledHome();
  try {
    const r = runSelfcheck(['--home', home, '--json']);
    assert.equal(r.status, 0, '三面齐备须 exit 0；实测 status=' + String(r.status) + ' stderr=' + r.stderr.slice(0, 400));
    let doc = null;
    assert.doesNotThrow(() => { doc = JSON.parse(r.stdout); }, 'stdout 须为合法 JSON；实测前 300 字符=' + r.stdout.slice(0, 300));
    for (const key of ['engine', 'preset', 'skills']) {
      assert.ok(doc[key] && typeof doc[key] === 'object', 'JSON 须含三面键 ' + key + '；实测键=' + JSON.stringify(Object.keys(doc)));
    }
    assert.ok(doc.results !== undefined && Array.isArray(doc.results), '须原样透出底层 results（数组）');
    assert.equal(typeof doc.manifest, 'string', '须原样透出底层 manifest（字符串）');
    assert.equal(doc.engine.ok, true, '面①不得有缺口：' + JSON.stringify(doc.engine.gaps ?? null));
    assert.equal(doc.preset.ok, true, '面②不得有缺口：' + JSON.stringify(doc.preset.gaps ?? null));
    assert.equal(doc.skills.ok, true, '面③不得有缺口：' + JSON.stringify(doc.skills.gaps ?? null));
    // 面③ 可达构造：同步后八个技能指针目录 + references 非空（逐项断言，非「非空即过」）
    for (const name of SKILL_NAMES) {
      assert.equal(fs.existsSync(path.join(home, '.agents', 'skills', name, 'SKILL.md')), true,
        '面③ 技能指针须落盘：' + name);
    }
    const refs = path.join(home, '.dsh', '.agent-presets', 'punky-preset', 'references');
    assert.ok(fs.existsSync(refs) && fs.readdirSync(refs).length > 0, '面③ references 目录须非空：' + refs);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test('I-6(c) 缺口态：空 home ⇒ exit 非 0 且 JSON 列出缺口项', () => {
  const home = mkTmp('punky-selfcheck-gap-');
  try {
    const r = runSelfcheck(['--home', home, '--json']);
    assert.notEqual(r.status, 0, '缺口态必须 exit 非 0；实测 status=' + String(r.status));
    let doc = null;
    assert.doesNotThrow(() => { doc = JSON.parse(r.stdout); }, '缺口态 stdout 仍须为合法 JSON（机检友好）');
    const gaps = [...(doc.engine?.gaps ?? []), ...(doc.preset?.gaps ?? []), ...(doc.skills?.gaps ?? [])];
  // 已删断言（D 夹具自证）：断言对象为**同文件自建数组**、非生产面，本条属夹具自证；本用例其它断言保留 —— 原文 "assert.ok(gaps.length > 0, '缺口态须列出缺口项；实测 gaps=' + JSON.stringify(gaps)"
    assert.equal(doc.engine.ok, false, '空 home 的 profile manifest 缺失 ⇒ 面① 必为缺口');
    assert.ok(gaps.some((g) => String(g).includes('profile')), '缺口须点名 profile 面：' + JSON.stringify(gaps));
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test('I-6(d) home 显式可注入（`--home` 真生效），且脚本不把 DSH_HOME 当 home 来源', () => {
  // 【批 punky-criteria-trim-20261201 · lane e1-text · F1 改造站点 `:210`/`:211`/`:213`】
  //   原三条是对脚本源码的 grep 级文本断言（`src.includes('--home')` / `!includes('DSH_HOME')` /
  //   `includes('userInfo')`）：注释里出现这几个词就会影响判定，且「文本在场」不等于「行为真如此」。
  //   ⇒ 改为**跑脚本看行为**（与 I-6(b)/(c) 同一手法），用「同一空夹具、只差 DSH_HOME」的成对构造：
  //     ① `--home` 真生效：指向空目录 ⇒ 判缺口（若 `--home` 被忽略，会落回真实 home ⇒ exit 0）；
  //     ② DSH_HOME 不作 home 来源：把它指向**同一个**空目录再跑 ⇒ 仍按真实 home 判 exit 0。
  //   原 `:213`（以 `os.userInfo().homedir` 识别真实 home ⇒ 走只读分支）**不在本条重复构造**：
  //   该面已有行为机检 —— I-6(a) 对真实 home 前后 sha256 全等（零写入）证明只读分支在役，
  //   I-6(b) 对 `--home <tmp>` 证明可写分支在役；本条不再以文本形态冒充该判定。
  const decoy = mkTmp('punky-selfcheck-dshhome-');
  /** 跑一次 `--json` 并解析（解析失败按断言失败计，不静默当空对象）。 */
  const runJson = (args, env) => {
    const r = runSelfcheck(args, env);
    let doc = null;
    assert.doesNotThrow(() => { doc = JSON.parse(r.stdout); },
      'stdout 须为合法 JSON；实测前 300 字符=' + r.stdout.slice(0, 300));
    return doc;
  };
  try {
    // ① `--home` 真生效：JSON.home 必须等于注入目录（而不是任何 home 派生值）。
    const injected = runJson(['--home', decoy, '--json']);
    assert.equal(path.resolve(String(injected.home)), path.resolve(decoy),
      '`--home` 须真生效（JSON.home 须等于注入目录）：实测=' + String(injected.home));

    // ② `DSH_HOME` 不作 home 来源：**同一命令只差 DSH_HOME** 的成对构造 —— 判据是「读数不变」，
    //    不是「必须是某个具体路径」。这一条必须与环境的 home 形状解耦：测试链经
    //    `test/helpers/isolated-home.preload.mjs` 把 `os.homedir()` 重定向到隔离目录（而
    //    `os.userInfo().homedir` 仍是真实主目录）⇒ `mode` 会随宿主环境变化，不构成契约面。
    const base = runJson(['--json']);
    const decoyed = runJson(['--json'], { DSH_HOME: decoy });
    assert.notEqual(path.resolve(String(decoyed.home)), path.resolve(decoy),
      'home 不得取自 DSH_HOME：实测=' + String(decoyed.home));
    assert.equal(decoyed.home, base.home,
      'home 读数不得受 DSH_HOME 影响（须与不带该变量时逐字相同）：base=' + String(base.home) + ' / decoy=' + String(decoyed.home));
  } finally {
    fs.rmSync(decoy, { recursive: true, force: true });
  }
});
