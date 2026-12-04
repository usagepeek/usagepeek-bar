# UsagePeek Bar

Your Claude Code session (5-hour) and weekly limits in a slim bar above the prompt, with the time left until each one resets. Green under 50%, amber from 50%, red past 80%. Free, from the makers of [UsagePeek AI](https://usagepeek.com/claude-code).

Works in the Claude Code terminal and in the Code tab of Claude Desktop, on Windows, macOS and Linux. It needs a Claude Pro, Max or Ultra subscription: Claude Code only reports limits for those plans, and the bar appears after the first answer of a session.

## Install

At the prompt of a terminal session:

```
/plugin install usagepeek-bar --marketplace usagepeek/usagepeek-bar
```

From a shell:

```
claude plugin install usagepeek-bar --marketplace usagepeek/usagepeek-bar
```

In Claude Desktop: click + next to the prompt box, then Plugins, Add marketplace with `usagepeek/usagepeek-bar`, then Add plugin.

## Settings

Click the ⚙ at the right of the bar (in Claude Desktop it shows when the pointer is on the bar), or type `/usagepeek-bar`. You can turn the bar off, hide the reset countdowns and hide the little bars. Turned off, bring it back with `/usagepeek-bar on`. Your choices are kept across sessions.

## What it reads, runs and sends

- **Reads** the limit figures Claude Code already has for the session (the same ones the status line gets). Nothing is fetched.
- **Checks** whether `~/.usagepeek/usage.json` exists and was written in the last 6 hours. That file belongs to the UsagePeek AI desktop app, which draws its own bar when its "Bar in Claude Desktop" setting is on; while it does, this bar hides so you never see two. The file's contents are not read.
- **Runs** nothing. The "UsagePeek" link in the bar is a plain link to https://usagepeek.com/claude-code.
- **Shows** a one-time notice when a limit crosses 90%.
- **Keeps** your settings in Claude Code's own plugin storage on your computer.
- **Sends** nothing. No analytics, no network requests.

## Want more?

[UsagePeek AI](https://usagepeek.com/claude-code) keeps your limits beside the Windows clock all day, not only inside Claude Code, adds the per-model caps, warns you at 80% and 95%, and brings your Claude Code projects back when a limit resets. Free for 7 days, then a one-time purchase.

## License

MIT
