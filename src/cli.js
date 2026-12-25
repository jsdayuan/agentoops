#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { homedir } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import { analyze, sources, fileId } from './analyze.js';
import { demo } from './demo.js';
import { render } from './render.js';

const help = `AgentOops · local coding agent replay

  agentoops                  Scan Codex and Claude Code logs, open a private HTML file
  agentoops --demo           Explore fictional data without scanning anything
  agentoops --input PATH     Scan only this JSONL file or directory (repeatable)
  agentoops --days N         Compare two consecutive N-day windows (default 7)
  agentoops --out FILE       Create a new .html file at this path
  agentoops --no-open        Write the report without launching a browser
  agentoops --json           Print the aggregate report to stdout instead
  agentoops --locate ID      Show the local log path for an evidence ID
  agentoops --help           Show this help`;

function openFile(file) {
  const program =
    process.platform === 'darwin'
      ? 'open'
      : process.platform === 'win32'
        ? 'explorer.exe'
        : 'xdg-open';
  const child = spawn(program, [file], { stdio: 'ignore', detached: true });
  child.on('error', (e) =>
    console.error('Could not launch the browser:', e.message),
  );
  child.on('exit', (code) => {
    if (code && process.platform !== 'win32')
      console.error(
        'Open the report manually. Browser launcher exited with',
        code,
      );
  });
  child.unref();
}

async function main() {
  const { values: v } = parseArgs({
    options: {
      help: { type: 'boolean', short: 'h' },
      demo: { type: 'boolean' },
      json: { type: 'boolean' },
      input: { type: 'string', multiple: true },
      days: { type: 'string' },
      locate: { type: 'string' },
      out: { type: 'string' },
      'no-open': { type: 'boolean' },
    },
  });
  if (v.help) return console.log(help);
  if (v.demo && (v.input || v.locate || v.days))
    throw Error('Demo data is fixed. Omit --input, --days and --locate.');
  if (v.out && v.json) throw Error('Choose either --out or --json.');
  const days = Number(v.days ?? 7);
  if (!Number.isInteger(days) || days < 1 || days > 365)
    throw Error('--days must be 1 to 365.');
  const roots = v.input ?? [
    join(process.env.CODEX_HOME || join(homedir(), '.codex'), 'sessions'),
    join(
      process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'),
      'projects',
    ),
  ];
  if (v.locate) {
    for await (const file of sources(roots, 0, !v.input)) {
      if (fileId(file) === v.locate) return console.log(file);
    }
    throw Error('Unknown file ID. Use the same input paths as the report.');
  }
  const report = v.demo
    ? demo
    : await analyze(roots, { days, defaults: !v.input });
  if (report.malformed)
    console.error('Skipped malformed JSON lines:', report.malformed);
  if (v.json) return console.log(JSON.stringify(report, null, 2));
  if (!report.current.sessions)
    console.error(
      'No supported events in this window. Check --input or try --demo.',
    );
  const dir = join(homedir(), '.agentoops');
  if (!v.out) await mkdir(dir, { recursive: true, mode: 0o700 });
  const path = v.out
    ? resolve(v.out)
    : join(dir, 'replay-' + Date.now() + '.html');
  if (!path.endsWith('.html')) throw Error('Output must be a new .html file.');
  await writeFile(path, render(report), { mode: 0o600, flag: 'wx' });
  console.log(
    'AgentOops ·',
    report.current.sessions,
    'logs ·',
    report.current.findings.length,
    'highlights',
  );
  console.log(pathToFileURL(path).href);
  if (!v['no-open']) openFile(path);
}
main().catch((e) => {
  console.error('AgentOops:', e.message);
  process.exitCode = 1;
});
