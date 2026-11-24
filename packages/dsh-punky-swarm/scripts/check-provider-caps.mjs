#!/usr/bin/env node
// 只读机检：宿主 provider 能力位契约表（`lib/assembly/provider-caps.js`）与**宿主实现面**的一致性。
//
// 用法：
//   node scripts/check-provider-caps.mjs                  人读输出（缺省表 = 契约表单点）
//   node scripts/check-provider-caps.mjs --json           机读输出 { ok, failures, checked }
//   node scripts/check-provider-caps.mjs --selftest       判别力自证（1 正例 + 4 反例，逐条真跑判据）
//   node scripts/check-provider-caps.mjs --table=<path>   覆写被测表（负控用；.json 或导出 PROVIDER_CAPS 的 .js/.mjs）
//
// 退出码（与本仓 `scripts/check-vocab-counts.mjs` / `scripts/evidence-guard.mjs` 同约定）：
//   0 = 全绿；1 = 有缺口（逐条打印 gap）；2 = 参数或用法错、或被判仓面不在场（无法判定**不得**冒充 0 或 1）。
//
// 三条判据（逐条真跑，不写任何期望数值）：
//   C-1 表项形态 + `caps.*` 探针在场：key 唯一非空 / probe 形态合法 / onUnavailable 在闭集 /
//       `caps.<key>` 的 `<key>` 必须在 `lib/provider-dsh/**` 里以 `caps.<key>` 真实出现（运行期枚举，禁写死名单）。
//   C-2 `host.*` 探针的证据：必带 `probeEvidence = { file, symbol }`，且 `symbol` 在该 `file` 文本里命中
//       （两侧去空白后子串匹配，容忍跨行与引号内空格）。
//   C-3 `consumers` 在场：非空数组，逐项（`#symbol` 后缀只校文件那半）解析到包内真实文件。
//
// 纪律：本件只判「表与实况是否一致」，不判表内容是否合理（那是人审面）；除 `--table` 指向的件外零写入。

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');

const COLUMNS = ['required', 'optional'];
const ON_UNAVAILABLE = new Set(['throw', 'reject', 'degrade-with-hint']);
const CAP_PROBE_RE = /^caps\.([A-Za-z_][A-Za-z0-9_]*)$/;
const HOST_PROBE_RE = /^host\.[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*$/;
// 真实读取面（两种形态都算「有真实读取」，**都是代码位**，不认注释里的提及）：
//   ① 能力位快照直读 `caps.<key>`（左界排除 `-`/词字符：否则文件名 `provider-caps.js` 会把 `js` 当成键）；
//   ② 经契约表收口后的表读 `contractOf('<key>')`（R-3 把 `depthVia` 的唯一一处 `caps.depthLimit` 收进了
//      `readoutOf`，此后 provider 侧不再有该字面量 —— 本判据的**意图**是「表声明的键必须真有读取路径」，
//      收口本身就是那条路径，故两形态取并集；注入一个谁都不读的键仍必红）。
const CAPS_READ_RE = /(?<![\w$-])caps\.([A-Za-z_][A-Za-z0-9_]*)/g;
const TABLE_READ_RE = /contractOf\(\s*'([A-Za-z_][A-Za-z0-9_]*)'\s*\)/g;
const SCAN_SKIP_DIRS = new Set(['node_modules', '.git', 'out']);

const USAGE = [
  '用法: node scripts/check-provider-caps.mjs [--json] [--selftest] [--table=<path>]',
  '  --json           机读输出 { ok, failures, checked }',
  '  --selftest       判别力自证：1 正例 + 4 反例（C-1 键不在场 / C-2 证据悬空 / C-3 文件不在场 / 闭集外取值）',
  '  --table=<path>   覆写被测表（.json，或导出 PROVIDER_CAPS 的 .js/.mjs）',
  '  -h, --help       打印本用法',
  '退出码: 0 全绿 / 1 有缺口 / 2 参数或用法错、或被判仓面不在场',
].join('\n');

function fail(msg) {
  process.stderr.write(`[caps] usage error: ${msg}\n`);
  process.stderr.write(`[caps] usage: ${USAGE.split('\n')[0]}\n`);
  process.exit(2);
}

function parseArgs(argv) {
  const out = { json: false, selftest: false, table: null, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '-h' || a === '--help') { out.help = true; continue; }
    if (a === '--json') { out.json = true; continue; }
    if (a === '--selftest') { out.selftest = true; continue; }
    if (a === '--table') {
      const v = argv[i + 1];
      if (typeof v !== 'string' || v.startsWith('--')) return { error: '--table 缺值' };
      out.table = v;
      i += 1;
      continue;
    }
    if (a.startsWith('--table=')) { out.table = a.slice('--table='.length); continue; }
    return { error: `未知参数: ${a}` };
  }
  return { args: out };
}

/** 包根相对路径 → 绝对路径（逐段 split 后 join，避免把仓内路径当字面量读）。 */
function absOf(rel) {
  return path.join(ROOT, ...String(rel).split('/'));
}

/** 递归枚举文件（跳过依赖 / VCS / 产物目录与 dotfile；dotfile 排除用于容忍同目录临时副本）。 */
function walkFiles(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue;
    const child = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (SCAN_SKIP_DIRS.has(e.name)) continue;
      walkFiles(child, out);
    } else out.push(child);
  }
  return out;
}

/** `lib/provider-dsh/**` 里真实出现的能力位读取面（运行期枚举）：直读键集 + 表读键集。 */
function capsEvidenceOf(providerDir) {
  const direct = new Set();
  const viaTable = new Set();
  for (const abs of walkFiles(providerDir, [])) {
    let text;
    try { text = fs.readFileSync(abs, 'utf8'); } catch { continue; }
    CAPS_READ_RE.lastIndex = 0;
    let m;
    while ((m = CAPS_READ_RE.exec(text)) !== null) direct.add(m[1]);
    TABLE_READ_RE.lastIndex = 0;
    while ((m = TABLE_READ_RE.exec(text)) !== null) viaTable.add(m[1]);
  }
  return { direct, viaTable, union: new Set([...direct, ...viaTable]) };
}

const squeezed = (s) => String(s).replace(/\s+/g, '');

/**
 * 三条判据的唯一实现（正跑与 `--selftest` 共用，禁第二套）。
 * @returns {{failures: Array<{check: string, detail: string}>, checked: object}}
 */
export function verifyTable(table, opts = {}) {
  const capsKeys = opts.capsEvidence?.union ?? new Set();
  const failures = [];
  const seenKeys = new Set();
  let entries = 0;
  let probes = 0;
  let consumerRefs = 0;

  const gap = (check, detail) => failures.push({ check, detail });

  for (const col of COLUMNS) {
    const list = table?.[col];
    if (!Array.isArray(list)) { gap('C-1', `表缺少数组栏 \`${col}\``); continue; }
    for (let i = 0; i < list.length; i += 1) {
      const entry = list[i];
      const where = `${col}[${i}]`;
      entries += 1;
      if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
        gap('C-1', `${where} 不是对象（实得 ${JSON.stringify(entry)}）`);
        continue;
      }

      // ── key：唯一非空 ──
      if (typeof entry.key !== 'string' || entry.key.trim().length === 0) {
        gap('C-1', `${where}.key 必须是非空字符串（实得 ${JSON.stringify(entry.key)}）`);
      } else if (seenKeys.has(entry.key)) {
        gap('C-1', `${where}.key 重复：${entry.key}（全表唯一）`);
      } else seenKeys.add(entry.key);

      // ── probe 形态 + C-1（caps.*）/ C-2（host.*）──
      if (typeof entry.probe !== 'string' || entry.probe.trim().length === 0) {
        gap('C-1', `${where}.probe 必须是非空字符串（实得 ${JSON.stringify(entry.probe)}）`);
      } else {
        probes += 1;
        const capMatch = CAP_PROBE_RE.exec(entry.probe);
        const hostMatch = HOST_PROBE_RE.exec(entry.probe);
        if (capMatch) {
          const key = capMatch[1];
          if (!capsKeys.has(key)) {
            gap('C-1', `${where}.probe = ${entry.probe}：键 \`${key}\` 在 lib/provider-dsh/** 既无 caps.<key> 直读、`
              + `也无 contractOf('<key>') 表读（证据键集 = ${[...capsKeys].sort().join(', ') || '(空)'}）`);
          }
        } else if (hostMatch) {
          const ev = entry.probeEvidence;
          if (ev === null || typeof ev !== 'object' || Array.isArray(ev)) {
            gap('C-2', `${where}.probe = ${entry.probe}：host.* 形态必带 probeEvidence = { file, symbol }`);
          } else if (typeof ev.file !== 'string' || ev.file.trim().length === 0
            || typeof ev.symbol !== 'string' || ev.symbol.trim().length === 0) {
            gap('C-2', `${where}.probeEvidence 须含非空 file 与 symbol（实得 ${JSON.stringify(ev)}）`);
          } else {
            const evAbs = absOf(ev.file);
            if (!fs.existsSync(evAbs)) {
              gap('C-2', `${where}.probeEvidence.file 不在场：${ev.file}`);
            } else {
              const haystack = squeezed(fs.readFileSync(evAbs, 'utf8'));
              if (!haystack.includes(squeezed(ev.symbol))) {
                gap('C-2', `${where}.probeEvidence.symbol = ${JSON.stringify(ev.symbol)} 未在 ${ev.file} 命中（去空白子串匹配）`);
              }
            }
          }
        } else {
          gap('C-1', `${where}.probe 形态非法：${JSON.stringify(entry.probe)}（合法形态 = caps.<key> 或 host.<service>[.<member>]）`);
        }
      }

      // ── C-1：onUnavailable 闭集 ──
      if (!ON_UNAVAILABLE.has(entry.onUnavailable)) {
        gap('C-1', `${where}.onUnavailable 不在闭集 throw|reject|degrade-with-hint（实得 ${JSON.stringify(entry.onUnavailable)}）`);
      }

      // ── C-3：consumers 在场 ──
      if (!Array.isArray(entry.consumers) || entry.consumers.length === 0) {
        gap('C-3', `${where}.consumers 必须是非空数组（实得 ${JSON.stringify(entry.consumers)}）`);
      } else {
        for (const c of entry.consumers) {
          consumerRefs += 1;
          if (typeof c !== 'string' || c.trim().length === 0) {
            gap('C-3', `${where}.consumers 含非字符串/空项：${JSON.stringify(c)}`);
            continue;
          }
          const fileRel = c.split('#')[0];
          if (!fs.existsSync(absOf(fileRel))) gap('C-3', `${where}.consumers 项不在场：${c}`);
        }
      }
    }
  }

  return {
    failures,
    checked: {
      entries,
      probes,
      consumerRefs,
      evidenceKeys: [...capsKeys].sort(),
      directKeys: opts.capsEvidence ? [...opts.capsEvidence.direct].sort() : [],
      tableReadKeys: opts.capsEvidence ? [...opts.capsEvidence.viaTable].sort() : [],
    },
  };
}

/** 判别力自证：1 正例 + 4 反例，每条真跑 `verifyTable` 并核「取向正确」。 */
function runSelftest(capsEvidence) {
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const base = {
    required: [{
      key: 'tools-execute',
      probe: 'host.tools.execute',
      probeEvidence: { file: 'lib/provider-dsh/agent.js', symbol: "serviceOf(ctx, 'tools')" },
      onUnavailable: 'throw',
      consumers: ['lib/provider-dsh/agent.js'],
    }],
    optional: [
      {
        key: 'depthLimit',
        probe: 'caps.depthLimit',
        onUnavailable: 'degrade-with-hint',
        consumers: ['lib/provider-dsh/agent.js'],
      },
      {
        key: 'toolFilter',
        probe: 'host.form.narrow',
        probeEvidence: { file: 'lib/provider-dsh/agent.js', symbol: 'narrowVia' },
        onUnavailable: 'reject',
        consumers: ['lib/engine/dispatch-core.js'],
      },
    ],
  };

  const cases = [];
  cases.push({ name: '正例（合法表）', table: clone(base), expectGreen: true });

  const c1 = clone(base);
  c1.optional[0].probe = 'caps.noSuchCapability';
  cases.push({ name: 'C-1 负控：caps 键不在场', table: c1, expect: { check: 'C-1', token: 'noSuchCapability' } });

  const c2 = clone(base);
  c2.optional[1].probeEvidence.symbol = 'noSuchSymbol';
  cases.push({ name: 'C-2 负控：probeEvidence.symbol 悬空', table: c2, expect: { check: 'C-2', token: 'noSuchSymbol' } });

  const c3 = clone(base);
  c3.optional[0].consumers = ['lib/no-such-file.js'];
  cases.push({ name: 'C-3 负控：consumers 文件不在场', table: c3, expect: { check: 'C-3', token: 'lib/no-such-file.js' } });

  const c4 = clone(base);
  c4.required[0].onUnavailable = 'ignore';
  cases.push({ name: 'C-1 负控：onUnavailable 出闭集', table: c4, expect: { check: 'C-1', token: 'ignore' } });

  // 四条反例各自触发**不同判据**且点名具体 token ⇒ 判据未空转（正例绿、反例红成对，不是恒绿字符串）。
  let ok = 0;
  for (const c of cases) {
    const { failures } = verifyTable(c.table, { capsEvidence });
    if (c.expectGreen) {
      const green = failures.length === 0;
      process.stdout.write(`[caps] selftest ${green ? 'ok  ' : 'FAIL'} ${c.name}（failures=${failures.length}）\n`);
      if (green) ok += 1;
      continue;
    }
    const hit = failures.some((f) => f.check === c.expect.check
      && `${f.detail}`.includes(c.expect.token));
    process.stdout.write(`[caps] selftest ${hit ? 'ok  ' : 'FAIL'} ${c.name}`
      + `（期望 ${c.expect.check} 点名 ${c.expect.token}；实得 failures=${failures.length}）\n`);
    if (hit) ok += 1;
  }

  const total = cases.length;
  if (ok === total) {
    process.stdout.write('[caps] SELFTEST PASS\n');
    return 0;
  }
  process.stdout.write(`[caps] SELFTEST FAIL（${ok}/${total}）\n`);
  return 1;
}

/** 装载被测表：缺省 = 契约表单点；`--table` 覆写（负控用）。 */
async function loadTable(tableArg) {
  if (tableArg === null) {
    const tableAbs = path.join(ROOT, 'lib/assembly/provider-caps.js');
    if (!fs.existsSync(tableAbs)) {
      process.stderr.write(`[caps] 契约表不在场（无法判定）: ${tableAbs}\n`);
      process.exit(2);
    }
    const mod = await import(pathToFileURL(tableAbs).href);
    return mod.PROVIDER_CAPS;
  }
  const tableAbs = path.resolve(ROOT, tableArg);
  if (!fs.existsSync(tableAbs)) {
    process.stderr.write(`[caps] --table 指向的件不在场: ${tableAbs}\n`);
    process.exit(2);
  }
  if (tableAbs.endsWith('.json')) return JSON.parse(fs.readFileSync(tableAbs, 'utf8'));
  const mod = await import(pathToFileURL(tableAbs).href);
  return mod.PROVIDER_CAPS ?? mod.default ?? mod;
}

async function main() {
  const parsed = parseArgs(process.argv.slice(2));
  if (parsed.error) fail(parsed.error);
  const args = parsed.args;
  if (args.help) { process.stdout.write(`${USAGE}\n`); process.exit(0); }

  const providerDir = path.join(ROOT, 'lib', 'provider-dsh');
  if (!fs.existsSync(providerDir)) {
    process.stderr.write(`[caps] 被判仓面不在场（无法判定，不得当 0 或 1）: ${providerDir}\n`);
    process.exit(2);
  }
  const capsEvidence = capsEvidenceOf(providerDir);

  if (args.selftest) process.exit(runSelftest(capsEvidence));

  const table = await loadTable(args.table);
  const { failures, checked } = verifyTable(table, { capsEvidence });

  if (args.json) {
    process.stdout.write(`${JSON.stringify({ ok: failures.length === 0, failures, checked }, null, 2)}\n`);
  } else {
    process.stdout.write(`[caps] 表 = ${args.table === null ? 'lib/assembly/provider-caps.js（契约表单点）' : args.table}`
      + `｜表项=${checked.entries}｜探针=${checked.probes}｜consumers 引用=${checked.consumerRefs}\n`);
    process.stdout.write(`[caps] lib/provider-dsh/** 读取面：caps.<key> 直读键集 = ${checked.directKeys.join(', ') || '(空)'}`
      + `｜contractOf('<key>') 表读键集 = ${checked.tableReadKeys.join(', ') || '(空)'}`
      + `｜证据键集 = ${checked.evidenceKeys.join(', ') || '(空)'}\n`);
    for (const f of failures) process.stderr.write(`[caps] GAP ${f.check} ${f.detail}\n`);
    process.stdout.write(`[caps] 判据 C-1（形态 + caps.* 在场）/ C-2（host.* 证据）/ C-3（consumers 在场）：缺口=${failures.length}\n`);
    process.stdout.write(`[caps] ${failures.length === 0 ? 'OK' : `RED failures=${failures.length}`}\n`);
  }

  process.exit(failures.length === 0 ? 0 : 1);
}

main().catch((e) => {
  process.stderr.write(`[caps] 内部错误（无法判定，不得当 0 或 1）: ${String(e?.message ?? e)}\n`);
  process.exit(2);
});
