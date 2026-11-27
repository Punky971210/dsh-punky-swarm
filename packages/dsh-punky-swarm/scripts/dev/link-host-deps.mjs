#!/usr/bin/env node
/* punky-swarm 宿主依赖解析源落地（在役工具 · 挂 npm scripts `deps:host:check` / `deps:host:extract` / `pretest`）
 *
 * 解决的问题：本包以裸 specifier 消费宿主内部包（5 项），而本机没有任何现成目录能同时解出 5 项。
 * 本脚本提供两个子命令：
 *   --check            报告「当前解析基」的可用性：逐个解析基 × 5 个 specifier 的 resolve / import 双列读数
 *   --extract-to [dir] 从 app.asar 只读抽取依赖闭包（默认）到**包内相对路径** vendor/host-deps/<tag>/node_modules，并写 MANIFEST.json
 *
 * 判据面（AC-4 / P-3）：**OK 只由 `import()` 决定**（`unionLoad.length === 5`）。
 *   `resolve` 仅作参考列打印，**不参与判绿** —— 可解析 ≠ 可装载（实测反例：asar 抽取目录里
 *   `@deepseek-ai/dsh-tool-executor-native` resolve OK 而 `import()` 抛 ERR_MODULE_NOT_FOUND）。
 *
 * 落点纪律（0w）：
 *   · 默认落点是**包内相对路径**，不涉及真实用户主目录；
 *   · 任何解析到 os.homedir() 之下、且不在 os.tmpdir() 之下的目标，一律拒跑，须 --allow-real-home 显式 opt-in；
 *   · 临时目录是允许的验证落点。
 *
 * 抽什么（实测依据见 audit 批 `exec/link-host-deps.md`）：抽「依赖闭包」而不是「@deepseek-ai 作用域整子树」——
 *   整子树只抽 @deepseek-ai 时 dsh-app-boot 的 `semver` 等根级外部包不在内 ⇒ 实测 4/5；
 *   闭包把根级外部包一并纳入 ⇒ 47 包 / 11.46 MiB 即可 5/5（整子树 320.97 MiB 反而 4/5）。
 *
 * 重抽样契约（AC / E2-4）：落地目录的 MANIFEST 必须与「当前 asar」同坐标（kernelVersion + sourceAsar +
 *   asarSha256）；任一不一致或 MANIFEST 缺失/不可解析 ⇒ STALE ⇒ `--check` exit 1。
 *   asarSha256 比对**默认开启**（覆盖「只篡改 MANIFEST」的场景）；嫌慢可加 --no-sha 跳过该项。
 *
 * 退出码：0 = 5/5 可装载且无 STALE；1 = 有缺口 / 有 STALE；2 = 用法错误 / 落点被拒 / asar 缺失。
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';

// ---------------------------------------------------------------------------
// 常量
// ---------------------------------------------------------------------------
const SPECIFIERS = [
  '@deepseek-ai/cordis',
  '@deepseek-ai/dsh-tools',
  '@deepseek-ai/dsh-app-boot',
  '@deepseek-ai/dsh-tool-executor-native',
  '@deepseek-ai/dsh-scope',
];

// 本机 dsh 发行目录的 app.asar。其它机器用 PSWARM_HOST_ASAR 覆盖（见 usage）。
const DEFAULT_ASAR = process.env.PSWARM_HOST_ASAR || 'D:\\DSH NEXT\\resources\\app.asar';
const UNPACKED_SUFFIX = '.unpacked';
const MANIFEST_NAME = 'MANIFEST.json';
const LANDING_REL = path.join('vendor', 'host-deps');
const SCOPES = ['closure', 'deepseek-scope', 'whole-node-modules'];

// ---------------------------------------------------------------------------
// 参数
// ---------------------------------------------------------------------------
function usage(code = 2) {
  const text = `
link-host-deps · punky-swarm 宿主依赖解析源落地

用法：
  node scripts/dev/link-host-deps.mjs --check [选项]
  node scripts/dev/link-host-deps.mjs --extract-to [<dir>] [选项]

子命令：
  --check                  报告当前解析基可用性（解析基 × 5 specifier 的 resolve / import）
  --extract-to [<dir>]     抽取宿主依赖。给 <dir> 用它；不给则落默认点
                           <packageRoot>/vendor/host-deps/<kernelTag>/node_modules
选项：
  --scope=<s>              closure（默认）| deepseek-scope | whole-node-modules
  --package-root=<dir>     包根目录（默认从脚本位置向上找 package.json）
  --asar=<file>            app.asar 路径（默认 ${DEFAULT_ASAR}；可用 PSWARM_HOST_ASAR 覆盖）
  --host-root=<dir>        额外解析基，可重复（--check 用）
  --no-load                --check 只做 resolve，不做 import 装载（仅诊断用；此时必不判绿）
  --no-sha                 --check 跳过 asar sha256 比对（默认开启；跳过即无法发现「只篡改 MANIFEST」）
  --allow-real-home        允许把落点写进真实用户主目录（默认拒跑）
  --force                  落点已存在且非空时覆盖
  -h, --help               本帮助

退出码：0 = 5/5 可装载且无 STALE；1 = 有缺口 / 有 STALE；2 = 用法错误 / 落点被拒 / asar 缺失
`.trim();
  console.log(text);
  process.exit(code);
}

function parseArgs(argv) {
  const o = {
    check: false,
    extract: false,
    extractTo: null,
    scope: 'closure',
    packageRoot: null,
    asar: DEFAULT_ASAR,
    hostRoots: [],
    load: true,
    allowRealHome: false,
    force: false,
    sha: true, // 默认校验（E2-4：STALE 即 exit 1，含「只篡改 MANIFEST」的场景）
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    const takeValue = () => {
      const eq = a.indexOf('=');
      if (eq !== -1) return a.slice(eq + 1);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) return undefined;
      i += 1;
      return next;
    };
    const key = a.startsWith('--') ? a.split('=')[0] : a;
    switch (key) {
      case '--check': o.check = true; break;
      case '--extract-to': o.extract = true; o.extractTo = a.includes('=') ? takeValue() : takeValue() ?? null; break;
      case '--extract': o.extract = true; break;
      case '--scope': o.scope = takeValue(); break;
      case '--package-root': o.packageRoot = takeValue(); break;
      case '--asar': o.asar = takeValue(); break;
      case '--host-root': { const v = takeValue(); if (v) o.hostRoots.push(v); break; }
      case '--no-load': o.load = false; break;
      case '--no-sha': o.sha = false; break;
      case '--sha': o.sha = true; break; // 兼容旧调用（sha 已是默认）
      case '--allow-real-home': o.allowRealHome = true; break;
      case '--force': o.force = true; break;
      case '-h':
      case '--help': usage(0); break;
      default:
        console.error(`未知参数：${a}`);
        usage(2);
    }
  }
  if (!o.check && !o.extract) usage(2);
  if (o.extract && !SCOPES.includes(o.scope)) {
    console.error(`--scope 非法：${o.scope}（可选 ${SCOPES.join(' | ')}）`);
    process.exit(2);
  }
  return o;
}

// ---------------------------------------------------------------------------
// 落点守卫（0w：真实主页 opt-in）
// ---------------------------------------------------------------------------
function isInside(parent, child) {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

// 目标可能尚不存在：向上找到最近的存在祖先，realpath 后回拼剩余段，供守卫比较。
// 必须用 realpathSync.native：Windows 上 fs.realpathSync 会保留 8.3 短名（C:\Users\ADMINI~1\…），
// 与长名（C:\Users\Administrator\…）混用会让 path.relative 判成「不在其下」⇒ 误拒/漏拒。
const realpathOf = fs.realpathSync.native ?? fs.realpathSync;

function realish(p) {
  const abs = path.resolve(p);
  let cur = abs;
  const tail = [];
  for (let i = 0; i < 32; i += 1) {
    try {
      const real = realpathOf(cur);
      return tail.length ? path.join(real, ...tail.reverse()) : real;
    } catch {
      const up = path.dirname(cur);
      if (up === cur) return abs;
      tail.push(path.basename(cur));
      cur = up;
    }
  }
  return abs;
}

function guardLanding(target) {
  const abs = path.resolve(target);
  const cmp = realish(abs);
  const home = realish(os.homedir());
  const tmp = realish(os.tmpdir());
  if (isInside(tmp, cmp)) return { abs, guarded: false, why: 'temp-dir' };
  if (isInside(home, cmp)) return { abs, guarded: true, why: 'real-home' };
  return { abs, guarded: false, why: 'outside-home' };
}

// ---------------------------------------------------------------------------
// 包根 / kernel 坐标
// ---------------------------------------------------------------------------
function findPackageRoot(explicit) {
  if (explicit) {
    const abs = path.resolve(explicit);
    if (!fs.existsSync(path.join(abs, 'package.json'))) {
      console.error(`--package-root 不是包根（缺 package.json）：${abs}`);
      process.exit(2);
    }
    return abs;
  }
  // 从脚本位置向上找第一个带 package.json 的目录
  let cur = path.dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 8; i += 1) {
    if (fs.existsSync(path.join(cur, 'package.json'))) return cur;
    const up = path.dirname(cur);
    if (up === cur) break;
    cur = up;
  }
  console.error('找不到包根（向上 8 层无 package.json）；请显式 --package-root=<dir>');
  process.exit(2);
}

// ---------------------------------------------------------------------------
// asar 只读访问层
// ---------------------------------------------------------------------------
function openAsar(asarPath) {
  if (!fs.existsSync(asarPath)) {
    console.error(`asar 不存在：${asarPath}`);
    console.error('  本机 dsh 发行目录的 app.asar 路径请用 --asar=<file> 或环境变量 PSWARM_HOST_ASAR 指定。');
    process.exit(2);
  }
  const fd = fs.openSync(asarPath, 'r');
  const fileSize = fs.statSync(asarPath).size;
  const head = Buffer.alloc(16);
  fs.readSync(fd, head, 0, 16, 0);
  const payload1 = head.readUInt32LE(0);
  const headerPickleSize = head.readUInt32LE(4);
  const pickle2Payload = head.readUInt32LE(8);
  const strLen = head.readUInt32LE(12);
  const align4 = (n) => Math.ceil(n / 4) * 4;
  const headerBuf = Buffer.alloc(strLen);
  fs.readSync(fd, headerBuf, 0, strLen, 16);
  const header = JSON.parse(headerBuf.toString('utf8'));
  const dataBase = 8 + headerPickleSize;
  const selfCheck = {
    payload1Is4: payload1 === 4,
    pickle2Aligned: pickle2Payload === align4(4 + strLen),
    headerSizeConsistent: headerPickleSize === 4 + pickle2Payload,
    indexParsed: Boolean(header.files),
  };

  let maxEnd = 0;
  (function walk(n) {
    if (n.files) { for (const k of Object.keys(n.files)) walk(n.files[k]); return; }
    const off = Number(n.offset);
    if (Number.isFinite(off)) maxEnd = Math.max(maxEnd, off + Number(n.size ?? 0));
  })(header);
  selfCheck.sliceBoundsClose = dataBase + maxEnd === fileSize;

  const api = {
    asarPath,
    fileSize,
    header,
    dataBase,
    selfCheck,
    nodeAt(segs) {
      let cur = header;
      for (const s of segs) {
        if (!cur.files || !cur.files[s]) return null;
        cur = cur.files[s];
      }
      return cur;
    },
    read(node) {
      if (!Number.isFinite(Number(node.offset))) return null; // unpacked
      const buf = Buffer.alloc(Number(node.size));
      if (buf.length) fs.readSync(fd, buf, 0, buf.length, dataBase + Number(node.offset));
      return buf;
    },
    readJson(node) {
      const b = api.read(node);
      return b ? JSON.parse(b.toString('utf8')) : null;
    },
    close() { try { fs.closeSync(fd); } catch { /* noop */ } },
  };
  return api;
}

function readRootPackageJson(asar) {
  const node = asar.nodeAt(['package.json']);
  if (!node) return null;
  const pj = asar.readJson(node);
  return pj ? { name: pj.name, version: pj.version } : null;
}

// 根级 node_modules 的包名 → index segs（含 @scope/pkg 与裸名）
function buildRootPackageMap(asar) {
  const map = new Map();
  const nm = asar.nodeAt(['node_modules']);
  if (!nm || !nm.files) return map;
  for (const key of Object.keys(nm.files)) {
    const entry = nm.files[key];
    if (key.startsWith('@')) {
      for (const name of Object.keys(entry.files ?? {})) map.set(`${key}/${name}`, ['node_modules', key, name]);
    } else if (entry.files) {
      map.set(key, ['node_modules', key]);
    }
  }
  return map;
}

function statSubtree(asar, segs) {
  const st = { files: 0, bytes: 0, unpackedFiles: 0, unpackedBytes: 0 };
  const node = asar.nodeAt(segs);
  if (!node) return st;
  (function walk(n) {
    if (n.files) { for (const k of Object.keys(n.files)) walk(n.files[k]); return; }
    const sz = Number(n.size ?? 0);
    if (Number.isFinite(Number(n.offset))) { st.files += 1; st.bytes += sz; }
    else { st.unpackedFiles += 1; st.unpackedBytes += sz; }
  })(node);
  return st;
}

// ---------------------------------------------------------------------------
// 依赖闭包（deps ∪ peerDeps ∪ optionalDeps，逐层求闭包）
// ---------------------------------------------------------------------------
function computeClosure(asar, specs) {
  const rootMap = buildRootPackageMap(asar);
  const closure = new Map();
  const unresolved = new Map();
  const queue = [];

  const resolveFrom = (pkgSegs, name) => {
    const local = [...pkgSegs, 'node_modules', ...name.split('/')];
    if (asar.nodeAt(local)) return local;
    return rootMap.get(name) ?? null;
  };

  for (const spec of specs) {
    const segs = rootMap.get(spec);
    if (!segs) { unresolved.set(spec, ['(specifier 不在 asar 根 node_modules)']); continue; }
    if (!closure.has(spec)) { closure.set(spec, segs); queue.push(spec); }
  }
  while (queue.length) {
    const name = queue.shift();
    const segs = closure.get(name);
    const pjNode = asar.nodeAt([...segs, 'package.json']);
    const pj = pjNode ? asar.readJson(pjNode) : null;
    if (!pj) continue;
    const deps = { ...(pj.dependencies ?? {}), ...(pj.peerDependencies ?? {}), ...(pj.optionalDependencies ?? {}) };
    for (const dep of Object.keys(deps)) {
      if (closure.has(dep)) continue;
      const found = resolveFrom(segs, dep);
      if (!found) {
        if (!unresolved.has(dep)) unresolved.set(dep, []);
        unresolved.get(dep).push(name);
        continue;
      }
      closure.set(dep, found);
      queue.push(dep);
    }
  }
  return { closure, unresolved };
}

// ---------------------------------------------------------------------------
// 抽取
// ---------------------------------------------------------------------------
function makeExtractor(asar) {
  const unpackedDir = asar.asarPath + UNPACKED_SUFFIX;
  const stats = { files: 0, bytes: 0, unpackedFiles: 0, unpackedBytes: 0, missingUnpacked: [], links: 0 };

  function extract(segs, dest) {
    const node = asar.nodeAt(segs);
    if (!node) return;
    if (node.link) { stats.links += 1; return; } // asar 实测 link 条目 = 0，防御分支
    if (node.files) {
      for (const k of Object.keys(node.files)) extract([...segs, k], path.join(dest, k));
      return;
    }
    if (!Number.isFinite(Number(node.offset))) {
      // unpacked：内容在 <asar>.unpacked 侧，按 index 同构相对路径复制
      const src = path.join(unpackedDir, ...segs);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      if (fs.existsSync(src)) {
        fs.copyFileSync(src, dest);
        stats.unpackedFiles += 1;
        stats.unpackedBytes += fs.statSync(dest).size;
      } else {
        // 显式记账：不静默跳过，否则会产出「缺文件却看起来成功」的伪包
        stats.missingUnpacked.push(segs.join('/'));
      }
      return;
    }
    const buf = asar.read(node);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, buf);
    stats.files += 1;
    stats.bytes += buf.length;
  }
  return { extract, stats };
}

function dirStat(dir) {
  const st = { files: 0, bytes: 0 };
  if (!fs.existsSync(dir)) return st;
  (function walk(p) {
    for (const e of fs.readdirSync(p, { withFileTypes: true })) {
      const q = path.join(p, e.name);
      if (e.isDirectory()) walk(q);
      else { st.files += 1; st.bytes += fs.statSync(q).size; }
    }
  })(dir);
  return st;
}

function sha256Of(file) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    fs.createReadStream(file)
      .on('data', (c) => h.update(c))
      .on('end', () => resolve(h.digest('hex')))
      .on('error', reject);
  });
}

// ---------------------------------------------------------------------------
// 解析基检测：resolve + import 双列（判绿只看 L 列）
// ---------------------------------------------------------------------------
async function probeBase(baseDir, { load }) {
  const row = { base: baseDir, exists: fs.existsSync(baseDir), resolve: {}, load: {} };
  if (!row.exists) {
    for (const s of SPECIFIERS) { row.resolve[s] = { ok: false, code: 'BASE_MISSING' }; row.load[s] = { ok: false, code: 'BASE_MISSING' }; }
    return row;
  }
  const anchor = path.join(baseDir, '__link_host_deps_anchor.cjs');
  let req;
  try {
    req = createRequire(pathToFileURL(anchor).href);
  } catch (e) {
    for (const s of SPECIFIERS) { row.resolve[s] = { ok: false, code: 'ANCHOR_FAIL' }; row.load[s] = { ok: false, code: 'ANCHOR_FAIL' }; }
    return row;
  }
  for (const spec of SPECIFIERS) {
    let resolved;
    try {
      resolved = req.resolve(spec);
      row.resolve[spec] = { ok: true, path: resolved };
    } catch (e) {
      row.resolve[spec] = { ok: false, code: e.code ?? e.message };
      row.load[spec] = { ok: false, code: 'NOT_RESOLVED' };
      continue;
    }
    if (!load) { row.load[spec] = { ok: null, code: 'SKIPPED' }; continue; }
    try {
      const m = await import(pathToFileURL(resolved).href);
      row.load[spec] = { ok: true, exports: Object.keys(m).length };
    } catch (e) {
      row.load[spec] = { ok: false, code: e.code ?? 'ERR', message: String(e.message).split('\n')[0] };
    }
  }
  return row;
}

function shortName(spec) { return spec.replace('@deepseek-ai/', ''); }

function renderMatrix(rows) {
  const head = ['解析基', ...SPECIFIERS.map(shortName)];
  const widths = head.map((h, i) => Math.max(
    h.length,
    ...rows.map((r) => (i === 0 ? r.label.length : 0)),
    4,
  ));
  const pad = (s, w) => s + ' '.repeat(Math.max(0, w - [...s].reduce((n, c) => n + (c.charCodeAt(0) > 127 ? 2 : 1), 0)));
  const line = (cells) => cells.map((c, i) => pad(String(c), widths[i])).join('  ');
  console.log(line(head));
  console.log(widths.map((w) => '-'.repeat(w)).join('  '));
  for (const r of rows) {
    const cells = [r.label];
    for (const spec of SPECIFIERS) {
      const res = r.resolve[spec];
      const ld = r.load[spec];
      if (!res) { cells.push('?'); continue; }
      if (!res.ok) { cells.push('R✘'); continue; }
      if (ld?.ok === true) cells.push('R✔ L✔');
      else if (ld?.ok === null) cells.push('R✔ L⏭');
      else cells.push('R✔ L✘'); // 关键形态：可解但装载失败（伪解）
    }
    console.log(line(cells));
  }
}

// ---------------------------------------------------------------------------
// 主流程
// ---------------------------------------------------------------------------
const opts = parseArgs(process.argv.slice(2));
const packageRoot = findPackageRoot(opts.packageRoot);
const asar = openAsar(opts.asar);
const rootPkg = readRootPackageJson(asar);
const kernelVersion = rootPkg ? `${rootPkg.name}@${rootPkg.version}` : 'unknown';
const kernelTag = kernelVersion.replace(/[^A-Za-z0-9._-]+/g, '-');
const landingDefault = path.join(packageRoot, LANDING_REL, kernelTag, 'node_modules');

if (opts.check) {
  console.log('=== link-host-deps --check ===');
  console.log(`asar                 : ${asar.asarPath}  (${asar.fileSize} B)`);
  console.log(`asar 结构自校验      : ${Object.entries(asar.selfCheck).map(([k, v]) => `${k}=${v ? 'PASS' : 'FAIL'}`).join(' ')}`);
  console.log(`kernel 坐标          : ${kernelVersion}`);
  console.log(`包根                 : ${packageRoot}`);
  console.log(`默认落点             : ${landingDefault}`);
  const envRoots = (process.env.PSWARM_HOST_NODE_MODULES ?? '').split(/[;]/).filter(Boolean);
  console.log(`env 解析基           : ${envRoots.length ? envRoots.join(' ; ') : '(unset)'}`);
  // 只算一次：261 MiB asar 的 sha256 约 0.55 s，重抽样契约段复用本值（原先两处各算一遍 = 白等一倍）。
  const curSha = opts.sha ? await sha256Of(asar.asarPath) : null;
  if (curSha) console.log(`asar sha256          : ${curSha}`);

  // 已有落地目录
  const landingsRoot = path.join(packageRoot, LANDING_REL);
  const existing = fs.existsSync(landingsRoot)
    ? fs.readdirSync(landingsRoot, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => path.join(landingsRoot, e.name))
    : [];

  // 重抽样契约：落地目录的 MANIFEST 必须与「当前 asar」同坐标，否则视为 stale
  const staleLandings = [];
  if (existing.length) {
    console.log('\n--- 重抽样契约（landing MANIFEST vs 当前 asar） ---');
    for (const d of existing) {
      const mf = path.join(d, 'node_modules', MANIFEST_NAME);
      if (!fs.existsSync(mf)) { console.log(`  ${d}: MANIFEST 缺失 ⇒ STALE（须重新 --extract-to --force）`); staleLandings.push(d); continue; }
      let m;
      try { m = JSON.parse(fs.readFileSync(mf, 'utf8').replace(/^\uFEFF/, '')); } catch { console.log(`  ${d}: MANIFEST 不可解析 ⇒ STALE`); staleLandings.push(d); continue; }
      const kernelSame = m.kernelVersion === kernelVersion;
      const asarSame = m.sourceAsar === asar.asarPath;
      const shaSame = curSha ? m.asarSha256 === curSha : null;
      const verdict = kernelSame && asarSame && (shaSame === null || shaSame) ? 'FRESH' : 'STALE';
      if (verdict === 'STALE') staleLandings.push(d);
      console.log(`  ${d}`);
      console.log(`    manifest kernelVersion = ${m.kernelVersion}  [${kernelSame ? 'PASS' : 'STALE'}]  (当前 ${kernelVersion})`);
      console.log(`    manifest sourceAsar    = ${m.sourceAsar}  [${asarSame ? 'PASS' : 'STALE'}]`);
      console.log(`    manifest asarSha256    = ${m.asarSha256}  [${shaSame === null ? '未校验（加 --sha / 去掉 --no-sha 校验）' : shaSame ? 'PASS' : 'STALE'}]`);
      console.log(`    extractedAt            = ${m.extractedAt}   packages=${m.stats?.packages ?? m.packages?.length ?? '?'}`);
      if (Array.isArray(m.stats?.missingUnpacked) && m.stats.missingUnpacked.length) {
        console.log(`    unpacked 缺席         = ${m.stats.missingUnpacked.length} 条（已记账，见 MANIFEST.stats.missingUnpacked）`);
      }
      console.log(`    ⇒ ${verdict}`);
    }
  } else {
    console.log('\n--- 重抽样契约 ---\n  (无落地目录)');
  }

  const bases = [];
  bases.push({ label: 'pkg-node_modules', dir: packageRoot });
  envRoots.forEach((r, i) => bases.push({ label: `env-host-root#${i}`, dir: r }));
  opts.hostRoots.forEach((r, i) => bases.push({ label: `opt-host-root#${i}`, dir: r }));
  existing.forEach((d, i) => bases.push({ label: `landing#${i}`, dir: path.join(d, 'node_modules') }));

  console.log('\n--- 解析基 × 5 specifier（R=resolve L=import；判绿只看 L） ---');
  const rows = [];
  for (const b of bases) {
    const row = await probeBase(b.dir, { load: opts.load });
    row.label = b.label;
    rows.push(row);
  }
  renderMatrix(rows);

  console.log('\n--- 逐基明细 ---');
  for (const r of rows) {
    console.log(`  ${r.label}  (${r.base})  exists=${r.exists}`);
    for (const spec of SPECIFIERS) {
      const res = r.resolve[spec];
      const ld = r.load[spec];
      const a = res?.ok ? `R✔ ${res.path}` : `R✘ ${res?.code}`;
      const b = ld?.ok === true ? `L✔ exports=${ld.exports}` : ld?.ok === null ? 'L⏭ skipped' : `L✘ ${ld?.code}${ld?.message ? ' — ' + ld.message : ''}`;
      console.log(`    ${shortName(spec)}: ${a}  |  ${b}`);
    }
  }

  // 结论：union 覆盖（多根叠加语义 = 逐根首命中）。**OK 判据只认 unionLoad**（AC-4 / P-3）。
  const unionResolve = SPECIFIERS.filter((s) => rows.some((r) => r.resolve[s]?.ok));
  const unionLoad = SPECIFIERS.filter((s) => rows.some((r) => r.load[s]?.ok === true));
  const missingResolve = SPECIFIERS.filter((s) => !unionResolve.includes(s));
  const missingLoad = SPECIFIERS.filter((s) => !unionLoad.includes(s));
  console.log('\n--- 结论 ---');
  console.log(`resolve 覆盖 : ${unionResolve.length}/5（仅参考列，不判绿）${missingResolve.length ? `  缺口：${missingResolve.map(shortName).join(', ')}` : ''}`);
  console.log(`import  覆盖 : ${unionLoad.length}/5${missingLoad.length ? `  缺口：${missingLoad.map(shortName).join(', ')}` : ''}`);
  const staleNote = staleLandings.length ? `（${staleLandings.length} 个落地目录 STALE）` : '';
  const verdict = unionLoad.length === 5 && staleLandings.length === 0
    ? 'OK（5/5 可装载且 MANIFEST 与当前 asar 同坐标）'
    : `GAP${staleNote}（须抽取落地：npm run deps:host:extract）`;
  console.log(`verdict      : ${verdict}`);
  if (staleLandings.length) {
    console.log(`重抽样       : ${staleLandings.length} 个落地目录 STALE ⇒ 须 npm run deps:host:extract（含 --force）重新抽样`);
  }
  if (!opts.load) console.log('提示         : --no-load 下 L 列被跳过 ⇒ 本判据不可能判绿（AC-4：禁 resolve 判绿）');
  const ok = unionLoad.length === 5 && staleLandings.length === 0;
  asar.close();
  process.exit(ok ? 0 : 1);
}

// ---- 抽取 ----
const rawTarget = opts.extractTo
  ? (path.isAbsolute(opts.extractTo) ? opts.extractTo : path.join(packageRoot, opts.extractTo))
  : landingDefault;
const target = path.join(rawTarget, path.basename(rawTarget) === 'node_modules' ? '' : 'node_modules');
const guard = guardLanding(target);
if (guard.guarded && !opts.allowRealHome) {
  console.error(`[拒绝] 落点位于真实用户主目录：${guard.abs}`);
  console.error(`       （home=${os.homedir()}）默认拒跑；确认要写请显式加 --allow-real-home。`);
  console.error('       验证请改用临时目录，例如：--extract-to %TEMP%\\pswarm-host-deps');
  asar.close();
  process.exit(2);
}

console.log('=== link-host-deps --extract-to ===');
console.log(`asar          : ${asar.asarPath}  (${asar.fileSize} B)`);
console.log(`kernel 坐标   : ${kernelVersion}`);
console.log(`scope         : ${opts.scope}`);
console.log(`落点          : ${guard.abs}  [${guard.why}${guard.guarded ? ' · 已 --allow-real-home 放行' : ''}]`);

if (fs.existsSync(guard.abs) && fs.readdirSync(guard.abs).length > 0 && !opts.force) {
  console.error(`[拒绝] 落点已存在且非空：${guard.abs}；确认覆盖请加 --force`);
  asar.close();
  process.exit(2);
}

// 选抽取单元
let units; // [{ name, segs }]
let unresolved = new Map();
if (opts.scope === 'closure') {
  const r = computeClosure(asar, SPECIFIERS);
  unresolved = r.unresolved;
  units = [...r.closure].map(([name, segs]) => ({ name, segs }));
} else if (opts.scope === 'deepseek-scope') {
  const map = buildRootPackageMap(asar);
  units = [...map].filter(([name]) => name.startsWith('@deepseek-ai/')).map(([name, segs]) => ({ name, segs }));
} else {
  const map = buildRootPackageMap(asar);
  units = [...map].map(([name, segs]) => ({ name, segs }));
}

const extractor = makeExtractor(asar);
const t0 = Date.now();
for (const u of units) {
  extractor.extract(u.segs, path.join(guard.abs, ...u.name.split('/')));
}
const ms = Date.now() - t0;
const onDisk = dirStat(guard.abs);

// 逐包版本（供 MANIFEST）
const packages = units.map((u) => {
  const pjNode = asar.nodeAt([...u.segs, 'package.json']);
  const pj = pjNode ? asar.readJson(pjNode) : null;
  const st = statSubtree(asar, u.segs);
  return {
    name: u.name,
    version: pj?.version ?? null,
    files: st.files + st.unpackedFiles,
    bytes: st.bytes + st.unpackedBytes,
    unpacked: st.unpackedFiles,
  };
}).sort((a, b) => a.name.localeCompare(b.name));

// MANIFEST 三键（kernelVersion / sourceAsar / asarSha256）+ packages —— 缺任一即 `--check` 判 STALE。
const asarSha256 = await sha256Of(asar.asarPath);
const manifest = {
  sourceAsar: asar.asarPath,
  asarSha256,
  kernelVersion,
  extractedAt: new Date().toISOString(),
  packages,
  scope: opts.scope,
  specifiers: SPECIFIERS,
  stats: {
    packages: packages.length,
    files: onDisk.files,
    bytes: onDisk.bytes,
    unpackedFiles: extractor.stats.unpackedFiles,
    missingUnpacked: extractor.stats.missingUnpacked,
    asarSliceFiles: extractor.stats.files,
    elapsedMs: ms,
  },
  unresolved: [...unresolved.entries()].map(([name, from]) => ({ name, requiredBy: from })),
  asarSelfCheck: asar.selfCheck,
};
fs.writeFileSync(path.join(guard.abs, MANIFEST_NAME), JSON.stringify(manifest, null, 2), 'utf8');

console.log(`抽取完成      : ${packages.length} 包 / ${onDisk.files} 文件 / ${(onDisk.bytes / 1048576).toFixed(2)} MiB / ${ms} ms`);
console.log(`unpacked 侧   : ${extractor.stats.unpackedFiles} 文件已从 ${asar.asarPath}${UNPACKED_SUFFIX} 复制`);
if (extractor.stats.missingUnpacked.length) {
  console.log(`unpacked 缺席 : ${extractor.stats.missingUnpacked.length} 条（已记账，不静默跳过）`);
}
if (unresolved.size) console.log(`不可解析依赖  : ${unresolved.size} 条（多为跨平台 optionalDependencies）`);
console.log(`MANIFEST      : ${path.join(guard.abs, MANIFEST_NAME)}`);
asar.close();

// 抽取后自证：从落点装载 5 个 specifier（判据只认 import）
const verify = await probeBase(guard.abs, { load: true });
if (verify.exists) verify.label = 'landing';
console.log('\n--- 落点自证（resolve + import；判绿只看 import） ---');
renderMatrix([verify]);
const okCount = SPECIFIERS.filter((s) => verify.load[s]?.ok === true).length;
const gap = SPECIFIERS.filter((s) => verify.load[s]?.ok !== true);
console.log(`落点装载      : ${okCount}/5${gap.length ? `  缺口：${gap.map(shortName).join(', ')}` : ''}`);
if (gap.length) {
  for (const s of gap) console.log(`  ${shortName(s)}: ${verify.load[s]?.code} — ${verify.load[s]?.message ?? ''}`);
}
console.log(`\nverdict       : ${okCount === 5 ? 'OK（5/5 可装载）' : 'GAP'}`);
process.exit(okCount === 5 ? 0 : 1);
