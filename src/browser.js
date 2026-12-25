'use strict';
const $ = (selector) => document.querySelector(selector);
const report = JSON.parse($('#data').textContent);
const { current, previous, days, demo } = report;
const canvas = $('#poster');
const ctx = canvas.getContext('2d');
let zh = navigator.language.startsWith('zh');
let index = 0;
const tr = (en, cn) => (zh ? cn : en);
const pad = (n) => String(n).padStart(2, '0');
const cards = current.findings.length
  ? current.findings
  : [{ kind: 'summary', examples: [{ count: current.calls }] }];

function copy(kind, n) {
  const dict = {
    read: [
      [
        'Same file.',
        'reads.',
        'Maybe it changed this time.',
        'Repeat reads',
        'reads',
        '01 FILE',
      ],
      [
        '同一文件',
        '次读取',
        '万一这次变了呢？',
        '重复读取',
        '次读取',
        '同一文件',
      ],
    ],
    fail: [
      [
        'Try again.',
        'fails.',
        'One more try should do it.',
        'Failed retries',
        'attempts',
        '01 TASK',
      ],
      [
        '再试一次',
        '次失败',
        '再来一次应该就好了。',
        '连续失败',
        '次尝试',
        '同一操作',
      ],
    ],
    edit: [
      [
        'Checked.',
        n === 1 ? 'edit.' : 'edits.',
        'One last little change…',
        'Checks before edits',
        n === 1 ? 'edit' : 'edits',
        '01 CHECK',
      ],
      [
        '检查之后',
        '次改动',
        '最后再改一点点……',
        '检查后又修改',
        '次改动',
        '一次检查',
      ],
    ],
    wait: [
      [
        'Still there?',
        'polls.',
        'Are we there yet?',
        'Repeated polling',
        'polls',
        '01 JOB',
      ],
      [
        '还没好吗',
        '次轮询',
        '让我再看一眼。',
        '重复轮询',
        '次轮询',
        '同一任务',
      ],
    ],
    reminder: [
      [
        'I said it.',
        'logs.',
        'Maybe write that one down.',
        'Repeated instructions',
        'logs',
        '01 PHRASE',
      ],
      [
        '我说过了',
        '份记录',
        '这条值得记下来。',
        '重复指令',
        '份记录',
        '同一句话',
      ],
    ],
    large: [
      [
        'One reply.',
        'KiB.',
        'A little light reading.',
        'Large tool outputs',
        'KiB',
        '01 REPLY',
      ],
      ['一次输出', 'KiB', '亿点点阅读量。', '大段工具输出', 'KiB', '单次输出'],
    ],
    summary: [
      [
        'This run.',
        n === 1 ? 'call.' : 'calls.',
        current.sessions
          ? 'No highlights detected.'
          : 'No supported events found.',
        'Summary',
        'calls',
        'REPLAY',
      ],
      [
        '本期回顾',
        '次调用',
        current.sessions ? '未检测到符合条件的片段。' : '未找到支持的记录。',
        '概览',
        '次调用',
        '本期回顾',
      ],
    ],
  };
  return dict[kind][zh ? 1 : 0];
}

function explain(kind) {
  return {
    read: tr(
      'The same read returned identical recorded content at least three times in one turn. Check for redundant reads before caching anything.',
      '同一轮内，相同读取操作至少三次返回一致的记录内容。先检查是否有必要反复读取。',
    ),
    fail: tr(
      'The same operation failed at least three times in succession among recognized results. Compare the errors before retrying.',
      '在可识别的结果中，同一操作连续失败至少三次。建议对比错误再决定是否重试。',
    ),
    edit: tr(
      'Edits followed a passing check without another recognized check in that turn. A later turn or an external run may have covered them. Recheck the final diff.',
      '该轮检查通过后发生改动，未再识别到检查。后续会话或外部验证可能已覆盖，请核对最终变更。',
    ),
    wait: tr(
      'Three or more status requests for the same job. This may be normal for a long build. Consider a longer polling interval.',
      '对同一任务至少查询三次状态。长时间构建时这可能正常，可考虑延长等待间隔。',
    ),
    reminder: tr(
      'The same short instruction appears in multiple logs. Consider moving a stable preference to project rules. Copied histories can also match.',
      '多份记录出现相同短指令。稳定的偏好可以写入项目规则，复制的历史也可能命中。',
    ),
    large: tr(
      'A tool returned at least 32 KiB of recorded text. Consider narrower queries. Size includes formatting and does not measure token cost.',
      '单次工具记录的文本超过或等于 32 KiB。尝试缩小查询范围。大小包含格式信息，不能折算为实际费用。',
    ),
  }[kind];
}

function duration(item) {
  const s = Math.round((item.last.ts - item.first.ts) / 1000);
  return pad(Math.floor(s / 60)) + 'm ' + pad(s % 60) + 's';
}

function draw() {
  const { kind, examples, incidents } = cards[index];
  const item = examples[0];
  const n = item.count;
  const [title, unit, subtitle, , metric, badge] = copy(kind, n);
  const dark = '#100d09';
  ctx.save();
  ctx.scale(2, 2);
  ctx.clearRect(0, 0, 900, 432);
  ctx.beginPath();
  ctx.roundRect(2, 2, 896, 428, 24);
  ctx.fillStyle = '#ffeed2';
  ctx.fill();
  ctx.clip();
  ctx.drawImage($('#robot'), 465, -2, 415, 376);
  function text(label, x, y, max, font, color = dark) {
    ctx.fillStyle = color;
    ctx.font = font;
    ctx.fillText(label, x, y, max);
    if (font.includes('Anton')) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.strokeText(label, x, y, max);
    }
  }
  const mono = 'bold 22px Menlo,Consolas,monospace';
  const tag =
    days === 7
      ? tr('WEEKLY REPLAY', '每周回顾')
      : days + tr('-DAY REPLAY', ' 天回顾');
  text(
    tag + '  /  ' + pad(index + 1) + (demo ? tr('  ·  DEMO', '  ·  示例') : ''),
    34,
    42,
    440,
    mono,
  );
  const font = zh ? '900 104px sans-serif' : '120px Anton, sans-serif';
  text(title, 29, 165, 449, font);
  ctx.font = font;
  const number = n.toLocaleString('en-US');
  const space = zh ? 5 : 15;
  const width = ctx.measureText(number).width;
  const ratio = Math.min(
    1,
    (446 - space) / (width + ctx.measureText(unit).width),
  );
  text(number, 29, 284, width * ratio, font, '#f04405');
  text(
    unit,
    29 + space + width * ratio,
    284,
    ctx.measureText(unit).width * ratio,
    font,
  );
  text(subtitle, 34, 336, 417, 'bold 32px Arial,sans-serif');
  ctx.strokeStyle = dark;
  ctx.lineWidth = 7;
  ctx.stroke();
  ctx.fillRect(31, 372, 838, 2);
  const bottom =
    kind === 'summary'
      ? current.sessions + tr(' LOGS', ' 份日志')
      : kind === 'large'
        ? incidents + tr(' TOTAL', ' 次记录')
        : duration(item) + tr(' ELAPSED', ' 跨度');
  const labels = [badge, n + ' ' + metric.toUpperCase(), bottom, 'AgentOops'];
  [34, 215, 420, 728].forEach((x, i) => {
    if (i) ctx.fillRect(x - 24, 387, 2, 23);
    text(
      labels[i],
      x,
      405,
      [140, 163, 264, 143][i],
      i === 3 ? '900 25px Arial' : mono,
    );
  });
  ctx.restore();
  canvas.setAttribute(
    'aria-label',
    [title, n, unit, subtitle, ...labels].join(' '),
  );
  $('#index').textContent = index + 1 + ' / ' + cards.length;
}

function evidence(point) {
  const lines = point.start ? point.start + '–' + point.line : point.line;
  return (
    point.source +
    ' · ' +
    point.file +
    ' #' +
    lines +
    ' · ' +
    new Date(point.ts).toLocaleString(zh ? 'zh-CN' : 'en-US')
  );
}

function node(parent, tag, value) {
  const el = document.createElement(tag);
  if (value != null) el.textContent = value;
  parent.append(el);
  return el;
}

function render() {
  document.documentElement.lang = zh ? 'zh-CN' : 'en';
  $('#mode').textContent = demo
    ? tr('Demo data', '演示数据')
    : tr('Private', '本地报告');
  $('h2').textContent = tr('The replay', '回放记录');
  $('#period').textContent = tr(
    'Last ' + days + ' days',
    '最近 ' + days + ' 天',
  );
  $('#privacy').textContent = demo
    ? tr('Fictional data · No logs accessed', '虚构数据 · 未访问本机日志')
    : tr(
        'Local only · Share the PNG, not this file',
        '仅限本地 · 分享请使用 PNG',
      );
  $('#download span').textContent = tr('Download PNG', '下载 PNG');
  $('#back').disabled = $('#next').disabled = cards.length < 2;
  $('#back').ariaLabel = tr('Previous', '上一张');
  $('#next').ariaLabel = tr('Next', '下一张');
  $('#list').replaceChildren();
  current.findings.forEach(({ kind, examples, incidents }, i) => {
    const n = examples[0].count;
    const [, , , title, unit] = copy(kind, n);
    const row = node($('#list'), 'details');
    const summary = node(row, 'summary');
    node(summary, 'b', pad(i + 1));
    summary.append(title);
    node(summary, 'span', n + ' ' + unit);
    const detail = node(row, 'div');
    detail.className = 'detail';
    node(detail, 'p', explain(kind));
    const previousCount =
      previous.findings.find((f) => f.kind === kind)?.incidents ?? 0;
    node(
      detail,
      'strong',
      tr('Matches this period / previous period', '本期 / 上期匹配数') +
        ' · ' +
        incidents +
        ' / ' +
        (previous.sessions ? previousCount : '—'),
    );
    const ul = node(detail, 'ul');
    for (const example of examples) {
      const li = node(ul, 'li');
      node(li, 'b', example.count + ' ' + unit + ' · ');
      node(
        li,
        'code',
        evidence(example.first) +
          (example.first.file === example.last.file &&
          example.first.ts === example.last.ts &&
          example.first.line === example.last.line
            ? ''
            : ' → ' + evidence(example.last)),
      );
    }
    if (!demo)
      node(detail, 'code', 'agentoops --locate ' + examples[0].first.file);
    row.addEventListener('toggle', () => {
      if (row.open) {
        index = i;
        draw();
      }
    });
  });
  $('#info').replaceChildren();
  const format = (stats) =>
    stats.sessions +
    tr(' logs', ' 份日志') +
    ' · ' +
    stats.calls +
    tr(' calls', ' 次调用') +
    ' · ' +
    (stats.tokens ? stats.tokens.toLocaleString() : '—') +
    ' tokens';
  node(
    $('#info'),
    'strong',
    tr('This period', '本期') + '  ' + format(current),
  );
  node(
    $('#info'),
    'div',
    tr('Previous', '上期') +
      '  ' +
      (previous.sessions ? format(previous) : '—'),
  );
  if (!demo) {
    node(
      $('#info'),
      'div',
      tr(
        'Paired tool results (including script status)',
        '已配对结果（含脚本状态）',
      ) +
        ' ' +
        current.results +
        ' / ' +
        current.calls +
        ' · ' +
        tr('Malformed lines', '无效行') +
        ' ' +
        report.malformed,
    );
    node(
      $('#info'),
      'div',
      tr(
        'Partial evidence only. Missing results do not prove a pass or failure.',
        '只展示日志中可识别的证据。缺少记录不能证明成功或失败。',
      ),
    );
    if (!current.sessions)
      node($('#info'), 'code', 'agentoops --input /path/to/logs --days 30');
  }
  $('.source').hidden = !demo;
  $('#copy').textContent = tr('Copy command', '复制命令');
  draw();
}

$('#lang').onclick = () => {
  zh = !zh;
  render();
};
$('#next').onclick = () => {
  index = (index + 1) % cards.length;
  draw();
};
$('#back').onclick = () => {
  index = (index + cards.length - 1) % cards.length;
  draw();
};
$('#download').onclick = () => {
  const a = document.createElement('a');
  a.href = canvas.toDataURL('image/png');
  a.download = 'agentoops-' + cards[index].kind + '.png';
  a.click();
};
$('#copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText($('.source code').textContent);
    $('#copy').textContent = tr('Copied', '已复制');
  } catch {
    const range = document.createRange();
    range.selectNodeContents($('.source code'));
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(range);
    $('#copy').textContent = tr('Use Ctrl/Cmd+C', '按 Ctrl/Cmd+C');
  }
};
Promise.all([document.fonts.load('120px Anton'), $('#robot').decode()]).then(
  () => {
    render();
    $('#download').disabled = false;
  },
);
