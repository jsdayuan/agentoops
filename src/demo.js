function incident(kind, count, seconds, source, line) {
  const ts = Date.UTC(2026, 0, 5, 12);
  const first = { file: 'example', source, line, ts };
  const last = { ...first, line: line + count * 2, ts: ts + seconds * 1000 };
  return { kind, incidents: 1, examples: [{ count, first, last }] };
}

export const demo = {
  demo: true,
  days: 7,
  scanned: 15,
  malformed: 0,
  current: {
    sessions: 9,
    tokens: 1842700,
    calls: 210,
    recognized: 192,
    results: 188,
    findings: [
      incident('read', 47, 372, 'Claude Code', 24),
      incident('fail', 8, 94, 'Codex', 187),
      incident('edit', 3, 73, 'Claude Code', 302),
    ],
  },
  previous: {
    sessions: 6,
    tokens: 1489700,
    calls: 178,
    recognized: 140,
    results: 139,
    findings: [incident('fail', 5, 58, 'Codex', 54)],
  },
};
