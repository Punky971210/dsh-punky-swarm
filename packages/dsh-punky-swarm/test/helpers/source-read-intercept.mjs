// test/helpers/source-read-intercept.mjs —— **源码读拦截**（判据「不吃源码文本」的可执行反向证明）
//
// ── 它存在的唯一理由（AC-FIX-07②）────────────────────────────────────────────────────
//   「判据不读源码」这件事，用 grep 证明是**自指型机检**（判据文件自身含该字样即假红），
//   用人的承诺证明是空的。唯一可执行的做法是**把读能力关掉**：若判据仍能跑绿，它就没读源码。
//   ⇒ 本装置把 `lib/**/*.js` 的**读取入口**包成「命中即抛」，测试命令带上它仍 exit 0，即为证明。
//
// ── 与 write-intercept 的关系 ────────────────────────────────────────────────────────
//   同床同纪律（见 `test/helpers/write-intercept.mjs`）：装点在 `--import`（preload 时相，
//   早于被测模块与被测测试文件的求值），逐入口包裹、fail-closed、自检必须真跑。
//   区别只在**方向**：那个拦「写出隔离根」，这个拦「读进 lib 源码」。
//
// ── 已知覆盖边界（如实登记，不假装全覆盖）───────────────────────────────────────────
//   · 只包**经公开 `node:fs` 模块对象**的读入口：`readFileSync` / `readFile` / `promises.readFile`
//     / `createReadStream` / 只读模式的 `openSync`。
//   · **必须排除 Node 自身模块加载器**：实测（node v24.18.0）ESM loader 走的是**公开** `fs.readFileSync`
//     （栈 `node:internal/modules/esm/load:41 getSourceSync`）⇒ 不排除就会把「加载被测模块」误判成
//     「判据读源码」，整套测试直接起不来。故按**调用源栈帧**放行 `node:internal/modules/**` 的读取，
//     并单独计入 `loaderReads`（可核，不是静默放过）。
//   · **不包**：`fs.openSync` 拿到 fd 后的 `fs.readSync`（fd 读取不携带路径，无法判定目标）；
//     `internalBinding` 原生路径；`< 0` 类非常规入参（fd / Buffer 路径）按不可判定跳过，不冒充已拦。
//
// ── 三条 fail-closed 纪律 ───────────────────────────────────────────────────────────
//   ① 包根解析不出 / 无可包裹入口 ⇒ preload 非零退出（绝不以「未装上」状态自称已证明）；
//   ② 自检必须**双向**成立：读 `lib/**/*.js` 抛错 **且** 读非 lib 文件不抛 —— 单向自检会把
//      「什么都抛」误判成「装上且有效」；
//   ③ 退出时若仍有未抛出的命中（被被测代码 catch 掉），置非零退出码并打印，不静默放过。

import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveTarget } from './write-intercept.mjs';

const SOURCE_EXT = /\.(?:js|mjs|cjs)$/i;
const READ_OPEN_FLAGS = /^r|r\+/; // `openSync` 只有读/读写模式携带读能力

/** 归一化比较键（Windows 大小写不敏感）。 */
const cmpKey = (p) => {
  const n = path.normalize(path.resolve(p));
  return process.platform === 'win32' ? n.toLowerCase() : n;
};

/**
 * 目标是否落在 `<root>/lib` 下的源码文件。
 * 路径可能是 URL（`new URL('../../package.json', import.meta.url)` 形态）或 fd 数字（不可判定）。
 * @returns {{judgeable:boolean, source:boolean, realPath:string|null}}
 */
function classify(root, rawTarget) {
  let raw = rawTarget;
  if (typeof raw === 'number') return { judgeable: false, source: false, realPath: null };
  if (raw instanceof URL) {
    try { raw = fileURLToPath(raw); } catch { return { judgeable: false, source: false, realPath: null }; }
  }
  if (typeof raw !== 'string' || raw.length === 0) return { judgeable: false, source: false, realPath: null };
  if (Buffer.isBuffer(raw)) return { judgeable: false, source: false, realPath: null };
  const resolved = resolveTarget(raw);
  if (!resolved.ok) return { judgeable: false, source: false, realPath: null };
  const libDir = cmpKey(path.join(root, 'lib'));
  const key = cmpKey(resolved.real);
  const inside = key === libDir || key.startsWith(libDir.endsWith(path.sep) ? libDir : libDir + path.sep);
  return { judgeable: true, source: inside && SOURCE_EXT.test(resolved.real), realPath: resolved.real };
}

/**
 * 本次读取的**直接调用源**（第一个非本装置、也非 `node:fs` 内部封装的栈帧）。
 * 只用于区分「Node 模块加载器在读」与「判据代码在读」——两者都经公开 `fs.readFileSync`（实测）。
 *
 * 为什么要跳过 `node:fs:` 帧：`fs.readFileSync` 内部会调 `fs.openSync`，本装置两条包裹互相嵌套时，
 *   内层（openSync）看到的直接调用者是 `Object.readFileSync (node:fs:445)`，不是真正的业务调用源。
 */
function readOrigin() {
  const stack = String(new Error().stack ?? '');
  for (const raw of stack.split('\n').slice(1)) {
    const frame = raw.trim();
    if (!frame) continue;
    if (frame.includes('source-read-intercept')) continue;   // 本装置自身的帧
    if (/\((?:node:fs|node:fs\/promises):/.test(frame)) continue; // fs 公开 API 的封装帧
    return frame;
  }
  return '';
}

/** Node 模块加载器（ESM / CJS）的内部帧 —— 它的读取属「装对象」，不属「判据读源码」。 */
const LOADER_FRAME = /node:internal\/modules\//;

/**
 * 安装读拦截。
 *
 * @param {object} opts
 * @param {string} opts.root 包根（**必填**；其下 `lib/` 的 `.js|.mjs|.cjs` 视为源码面）
 * @param {boolean} [opts.throwOnViolation=true] 命中即抛（false ⇒ 只记录，供取证）
 * @returns {object} 句柄：`violations` / `loaderReads` / `covered` / `uninstall` / `selfCheck`
 */
export function installSourceReadIntercept(opts = {}) {
  const { root, throwOnViolation = true } = opts;
  if (!root || typeof root !== 'string') {
    throw new Error('source-read-intercept: root 必填（拒绝以空根安装 ⇒ 否则判据读哪儿都不算越界）');
  }
  const rootReal = resolveTarget(root);
  if (!rootReal.ok) {
    throw new Error('source-read-intercept: 包根解析失败（' + rootReal.reason + '）⇒ 拒绝以未解析根安装');
  }
  const pkgRoot = rootReal.real;
  const originals = new Map();
  const violations = [];
  const loaderReads = [];
  const covered = [];
  let inSelfCheck = false;
  let thrown = 0;

  const judge = (api, rawTarget) => {
    const c = classify(pkgRoot, rawTarget);
    if (!c.judgeable || !c.source) return false;
    if (!inSelfCheck) {
      const origin = readOrigin();
      if (LOADER_FRAME.test(origin)) {
        // 模块加载器在读被测模块源码 —— 这是「装载」，不是「判据读源码」。单独留痕，不计越界。
        loaderReads.push({ api, target: c.realPath, origin, pid: process.pid });
        return false;
      }
    }
    violations.push({ api, target: c.realPath, pid: process.pid, kind: 'lib-source-read' });
    if (throwOnViolation) {
      thrown += 1;
      throw new Error('source-read-intercept: 判据读取了 lib 源码（' + api + ' → ' + c.realPath
        + '）—— 判据必须吃函数返回对象，不得吃源码文本（AC-FIX-07②）');
    }
    return true;
  };

  // ── 同步读 ──
  for (const api of ['readFileSync', 'createReadStream']) {
    const original = fs[api];
    if (typeof original !== 'function') continue;
    originals.set('fs.' + api, original);
    fs[api] = function wrapped(...args) { judge('fs.' + api, args[0]); return original.apply(fs, args); };
    covered.push('fs.' + api);
  }
  // 回调式 readFile
  if (typeof fs.readFile === 'function') {
    const original = fs.readFile;
    originals.set('fs.readFile', original);
    fs.readFile = function wrapped(...args) { judge('fs.readFile', args[0]); return original.apply(fs, args); };
    covered.push('fs.readFile');
  }
  // 只读模式的 openSync（写模式由 write-intercept 管；此处只看读能力）
  if (typeof fs.openSync === 'function') {
    const original = fs.openSync;
    originals.set('fs.openSync', original);
    fs.openSync = function wrapped(...args) {
      const flags = String(args[1] ?? 'r');
      if (READ_OPEN_FLAGS.test(flags)) judge('fs.openSync(read)', args[0]);
      return original.apply(fs, args);
    };
    covered.push('fs.openSync(read)');
  }
  // promise 面
  if (typeof fsPromises.readFile === 'function') {
    const original = fsPromises.readFile;
    originals.set('fs.promises.readFile', original);
    fsPromises.readFile = function wrapped(...args) { judge('fs.promises.readFile', args[0]); return original.apply(fsPromises, args); };
    covered.push('fs.promises.readFile');
  }

  return {
    root: pkgRoot,
    violations,
    loaderReads,
    covered,
    originals,
    /** 已抛出次数（`violations.length - thrownThrown` = 被调用方 catch 掉的次数，见 preload 的退出判定）。 */
    thrownCount: () => thrown,
    uninstall() {
      for (const [key, fn] of originals) {
        if (key.startsWith('fs.promises.')) fsPromises[key.slice('fs.promises.'.length)] = fn;
        else fs[key.slice(3)] = fn;
      }
    },
    /**
     * 双向自检（两条都要真跑）：
     *   ① 读一份**确定存在**的 lib 源码 ⇒ 必须命中（count 增 + 抛错文本带本装置标记）；
     *   ② 读一份**确定不在 lib 下**的包内文件（`package.json`）⇒ 必须不命中、不抛。
     * 自检自身产生的命中在返回前**回滚不计**（它是故意触发的）；`inSelfCheck` 期间跳过调用源判定，
     * 否则自检的栈会落在模块加载器帧上而被误判成「装载」（那时自检就永远绿了）。
     */
    selfCheck() {
      const probeSource = path.join(pkgRoot, 'lib', 'tools', 'intervention-throttle-guard.js');
      const probeOther = path.join(pkgRoot, 'package.json');
      const before = violations.length;
      const thrownBefore = thrown;
      inSelfCheck = true;
      let sourceThrew = false;
      try { fs.readFileSync(probeSource, 'utf8'); } catch (e) { sourceThrew = /source-read-intercept/.test(String(e && e.message)); }
      inSelfCheck = false;
      const sourceCaught = violations.length > before;
      violations.length = before; // 自检不计入越界
      thrown = thrownBefore;
      let otherThrew = false;
      try { fs.readFileSync(probeOther, 'utf8'); } catch { otherThrew = true; }
      const otherCaught = violations.length > before;
      violations.length = before;
      return {
        patchTook: covered.length > 0,
        sourceCaughtAndThrew: sourceCaught && sourceThrew,
        nonSourceUntouched: !otherThrew && !otherCaught,
        covered: covered.slice(),
      };
    },
  };
}
