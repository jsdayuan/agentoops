import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { analyze, fileId } from '../src/analyze.js';
import { render } from '../src/render.js';

const now = Date.now();
const secret = '</script><script>private-name</script>';
let sequence = 0;
function claude(name, content, failed = false) {
  const id = String(++sequence);
  const input =
    name === 'Read'
      ? { file_path: secret }
      : { command: name === 'Bash' ? 'npm test' : secret };
  return [
    {
      type: 'assistant',
      message: { id, content: [{ type: 'tool_use', id, name, input }] },
    },
    {
      type: 'user',
      message: {
        content: [
          { type: 'tool_result', tool_use_id: id, is_error: failed, content },
        ],
      },
    },
  ];
}

function shell(code, cmd = 'npm test') {
  const call_id = String(++sequence);
  return [
    {
      type: 'response_item',
      payload: {
        type: 'function_call',
        name: 'exec_command',
        arguments: JSON.stringify({ cmd }),
        call_id,
      },
    },
    {
      type: 'response_item',
      payload: {
        type: 'function_call_output',
        call_id,
        output:
          'Process exited with code ' +
          code +
          '\nWall time: 0.23 seconds\nOutput:\n' +
          secret,
      },
    },
  ];
}

async function fixture(t, ...files) {
  const dir = await mkdtemp(join(tmpdir(), 'agentoops-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  for (const [i, events] of files.entries()) {
    await writeFile(
      join(dir, i + '.jsonl'),
      events
        .map((row, j) =>
          typeof row === 'string'
            ? row
            : JSON.stringify({
                timestamp: new Date(now - 60000 + j * 1000).toISOString(),
                ...row,
              }),
        )
        .join('\n'),
    );
  }
  return dir;
}
const repeat = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).flat();

test('Claude reads require identical content and stay within a turn', async (t) => {
  const read = () => claude('Read', secret);
  const rows = [
    ...read(),
    ...read(),
    ...claude('Read', 'changed'),
    ...read(),
    ...read(),
    { type: 'user', message: { content: 'next task' } },
    ...repeat(4, read),
  ];
  const dir = await fixture(t, rows);
  const r = await analyze([dir], { now });
  const [finding] = r.current.findings;
  assert.equal(finding.kind, 'read');
  assert.equal(finding.incidents, 1);
  assert.equal(finding.examples[0].count, 4);
  assert.equal(finding.examples[0].first.start, 12);
  assert.equal(finding.examples[0].first.file, fileId(join(dir, '0.jsonl')));
  for (const text of [JSON.stringify(r), render(r)]) {
    assert.ok(!text.includes('private-name'));
    assert.ok(!text.includes(dir));
  }
});

test('Codex failures stop at success, unknown output is not success', async (t) => {
  const unknown = shell(1);
  unknown[1].payload.output = 'test says Process exited with code 0';
  const dir = await fixture(t, [
    ...shell(1),
    ...shell(1),
    ...shell(0),
    ...repeat(3, () => shell(1)),
    ...unknown,
  ]);
  const { current } = await analyze([dir], { now });
  assert.equal(current.results, 6);
  assert.equal(current.findings[0].kind, 'fail');
  assert.equal(current.findings[0].examples[0].count, 3);
});

test('only edits after the last successful check in a turn count', async (t) => {
  const check = () => claude('Bash', 'ok');
  const edit = () => claude('Edit', 'updated');
  const dir = await fixture(
    t,
    [...check(), ...edit(), ...check()],
    [...check(), ...edit(), ...edit()],
  );
  const { current } = await analyze([dir], { now });
  assert.equal(current.findings[0].kind, 'edit');
  assert.equal(current.findings[0].incidents, 1);
  assert.equal(current.findings[0].examples[0].count, 2);
});

test('code mode reads structured output blocks and does not infer shell status from wrapper', async (t) => {
  const rows = repeat(4, (i) => [
    {
      type: 'response_item',
      payload: {
        type: 'custom_tool_call',
        name: 'exec',
        call_id: String(i),
        input: 'text(await tools.exec_command({cmd:"cat demo"}))',
      },
    },
    {
      type: 'response_item',
      payload: {
        type: 'custom_tool_call_output',
        call_id: String(i),
        output: [
          {
            type: 'input_text',
            text: 'Script completed\nWall time 0.1 seconds\nOutput:\n',
          },
          {
            type: 'input_text',
            text:
              i === 3 ? 'ok' : JSON.stringify({ exit_code: 0, output: 'same' }),
          },
        ],
      },
    },
  ]);
  const { current } = await analyze([await fixture(t, rows)], { now });
  assert.equal(current.results, 3);
  assert.equal(current.findings[0].kind, 'read');
});

test('polling groups by job, large outputs only retain size, reminders count logs', async (t) => {
  const prompt = {
    type: 'event_msg',
    payload: { type: 'user_message', message: '请用 pnpm' },
  };
  const waits = repeat(4, (i) => [
    {
      type: 'response_item',
      payload: {
        name: 'wait',
        type: 'function_call',
        call_id: String(i),
        arguments: JSON.stringify({ cell_id: i === 3 ? 'B' : 'A' }),
      },
    },
  ]);
  const dir = await fixture(
    t,
    [prompt, prompt, ...waits],
    [prompt],
    [...claude('Read', 'a'.repeat(32768))],
  );
  const { current } = await analyze([dir], { now });
  assert.deepEqual(
    current.findings.map((f) => [f.kind, f.examples[0].count]),
    [
      ['reminder', 2],
      ['wait', 3],
      ['large', 32],
    ],
  );
});

test('rolling windows, duplicate usage, future timestamps and malformed lines', async (t) => {
  const usage = {
    type: 'event_msg',
    payload: {
      type: 'token_count',
      info: {
        total_token_usage: { total_tokens: 45 },
        last_token_usage: { total_tokens: 45 },
      },
    },
  };
  const row = {
    type: 'assistant',
    message: {
      id: 'a',
      usage: { input_tokens: 5, output_tokens: 7, cache_read_input_tokens: 3 },
    },
  };
  const dir = await fixture(
    t,
    [
      usage,
      usage,
      'bad JSON',
      { ...row, timestamp: new Date(now + 5000).toISOString() },
    ],
    [row, row].map((r) => ({
      ...r,
      timestamp: new Date(now - 8 * 86400000).toISOString(),
    })),
  );
  const r = await analyze([dir], { now });
  assert.equal(r.malformed, 1);
  assert.equal(r.current.tokens, 45);
  assert.equal(r.previous.tokens, 15);
});

test('CLI resolves evidence and refuses to overwrite a report', async (t) => {
  const dir = await fixture(
    t,
    repeat(3, () => shell(1)),
  );
  const file = join(dir, '0.jsonl'),
    out = join(dir, 'out.html');
  const run = (...args) =>
    execFileSync(process.execPath, ['src/cli.js', '--input', dir, ...args], {
      encoding: 'utf8',
      stdio: 'pipe',
    });
  assert.equal(run('--locate', fileId(file)).trim(), file);
  run('--out', out, '--no-open');
  assert.throws(() => run('--out', out, '--no-open'), /EEXIST/);
  assert.ok(!(await readFile(out, 'utf8')).includes('private-name'));
  assert.throws(() => run('--days', '0'), /1 to 365/);
});
