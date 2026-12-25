# AgentOops

**Your coding agent’s weekly blooper reel.** Find out when Codex or Claude Code read the same file 47 times, kept retrying a failed command, or edited code after a green check. Inspect the evidence privately. Share the comic.

[**Try the live demo**](https://jsdayuan.github.io/agentoops/) · [简体中文](README.zh-CN.md) · [Releases](https://github.com/jsdayuan/agentoops/releases)

[![Three fictional AgentOops cards showing repeat reads, retries and edits after checks](docs/replay.gif)](https://jsdayuan.github.io/agentoops/)

## Run it

With Node.js 20+, npm and Git, run this in a terminal on the machine you code on.

```sh
npx --yes github:jsdayuan/agentoops#v0.1.0
```

Want a preview without reading your logs? Append `--demo`. The [web demo](https://jsdayuan.github.io/agentoops/) uses the same fictional data. No API key, telemetry, hooks or runtime dependencies. The initial package download needs internet access.

AgentOops opens a self-contained HTML report in your default browser. Pick a card with the arrows or expand a row to see up to five examples and a suggestion. The headline shows the largest example. The expanded row compares the **number of matches** with the preceding period.

**Share only the PNG.** The comic uses fixed text and aggregate numbers. Your private HTML and JSON include timestamps, log IDs and line numbers. They omit raw prompts, commands, outputs and paths. Reports stay in `~/.agentoops/` until you remove them. The CLI never runs recorded commands.

## What counts?

| Card | Evidence in the log |
| --- | --- |
| Same file | At least 3 matching reads with identical recorded content within a turn, without an observed successful edit. Claude Read or simple shell `cat`. |
| Try again | At least 3 failed results for the same command or script in succession among recognized results. |
| Checked | A passing test, build or similar check followed by an edit with no further recognized check in that turn and time window. |
| Still there? | At least 3 Codex polls for one job. A slow build may need these. |
| I said it | The same short instruction in 2+ logs. Only selected English and Chinese instruction prefixes match. |
| One reply | A single tool output with at least 32 KiB of recorded text, including formatting. |

Read, retry and poll runs allow up to ten minutes between matches. Elapsed time spans the first and last events. These are review leads. A repeated read may be deliberate, an external check may be missing, and copied histories may inflate totals. A missing result never proves success. Code-mode script status only describes the wrapper unless a supported shell result is present.

Token totals come from recorded usage, including cached input when reported. They cannot establish the cost of an individual operation or how much money you could save. A dash means no usable total.

## Inspect a run

Defaults are `~/.codex/sessions` and `~/.claude/projects`. AgentOops honors `CODEX_HOME` and `CLAUDE_CONFIG_DIR`. It reads recent JSONL files and compares two rolling seven-day windows. Each log file counts once per period, including subagent files. Old files are skipped by modification time during directory scans.

For repeat use, clone the repo and run locally. There is no build step.

```sh
git clone https://github.com/jsdayuan/agentoops.git
cd agentoops
node src/cli.js --demo
node src/cli.js --days 14 --no-open --out ./replay.html
node src/cli.js --input ./my-logs --json
```

Use `node src/cli.js --locate <id>` with the same input options to resolve an evidence ID to a file on your computer. Open the line range in your editor. Paths printed by this command can be sensitive. Repeat `--input` for multiple paths. `--days` accepts 1–365. Use `--no-open` on a remote machine.

## Help make the next replay better

Found an odd loop or a false positive? [Open an issue](https://github.com/jsdayuan/agentoops/issues/new) with a **fictional** sequence and what you expected. Please keep real logs private. Run `npm test` for the parser and CLI suite, or `npm run site` to build the public demo from fixtures.

If it caught something worth fixing, star the project or [follow @jsdayuan](https://github.com/jsdayuan) for new detectors and releases.

MIT · [Anton font, SIL OFL](assets/Anton-LICENSE.txt) · Original AI-generated mascot artwork.
