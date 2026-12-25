import { createHash } from 'node:crypto';

export function fingerprint(value) {
  return createHash('sha256').update(value).digest('hex');
}

function parseJSON(value) {
  try {
    return JSON.parse(value);
  } catch (e) {
    if (e instanceof SyntaxError) return null;
    throw e;
  }
}

const tokens = (n) => (Number.isSafeInteger(n) && n >= 0 ? n : 0);
const check =
  /^(?:(?:npm|pnpm|yarn|bun)(?: run)? (?:test|build|lint|typecheck)|(?:npx )?(?:vitest|jest|playwright test|tsc)|node --test|(?:python3? -m )?pytest|go test|cargo (?:test|check)|mvn test)(?:\s|$)/;

function classify(name, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return;
  if (name === 'wait' && typeof input.cell_id === 'string') return 'wait';
  if (name === 'write_stdin' && !input.chars && input.session_id != null)
    return 'wait';
  if (name === 'exec' && typeof input.script === 'string') return 'script';
  if (name === 'Read' && typeof input.file_path === 'string') return 'read';
  if (
    ['Write', 'Edit', 'MultiEdit', 'apply_patch', 'NotebookEdit'].includes(name)
  )
    return 'edit';
  if (!['Bash', 'exec_command', 'shell_command', 'shell'].includes(name))
    return;
  const raw = input.cmd ?? input.command;
  const command = Array.isArray(raw) ? raw.at(-1) : raw;
  const cmd = typeof command === 'string' ? command.trim() : '';
  if (!cmd || /[;&|<>\n`$]/.test(cmd)) return;
  if (/^cat\s+(?:[^\s*?]+|"[^"]+"|'[^']+')$/.test(cmd)) return 'read';
  return check.test(cmd) ? 'check' : 'command';
}

function shellResult(output) {
  const json =
    typeof output === 'string' && output.startsWith('{')
      ? parseJSON(output)
      : output;
  if (Number.isInteger(json?.metadata?.exit_code)) {
    return { ok: json.metadata.exit_code === 0, body: json.output };
  }
  if (Number.isInteger(json?.exit_code))
    return { ok: json.exit_code === 0, body: json.output };
  if (typeof output !== 'string') return;
  const match =
    /^(?:(?:Chunk ID: [^\n]*|Wall time: [^\n]*|Original token count: [^\n]*)\r?\n)*(?:Process exited with code |Exit code: )(-?\d+)\r?\n(?:(?:Wall time: [^\n]*|Original token count: [^\n]*)\r?\n)*Output:\r?\n?([\s\S]*)$/.exec(
      output,
    );
  if (match) return { ok: Number(match[1]) === 0, body: match[2] };
}

// Code mode is JavaScript, not a shell transcript. Accept only a single literal
// command paired with a structured result. Never evaluate recorded code.
function literalCommand(input) {
  if (typeof input !== 'string' || input.split('tools.').length !== 2) return;
  const match =
    /tools\.exec_command\(\s*\{\s*"?cmd"?\s*:\s*("(?:\\.|[^"\\])*")\s*\}\s*\)/.exec(
      input,
    );
  if (match) return parseJSON(match[1]);
  const literal =
    /tools\.exec_command\(\s*\{\s*"?cmd"?\s*:\s*`([^`$\\]+)`\s*[,}]/.exec(
      input,
    );
  return literal?.[1];
}

export function decoder() {
  const pending = new Map();
  const seen = new Set();
  let previousUsage;
  let cwd = '';
  let source;
  return function decode(row, line) {
    const out = [];
    const ts =
      typeof row?.timestamp === 'string' ? Date.parse(row.timestamp) : NaN;
    if (!Number.isFinite(ts)) return out;
    const emit = (event) => out.push({ ts, line, source, ...event });
    function call(id, name, input) {
      if (typeof id !== 'string' || seen.has(id)) return;
      seen.add(id);
      const kind = classify(name, input);
      emit({ type: 'call', recognized: !!kind });
      if (kind === 'wait') {
        emit({
          type: 'wait',
          key: fingerprint(String(input.cell_id ?? input.session_id)),
        });
        return;
      }
      if (kind)
        pending.set(id, {
          kind,
          key: fingerprint(JSON.stringify([cwd, name, input])),
          start: line,
        });
    }
    function result(id, data) {
      const info = pending.get(id);
      pending.delete(id);
      if (!info || !data) return;
      const body =
        typeof data.body === 'string' ? data.body : JSON.stringify(data.body);
      const digest =
        body && !/tokens truncated|output truncated|\[truncated\]/i.test(body)
          ? fingerprint(body)
          : null;
      emit({ type: 'result', ...info, ok: data.ok, digest });
    }
    function message(text) {
      emit({ type: 'turn' });
      if (typeof text !== 'string' || text.length > 300 || text.length < 4)
        return;
      const normalized = text.toLowerCase().replace(/\s+/g, ' ').trim();
      if (
        /^(?:please |请)?(?:不要|别再|我说过|不是说|以后|请用|改用|记住|don't\b|do not\b|stop\b|always\b|never\b|use\b|i (?:said|told you)\b)/i.test(
          normalized,
        )
      ) {
        emit({ type: 'reminder', key: fingerprint(normalized) });
      }
    }
    const p = row.payload;
    if (
      ['session_meta', 'turn_context', 'event_msg', 'response_item'].includes(
        row.type,
      ) &&
      p
    ) {
      source = 'Codex';
      if (typeof p.cwd === 'string') cwd = p.cwd;
      if (row.type === 'event_msg' && p.type === 'user_message')
        message(p.message);
      if (
        p.type === 'token_count' &&
        p.info &&
        (p.info.last_token_usage || p.info.total_token_usage)
      ) {
        const total = tokens(p.info.total_token_usage?.total_tokens);
        const last = tokens(p.info.last_token_usage?.total_tokens);
        if (!total || total !== previousUsage)
          emit({
            type: 'tokens',
            count: last || Math.max(0, total - (previousUsage ?? total)),
          });
        previousUsage = total;
      }
      if (row.type !== 'response_item') return out;
      if (p.type === 'function_call')
        call(p.call_id, p.name, parseJSON(p.arguments));
      if (p.type === 'custom_tool_call') {
        const cmd = p.name === 'exec' && literalCommand(p.input);
        call(
          p.call_id,
          cmd ? 'exec_command' : p.name,
          cmd ? { cmd } : { script: p.input },
        );
      }
      if (
        p.type === 'function_call_output' ||
        p.type === 'custom_tool_call_output'
      ) {
        const blocks = Array.isArray(p.output) ? p.output : [];
        const header = blocks[0]?.text;
        const script =
          typeof header === 'string' &&
          /^Script (completed|failed)\n/.test(header);
        const value = script ? blocks[1]?.text : (header ?? p.output);
        const bytes = blocks.length
          ? blocks
              .slice(script ? 1 : 0)
              .reduce(
                (n, b) =>
                  n +
                  (typeof b?.text === 'string' ? Buffer.byteLength(b.text) : 0),
                0,
              )
          : typeof value === 'string'
            ? Buffer.byteLength(value)
            : 0;
        if (bytes >= 32768) emit({ type: 'large', bytes });
        if (pending.get(p.call_id)?.kind === 'script') {
          if (script)
            result(p.call_id, { ok: header.startsWith('Script completed') });
          return out;
        }
        if (script && blocks.length !== 2) {
          pending.delete(p.call_id);
          return out;
        }
        const parsed =
          typeof value === 'string' && value.startsWith('Script completed\n')
            ? value.split('\n').slice(2).join('\n').trim()
            : value;
        const patch =
          pending.get(p.call_id)?.kind === 'edit' &&
          /^Success\. Updated the following files:/m.test(parsed);
        result(p.call_id, patch ? { ok: true } : shellResult(parsed));
      }
    } else if (
      ['assistant', 'user'].includes(row.type) &&
      row.message &&
      !row.isMeta
    ) {
      source = 'Claude Code';
      const { id, content, usage } = row.message;
      if (
        row.type === 'assistant' &&
        usage &&
        (!id || !seen.has('usage:' + id))
      ) {
        if (id) seen.add('usage:' + id);
        const count = [
          'input_tokens',
          'cache_read_input_tokens',
          'cache_creation_input_tokens',
          'output_tokens',
        ].reduce((sum, k) => sum + tokens(usage[k]), 0);
        emit({ type: 'tokens', count });
      }
      if (row.type === 'user' && typeof content === 'string') message(content);
      if (Array.isArray(content))
        for (const block of content) {
          if (block?.type === 'tool_use')
            call(block.id, block.name, block.input);
          if (
            block?.type === 'tool_result' &&
            (typeof block.content === 'string' || Array.isArray(block.content))
          ) {
            const bytes =
              typeof block.content === 'string'
                ? Buffer.byteLength(block.content)
                : Array.isArray(block.content)
                  ? block.content.reduce(
                      (n, b) =>
                        n +
                        (typeof b?.text === 'string'
                          ? Buffer.byteLength(b.text)
                          : 0),
                      0,
                    )
                  : 0;
            if (bytes >= 32768) emit({ type: 'large', bytes });
            result(block.tool_use_id, {
              ok: !block.is_error,
              body: block.content,
            });
          }
          if (block?.type === 'text' && row.type === 'user')
            message(block.text);
        }
    }
    return out;
  };
}
