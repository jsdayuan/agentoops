import { createReadStream } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { join, resolve } from 'node:path';
import { decoder, fingerprint } from './events.js';

const minute = 60_000;
const day = 1440 * minute;
export const fileId = (file) => fingerprint(resolve(file)).slice(0, 12);

async function* files(path, since, optional = false) {
  let info;
  try {
    info = await stat(path);
  } catch (e) {
    if (optional && e.code === 'ENOENT') return;
    throw e;
  }
  if (info.isFile()) {
    if (!optional || info.mtimeMs >= since) yield path;
    return;
  }
  if (!info.isDirectory()) return;
  for (const item of await readdir(path, { withFileTypes: true })) {
    if (item.isDirectory() || (item.isFile() && item.name.endsWith('.jsonl'))) {
      yield* files(join(path, item.name), since, true);
    }
  }
}

export async function* sources(roots, since, defaults) {
  const seen = new Set();
  for (const root of roots)
    for await (const path of files(resolve(root), since, defaults)) {
      if (!seen.has(path)) {
        seen.add(path);
        yield path;
      }
    }
}

function period() {
  const sessions = new Set();
  const reminders = new Map();
  const groups = {
    read: [],
    fail: [],
    edit: [],
    reminder: [],
    wait: [],
    large: [],
  };
  let tokens = 0,
    calls = 0,
    recognized = 0,
    results = 0;
  function session(file) {
    const reads = new Map();
    let lastFailure, lastCheck, edits, wait;
    function finishEdits() {
      if (edits) groups.edit.push(edits);
      edits = lastCheck = null;
    }
    function accept(e) {
      sessions.add(file);
      const ref = { file, source: e.source, line: e.line, ts: e.ts };
      if (e.type === 'call') {
        calls++;
        if (e.recognized) recognized++;
      }
      if (e.type === 'wait') {
        if (wait?.key !== e.key || e.ts - wait.example.last.ts > 10 * minute) {
          wait = { key: e.key, example: { first: ref, count: 0 } };
        }
        wait.example.last = ref;
        if (++wait.example.count === 3) groups.wait.push(wait.example);
      }
      if (e.type === 'large')
        groups.large.push({
          first: ref,
          last: ref,
          count: Math.ceil(e.bytes / 1024),
        });
      if (e.type === 'tokens') tokens += e.count;
      if (e.type === 'reminder') {
        if (!reminders.has(e.key)) reminders.set(e.key, new Map());
        reminders.get(e.key).set(file, ref);
      }
      if (e.type === 'turn') {
        reads.clear();
        wait = null;
        lastFailure = null;
        finishEdits();
      }
      if (e.type !== 'result') return;
      results++;
      const point = { ...ref, start: e.start };
      function extend(previous, kind, threshold) {
        const recent =
          previous &&
          e.ts >= previous.last.ts &&
          e.ts - previous.last.ts <= 10 * minute;
        const group = recent ? previous : { first: point, count: 0 };
        group.last = point;
        group.count++;
        if (group.count === threshold) groups[kind].push(group);
        return group;
      }
      if (e.kind === 'check') {
        lastCheck = e.ok ? point : null;
        edits = null;
      }
      if (e.kind === 'edit' && e.ok) {
        reads.clear();
        if (lastCheck) {
          edits ??= { first: lastCheck, count: 0 };
          edits.count++;
          edits.last = point;
        }
      }
      if (e.kind === 'read' && e.ok && e.digest) {
        const prior = reads.get(e.key);
        const run = extend(
          prior?.digest === e.digest ? prior.run : null,
          'read',
          3,
        );
        reads.set(e.key, { run, digest: e.digest });
      } else if (e.kind === 'read') reads.delete(e.key);
      if (!e.ok && ['check', 'command', 'script'].includes(e.kind)) {
        const run = extend(
          lastFailure?.key === e.key ? lastFailure.run : null,
          'fail',
          3,
        );
        lastFailure = { key: e.key, run };
      } else lastFailure = null;
    }
    return { accept, finishEdits };
  }
  function summary() {
    for (const refs of reminders.values()) {
      if (refs.size < 2) continue;
      const items = [...refs.values()].sort((a, b) => a.ts - b.ts);
      groups.reminder.push({
        first: items[0],
        last: items.at(-1),
        count: items.length,
      });
    }
    const findings = Object.entries(groups)
      .filter(([, items]) => items.length)
      .map(([kind, items]) => {
        items.sort((a, b) => b.count - a.count || b.last.ts - a.last.ts);
        return { kind, incidents: items.length, examples: items.slice(0, 5) };
      });
    return {
      sessions: sessions.size,
      tokens,
      calls,
      recognized,
      results,
      findings,
    };
  }
  return { session, summary };
}

export async function analyze(
  roots,
  { days = 7, now = Date.now(), defaults = false } = {},
) {
  const current = period(),
    previous = period();
  const start = now - days * day,
    since = start - days * day;
  let scanned = 0,
    malformed = 0;
  for await (const path of sources(roots, since, defaults)) {
    scanned++;
    const decode = decoder();
    const id = fileId(path);
    const a = current.session(id),
      b = previous.session(id);
    const reader = createInterface({
      input: createReadStream(path),
      crlfDelay: Infinity,
    });
    let line = 0;
    for await (const raw of reader) {
      line++;
      if (!raw.trim()) continue;
      let row;
      try {
        row = JSON.parse(raw);
      } catch (e) {
        if (!(e instanceof SyntaxError)) throw e;
        malformed++;
        continue;
      }
      for (const event of decode(row, line)) {
        if (event.ts < since || event.ts > now) continue;
        (event.ts >= start ? a : b).accept(event);
      }
    }
    a.finishEdits();
    b.finishEdits();
  }
  return {
    days,
    scanned,
    malformed,
    current: current.summary(),
    previous: previous.summary(),
  };
}
