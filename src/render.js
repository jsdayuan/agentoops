import { readFileSync } from 'node:fs';

const load = (path, encoding = 'utf8') =>
  readFileSync(new URL(path, import.meta.url), encoding);

export function render(report) {
  const data = JSON.stringify(report).replaceAll('<', '\\u003c');
  return load('report.html')
    .replace('%FONT%', load('../assets/anton.woff2', 'base64'))
    .replace('%ROBOT%', load('../assets/robot.webp', 'base64'))
    .replace('%REPORT%', () => data)
    .replace('%SCRIPT%', () => load('browser.js'));
}
