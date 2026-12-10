import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionRateLimit } from 'claude-code'

import type { AgentWait, Limit, Pause } from '../types'

// UsagePeek Bar: the session (5-hour) and weekly limits Claude Code itself
// reports after each answer, in a slim bar above the prompt. It reads nothing
// but the session's own figures and sends nothing over the network.
//
// Auto-continue, off until the person turns it on: when a limit stops a turn,
// the bar says so and, a few minutes after that limit resets, asks Claude to
// continue the task, unless the session went on without it.
//
// UsagePeek AI (the Windows app) installs a bar of its own when its "Bar in
// Claude Desktop" setting is on, and keeps %USERPROFILE%\.usagepeek\usage.json
// fresh while it is. Then that bar shows and this one steps aside: it draws
// nothing and sends nothing, and the app's setting decides whether a stopped
// turn goes on. A stop this one keeps out of sight meanwhile is held, as is
// one it was counting down when that bar came up: it never goes on its own,
// and should that bar go (the app closed), this one shows it waiting for a
// click. The app's plugin holds the stops it keeps out of sight the same way,
// so neither sends on its own a stop the other showed: a Cancel in either bar
// stands, and the message never goes twice.
//
// A limit that stops background agents (a workflow's, or one the Agent tool
// ran in the background) shows too, until it resets or an agent runs again,
// and nothing is sent for it. While Claude Code's own continue at the limit
// is on, a workflow can wait for a reset within a day and run its agents
// again shortly after it. Otherwise they fail, and their stop, like any other
// agent's, reaches the main conversation, which then stops on the same limit
// (or already had), and that stop is the one continued. Like a stop, it shows
// in whichever bar shows.

const limits = atom({ plugin: 'usagepeek-bar', key: 'limits' } as const, [] as Limit[])
const minute = atom({ plugin: 'usagepeek-bar', key: 'minute' } as const, 0)
const isAppBar = atom({ plugin: 'usagepeek-bar', key: 'isAppBar' } as const, false)
const pause = atom({ plugin: 'usagepeek-bar', key: 'pause' } as const, null as Pause | null)
const rev = atom({ plugin: 'usagepeek-bar', key: 'rev' } as const, 0)
const autoCount = atom({ plugin: 'usagepeek-bar', key: 'autoCount' } as const, 0)
const agentWait = atom({ plugin: 'usagepeek-bar', key: 'agentWait' } as const, null as AgentWait | null)

// The subagent runs this session started (a workflow's agents, the Agent
// tool's), by agent id, the latest RUNS_KEPT: a limit that refuses one of
// them is what shows. The engine's own forks (a compaction, memory
// extraction, a plugin's model call) carry an agent id too, but start no run,
// and there is no agent to wait for. A reload starts the list over.
const agentRuns = new Set<string>()
const RUNS_KEPT = 500
function noteRun(agentId: string): void {
  agentRuns.delete(agentId)
  agentRuns.add(agentId)
  for (const old of agentRuns) {
    if (agentRuns.size <= RUNS_KEPT) break
    agentRuns.delete(old)
  }
}

// The plugin's own page on the web: what it does and how to install it.
const SITE = 'https://usagepeek.com/claude-code#free-bar'
// UsagePeek AI's page in the Microsoft Store, which the settings offer. The
// cid is a campaign label with nothing about the person: the Store's reports
// count the visits and purchases that came from these settings.
const APP_STORE = 'https://apps.microsoft.com/detail/9NNZK4V8CZM0?cid=usagepeek-bar-settings'

// Claude Code continues a stopped session on its own, at the reset in the
// terminal and about a minute after it in Claude Desktop. This one goes later,
// as the backstop for when that did not happen; a turn that starts first (that
// one, or the person) stands it down.
const GRACE_MS = 5 * 60 * 1000
// Only a stop a limit really made is held: a window at least this full, with
// its reset ahead. One over a day away is never continued on its own.
const FULL_AT = 95
const FAR_MS = 24 * 60 * 60 * 1000
// More than this past the reset (the PC slept through it), the bar asks
// instead of sending. And at most MAX_AUTO in a row with no other turn between.
const STALE_MS = 30 * 60 * 1000
const MAX_AUTO = 3
// What goes to the session: the task, not a bare "continue", so a late or
// second one costs one short turn. UsagePeek AI's plugin keeps an exact copy,
// to count this bar's messages in its three in a row: the two must stay the
// same.
const PROMPT =
  'Your usage limit has reset (message sent by UsagePeek Bar). Continue the task you were working on when the limit stopped you, from where you left off. If it is already done, say so in one line and stop. If you need a decision from me, ask and wait: I may be away.'
// The link the bar answers itself (onLinkPress): a click runs the handler and
// opens nothing.
const AUTO_LINK = 'https://usagepeek.com/claude-code#auto-continue'

// The windows the bar shows, in order, and their labels.
const KINDS: Record<string, string> = { five_hour: 'Session', seven_day: 'Weekly' }

// The app's bar hides once its file is this old (UsagePeek closed): then this
// one shows again.
const APP_GONE_MS = 6 * 60 * 60 * 1000
// What the settings say, in place of a stop, while the app's bar shows.
const APP_BAR_NOTE =
  "UsagePeek AI's bar is showing instead of this one, so its setting decides whether a stopped session continues (UsagePeek AI 1.21 or later)."
// How often the bar looks at the clock and at UsagePeek AI's file. A tick
// that comes much later than this means the PC slept.
const TICK_MS = 10 * 1000
const SLEPT_MS = TICK_MS + 30 * 1000

// A heads-up when a window crosses this, once per crossing.
const WARN_AT = 90

type Tier = { hex: string; theme: 'success' | 'warning' | 'error' }
function tier(pct: number): Tier {
  if (pct > 80) return { hex: '#f0655a', theme: 'error' }
  if (pct >= 50) return { hex: '#f2b53c', theme: 'warning' }
  return { hex: '#5bc98c', theme: 'success' }
}

// "8m", "3h 05m", "5d 8h".
function countdown(iso: string | null, now: number): string {
  return iso ? left(Date.parse(iso) - now) : ''
}

function left(ms: number): string {
  if (!(ms > 0)) return '0m'
  const mins = Math.floor(ms / 60000)
  if (mins >= 1440) return `${Math.floor(mins / 1440)}d ${Math.floor((mins % 1440) / 60)}h`
  const hours = Math.floor(mins / 60)
  const m = mins % 60
  return hours > 0 ? `${hours}h ${String(m).padStart(2, '0')}m` : `${m}m`
}

function keep(rate: SessionRateLimit[]): Limit[] {
  return Object.keys(KINDS).flatMap(kind => {
    const r = rate.find(x => x.kind === kind)
    return r ? [{ kind, pct: Math.round(r.percentUsed), resetsAt: r.resetsAt ?? null }] : []
  })
}

const LOGO =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
  '<circle cx="50" cy="50" r="46" fill="#0e8f8f"/>' +
  '<circle cx="50" cy="50" r="46" fill="none" stroke="#0b6b6b" stroke-width="3"/>' +
  '<circle cx="50" cy="50" r="37" fill="none" stroke="#63dede" stroke-width="5" stroke-dasharray="150 90" stroke-linecap="round" transform="rotate(130 50 50)"/>' +
  '<polyline points="30,50 40,50 45.5,37 51,66 56,32 61.5,59 65.5,50 70,50" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>' +
  '</svg>'

function bar(pct: number, hex: string): string {
  const w = Math.round((Math.max(0, Math.min(100, pct)) / 100) * 48)
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="6" viewBox="0 0 48 6">' +
    '<rect width="48" height="6" rx="3" fill="rgba(128,128,128,0.28)"/>' +
    (w > 0 ? `<rect width="${Math.max(w, 6)}" height="6" rx="3" fill="${hex}"/>` : '') +
    '</svg>'
  )
}

function blocks(pct: number): string {
  const n = Math.round((Math.max(0, Math.min(100, pct)) / 100) * 8)
  return '▰'.repeat(n) + '▱'.repeat(8 - n)
}

// What fits on the desktop band's one line, in pixels per code-font cell.
const CELL_PX = 7.5
const PX = { brand: 92, gear: 44, gap: 16, inner: 9, bar: 48, label: 6.8, pct: 9.2, reset: 7.8 }
type Row = { label: string; pct: number; reset: string }

function widthPx(rows: Row[], bars: boolean, resets: boolean, note: string): number {
  let w = PX.brand + PX.gear
  for (const r of rows) {
    w += PX.gap + r.label.length * PX.label + PX.inner + `${r.pct}%`.length * PX.pct
    if (bars) w += PX.inner + PX.bar
    if (resets && r.reset) w += PX.inner + r.reset.length * PX.reset
  }
  return note ? w + PX.gap + note.length * PX.label : w
}

// `note` is the pause's text and action, which stay: the little bars give
// way first, then the countdowns.
function fit(rows: Row[], columns: number, note: string): { bars: boolean; resets: boolean } {
  if (!(columns > 0)) return { bars: true, resets: true }
  const room = columns * CELL_PX
  if (widthPx(rows, true, true, note) <= room) return { bars: true, resets: true }
  if (widthPx(rows, false, true, note) <= room) return { bars: false, resets: true }
  return { bars: false, resets: false }
}

// The message UsagePeek AI's plugin sends (labels.prompt in its file, in the
// app's language), as appBarIsOn last read it: its turns count in the three
// in a row too. A reload forgets it until the next tick reads the file.
let appPrompt: string | null = null

// Whether UsagePeek AI's bar is on here: its plugin ("usagepeek") is loaded
// in this session, where the engine says which are, and its file holds a
// reading from the last APP_GONE_MS, the same test that bar hides by. null:
// not known this time (the file caught mid-write, or a look at it that failed
// for another reason than the file not being there).
async function appBarIsOn($: EngineInterface, path: string | null): Promise<boolean | null> {
  if (!path) return false
  const loaded = (await $.state.get({ plugin: 'engine', key: 'plugins' }).catch(() => null))?.value
  const isApp = (name: string) => name === 'usagepeek' || name.startsWith('usagepeek@')
  if (loaded && !loaded.some(p => isApp(p.name) && p.state === 'enabled')) return false
  // Only a missing file is no file: the engine's message ends so for one.
  const stat = await $.fs.stat(path).catch(no => (/ failed: ENOENT$/.test(String(no?.message)) ? null : undefined))
  if (stat === undefined) return null
  if (stat === null || stat.kind !== 'file') return false
  try {
    const { fetched_at, labels } = JSON.parse(await $.fs.read(path)) as { fetched_at?: unknown; labels?: { prompt?: unknown } }
    if (typeof labels?.prompt === 'string' && labels.prompt !== '') appPrompt = labels.prompt
    return (await $.clock.now()) - Date.parse(String(fetched_at)) < APP_GONE_MS
  } catch {
    return null
  }
}

// The last percent seen per window, to toast a crossing once.
const last: Record<string, number> = {}

async function take($: EngineInterface, rate: SessionRateLimit[], toast: boolean): Promise<void> {
  const shown = keep(rate)
  const warn = toast && (await prefs($)).warn
  const now = await $.clock.now()
  for (const l of shown) {
    const before = last[l.kind]
    if (warn && before !== undefined && before < WARN_AT && l.pct >= WARN_AT) {
      const t = countdown(l.resetsAt, now)
      $.ui.toast(`${KINDS[l.kind]} limit at ${l.pct}%${t ? `, resets in ${t}` : ''}.`)
    }
    last[l.kind] = l.pct
  }
  await update($, limits, () => shown)
}

// The window that stopped a turn, as the session's last reading has it: a
// full one, and of those the used-up ones (100%) first, so a weekly window at
// 96% does not stand in for the session limit that stopped it; the later
// reset when two are left. None full: not a stop a reset ends (credits, a
// spending cap), so nothing to hold.
function stoppedBy(rate: SessionRateLimit[], now: number): Pause | null {
  const full = rate.flatMap(r => {
    const at = r.resetsAt ? Date.parse(r.resetsAt) : NaN
    return Object.keys(KINDS).includes(r.kind) && r.percentUsed >= FULL_AT && at > now
      ? [{ kind: r.kind, at, resetsAt: r.resetsAt as string, pct: r.percentUsed }]
      : []
  })
  if (full.length === 0) return null
  const used = full.filter(f => f.pct >= 100)
  const pick = (used.length > 0 ? used : full).reduce((a, b) => (b.at > a.at ? b : a))
  return { kind: pick.kind, resetsAt: pick.resetsAt, at: pick.at + GRACE_MS, isFar: pick.at - now > FAR_MS, isHeld: false }
}

// One at a time, so the message goes once: a tick that finds one under way
// lets it go (the next tick looks again); a click waits its turn.
let queue: Promise<void> = Promise.resolve()
let isActing = false
function oneAtATime(fn: () => Promise<void>, waits = false): Promise<void> {
  if (isActing && !waits) return Promise.resolve()
  const run = queue.then(async () => {
    isActing = true
    try {
      await fn()
    } finally {
      isActing = false
    }
  })
  queue = run.catch(() => undefined)
  return run
}

// Writes `change` over the pause only while it is still `p` (a Cancel, a turn
// or a /clear may have taken it meanwhile), and says whether it did.
async function swap($: EngineInterface, p: Pause, change: Pause | null): Promise<boolean> {
  let isSame = false
  await update($, pause, cur => {
    isSame = cur !== null && cur.kind === p.kind && cur.resetsAt === p.resetsAt && cur.at === p.at && cur.isHeld === p.isHeld
    return isSame ? change : cur
  })
  return isSame
}

// Whether background agents a limit stopped still wait for its reset.
function isWaiting(wait: AgentWait | null, now: number): boolean {
  return wait !== null && now < Date.parse(wait.resetsAt)
}

// Agents get through again: none waits for a limit any more.
async function dropAgentWait($: EngineInterface): Promise<void> {
  if ((await read($, agentWait)) !== null) await update($, agentWait, () => null)
}

// Woken past the reset: Claude Code's own continue goes first on waking, so
// this one waits GRACE_MS more, or asks at once if that lands past STALE_MS.
async function wake($: EngineInterface, now: number): Promise<void> {
  await update($, pause, p => {
    if (!p || p.isHeld || p.isFar) return p
    const resetAt = Date.parse(p.resetsAt)
    if (now < resetAt || p.at >= now + GRACE_MS) return p
    return now + GRACE_MS - resetAt > STALE_MS ? { ...p, isHeld: true } : { ...p, at: now + GRACE_MS }
  })
}

// Past its time, the pause continues the session when the person turned
// auto-continue on. Whatever makes sending a guess (the reset long past, a
// draft in the box, MAX_AUTO in a row) holds it instead: the bar then offers
// Continue. `path` is UsagePeek AI's file, looked at again right before the
// message goes.
function settle($: EngineInterface, now: number, path: string | null): Promise<void> {
  return oneAtATime(() => settleNow($, now, path))
}

async function settleNow($: EngineInterface, now: number, path: string | null): Promise<void> {
  const p = await read($, pause)
  if (!p || p.isHeld || p.isFar || now < p.at || !(await prefs($)).autoContinue) return
  const draft = await $.prompt.read().catch(() => ({ text: '' }))
  if (now - Date.parse(p.resetsAt) > STALE_MS || draft.text.trim() !== '' || (await read($, autoCount)) >= MAX_AUTO) {
    await swap($, p, { ...p, isHeld: true })
    return
  }
  // Something still runs (a background agent): the next tick tries again.
  let isBusy = false
  try {
    isBusy = (await $.session.info())?.state?.status === 'busy'
  } catch {
    // An engine without session.info, or the call failed: go on.
  }
  if (isBusy) return
  // UsagePeek AI's bar may have come up since the tick looked: then the stop
  // is out of sight here, and the next tick holds it. A file caught mid-write,
  // or a look that failed: what the tick last saw decides.
  if ((await appBarIsOn($, path)) ?? (await read($, isAppBar))) return
  // Auto-continue may have been turned off meanwhile.
  if (!(await prefs($)).autoContinue) return
  if (!(await swap($, p, null))) return
  if (await send($)) {
    await update($, autoCount, n => n + 1)
    $.ui.toast(`${KINDS[p.kind] ?? 'Usage'} limit reset: UsagePeek Bar is continuing this session.`)
  } else {
    await update($, pause, cur => cur ?? { ...p, isHeld: true })
  }
}

// Types the message into the session. False when it did not go in (a hook or
// the engine refused it, or the call failed), with a notice that says so.
async function send($: EngineInterface): Promise<boolean> {
  const r = await $.prompt.submit({ text: PROMPT, asUser: true }).catch(() => null)
  if (r !== null && r.drop === undefined) return true
  $.ui.toast('UsagePeek Bar could not continue this session. Type continue to go on.')
  return false
}

// The rows the bar and the settings pane draw. A window past its reset has
// started over: 0%, until the next answer brings the new figure.
function rowsOf(shown: Limit[], now: number, resets: boolean): Row[] {
  return shown.map(l => {
    const isOver = l.resetsAt !== null && Date.parse(l.resetsAt) <= now
    return { label: KINDS[l.kind] ?? l.kind, pct: isOver ? 0 : l.pct, reset: resets && !isOver ? countdown(l.resetsAt, now) : '' }
  })
}

// A limit stopped the last turn: what happens next, and the one action that
// fits it. With no such stop, background agents a limit stopped show until it
// resets, with nothing to press.
type PauseView = { text: string; action: { label: string; onPress: () => unknown } | null }
function pauseView($: EngineInterface, stop: Pause | null, wait: AgentWait | null, p: Prefs, now: number): PauseView {
  if (stop === null) {
    if (wait === null || !isWaiting(wait, now)) return { text: '', action: null }
    return { text: `Agents stopped: resets in ${left(Date.parse(wait.resetsAt) - now)}`, action: null }
  }
  if (p.autoContinue && !stop.isFar && !stop.isHeld) {
    return { text: `Continues in ${left(stop.at - now)}`, action: { label: 'Cancel', onPress: () => update($, pause, () => null) } }
  }
  if (now < Date.parse(stop.resetsAt)) {
    // A held stop waits for a click whatever the setting says: no offer.
    const canArm = !stop.isFar && !stop.isHeld && !p.autoContinue
    return { text: 'Limit reached', action: canArm ? { label: 'Auto-continue', onPress: () => setPref($, { autoContinue: true }) } : null }
  }
  const go = () =>
    oneAtATime(async () => {
      const cur = await read($, pause)
      if (cur === null || !(await swap($, cur, null))) return
      await update($, autoCount, () => 0)
      if (!(await send($))) await update($, pause, c => c ?? { ...cur, isHeld: true })
    }, true)
  return { text: 'Limit reset', action: { label: 'Continue', onPress: go } }
}

// The person's choices, kept across sessions in $.store. A store read does not
// redraw a drawing, so each change bumps `rev`, which the drawings read.
type Prefs = { isOn: boolean; resets: boolean; bars: boolean; warn: boolean; autoContinue: boolean }
const DEFAULTS: Prefs = { isOn: true, resets: true, bars: true, warn: true, autoContinue: false }
const PREFS_KEY = 'prefs'
const SETTINGS = 'usagepeek-bar-settings'

async function prefs($: EngineInterface): Promise<Prefs> {
  const stored = (await $.store.get(PREFS_KEY)) as Partial<Prefs> | undefined
  return { ...DEFAULTS, ...(stored ?? {}) }
}

async function setPref($: EngineInterface, change: Partial<Prefs>): Promise<void> {
  await $.store.set(PREFS_KEY, { ...(await prefs($)), ...change })
  // With the bar off no stop is kept, from this moment, nor agents waiting.
  if (change.isOn === false) {
    await update($, pause, () => null)
    await dropAgentWait($)
  }
  await update($, rev, n => n + 1)
}

async function openSettings($: EngineInterface): Promise<boolean> {
  const opened = await $.ui.open({ id: SETTINGS, title: 'UsagePeek Bar' }).catch(() => null)
  return opened?.isPlaced === true
}

// UsagePeek AI is a Windows app, and what it does for Claude Code (resuming
// queued projects, its own bar) reaches only sessions that run on Windows
// itself. The settings offer it there and where the engine leaves the platform
// out; not on macOS, Linux, WSL or any other system ('unknown' is never
// Windows), nor while its own bar shows in this one's place (that person has
// it).
async function offersApp($: EngineInterface, isApp: boolean): Promise<boolean> {
  if (isApp) return false
  const platform = (await $.session.info().catch(() => null))?.platform
  return platform === undefined || platform === 'windows'
}

function usagePath(home: string | undefined): string | null {
  if (!home) return null
  const sep = home.includes('\\') ? '\\' : '/'
  return `${home.replace(/[\\/]+$/, '')}${sep}.usagepeek${sep}usage.json`
}

// This bar sends only while it is in charge: on, with UsagePeek AI's bar not
// showing in its place. A stop it keeps while that bar shows is held, out of
// sight and unsent, so should that bar go first (the app closed) it waits
// here for a click. With this bar off it keeps none.
async function isActive($: EngineInterface): Promise<boolean> {
  return (await prefs($)).isOn && !(await read($, isAppBar))
}

// Every TICK_MS: the minute the countdowns read, whether UsagePeek AI's bar is
// on, the limits again when a /clear left none, and the pause: held while
// that bar shows (a stop out of sight here never goes on its own), settled
// while this bar is in charge, dropped with this bar off.
let lastTick = 0
async function tick($: EngineInterface, path: string | null): Promise<void> {
  const now = await $.clock.now()
  if (lastTick > 0 && now - lastTick > SLEPT_MS) await wake($, now)
  lastTick = now
  const m = Math.floor(now / 60000)
  if (m !== (await read($, minute))) await update($, minute, () => m)
  const isOn = await appBarIsOn($, path)
  if (isOn !== null && isOn !== (await read($, isAppBar))) await update($, isAppBar, () => isOn)
  // Background agents a limit stopped wait no longer once it resets.
  const wait = await read($, agentWait)
  if (wait !== null && !isWaiting(wait, now)) await update($, agentWait, cur => (cur?.resetsAt === wait.resetsAt ? null : cur))
  if (await read($, isAppBar)) {
    const p = await read($, pause)
    if (p !== null && !p.isHeld) await swap($, p, { ...p, isHeld: true })
  }
  if ((await read($, limits)).length === 0) await take($, (await $.session.usage()).rateLimits, false)
  if (await isActive($)) await settle($, now, path)
  else if (!(await prefs($)).isOn) {
    // Turned off, here or in another session (the settings are shared, this
    // session's state is not): no stop is kept, nor agents waiting.
    if ((await read($, pause)) !== null) await update($, pause, () => null)
    await dropAgentWait($)
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'usagepeek-bar', description: 'UsagePeek Bar settings: on, off, or open the settings' })

    const path = usagePath((await $.env.get('USERPROFILE')) ?? (await $.env.get('HOME')))
    await take($, (await $.session.usage()).rateLimits, false)
    await tick($, path)
    // A tick a reload or a closing session cut short is let go: the next one
    // reads everything again.
    $.clock.every(TICK_MS, () => tick($, path).catch(() => {}))

    return next(e)
  })

  // /clear, /resume and the like change the conversation without a
  // session.start: read the limits and the app's file again right away. A
  // cleared conversation has nothing left to continue, and neither has one the
  // stop was not made in (a /resume or a fork into another): the stop goes,
  // and the count of automatic ones with it. One kept with no conversation
  // (stored before it was noted) stays. Background agents a limit stopped go
  // the same way: the bar shows them for the conversation they ran in.
  on('classic.SessionStart', async ($, e, next) => {
    try {
      const isElsewhere = (id: string | undefined) => !!id && typeof e.session_id === 'string' && e.session_id !== '' && e.session_id !== id
      if (e.source === 'clear' || isElsewhere((await read($, pause))?.sessionId)) {
        await update($, pause, () => null)
        await update($, autoCount, () => 0)
      }
      const wait = await read($, agentWait)
      if (wait !== null && (e.source === 'clear' || isElsewhere(wait.sessionId))) await update($, agentWait, () => null)
      await take($, (await $.session.usage()).rateLimits, false)
      await tick($, usagePath((await $.env.get('USERPROFILE')) ?? (await $.env.get('HOME'))))
    } catch {
      // The bar catches up on the next tick.
    }
    return next(e)
  })

  on('session.measure', async ($, e, next) => {
    if (e.changed.includes('rateLimits')) await take($, e.rateLimits, true)
    return next(e)
  })

  // A limit stopped the main conversation's turn: keep it, with the
  // conversation it stopped, until that limit resets (settle, on the tick,
  // then continues it or lets it go). Kept while the bar is on, and held from
  // the start when it cannot go on its own: UsagePeek AI's bar shows in this
  // one's place (the stop is out of sight here), or MAX_AUTO automatic
  // continues went in a row.
  // A limit that stopped a subagent's run (a workflow's agent, a background
  // agent) is only shown, and nothing is sent for it. While Claude Code's own
  // continue at the limit is on, a workflow can wait for a reset up to a day
  // away, as auto-continue does, then run its agents again; otherwise its
  // agents fail, and the main conversation hears of it. A refusal under an
  // agent id no run started with (one of the engine's own forks) shows
  // nothing.
  on('classic.StopFailure', async ($, e, next) => {
    const isRun = e.agent_id !== undefined && agentRuns.has(e.agent_id)
    if (e.error === 'rate_limit' && (await prefs($)).isOn) {
      try {
        const stop = stoppedBy((await $.session.usage()).rateLimits, await $.clock.now())
        if (stop && e.agent_id === undefined) {
          const path = usagePath((await $.env.get('USERPROFILE')) ?? (await $.env.get('HOME')))
          const isOutOfSight = (await appBarIsOn($, path)) ?? (await read($, isAppBar))
          const isHeld = isOutOfSight || (await read($, autoCount)) >= MAX_AUTO
          await update($, pause, () => ({ ...stop, isHeld, ...(e.session_id ? { sessionId: e.session_id } : {}) }))
        } else if (stop && !stop.isFar && isRun) {
          // Agents stopped on two windows wait for the later reset.
          const wait: AgentWait = { resetsAt: stop.resetsAt, ...(e.session_id ? { sessionId: e.session_id } : {}) }
          await update($, agentWait, cur =>
            cur !== null && cur.sessionId === wait.sessionId && Date.parse(cur.resetsAt) > Date.parse(wait.resetsAt) ? cur : wait,
          )
        }
      } catch {
        // No reading to time it by: nothing to keep.
      }
    }
    return next(e)
  })

  // A turn of the main conversation started (the person, Claude Code's own
  // auto-continue, this bar's message or UsagePeek AI's): the pause is over.
  // The three in a row count both plugins' messages: this bar's own was
  // counted when it went, UsagePeek AI's counts here, and any other turn
  // starts the count over.
  // A subagent's run starting (a workflow running its agents again after the
  // reset) ends the wait of the agents a limit stopped, and is noted as a run:
  // one the limit refuses at once shows it again.
  on('turn.start', async ($, e, next) => {
    if (e.agentId !== undefined) noteRun(e.agentId)
    if (e.agentId === undefined) {
      if ((await read($, pause)) !== null) await update($, pause, () => null)
      if (e.text === appPrompt) await update($, autoCount, n => n + 1)
      else if (e.text !== PROMPT && (await read($, autoCount)) !== 0) await update($, autoCount, () => 0)
    } else await dropAgentWait($)
    return next(e)
  })

  on('command.run', { command: 'usagepeek-bar' }, async ($, e) => {
    const arg = e.args.trim().toLowerCase()
    if (arg === 'on' || arg === 'off') {
      await setPref($, { isOn: arg === 'on' })
      const text = arg === 'on' ? 'UsagePeek Bar is on.' : 'UsagePeek Bar is off, and auto-continue with it, until you turn it back on.'
      return { text, isTextDisplayOnly: true }
    }
    const text = (await openSettings($))
      ? 'UsagePeek Bar settings opened.'
      : 'UsagePeek Bar settings open in the Claude Code terminal or in Claude Desktop. Here: /usagepeek-bar off, or /usagepeek-bar on.'
    return { text, isTextDisplayOnly: true }
  })

  // The settings pane: what the limits read now, then each setting with what
  // it does, in cards. On and Off are two buttons, the chosen one filled.
  on('ui.render', { component: 'Pane', requestId: SETTINGS }, async ($, e) => {
    const ui = $.ui.resolve(e)
    const { Box, Button, Text, Progress, Link } = ui
    const shown = await read($, limits)
    await read($, minute)
    await read($, rev)
    const p = await prefs($)
    const now = await $.clock.now()
    const rows = rowsOf(shown, now, true)
    // While UsagePeek AI's bar shows in this one's place, a stop is not this
    // one's to send: the pane says so instead of when it would go.
    const isApp = await read($, isAppBar)
    const status: PauseView = isApp ? { text: '', action: null } : pauseView($, await read($, pause), await read($, agentWait), p, now)
    const width = Math.max(30, Math.min(e.props.bodyColumns || 72, 88))

    // Minimized on the desktop: what reads at a glance, as clicks may not reach it.
    if (e.props.placement === 'widget') {
      return (
        <Box flexDirection="column" rowGap="xs">
          {rows.map(r => (
            <Text key={`glance-${r.label}`} size="footnote">
              {r.label} {r.pct}%{r.reset ? ` · ${r.reset}` : ''}
            </Text>
          ))}
          {rows.length === 0 && !isApp && status.text === '' && (
            <Text key="glance-empty" size="footnote" dimColor>
              Limits show after Claude's first answer, on a Pro, Max or Ultra plan.
            </Text>
          )}
          {isApp && (
            <Text key="glance-app" size="footnote" dimColor>
              {APP_BAR_NOTE}
            </Text>
          )}
          {status.text !== '' && (
            <Text key="glance-pause" size="footnote" weight="semibold" color="warning">
              {status.text}
            </Text>
          )}
        </Box>
      )
    }

    const choice = (k: keyof Prefs, title: string, about: string) => (
      <Box key={k} flexDirection="row" alignItems="center" justifyContent="space-between" columnGap="lg">
        <Box flexDirection="column" flexShrink={1} minWidth={0}>
          <Text weight="medium">{title}</Text>
          <Text size="footnote" dimColor>
            {about}
          </Text>
        </Box>
        <Box flexDirection="row" flexShrink={0}>
          <Button key={`on-${k}`} label="On" variant={p[k] ? 'primary' : 'secondary'} onPress={() => setPref($, { [k]: true })} />
          <Button key={`off-${k}`} label="Off" variant={p[k] ? 'secondary' : 'primary'} onPress={() => setPref($, { [k]: false })} />
        </Box>
      </Box>
    )
    const heading = (text: string) => (
      <Text size="caption" weight="semibold" dimColor>
        {text.toUpperCase()}
      </Text>
    )
    const offer = await offersApp($, isApp)

    return (
      <Box flexDirection="column" rowGap="lg" width={width}>
        <Box key="head" flexDirection="row" alignItems="center" columnGap="md">
          {e.surface !== 'terminal' && 'Svg' in ui && <ui.Svg source={LOGO} alt="UsagePeek" width={32} height={32} />}
          <Box flexDirection="column">
            <Text size="heading" weight="semibold">
              UsagePeek Bar
            </Text>
            <Text size="footnote" dimColor>
              Your Claude Code limits, right above the prompt
            </Text>
          </Box>
        </Box>

        <Box key="now" flexDirection="column" rowGap="sm">
          {heading('Now')}
          <Box flexDirection="column" rowGap="md" borderStyle="round" borderDimColor padding="md">
            {rows.length === 0 && (
              <Text size="footnote" dimColor>
                Your limits show here after Claude's first answer in this session, on a Pro, Max or Ultra plan.
              </Text>
            )}
            {rows.map(r => (
              <Box key={`now-${r.label}`} flexDirection="column">
                <Progress
                  label={r.label}
                  value={r.pct}
                  max={100}
                  valueText={r.reset ? `${r.pct}% · resets in ${r.reset}` : `${r.pct}%`}
                  color={tier(r.pct).hex}
                />
              </Box>
            ))}
            {isApp && (
              <Text key="now-app" size="footnote" dimColor>
                {APP_BAR_NOTE}
              </Text>
            )}
            {status.text !== '' && (
              <Box key="now-pause" flexDirection="row" alignItems="center" columnGap="sm">
                <Text size="footnote" weight="semibold" color="warning">
                  {status.text}
                </Text>
                {status.action && <Button key="pane-auto" label={status.action.label} variant="secondary" onPress={status.action.onPress} />}
              </Box>
            )}
          </Box>
        </Box>

        <Box key="bar" flexDirection="column" rowGap="sm">
          {heading('The bar')}
          <Box flexDirection="column" rowGap="md" borderStyle="round" borderDimColor padding="md">
            {choice('isOn', 'Show the bar', 'Session and weekly limits above the prompt, in the terminal and in Claude Desktop.')}
            {choice('resets', 'Time to each reset', 'A countdown next to each percent.')}
            {choice('bars', 'Little bars', 'A small meter next to each percent.')}
          </Box>
        </Box>

        <Box key="alerts" flexDirection="column" rowGap="sm">
          {heading('Alerts')}
          <Box flexDirection="column" rowGap="md" borderStyle="round" borderDimColor padding="md">
            {choice('warn', 'Heads-up at 90%', 'A notice when the session or weekly limit passes 90%.')}
          </Box>
        </Box>

        <Box key="auto" flexDirection="column" rowGap="sm">
          {heading('Auto-continue')}
          <Box flexDirection="column" rowGap="md" borderStyle="round" borderDimColor padding="md">
            {choice('autoContinue', 'Continue when a limit resets', 'Claude picks the task back up after the reset, even while you are away.')}
            <Box flexDirection="column" rowGap="xs">
              <Text size="footnote" dimColor>
                1. A limit stops Claude in the middle of a task.
              </Text>
              <Text size="footnote" dimColor>
                2. Five minutes after the reset, the bar asks Claude to continue where it left off.
              </Text>
              <Text size="footnote" dimColor>
                3. If you typed first, or Claude Code continued on its own, it does nothing.
              </Text>
            </Box>
            <Text size="footnote" dimColor>
              It waits for your click if the reset was over half an hour ago (say the PC slept through it), if the prompt box has text, or after three in a row with no other turn in between, and always for a limit that resets more than a day later (a weekly one). It works while the bar is on, in a session that stays open. While UsagePeek AI's own bar shows instead of this one, that app's setting decides. If the bar showing changes while a stop waits (UsagePeek AI's own bar comes up or goes away), the stop waits for your click.
            </Text>
          </Box>
        </Box>

        {offer && (
          <Box key="app" flexDirection="column" rowGap="sm">
            {heading('UsagePeek AI')}
            <Box flexDirection="column" rowGap="md" borderStyle="round" borderDimColor padding="md">
              <Box flexDirection="column" rowGap="xs">
                <Text weight="medium">Want the full experience? Get the Windows app.</Text>
                <Text size="footnote" dimColor>
                  It keeps your limits beside the clock all day, not only inside Claude Code, adds the per-model caps your plan has, warns you at 80% and 95%, and brings back the Claude Code projects you queue when your session limit resets, even ones you closed.
                </Text>
              </Box>
              <Link href={APP_STORE} label="Get UsagePeek AI from the Microsoft Store" />
            </Box>
          </Box>
        )}

        <Box key="foot" flexDirection="column" rowGap="xs">
          <Box flexDirection="row" flexWrap="wrap" columnGap="md" alignItems="center">
            <Text size="caption" dimColor>
              Free and open source (MIT)
            </Text>
            <Link href="https://github.com/usagepeek/usagepeek-bar" label="Source on GitHub" />
            <Link href={SITE} label="usagepeek.com" />
          </Box>
          <Text size="caption" dimColor>
            Bar turned off? /usagepeek-bar on brings it back.
          </Text>
        </Box>
      </Box>
    )
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const shown = await read($, limits)
    await read($, minute)
    await read($, rev)
    const p = await prefs($)
    if (!p.isOn || shown.length === 0 || (await read($, isAppBar))) return next(e)
    const settings = () => openSettings($)

    const now = await $.clock.now()
    const rows = rowsOf(shown, now, p.resets)
    const { text: pauseText, action } = pauseView($, await read($, pause), await read($, agentWait), p, now)
    const note = [pauseText, action?.label].filter(Boolean).join(' ')

    if (e.surface === 'terminal') {
      const { Box, Button, Text } = $.ui.resolve(e)
      return (
        <Box flexDirection="row" flexWrap="wrap" columnGap={2}>
          {rows.map(r => (
            <Box key={r.label}>
              <Text>
                {r.label} {p.bars ? `${blocks(r.pct)} ` : ''}
                <Text color={tier(r.pct).theme}>{r.pct}%</Text>
                {r.reset ? ` ${r.reset}` : ''}
              </Text>
            </Box>
          ))}
          {pauseText !== '' && (
            <Box key="pause" flexDirection="row" columnGap={1}>
              <Text bold>{pauseText}</Text>
              {action && <Button key="auto" label={action.label} plain onPress={action.onPress} />}
            </Box>
          )}
          <Text dimColor>UsagePeek</Text>
          <Button key="settings" label="⚙" plain dimColor onPress={settings} />
        </Box>
      )
    }

    const { Box, Button, Markdown, Text, Svg } = $.ui.resolve(e)
    const fits = fit(rows, e.props.bodyColumns, note)
    const room = { bars: fits.bars && p.bars, resets: fits.resets }
    return (
      <Box key="bar" flexDirection="row" alignItems="center" justifyContent="space-between" columnGap="md" width="100%">
        <Box flexDirection="row" flexWrap="nowrap" overflow="hidden" flexShrink={1} minWidth={0} alignItems="center" columnGap="md">
          {/* Should fit() fall short, the limits clip, never the pause and its action. */}
          <Box flexDirection="row" flexWrap="nowrap" overflow="hidden" flexShrink={1} minWidth={0} alignItems="center" columnGap="md">
            <Box key="brand" flexDirection="row" alignItems="center" columnGap="xs">
              <Svg source={LOGO} alt="UsagePeek" width={14} height={14} />
              <Markdown key="open" text={`[UsagePeek](${SITE})`} dimColor />
            </Box>
            {rows.map(r => {
              const t = tier(r.pct)
              return (
                <Box key={r.label} flexDirection="row" alignItems="center" columnGap="xs">
                  <Text size="footnote" dimColor>
                    {r.label}
                  </Text>
                  {room.bars && <Svg source={bar(r.pct, t.hex)} alt={`${r.label} ${r.pct}%`} width={48} height={6} />}
                  <Text size="footnote" weight="semibold" tabular color={t.theme}>
                    {r.pct}%
                  </Text>
                  {room.resets && r.reset !== '' && (
                    <Text size="footnote" tabular dimColor>
                      {r.reset}
                    </Text>
                  )}
                </Box>
              )
            })}
          </Box>
          {pauseText !== '' && (
            <Box key="pause" flexShrink={0} flexDirection="row" alignItems="center" columnGap="xs">
              <Text size="footnote" weight="semibold" tabular color="warning">
                {pauseText}
              </Text>
              {action && (
                <Markdown key="auto" text={`[${action.label}](${AUTO_LINK})`} dimColor onLinkPress={action.onPress} pressableLinks={[AUTO_LINK]} />
              )}
            </Box>
          )}
        </Box>
        {/* On Claude Desktop the gear shows while the pointer is on the bar (no
            key: its hover answers to the nearest keyed Box, the whole bar).
            Elsewhere there may be no pointer to hover with, so it stays. */}
        {e.surface === 'desktop' ? (
          <Box display="none" hover={{ display: 'flex' }}>
            <Button key="settings" label="⚙️" dimColor onPress={settings} />
          </Box>
        ) : (
          <Button key="settings" label="⚙️" dimColor onPress={settings} />
        )}
      </Box>
    )
  })
}

