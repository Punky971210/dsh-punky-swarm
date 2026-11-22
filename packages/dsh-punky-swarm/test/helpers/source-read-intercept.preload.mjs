// test/helpers/source-read-intercept.preload.mjs —— 读拦截的**安装点**（preload 时相）
//
// 用法（串在隔离 preload **之后**，顺序即 argv 顺序）：
//   node --import ./test/helpers/isolated-home.preload.mjs \
//        --import ./test/helpers/source-read-intercept.preload.mjs \
//        --test test/intervention-throttle-skip-why.test.js
//
// 契约（环境变量）：
//   PUNKY_SRC_READ_ROOT   包根（缺省：从 cwd 向上找同时含 `package.json` 与 `lib/` 的目录）
//   PUNKY_SRC_READ_THROW  缺省 1 ⇒ 命中即抛；置 0 ⇒ 只记录（取证用，不作证明）
//
// fail-closed（四条，禁静默）：
//   ① 包根解析不出 ⇒ 非零退出；
//   ② 无可包裹入口 ⇒ 非零退出；
//   ③ 自检任一方向不成立（该抛的不抛 / 不该抛的抛了）⇒ 非零退出；
//   ④ 退出时仍有**未抛出的命中**（被被测代码 catch 掉）⇒ 置非零退出码并在 stderr 点名 ——
//      否则「拦了但没人看见」会静默退化成又一个假绿源。

import fs from 'node:fs';
import path from 'node:path';
import { installSourceReadIntercept } from './source-read-intercept.mjs';

function abort(reason) {
  process.stderr.write('[source-read-intercept.preload] 读拦截前置失败：' + reason + '\n');
  process.stderr.write('[source-read-intercept.preload] 进程终止（拒绝以未拦截状态自称「判据不读源码」）\n');
  process.exit(1);
}

/** 从 `start` 向上找到第一个同时含 `package.json` 与 `lib/` 的目录。 */
function findPackageRoot(start) {
  let cursor = path.resolve(start);
  for (let i = 0; i < 32; i += 1) {
    try {
      if (fs.existsSync(path.join(cursor, 'package.json')) && fs.existsSync(path.join(cursor, 'lib'))) return cursor;
    } catch { /* 继续向上 */ }
    const parent = path.dirname(cursor);
    if (parent === cursor) break;
    cursor = parent;
  }
  return '';
}

const declared = (process.env.PUNKY_SRC_READ_ROOT ?? '').trim();
const root = declared || findPackageRoot(process.cwd());
if (!root) abort('未声明 PUNKY_SRC_READ_ROOT 且从 cwd 向上找不到含 package.json + lib/ 的包根（cwd=' + process.cwd() + '）');

const throwOnViolation = !/^(0|false|off|no)$/i.test((process.env.PUNKY_SRC_READ_THROW ?? '1').trim());

let handle;
try {
  handle = installSourceReadIntercept({ root, throwOnViolation });
} catch (e) {
  abort('安装失败：' + String(e && e.message));
}
if (!handle || !Array.isArray(handle.covered) || handle.covered.length === 0) abort('包裹清单为空（无可包裹入口）');

const selfCheck = handle.selfCheck();
if (!selfCheck.sourceCaughtAndThrew) abort('自检①不成立：读 lib 源码未被拦截并抛错（拦截不可信）');
if (!selfCheck.nonSourceUntouched) abort('自检②不成立：读非 lib 文件被误拦（拦截过度 ⇒ 不可用于判别）');

process.stderr.write('[source-read-intercept.preload] 已装上 · root=' + handle.root
  + ' · 入口=' + handle.covered.join(',')
  + ' · 自检①通过（lib 源码读取即抛）· 自检②通过（非 lib 读取不受影响）\n');

process.on('exit', (code) => {
  const n = handle.violations.length;
  const thrown = handle.thrownCount();
  const swallowed = n - thrown;
  process.stderr.write('[source-read-intercept.preload] 退出 code=' + code
    + ' · 判据侧命中=' + n + '（已抛=' + thrown + ' · 被吞=' + swallowed + ')'
    + ' · 装载器侧读取（已放行）=' + handle.loaderReads.length + '\n');
  if (swallowed > 0) {
    process.stderr.write('[source-read-intercept.preload] 有 ' + swallowed + ' 次 lib 源码读取被调用方 catch 掉'
      + '（抛出后无人看见）⇒ 判据面不干净：' + JSON.stringify(handle.violations.slice(0, 5)) + '\n');
    process.exitCode = 1;
  }
});
