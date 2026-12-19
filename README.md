# UsagePeek Bar

**Your Claude Code usage limits, live above the prompt.** UsagePeek Bar is a free, open-source (MIT) Claude Code plugin that shows your session (5-hour) and weekly (7-day) usage limits in a slim bar above the prompt, with the time left until each one resets, in the Claude Code terminal and in Claude Desktop's Code tab. When the session or weekly usage limit stops Claude in the middle of a task, optional auto-continue can ask Claude to pick it back up five minutes after the reset, as a backstop to Claude Code's own continue.

<p align="center"><picture><source media="(prefers-reduced-motion: reduce)" srcset="https://usagepeek.com/media/usagepeek-bar-desktop-poster.jpg"><img src="https://usagepeek.com/media/usagepeek-bar-desktop.gif" width="800" alt="UsagePeek Bar above the prompt in Claude Desktop: the session limit climbs past 90%, the bar shows Limit reached, Auto-continue is clicked, and after the reset Claude picks the task back up."></picture><br><sub>In Claude Desktop: a usage limit stops the task, one click arms auto-continue, and after the reset Claude picks the task back up (the wait is sped up). <a href="https://usagepeek.com/usagepeek-bar">More on the UsagePeek Bar page</a>.</sub></p>

Works in the Claude Code terminal on Windows, macOS and Linux (an editor's integrated terminal included), and in the Code tab of Claude Desktop (not in its WSL sessions). Green under 50%, amber from 50%, red past 80%, and a heads-up when a limit passes 90%. It needs Claude Code 2.1.326 or later (`claude update` in a terminal; Claude Desktop updates its own copy) and a Claude Pro, Max or Ultra subscription: Claude Code passes these limits to plugins and the status line only on those plans ([Claude Code docs](https://code.claude.com/docs/en/statusline#rate-limit-usage)), and the bar appears after the first answer of a session. It reads the figures Claude Code already has, so there is no account to create and no network request. Free, from the makers of [UsagePeek AI](https://usagepeek.com/claude-code).

## Install

### In the Claude Code terminal

At the prompt of a Claude Code session:

```
/plugin install usagepeek-bar --marketplace usagepeek/usagepeek-bar
```

From a shell:

```
claude plugin install usagepeek-bar --marketplace usagepeek/usagepeek-bar
```

UsagePeek Bar needs Claude Code 2.1.326 or later. Check with `claude --version`; if yours is older, or `--marketplace` is not recognized, run `claude update` first. If the plugin does not load in a session that is already open, run `/reload-plugins`, or start a new session.

<p align="center"><picture><source media="(prefers-reduced-motion: reduce)" srcset="https://usagepeek.com/media/usagepeek-bar-terminal-poster.jpg"><img src="https://usagepeek.com/media/usagepeek-bar-terminal.gif" width="800" alt="UsagePeek Bar in the Claude Code terminal: Session and Weekly usage drawn as blocks with the percent and the time to each reset, under Claude's output, then Limit reached with Auto-continue."></picture><br><sub>The same bar in the Claude Code terminal, drawn with blocks, with the same auto-continue.</sub></p>

### In Claude Desktop

1. In the Code tab, click **+** next to the prompt box, then **Plugins**.
2. **Add marketplace** with `usagepeek/usagepeek-bar`.
3. **Add plugin**.

Installed it from a terminal? Then it is already there: Claude Desktop's local sessions read the same plugin settings as the terminal.

The bar appears after Claude's first answer in a session.

## UsagePeek AI

> [!TIP]
> **Want the full experience? Get the Windows app.**
>
> It keeps your limits beside the clock all day, not only inside Claude Code, adds the per-model caps your plan has, warns you at 80% and 95%, and brings back the Claude Code projects you queue when your session limit resets, even ones you closed.
>
> [Get UsagePeek AI from the Microsoft Store](https://apps.microsoft.com/detail/9NNZK4V8CZM0?cid=usagepeek-bar-readme) · [usagepeek.com](https://usagepeek.com/claude-code)

The bar's settings show this same card on Windows (not under WSL), and wherever Claude Code does not say which system it runs on; not in the minimized settings, and not while UsagePeek AI's own bar shows in this one's place.

## Auto-continue when a usage limit resets

When the session or weekly limit stops Claude in the middle of a task, the bar shows **Limit reached**. Turn on auto-continue (click **Auto-continue** right there, which turns it on for later stops too, or in the settings) and, five minutes after that limit resets, the bar asks Claude to pick the task back up where it stopped. It sends this, once per stop:

> Your usage limit has reset (message sent by UsagePeek Bar). Continue the task you were working on when the limit stopped you, from where you left off. If it is already done, say so in one line and stop. If you need a decision from me, ask and wait: I may be away.

- Claude Code can continue on its own shortly after a reset less than a day away, in the terminal and in Claude Desktop, while the session stays open. The bar is the backstop for when that does not happen. If a turn starts first (Claude Code's own, or you typing), the bar stands down.
- It only acts on a session or weekly limit at 95% or more that resets within a day. A stop for credits or a spending cap is left alone.
- It waits for your click instead, showing **Limit reset** with **Continue**, when the reset was more than half an hour ago (say the computer slept through it), when there is text in the prompt box, or after three automatic continues in a row (this bar's or UsagePeek AI's) with no other turn in between. Woken a little after the reset, it still goes, five minutes after waking.
- Until it sends, the bar shows when, with **Cancel** to skip that one.
- It works while the bar is on; with the bar off it holds nothing and sends nothing. While UsagePeek AI's own bar shows in its place, this one sends nothing and UsagePeek AI's setting decides (UsagePeek AI 1.21 or later). If the bar showing changes while a stop waits (UsagePeek AI's own bar comes up or goes away), the stop waits for your click.
- The session has to stay open: the bar lives in the running Claude Code session.
- Off until you turn it on.

## When a limit stops background agents

When a usage limit stops background agents (a workflow's, or one Claude runs in the background), the bar says so and when that limit resets (**Agents stopped: resets in 2h 05m**), until then or until an agent runs again, whether auto-continue is on or off. As with a stopped turn, only a session or weekly limit at 95% or more that resets within a day counts. It sends nothing for them. While Claude Code's own continue at the limit is on (the "Auto-continue when limits reset" checkbox in Claude Desktop; "Continue automatically at usage limit" in the terminal, on by default), a workflow can wait for a reset within a day and run those agents again shortly after it. Otherwise they fail, and the main conversation hears of it, as of any other agent's stop: it stops on the same limit (or already has) and is handled as above. A stop of the conversation itself shows first.

## Settings

<p align="center"><img src="https://usagepeek.com/media/usagepeek-bar-settings.png" width="360" alt="The UsagePeek Bar settings: the session and weekly limits right now, switches for the bar, the reset countdowns, the little bars, the heads-up at 90% and auto-continue, then the UsagePeek AI card and links to the source and to usagepeek.com."></p>

Click the ⚙ at the right of the bar (in Claude Desktop it shows when the pointer is on the bar), or type `/usagepeek-bar`. The settings show your limits right now and let you turn the bar off, hide the reset countdowns, hide the little bars, turn off the heads-up at 90%, and turn auto-continue on or off. On Windows they also show the [UsagePeek AI card](#usagepeek-ai): the desktop app, with a link to its Microsoft Store page. Your choices are kept across sessions. Where no settings pane can open, `/usagepeek-bar off` and `/usagepeek-bar on` turn the bar off and back on. In a narrow Claude Desktop window the bar leaves out the little bars first, then the countdowns, and always keeps a stop notice and its button. The bar and its settings are in English.

## What it reads, runs and sends

- **Reads** the limit figures Claude Code already has for the session (the same ones the status line gets). Nothing is fetched. It also gets the text of each turn of the main conversation as it starts, only to tell its own message and UsagePeek AI's apart from anything else when it counts automatic continues in a row, and keeps none of it. It asks the session which system it runs on, to know whether to show the UsagePeek AI card.
- **Checks** whether UsagePeek AI's own bar is on in the session: its plugin is on in Claude Code's list of loaded plugins, and `~/.usagepeek/usage.json` holds a reading from the last 6 hours. Of that file it uses two things: the `fetched_at` time, and the message UsagePeek AI sends when a limit resets, so its continues count toward the three in a row. That file belongs to the UsagePeek AI desktop app, which draws its own bar when its "Bar in Claude Desktop (Code tab)" setting is on; while it does, this bar steps aside, auto-continue included, so you never see two and the message never goes twice.
- **Looks** at the prompt box only when auto-continue is about to send, to leave a draft of yours alone, and right before sending asks the session whether it is still busy. What it finds in the box is not kept or sent anywhere.
- **Runs** nothing. Its links are plain links. In Claude Desktop, "UsagePeek" in the bar goes to https://usagepeek.com/claude-code#free-bar (in the terminal it is plain text), and the bar's buttons (Auto-continue, Cancel, Continue) are drawn as links to https://usagepeek.com/claude-code#auto-continue that the plugin catches: a click does the action and opens nothing. The settings link to the source on GitHub, to usagepeek.com, and on Windows to UsagePeek AI's Microsoft Store page, https://apps.microsoft.com/detail/9NNZK4V8CZM0?cid=usagepeek-bar-settings (the cid is a campaign label with nothing about you: the Store's reports count the visits and purchases that came from these settings).
- **Shows** a notice when a limit crosses 90% (you can turn it off), one when auto-continue sends its message, and one if the session refuses that message (then type continue to go on).
- **Types** the message above into the session, once per stop: on its own only with auto-continue on, or when you click **Continue**. Claude reads it as if you typed it, and that turn counts against your limits. That message is the only prompt the plugin ever submits, and its text is fixed: the words quoted under [Auto-continue](#auto-continue-when-a-usage-limit-resets), the same every time. Nothing from your conversation, your files, the prompt box or `~/.usagepeek/usage.json` goes into it.
- **Listens** to what Claude Code tells plugins at four moments, and changes none of it: each one is passed on exactly as it came, so no setting, instruction, tool or other plugin's hook is altered. When a session starts (a `/clear`, a `/resume` or a fork included), it adds the `/usagepeek-bar` command, takes the limits reading and lets go of a stop it kept for another conversation. When the limits reading changes, it redraws the bar. When a usage limit stops a turn or a background agent, it notes the stop and when that limit resets. When a turn starts, it ends the wait and counts automatic continues in a row.
- **Answers** its own command and no other: `/usagepeek-bar` opens the settings, `/usagepeek-bar on` and `/usagepeek-bar off` turn the bar on and off. Each replies with one line on screen, and none of them sends anything to Claude.
- **Keeps** your settings in Claude Code's own plugin storage on your computer.
- **Sends** no data anywhere: no analytics, no network requests. The only thing it sends is the message above, into your own session.

## FAQ

### How do I see my Claude Code usage limits?

Run `/usage` in Claude Code to check them once, or in Claude Desktop's Code tab click the usage ring under the prompt box. UsagePeek Bar keeps the session (5-hour) and weekly (7-day) limits in view above the prompt, each with the time left to its reset, updated with each answer.

### When does my Claude Code usage limit reset?

Claude Code reports a reset time for each limit, and the bar shows the time left next to each percent, for example 1h 46m for the session and 3d 9h for the weekly limit.

### What happens when Claude Code hits a usage limit in the middle of a task?

Claude stops, and if the session or weekly limit stopped it, the bar shows **Limit reached**. In a session left open, Claude Code can continue on its own shortly after a reset less than a day away; UsagePeek Bar's auto-continue, off until you turn it on, is the backstop: five minutes after the limit resets, it asks Claude to pick the task back up.

### Which Claude plans does it work with?

Pro, Max and Ultra. Claude Code passes the session and weekly limits to plugins only on those plans, so with an API key, or on a Team or Enterprise plan, there is nothing to show. A verified Ultra account has no 5-hour limit, so the bar shows only the weekly one.

### Will it replace my status line?

No. It does not use Claude Code's `statusLine` setting: it draws its own bar above the prompt, so a status line you already have stays as it is.

### How is it different from ccusage?

[ccusage](https://github.com/ccusage/ccusage) estimates the tokens and cost of your Claude Code use from the logs on your computer, by day, session or 5-hour block. UsagePeek Bar shows the percent of your plan's session and weekly limits as Claude Code reports them, live above the prompt while you work. They answer different questions, and you can use both.

### Is it free?

Yes, free and open source under the MIT license. It does not need UsagePeek AI, the paid Windows app from the same makers.

## Update or remove

From a shell, `claude plugin update usagepeek-bar@usagepeek-bar` gets the latest version (restart Claude Code to apply it), and `claude plugin uninstall usagepeek-bar@usagepeek-bar` removes the plugin. In a terminal session, `/plugin` opens the plugin manager; in Claude Desktop's Code tab, click + next to the prompt box, then Plugins. To keep it installed but out of sight, type `/usagepeek-bar off`.

## Troubleshooting

- **No bar:** just installed it? Run `/reload-plugins` or start a new session. It appears after Claude's first answer in a session, on a Pro, Max or Ultra plan. In Claude Desktop, plugins don't run in WSL sessions, nor in SSH sessions when the plugin is installed only on your computer. Check that the plugin is enabled (`/plugin` in the terminal; in Claude Desktop, + next to the prompt box, then Plugins) and that the bar is on (`/usagepeek-bar on`). While UsagePeek AI draws its own bar, this one hides, and while Claude Code shows a survey above the prompt, the bar waits until it is gone.
- **No countdowns or little bars in Claude Desktop:** in a narrow window the bar leaves them out to fit. Widen the window, or check the settings.
- **A limit reads 0% with no countdown:** its reset time passed and the window started over. The new figure comes with Claude's next answer.
- **Auto-continue did not send:** it waits for your click when the reset was more than half an hour ago (say the computer slept through it), when the prompt box had text, after three in a row, when the session was still busy half an hour after the reset, or when UsagePeek AI's bar came up or went away while the stop waited; the bar then shows **Limit reset** with **Continue**. If the session refused the message, a notice says so: type continue. **Cancel**, `/clear` or moving to another conversation drops the stop. It never acts on a weekly limit more than a day from its reset. It sends nothing while the bar is off, or while UsagePeek AI's bar shows in its place (then UsagePeek AI's setting decides).

Questions, or a security report: support@usagepeek.com. More on [the UsagePeek Bar page](https://usagepeek.com/usagepeek-bar) and in the [privacy policy](https://usagepeek.com/privacy#usagepeek-bar).

If the bar helps you, a star on GitHub helps other people find it.

## License

MIT
