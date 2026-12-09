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

// ⚠ 【已弃用面 · 冻结中】mailbox
//   裁定 2026-11-15：旧设计，新引擎将使用新的监控架构（尚未设计），旧内容决定弃用。
//   禁令：禁加功能 · 禁扩测试 · 禁修非阻断级缺陷（仅允许阻断级修复）。
//   本面被 21 个 lib 模块引用，是 watch 删除的硬前置 ⇒ docs/frozen-surfaces.md

import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { assertLaneId, laneSlug } from '../state/constants.js';

// 【D-1·P8】此处曾自带 `LANE_RE = /^[a-zA-Z0-9._-]+$/` —— 一份**比 `SAFE_ID` 更窄**（连 `:` 都禁）的
//   lane 判据，与主口径分叉：同一条 `layer/name` lane 在 worktree 面被 `SAFE_ID` 拒、在 mailbox 面被
//   另一套理由拒，两处都得改才通，正是本批要收掉的「同一 id 两口径」。
//   现删掉自带正则，消费 `constants.js#assertLaneId` + `laneSlug`；`sanitizeLane` 名不副实
//   （名为转义实为只校验）⇒ 改名 `laneDirName`，行为对齐为**真转义**（`/`→`@`，与 worktree 目录同名）。
//   落盘影响：扁平 lane 的路径**逐字不变**（`laneSlug` 对无 `/` 输入是恒等），零迁移。
//   冻结面：本文件属 docs/docs/frozen-surfaces.md §2.2（禁令：不加新功能 / 不扩测试 / 不修非阻断级缺陷）。
//   本次改动只做「删第二份互异判据」这一件阻断级修复（不修即新 lane id 在本面全废），零新功能、零测试扩面。
function laneDirName(lane) {
  return laneSlug(assertLaneId(lane, 'lane'));
}

export function boxDir(root, box) {
  if (box.type === 'inbox') return path.join(root, 'supervisor', 'inbox');
  if (box.type === 'broadcast') return path.join(root, 'broadcast');
  if (box.type === 'outbox') {
    return path.join(root, laneDirName(box.lane), 'outbox');
  }
  throw new Error('unknown mailbox type: ' + String(box.type));
}

function ackDir(dir) {
  return path.join(dir, '.acks');
}

export function quarantineDir(dir) {
  return path.join(dir, '.quarantine');
}

const DEFAULT_SWEEP_TTL_MS = 7 * 24 * 60 * 60 * 1000; // ack 标记保留期（默认 7d）
const DEFAULT_QUARANTINE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // quarantine 保留期（默认 30d）

export function send(root, box, message, meta = null) {
  const dir = boxDir(root, box);
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(ackDir(dir), { recursive: true });
  const ackId = Date.now().toString(36) + '-' + randomUUID().slice(0, 8) + '.json';
  const payload = {
    ackId,
    ts: new Date().toISOString(),
    box,
    message,
    meta: meta ?? null,
  };
  const tmp = path.join(dir, '.' + ackId + '.tmp');
  fs.writeFileSync(tmp, JSON.stringify(payload));
  fs.renameSync(tmp, path.join(dir, ackId));
  return { ok: true, ackId };
}

export function readUnacked(root, box, { sinceTs = 0 } = {}) {
  const dir = boxDir(root, box);
  if (!fs.existsSync(dir)) return [];
  const acked = new Set();
  if (fs.existsSync(ackDir(dir))) {
    for (const f of fs.readdirSync(ackDir(dir))) acked.add(f.replace(/\.acked$/, ''));
  }
  const items = [];
  for (const f of fs.readdirSync(dir).sort()) {
    if (f.startsWith('.') || acked.has(f)) continue;
    try {
      const p = path.join(dir, f);
      const data = JSON.parse(fs.readFileSync(p, 'utf8'));
      const ts = Date.parse(data.ts ?? 0) || 0;
      if (ts >= sinceTs) items.push(data);
    } catch {
    }
  }
  return items;
}

export function ack(root, box, ackId, { pruneOnAck = true } = {}) {
  const dir = boxDir(root, box);
  if (!ackId || typeof ackId !== 'string' || ackId.includes('..')) throw new Error('invalid ackId');
  fs.mkdirSync(ackDir(dir), { recursive: true });
  fs.writeFileSync(path.join(ackDir(dir), ackId + '.acked'), JSON.stringify({ ackedAt: new Date().toISOString() }));
  if (pruneOnAck) {
    // 删除失败仅记录不 throw——.acked 已写，readUnacked 仍跳过该消息（INV-6），残留交下次 sweep 按 TTL 清
    try {
      const msgFile = path.join(dir, ackId);
      if (fs.existsSync(msgFile)) fs.unlinkSync(msgFile);
    } catch { /* 保留现场，sweep 兜底 */ }
  }
  return { ok: true, ackId };
}

export function isAcked(root, box, ackId) {
  return fs.existsSync(path.join(ackDir(boxDir(root, box)), ackId + '.acked'));
}

function boxDirs(root) {
  const dirs = [];
  if (!fs.existsSync(root)) return dirs;
  const supervisor = path.join(root, 'supervisor', 'inbox');
  if (fs.existsSync(supervisor)) dirs.push(supervisor);
  const broadcast = path.join(root, 'broadcast');
  if (fs.existsSync(broadcast)) dirs.push(broadcast);
  for (const name of fs.readdirSync(root)) {
    if (name.startsWith('.')) continue;
    if (name === 'supervisor' || name === 'broadcast') continue;
    const ob = path.join(root, name, 'outbox');
    if (fs.existsSync(ob)) dirs.push(ob);
  }
  return dirs;
}

function sweepBoxDir(dir, stats, { ttlMs, quarantineTtlMs, now }) {
  if (!fs.existsSync(dir)) return;
  const acksPath = ackDir(dir);
  const acked = new Map(); // ackId -> ackedAt(ms)（.acked 内容 ackedAt；损坏标记按 mtime 兜底）
  if (fs.existsSync(acksPath)) {
    for (const f of fs.readdirSync(acksPath)) {
      if (!f.endsWith('.acked')) continue;
      const ackId = f.slice(0, -6);
      let ackedAt = null;
      try {
        const data = JSON.parse(fs.readFileSync(path.join(acksPath, f), 'utf8'));
        ackedAt = Date.parse(data.ackedAt) || null;
      } catch { /* 标记损坏 → mtime 兜底 */ }
      if (!ackedAt) {
        try { ackedAt = fs.statSync(path.join(acksPath, f)).mtimeMs; } catch { ackedAt = 0; }
      }
      acked.set(ackId, ackedAt);
    }
  }
  for (const f of fs.readdirSync(dir).sort()) {
    if (f.startsWith('.')) continue;
    const p = path.join(dir, f);
    let st;
    try { st = fs.statSync(p); } catch { continue; }
    if (!st.isFile()) continue;
    stats.scanned++;
    const ackedAt = acked.get(f);
    if (ackedAt !== undefined) {
      if (now - ackedAt >= ttlMs) {
        try {
          fs.unlinkSync(p);
          stats.removed++;
          try { fs.unlinkSync(path.join(acksPath, f + '.acked')); } catch { /* 标记可能已删 */ }
          acked.delete(f);
        } catch { stats.failed++; /* 消息删除失败：保留 .acked 标记，下轮 sweep 重试 */ }
      }
      continue;
    }
    try {
      JSON.parse(fs.readFileSync(p, 'utf8'));
    } catch {
      try {
        const q = quarantineDir(dir);
        fs.mkdirSync(q, { recursive: true });
        fs.renameSync(p, path.join(q, f));
        stats.quarantined++;
      } catch { stats.failed++; }
      continue;
    }
  }
  for (const [ackId, ackedAt] of acked) {
    if (fs.existsSync(path.join(dir, ackId))) continue; // 有对应消息：acked 超 TTL 已在 1) 处理
    if (now - ackedAt >= ttlMs) {
      try { fs.unlinkSync(path.join(acksPath, ackId + '.acked')); stats.removed++; } catch { stats.failed++; }
    }
  }
  const q = quarantineDir(dir);
  if (fs.existsSync(q)) {
    for (const f of fs.readdirSync(q)) {
      if (f.startsWith('.')) continue;
      const p = path.join(q, f);
      try {
        if (now - fs.statSync(p).mtimeMs >= quarantineTtlMs) { fs.unlinkSync(p); stats.removed++; }
      } catch { stats.failed++; }
    }
  }
}

export function sweep(root, { ttlMs = DEFAULT_SWEEP_TTL_MS, quarantineTtlMs = DEFAULT_QUARANTINE_TTL_MS, now = Date.now() } = {}) {
  const stats = { scanned: 0, removed: 0, quarantined: 0, failed: 0 };
  for (const dir of boxDirs(root)) {
    try { sweepBoxDir(dir, stats, { ttlMs, quarantineTtlMs, now }); } catch { stats.failed++; }
  }
  return stats;
}
