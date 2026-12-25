# AgentOops

**你的 AI 编程助手，这周又在忙什么？** 看看 Codex 和 Claude Code 有没有反复读同一份文件、连续重试失败的命令，或在检查通过后又改了代码。你可以在本机核对证据，把有趣的片段导出成漫画。

[**在线体验**](https://jsdayuan.github.io/agentoops/) · [English](README.md) · [下载版本](https://github.com/jsdayuan/agentoops/releases)

[![使用虚构数据生成的三张回放卡片](docs/replay.gif)](https://jsdayuan.github.io/agentoops/)

## 一条命令生成周报

在使用编程助手的电脑上运行，需要 Node.js 20 及以上版本、npm 和 Git。

```sh
npx --yes github:jsdayuan/agentoops#v0.1.0
```

加上 `--demo` 可以先看虚构数据，不读取本地日志。首次下载需要网络，分析在本机完成，无需 API Key，无运行时依赖，不安装钩子，不执行日志中的命令。

浏览器会打开一份独立的 HTML 报告。切换卡片查看本期典型片段，展开每行可看到最多五组证据、上期匹配次数和改进建议。卡片展示单个最大案例，展开后的对比数字统计符合条件的案例总数。

**公开分享请只使用 PNG。** 图片只绘制固定文案和汇总数字。私有 HTML 和 JSON 会保留时间、文件标识和行号，不包含对话原文、命令、输出或路径。报告默认保存在 `~/.agentoops/`，直到你手动删除。

## 如何判断

| 卡片 | 触发条件 |
| --- | --- |
| 重复读取 | 同一轮内相同读取操作至少三次返回相同的记录内容，期间未观察到成功编辑。支持 Claude Read 和简单的 `cat` 命令。 |
| 连续失败 | 在可识别的结果中，同一命令或脚本连续失败至少三次。 |
| 检查后又修改 | 测试或构建等检查通过后又有编辑，当前轮次和统计窗口内未识别到后续检查。 |
| 重复轮询 | Codex 至少三次查询同一任务的状态。长时间构建可能需要这样做。 |
| 重复指令 | 两份以上日志里出现相同的短指令。首版只匹配部分中英文指令开头。 |
| 大段工具输出 | 一次工具返回的文本记录至少 32 KiB，包含格式信息。 |

重复读取、失败和轮询的相邻匹配间隔最多十分钟。卡片时长为首尾事件的时间跨度。日志可能缺少外部检查，复制的会话历史也可能重复计数。脚本完成只代表脚本自身的状态，内部命令需要另有明确结果才能判断。建议结合原始记录复核。

Token 总数来自日志记录，可能包含缓存输入。无法据此推算单次操作费用或可省金额。横线表示没有可用总数。

## 自定义范围

默认读取 `~/.codex/sessions` 和 `~/.claude/projects`，支持 `CODEX_HOME` 和 `CLAUDE_CONFIG_DIR`。对比最近七天和此前七天，按日志文件计数，包含子代理日志。扫描目录时按文件修改时间跳过旧文件。

```sh
git clone https://github.com/jsdayuan/agentoops.git
cd agentoops
node src/cli.js --demo
node src/cli.js --days 14 --no-open --out ./replay.html
node src/cli.js --input ./my-logs --json
```

用 `node src/cli.js --locate <文件标识>` 查找原始文件，保留生成报告时的 `--input` 参数，再按行号核对。此命令会显示本地路径，请注意隐私。可以多次传入 `--input`，时间范围支持 1 至 365 天。远程环境可以用 `--no-open`。

欢迎用虚构的最小示例[反馈误报或新场景](https://github.com/jsdayuan/agentoops/issues/new)，请勿提交真实日志。使用 `npm test` 运行测试，`npm run site` 构建演示页。

如果它帮你找到了值得改进的问题，欢迎点 Star 或[关注 @jsdayuan](https://github.com/jsdayuan)。

MIT · [Anton 字体许可](assets/Anton-LICENSE.txt) · 吉祥物由 AI 生成。
