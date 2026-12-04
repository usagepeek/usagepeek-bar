import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionRateLimit } from 'claude-code'

import type { Limit } from '../types'

// UsagePeek Bar: the session (5-hour) and weekly limits Claude Code itself
// reports after each answer, in a slim bar above the prompt. It reads nothing
// but the session's own figures and sends nothing anywhere.
//
// UsagePeek AI (the Windows app) installs a bar of its own when its "Bar in
// Claude Desktop" setting is on, and keeps %USERPROFILE%\.usagepeek\usage.json
// fresh while it is. Then that bar shows and this one steps aside, so there is
// never two.

const limits = atom({ plugin: 'usagepeek-bar', key: 'limits' } as const, [] as Limit[])
const minute = atom({ plugin: 'usagepeek-bar', key: 'minute' } as const, 0)
const isAppBar = atom({ plugin: 'usagepeek-bar', key: 'isAppBar' } as const, false)

const SITE = 'https://usagepeek.com/claude-code'

// The windows the bar shows, in order, and their labels.
const KINDS: Record<string, string> = { five_hour: 'Session', seven_day: 'Weekly' }

// The app's bar hides once its file is this old (UsagePeek closed): then this
// one shows again.
const APP_GONE_MS = 6 * 60 * 60 * 1000
const TICK_MS = 60 * 1000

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
  if (!iso) return ''
  const ms = Date.parse(iso) - now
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
const PX = { brand: 92, gap: 16, inner: 9, bar: 48, label: 6.8, pct: 9.2, reset: 7.8 }
type Row = { label: string; pct: number; reset: string }

function widthPx(rows: Row[], bars: boolean, resets: boolean): number {
  let w = PX.brand
  for (const r of rows) {
    w += PX.gap + r.label.length * PX.label + PX.inner + `${r.pct}%`.length * PX.pct
    if (bars) w += PX.inner + PX.bar
    if (resets && r.reset) w += PX.inner + r.reset.length * PX.reset
  }
  return w
}

function fit(rows: Row[], columns: number): { bars: boolean; resets: boolean } {
  if (!(columns > 0)) return { bars: true, resets: true }
  const room = columns * CELL_PX
  if (widthPx(rows, true, true) <= room) return { bars: true, resets: true }
  if (widthPx(rows, false, true) <= room) return { bars: false, resets: true }
  return { bars: false, resets: false }
}

async function appBarIsOn($: EngineInterface, path: string | null): Promise<boolean> {
  if (!path) return false
  const stat = await $.fs.stat(path).catch(() => null)
  if (!stat || stat.kind !== 'file') return false
  return (await $.clock.now()) - stat.mtimeMs < APP_GONE_MS
}

// The last percent seen per window, to toast a crossing once.
const last: Record<string, number> = {}

async function take($: EngineInterface, rate: SessionRateLimit[], toast: boolean): Promise<void> {
  const shown = keep(rate)
  for (const l of shown) {
    const before = last[l.kind]
    if (toast && before !== undefined && before < WARN_AT && l.pct >= WARN_AT) {
      $.ui.toast(`${KINDS[l.kind]} limit at ${l.pct}%. UsagePeek AI can warn you earlier, even outside Claude Code: usagepeek.com`)
    }
    last[l.kind] = l.pct
  }
  await update($, limits, () => shown)
}

// The person's choices, kept across sessions in $.store; a read while drawing
// redraws the bar when they change.
type Prefs = { isOn: boolean; resets: boolean; bars: boolean }
const DEFAULTS: Prefs = { isOn: true, resets: true, bars: true }
const PREFS_KEY = 'prefs'
const SETTINGS = 'usagepeek-bar-settings'
const COMMAND = 'usagepeek-bar'

async function prefs($: EngineInterface): Promise<Prefs> {
  const stored = (await $.store.get(PREFS_KEY)) as Partial<Prefs> | undefined
  return { ...DEFAULTS, ...(stored ?? {}) }
}

async function setPref($: EngineInterface, change: Partial<Prefs>): Promise<void> {
  await $.store.set(PREFS_KEY, { ...(await prefs($)), ...change })
}

async function openSettings($: EngineInterface): Promise<void> {
  await $.ui.open({ id: SETTINGS, title: 'UsagePeek Bar' })
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: COMMAND, description: 'UsagePeek Bar settings: on, off, or open the settings' })

    const home = (await $.env.get('USERPROFILE')) ?? (await $.env.get('HOME'))
    const sep = home?.includes('\\') ? '\\' : '/'
    const path = home ? `${home.replace(/[\\/]+$/, '')}${sep}.usagepeek${sep}usage.json` : null

    const tick = async () => {
      const m = Math.floor((await $.clock.now()) / 60000)
      await update($, minute, () => m)
      const isOn = await appBarIsOn($, path)
      if (isOn !== (await read($, isAppBar))) await update($, isAppBar, () => isOn)
    }

    await take($, (await $.session.usage()).rateLimits, false)
    await tick()
    $.clock.every(TICK_MS, () => void tick())

    return next(e)
  })

  on('session.measure', async ($, e, next) => {
    if (e.changed.includes('rateLimits')) await take($, e.rateLimits, true)
    return next(e)
  })

  on('command.run', { command: COMMAND }, async ($, e) => {
    const arg = e.args.trim().toLowerCase()
    if (arg === 'on' || arg === 'off') {
      await setPref($, { isOn: arg === 'on' })
      return { text: `UsagePeek Bar is ${arg}.` }
    }
    await openSettings($)
    return { text: 'UsagePeek Bar settings opened.' }
  })

  on('ui.render', { component: 'Pane', requestId: SETTINGS }, async ($, e) => {
    const { Box, Button, Text } = $.ui.resolve(e)
    const p = await prefs($)
    const flip = (k: keyof Prefs) => () => setPref($, { [k]: !p[k] })
    const row = (k: keyof Prefs, label: string) => (
      <Box key={k} flexDirection="row" columnGap={1} alignItems="center">
        <Button key={`toggle-${k}`} label={p[k] ? 'On' : 'Off'} variant={p[k] ? 'primary' : 'secondary'} onPress={flip(k)} />
        <Text>{label}</Text>
      </Box>
    )
    return (
      <Box flexDirection="column" rowGap={1}>
        {row('isOn', 'Show the bar above the prompt')}
        {row('resets', 'Time left to each reset')}
        {row('bars', 'Little bars (Claude Desktop)')}
        <Text dimColor>Turned off, bring it back with /{COMMAND} on.</Text>
        <Text dimColor>Limits all day beside the Windows clock, alerts at 80% and 95%: UsagePeek AI, {SITE}</Text>
      </Box>
    )
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const shown = await read($, limits)
    await read($, minute)
    const p = await prefs($)
    if (!p.isOn || shown.length === 0 || (await read($, isAppBar))) return next(e)
    const settings = () => openSettings($)

    const now = await $.clock.now()
    const rows: Row[] = shown.map(l => ({ label: KINDS[l.kind] ?? l.kind, pct: l.pct, reset: p.resets ? countdown(l.resetsAt, now) : '' }))

    if (e.surface === 'terminal') {
      const { Box, Button, Text } = $.ui.resolve(e)
      return (
        <Box flexDirection="row" flexWrap="wrap" columnGap={2}>
          {rows.map(r => (
            <Box key={r.label}>
              <Text>
                {r.label} {blocks(r.pct)} {r.pct}%{r.reset ? ` ${r.reset}` : ''}
              </Text>
            </Box>
          ))}
          <Text dimColor>UsagePeek</Text>
          <Button key="settings" label="⚙" plain dimColor onPress={settings} />
        </Box>
      )
    }

    const { Box, Button, Markdown, Text, Svg } = $.ui.resolve(e)
    const fits = fit(rows, e.props.bodyColumns)
    const room = { bars: fits.bars && p.bars, resets: fits.resets }
    return (
      <Box key="bar" flexDirection="row" alignItems="center" justifyContent="space-between" columnGap="md" width="100%">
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
        {/* The gear shows while the pointer is on the bar (no key: its hover
            answers to the nearest keyed Box, the whole bar). */}
        <Box display="none" hover={{ display: 'flex' }}>
          <Button key="settings" label="⚙️" dimColor onPress={settings} />
        </Box>
      </Box>
    )
  })
}

