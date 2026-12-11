# UsagePeek Bar

Your Claude Code session (5-hour) and weekly limits in a slim bar above the prompt, with the time left until each one resets. Green under 50%, amber from 50%, red past 80%. Free, from the makers of [UsagePeek AI](https://usagepeek.com/claude-code).

Works in the Claude Code terminal and in the Code tab of Claude Desktop, on Windows, macOS and Linux. It needs Claude Code 2.1.331 or later and a Claude Pro, Max or Ultra subscription: Claude Code only reports limits for those plans, and the bar appears after the first answer of a session.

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

## UsagePeek AI

> [!TIP]
> **Want the full experience? Get the Windows app.**
>
> It keeps your limits beside the clock all day, not only inside Claude Code, adds the per-model caps your plan has, warns you at 80% and 95%, and brings back the Claude Code projects you queue when your session limit resets, even ones you closed.
>
> [Get UsagePeek AI from the Microsoft Store](https://apps.microsoft.com/detail/9NNZK4V8CZM0?cid=usagepeek-bar-readme) · [usagepeek.com](https://usagepeek.com/claude-code)

On Windows, the bar's settings end with this same card (not under WSL, and not while UsagePeek AI's own bar shows in this one's place).

## Auto-continue

When a usage limit stops Claude in the middle of a task, the bar says so. Turn on auto-continue (click **Auto-continue** right there, or in the settings) and, five minutes after that limit resets, the bar asks Claude to pick the task back up where it stopped. It sends this, once per stop:

> Your usage limit has reset (message sent by UsagePeek Bar). Continue the task you were working on when the limit stopped you, from where you left off. If it is already done, say so in one line and stop. If you need a decision from me, ask and wait: I may be away.

- Claude Code already continues on its own: at the reset in the terminal, about a minute after it in Claude Desktop. The bar is the backstop for when that does not happen. If a turn starts first (Claude Code's own, or you typing), the bar stands down.
- It only acts on a session or weekly limit at 95% or more that resets within a day. A stop for credits or a spending cap is left alone.
- It waits for your click instead, showing **Limit reset** with **Continue**, when the reset was more than half an hour ago (say the computer slept through it), when there is text in the prompt box, or after three automatic continues in a row (this bar's or UsagePeek AI's) with no other turn in between. Woken a little after the reset, it still goes, five minutes after waking.
- Until it sends, the bar shows when, with **Cancel** to skip that one.
- When a limit stops background agents (a workflow's, or one Claude runs in the background), the bar says so and when that limit resets (**Agents stopped: resets in 2h 05m**), until then or until an agent runs again. As with the message above for a stopped turn, only a session or weekly limit at 95% or more that resets within a day counts. It sends nothing for them. While Claude Code's own continue at the limit is on ("Auto-continue when limits reset" in Claude Desktop, "Continue automatically at usage limit" in the terminal; both are on by default), a workflow can wait for a reset within a day and run those agents again shortly after it. Otherwise they fail, and the main conversation hears of it, as of any other agent's stop: it stops on the same limit (or already has) and is handled as above. A stop of the conversation itself shows first.
- It works while the bar is on; with the bar off it holds nothing and sends nothing. While UsagePeek AI's own bar shows in its place, this one sends nothing and UsagePeek AI's setting decides (UsagePeek AI 1.21 or later). If the bar showing changes while a stop waits (UsagePeek AI's own bar comes up or goes away), the stop waits for your click.
- The session has to stay open: the bar lives in the running Claude Code session.
- Off until you turn it on.

## Settings

Click the ⚙ at the right of the bar (in Claude Desktop it shows when the pointer is on the bar), or type `/usagepeek-bar`. The settings show your limits right now and let you turn the bar off, hide the reset countdowns, hide the little bars, turn off the heads-up at 90%, and turn auto-continue on or off. On Windows (not under WSL) they end with the [UsagePeek AI card](#usagepeek-ai): the desktop app, with a link to its Microsoft Store page. Your choices are kept across sessions. Where no settings pane can open, `/usagepeek-bar off` and `/usagepeek-bar on` turn the bar off and back on.

## What it reads, runs and sends

- **Reads** the limit figures Claude Code already has for the session (the same ones the status line gets). Nothing is fetched.
- **Checks** whether UsagePeek AI's own bar is on in the session: its plugin is on in Claude Code's list of loaded plugins, and `~/.usagepeek/usage.json` holds a reading from the last 6 hours. It reads two things in that file and nothing else: the `fetched_at` time, and the message UsagePeek AI sends when a limit resets, so its continues count toward the three in a row. That file belongs to the UsagePeek AI desktop app, which draws its own bar when its "Bar in Claude Desktop" setting is on; while it does, this bar steps aside, auto-continue included, so you never see two and the message never goes twice.
- **Looks** at the prompt box only when auto-continue is about to send, to leave a draft of yours alone, and right before sending asks the session whether it is still busy. What it finds in the box is not kept or sent anywhere.
- **Runs** nothing. Its links are plain links. "UsagePeek" in the bar goes to https://usagepeek.com/claude-code. The settings link to the source on GitHub, to usagepeek.com, and on Windows to UsagePeek AI's Microsoft Store page, https://apps.microsoft.com/detail/9NNZK4V8CZM0?cid=usagepeek-bar-settings (the cid is a campaign label with nothing about you: the Store's reports count the visits and purchases that came from these settings).
- **Shows** a notice when a limit crosses 90% (you can turn it off), and one when auto-continue sends its message.
- **Types** the message above into the session, once per stop: on its own only with auto-continue on, or when you click **Continue**. Claude reads it as if you typed it, and that turn counts against your limits.
- **Keeps** your settings in Claude Code's own plugin storage on your computer.
- **Sends** no data anywhere: no analytics, no network requests. The only thing it sends is the message above, into your own session.

## Troubleshooting

- **No bar:** it appears after Claude's first answer in a session, on a Pro, Max or Ultra plan. Check that the plugin is enabled (`/plugin` in the terminal; in Claude Desktop, + next to the prompt box, then Plugins) and that the bar is on (`/usagepeek-bar on`). While UsagePeek AI draws its own bar, this one hides.
- **A limit reads 0% with no countdown:** its reset time passed and the window started over. The new figure comes with Claude's next answer.
- **Auto-continue did not send:** it waits for your click when the reset was more than half an hour ago (say the computer slept through it), when the prompt box had text, after three in a row, or when UsagePeek AI's bar came up or went away while the stop waited; the bar then shows **Limit reset** with **Continue**. It never acts on a weekly limit more than a day from its reset. It sends nothing while the bar is off, or while UsagePeek AI's bar shows in its place (then UsagePeek AI's setting decides).

Questions, or a security report: support@usagepeek.com

## License

MIT
