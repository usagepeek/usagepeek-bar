import { expect, mock, test } from 'claude-code/testing'

const BAND = {
  plugin: 'usagepeek-bar',
  component: 'AbovePrompt',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 3, bodyColumns: 160, scroll: { offset: 0, bodyRows: 3 }, view: {} },
} as const

const HOUR = 3600 * 1000
const RATE = [
  { kind: 'five_hour', percentUsed: 42.4, resetsAt: new Date(Date.now() + 2 * HOUR).toISOString() },
  { kind: 'seven_day', percentUsed: 85, resetsAt: new Date(Date.now() + 50 * HOUR).toISOString() },
]

// How the engine answers a look at a file that is not there.
const NO_FILE = { deny: 'stat failed: ENOENT' }

function engine(on: any, opts: { rate: unknown[]; appFile?: boolean; prefs?: unknown; isPlaced?: boolean }) {
  const store: Record<string, unknown> = opts.prefs ? { prefs: opts.prefs } : {}
  on('command.register', () => ({ value: { command: 'usagepeek-bar' } }))
  on('store.get', (_: unknown, e: any) => ({ value: store[e.key] }))
  on('store.set', (_: unknown, e: any) => {
    store[e.key] = e.value
    return { value: { isSet: true, version: 1 } }
  })
  on('ui.open', () => ({ value: opts.isPlaced === false ? { isPlaced: false, reason: 'no-surface' } : { isPlaced: true } }))
  on('classic.SessionStart', () => ({}))
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: opts.rate } }))
  on('env.get', () => ({ value: '/home/me' }))
  on('fs.stat', () => {
    if (!opts.appFile) return NO_FILE
    return { value: { kind: 'file', mtimeMs: Date.now() - 60000, size: 10 } }
  })
  on('fs.read', () => ({ value: JSON.stringify({ v: 1, fetched_at: new Date(Date.now() - 60000).toISOString() }) }))
  on('clock.every', () => ({ value: undefined }))
  on('clock.now', () => ({ value: Date.now() }))
}

test('shows both limits with their percent, on every surface', async ($, on) => {
  engine(on, { rate: RATE })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect((await ui.find({ type: 'Text', text: /42%/ }))?.text).toMatch(/42%/)
    expect((await ui.find({ type: 'Text', text: /85%/ }))?.text).toMatch(/85%/)
    await ui.unmount()
  }
})

test('steps aside while the UsagePeek AI app draws its own bar', async ($, on) => {
  engine(on, { rate: RATE, appFile: true })
  on('ui.render', ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text' }))?.text).toBe('engine')
  await ui.unmount()
})

test('draws nothing off a subscription', async ($, on) => {
  engine(on, { rate: [] })
  on('ui.render', ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text' }))?.text).toBe('engine')
  await ui.unmount()
})

test('turned off in its settings, the bar draws nothing', async ($, on) => {
  engine(on, { rate: RATE, prefs: { isOn: false } })
  on('ui.render', ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text' }))?.text).toBe('engine')
  await ui.unmount()
})

test('the bar has a settings button on every surface', async ($, on) => {
  engine(on, { rate: RATE })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect(await ui.find({ key: 'settings' })).toBeTruthy()
    await ui.unmount()
  }
})

const PANE = (surface: 'desktop' | 'terminal') =>
  ({
    plugin: 'usagepeek-bar',
    component: 'Pane',
    requestId: 'usagepeek-bar-settings',
    surface,
    props: { title: 'UsagePeek Bar', isFocused: false, bodyColumns: 80, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
  }) as any

test('the settings pane shows the limits now and turns the bar off', async ($, on) => {
  engine(on, { rate: RATE })
  on('ui.render', { plugin: '*' } as any, ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const pane = await $.ui.mount(PANE('desktop'))
  // A Progress is drawn as Box and Text here: its figure is the text.
  expect((await pane.find({ type: 'Text', text: /42% · resets in/ }))?.text).toMatch(/^Session 42% · resets in [12]h/)
  await pane.press({ key: 'off-isOn' } as any)
  await pane.unmount()

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text' }))?.text).toBe('engine')
  await ui.unmount()

  const term = await $.ui.mount(PANE('terminal'))
  await term.press({ key: 'on-isOn' } as any)
  await term.unmount()
  const back = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await back.find({ type: 'Text', text: /42%/ }))?.text).toMatch(/42%/)
  await back.unmount()
})

const STORE = 'https://apps.microsoft.com/detail/9NNZK4V8CZM0?cid=usagepeek-bar-settings'
// The settings' link to it (a Link carries no key: it has no press).
const OFFER = { type: 'Link', text: /Microsoft Store/ }

test('on Windows the settings offer UsagePeek AI, with a link to its Store page', async ($, on) => {
  engine(on, { rate: RATE })
  on('session.info', () => ({ value: { transcriptPath: '', platform: 'windows' } }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  for (const surface of ['desktop', 'terminal'] as const) {
    const pane = await $.ui.mount(PANE(surface))
    expect((await pane.find(OFFER))?.props.href).toBe(STORE)
    expect((await pane.find({ type: 'Text', text: /full experience/ }))?.text).toBe('Want the full experience? Get the Windows app.')
    await pane.unmount()
  }

  // Minimized: what reads at a glance, and no offer.
  const glance = await $.ui.mount({ ...PANE('desktop'), props: { ...PANE('desktop').props, placement: 'widget' } })
  expect(await glance.find(OFFER)).toBeFalsy()
  await glance.unmount()
})

test('the offer shows on Windows itself, not on macOS, Linux, WSL or another system', async ($, on) => {
  let info: () => any = () => ({ value: { transcriptPath: '' } })
  engine(on, { rate: RATE })
  on('session.info', () => info())
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const offered = async () => {
    const pane = await $.ui.mount(PANE('desktop'))
    const link = await pane.find(OFFER)
    await pane.unmount()
    return !!link
  }
  // WSL is Linux under Windows, whose Claude Code projects the app does not
  // reach; 'unknown' is a system the engine does not know, never Windows.
  for (const platform of ['macos', 'linux', 'wsl', 'unknown']) {
    info = () => ({ value: { transcriptPath: '', platform } })
    expect(await offered(), platform).toBe(false)
  }
  // Where the platform is left out (a hook answering session.info whole), or
  // session.info fails, nothing says it is not Windows.
  for (const platform of ['windows', undefined]) {
    info = () => ({ value: { transcriptPath: '', ...(platform ? { platform } : {}) } })
    expect(await offered(), String(platform)).toBe(true)
  }
  info = () => {
    throw new Error('session.info failed')
  }
  expect(await offered(), 'session.info fails').toBe(true)
})

test('no offer while UsagePeek AI draws its own bar', async ($, on) => {
  engine(on, { rate: RATE, appFile: true })
  on('session.info', () => ({ value: { transcriptPath: '', platform: 'windows' } }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const pane = await $.ui.mount(PANE('desktop'))
  expect(await pane.find({ type: 'Text', text: /instead of this one/ })).toBeTruthy()
  expect(await pane.find(OFFER)).toBeFalsy()
  await pane.unmount()
})

test('after /clear the bar comes back at once', async ($, on) => {
  engine(on, { rate: RATE })
  await $.classic.SessionStart({ source: 'clear' } as any)

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /42%/ }))?.text).toMatch(/42%/)
  await ui.unmount()
})

test('/usagepeek-bar where no pane can open says how to turn the bar off and on', async ($, on) => {
  engine(on, { rate: RATE, isPlaced: false })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const out: any = await $.command.run({ command: 'usagepeek-bar', args: '' } as any)
  expect(out.text).toMatch(/\/usagepeek-bar off/)
  expect(out.isTextDisplayOnly).toBe(true)
})

// A session whose five-hour window a turn just filled, ten minutes before it
// resets.
const T0 = Date.parse('2026-12-04T18:00:00Z')
const MIN = 60 * 1000
const AUTO = { key: 'auto', link: { href: 'https://usagepeek.com/claude-code#auto-continue' } }
const SENT = /^Your usage limit has reset \(message sent by UsagePeek Bar\)\. Continue the task/
// The message UsagePeek AI's plugin sends, as its file gives it.
const APP_PROMPT =
  'Your usage limit has reset (message sent by UsagePeek). Continue the task you were working on when the limit stopped you, from where you left off. If it is already done, say so in one line and stop. If you need a decision from me, ask and wait: I may be away.'

type Opts = {
  prefs?: unknown
  // The plugin's store, held by the test, which may write it as another
  // session does; the kit's own when not given.
  store?: Record<string, unknown>
  // UsagePeek AI's file, holding a reading this old.
  app?: { age: number }
  // Or, for a file that changes as the test runs: when its reading was
  // fetched, null while there is no file.
  fetchedAt?: () => number | null
  // The file caught mid-write: what is read of it does not parse.
  isGarbled?: () => boolean
  // A look at the file that fails for another reason than its not being
  // there (the engine's code, such as EBUSY), null while it does not.
  statError?: () => string | null
  // The engine's list of the plugins loaded in the session, where it gives one.
  plugins?: () => unknown[]
  draft?: string
  isBusy?: () => boolean
  // What the session does before it says whether it is busy, the last look
  // before the message goes: answer late (a test waits there), or fail.
  beforeInfo?: () => Promise<void>
  // A hook or the engine refuses the message.
  isRefused?: () => boolean
  rate?: () => unknown[]
}

function stopped(on: any, opts: Opts = {}) {
  const clock = mock.clock(on, { now: T0 })
  const store = opts.store
  if (store) {
    on('store.get', (_: unknown, e: any) => ({ value: store[e.key] }))
    on('store.set', (_: unknown, e: any) => {
      store[e.key] = e.value
      return { value: { isSet: true, version: 1 } }
    })
  } else mock.store(on, opts.prefs ? { prefs: opts.prefs } : {})
  mock.env(on, { USERPROFILE: 'C:\\Users\\me' })
  const sent: string[] = []
  const toasts: string[] = []
  const rate =
    opts.rate ??
    (() => [
      { kind: 'five_hour', percentUsed: 100, resetsAt: new Date(T0 + 10 * MIN).toISOString() },
      { kind: 'seven_day', percentUsed: 40, resetsAt: new Date(T0 + 50 * 60 * MIN).toISOString() },
    ])
  on('command.register', () => ({ value: { command: 'usagepeek-bar' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.toast', (_: unknown, e: any) => {
    toasts.push(typeof e === 'string' ? e : (e?.text ?? ''))
    return { value: undefined }
  })
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: rate() } }))
  on('session.info', async () => {
    await opts.beforeInfo?.()
    return { value: { transcriptPath: '', state: { status: opts.isBusy?.() ? 'busy' : 'idle' } } }
  })
  on('prompt.read', () => ({ value: { text: opts.draft ?? '', cursor: 0 } }))
  const fetched = () => (opts.fetchedAt ? opts.fetchedAt() : opts.app ? clock.now() - opts.app.age : null)
  if (opts.plugins) on('state.get', { plugin: 'engine', key: 'plugins' } as any, () => ({ value: { value: opts.plugins?.(), version: 1 } }))
  on('fs.stat', () => {
    const error = opts.statError?.()
    if (error) return { deny: `stat failed: ${error}` }
    if (fetched() === null) return NO_FILE
    return { value: { kind: 'file', mtimeMs: clock.now() - MIN, size: 10 } }
  })
  on('fs.read', () => ({
    value: opts.isGarbled?.()
      ? '{"v":1,"fetched_at":"20'
      : JSON.stringify({ v: 1, fetched_at: new Date(fetched() ?? 0).toISOString(), labels: { prompt: APP_PROMPT } }),
  }))
  on('prompt.submit', (_: unknown, e: any) => {
    sent.push(e.text)
    return opts.isRefused?.() ? { drop: 'blocked' } : { text: e.text }
  })
  on('classic.StopFailure', () => ({}))
  on('classic.SessionStart', () => ({}))
  on('session.measure', (_: unknown, e: any) => ({ changed: e.changed }))
  on('turn.start', (_: unknown, e: any) => ({ turnId: e.turnId }))
  on('turn.complete', (_: unknown, e: any) => ({ text: e.answer }))
  return { clock, sent, toasts }
}

// What the settings say while UsagePeek AI's bar shows in this one's place.
const HANDOFF =
  "UsagePeek AI's bar is showing instead of this one, so its setting decides whether a stopped session continues (UsagePeek AI 1.21 or later)."
// The engine's list of loaded plugins, UsagePeek AI's on.
const BOTH_ON = [
  { name: 'usagepeek-bar', scope: 'user', state: 'enabled' },
  { name: 'usagepeek', scope: 'user', state: 'enabled' },
]

test('a limit past its reset reads 0%, with no countdown, until the next answer', async ($, on) => {
  const { clock } = stopped(on, {
    rate: () => [
      { kind: 'five_hour', percentUsed: 99, resetsAt: new Date(T0 + 1 * MIN).toISOString() },
      { kind: 'seven_day', percentUsed: 25, resetsAt: new Date(T0 + 61 * 60 * MIN).toISOString() },
    ],
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: '99%' }))?.text).toBe('99%')
  await clock.advance(2 * MIN)
  expect(await ui.find({ type: 'Text', text: '99%' })).toBeFalsy()
  expect((await ui.find({ type: 'Text', text: '0%' }))?.text).toBe('0%')
  expect(await ui.find({ type: 'Text', text: '0m' })).toBeFalsy()
  expect((await ui.find({ type: 'Text', text: '25%' }))?.text).toBe('25%')
  await ui.unmount()
})

test('auto-continue asks Claude to go on, once, five minutes after the limit resets', { timeoutMs: 20000 }, async ($, on) => {
  const { clock, sent, toasts } = stopped(on, { prefs: { autoContinue: true } })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })

  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /Continues in/ }))?.text).toBe('Continues in 15m')
  expect(await ui.find({ key: 'auto' })).toBeTruthy()
  await ui.unmount()

  await clock.advance(14 * MIN)
  expect(sent).toEqual([])
  await clock.advance(2 * MIN)
  expect(sent).toHaveLength(1)
  expect(sent[0]).toMatch(SENT)
  expect(toasts.some(t => /continuing this session/.test(t))).toBe(true)
  await clock.advance(5 * MIN)
  expect(sent).toHaveLength(1)
})

test('off by default: it says so, and after the reset one click continues', { timeoutMs: 20000 }, async ($, on) => {
  const { clock, sent } = stopped(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: 'Limit reached' }))?.text).toBe('Limit reached')
  await clock.advance(30 * MIN)
  expect(sent).toEqual([])
  expect((await ui.find({ type: 'Text', text: 'Limit reset' }))?.text).toBe('Limit reset')
  await ui.press(AUTO)
  expect(sent).toHaveLength(1)
  expect(sent[0]).toMatch(SENT)
  await ui.unmount()
})

test('a double click on Continue sends once', { timeoutMs: 20000 }, async ($, on) => {
  const { clock, sent } = stopped(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })
  await clock.advance(30 * MIN)

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  // The second press may find the link already gone: either way, one message.
  await Promise.allSettled([ui.press(AUTO), ui.press(AUTO)])
  await ui.unmount()
  expect(sent).toHaveLength(1)
})

test('a click on Continue while the bar is still at it waits its turn, and one message goes', { timeoutMs: 20000 }, async ($, on) => {
  // A background agent runs on; from when it is set, the session takes half a
  // minute to say so, once.
  let isSlow = false
  let slowAnswers = 0
  const { clock, sent } = stopped(on, {
    prefs: { autoContinue: true },
    isBusy: () => true,
    beforeInfo: async () => {
      if (!isSlow) return
      isSlow = false
      slowAnswers += 1
      await clock.sleep(30 * 1000)
    },
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })
  await clock.advance(15 * MIN - 5000)
  isSlow = true
  await clock.advance(10 * 1000)
  expect(slowAnswers).toBe(1)

  // Meanwhile auto-continue is turned off in the settings, and Continue clicked.
  const pane = await $.ui.mount(PANE('desktop'))
  await pane.press({ key: 'off-autoContinue' } as any)
  await pane.unmount()
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: 'Limit reset' }))?.text).toBe('Limit reset')
  const pressed = ui.press(AUTO)
  await clock.settle()
  expect(sent).toEqual([])
  await clock.advance(MIN)
  await pressed
  await ui.unmount()
  expect(sent).toHaveLength(1)
})

test('one click in the bar turns auto-continue on', { timeoutMs: 20000 }, async ($, on) => {
  const { clock, sent } = stopped(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await ui.press(AUTO)
  expect((await ui.find({ type: 'Text', text: /Continues in/ }))?.text).toBe('Continues in 15m')
  await ui.unmount()

  await clock.advance(16 * MIN)
  expect(sent).toHaveLength(1)
})

test('Cancel skips this one', { timeoutMs: 20000 }, async ($, on) => {
  const { clock, sent } = stopped(on, { prefs: { autoContinue: true } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await ui.press(AUTO)
  expect(await ui.find({ type: 'Text', text: /Continues in/ })).toBeFalsy()
  await ui.unmount()

  await clock.advance(16 * MIN)
  expect(sent).toEqual([])
})

test('a Cancel while the bar is still asking whether the session is busy sends nothing', { timeoutMs: 20000 }, async ($, on) => {
  // From when it is set, the session takes half a minute to answer, once.
  let isSlow = false
  let slowAnswers = 0
  const { clock, sent } = stopped(on, {
    prefs: { autoContinue: true },
    beforeInfo: async () => {
      if (!isSlow) return
      isSlow = false
      slowAnswers += 1
      await clock.sleep(30 * 1000)
    },
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })
  await clock.advance(15 * MIN - 5000)
  isSlow = true
  await clock.advance(10 * 1000)
  expect(slowAnswers).toBe(1)

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /Continues in/ }))?.text).toBe('Continues in 0m')
  await ui.press(AUTO)
  await ui.unmount()
  await clock.advance(MIN)
  expect(sent).toEqual([])
})

test('auto-continue turned off while the bar is still asking whether the session is busy sends nothing', { timeoutMs: 20000 }, async ($, on) => {
  // From when it is set, the session takes half a minute to answer, once.
  let isSlow = false
  let slowAnswers = 0
  const { clock, sent } = stopped(on, {
    prefs: { autoContinue: true },
    beforeInfo: async () => {
      if (!isSlow) return
      isSlow = false
      slowAnswers += 1
      await clock.sleep(30 * 1000)
    },
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })
  await clock.advance(15 * MIN - 5000)
  isSlow = true
  await clock.advance(10 * 1000)
  expect(slowAnswers).toBe(1)

  // Turned off in the settings meanwhile: the bar offers Continue instead.
  const pane = await $.ui.mount(PANE('desktop'))
  await pane.press({ key: 'off-autoContinue' } as any)
  await pane.unmount()
  expect(await band($)).toEqual(expect.arrayContaining(['Limit reset', '[Continue]']))
  await clock.advance(MIN)
  expect(sent).toEqual([])
})

test('a turn that starts first (the person, Claude Code) stands it down', { timeoutMs: 20000 }, async ($, on) => {
  const { clock, sent } = stopped(on, { prefs: { autoContinue: true } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })
  await clock.advance(11 * MIN)
  await $.turn.start({ text: 'continue', turnId: 'native' })
  await clock.advance(5 * MIN)
  expect(sent).toEqual([])
})

test('a turn a subagent starts leaves the pause alone', { timeoutMs: 20000 }, async ($, on) => {
  const { clock, sent } = stopped(on, { prefs: { autoContinue: true } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })
  await clock.advance(5 * MIN)
  await $.turn.start({ text: 'look at the logs', turnId: 'sub', agentId: 'sub-1' })
  await clock.advance(11 * MIN)
  expect(sent).toHaveLength(1)
})

test('a /clear leaves nothing to continue', { timeoutMs: 20000 }, async ($, on) => {
  const { clock, sent } = stopped(on, { prefs: { autoContinue: true } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })
  await $.classic.SessionStart({ source: 'clear' } as any)
  await clock.advance(16 * MIN)
  expect(sent).toEqual([])
})

test('other failures, subagents and limits that are not full hold nothing', { timeoutMs: 20000 }, async ($, on) => {
  const { clock, sent } = stopped(on, { prefs: { autoContinue: true } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'overloaded' })
  await $.classic.StopFailure({ error: 'rate_limit', agent_id: 'sub-1' })
  await clock.advance(16 * MIN)
  expect(sent).toEqual([])
})

test('a stop with no full window (credits, a spending cap) holds nothing', { timeoutMs: 20000 }, async ($, on) => {
  const { clock, sent } = stopped(on, {
    prefs: { autoContinue: true },
    rate: () => [{ kind: 'five_hour', percentUsed: 60, resetsAt: new Date(T0 + 10 * MIN).toISOString() }],
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Continues in|Limit/ })).toBeFalsy()
  await ui.unmount()
  await clock.advance(16 * MIN)
  expect(sent).toEqual([])
})

test('a weekly limit days away is never continued on its own', { timeoutMs: 20000 }, async ($, on) => {
  const { clock, sent } = stopped(on, {
    prefs: { autoContinue: true },
    rate: () => [
      { kind: 'five_hour', percentUsed: 40, resetsAt: new Date(T0 + 120 * MIN).toISOString() },
      { kind: 'seven_day', percentUsed: 100, resetsAt: new Date(T0 + 3 * 24 * 60 * MIN).toISOString() },
    ],
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: 'Limit reached' }))?.text).toBe('Limit reached')
  expect(await ui.find({ key: 'auto' })).toBeFalsy()
  await ui.unmount()
  await clock.advance(20 * MIN)
  expect(sent).toEqual([])
})

test('a used-up session window goes before a weekly one only nearly full', { timeoutMs: 20000 }, async ($, on) => {
  const { clock, sent } = stopped(on, {
    prefs: { autoContinue: true },
    rate: () => [
      { kind: 'five_hour', percentUsed: 100, resetsAt: new Date(T0 + 10 * MIN).toISOString() },
      { kind: 'seven_day', percentUsed: 96, resetsAt: new Date(T0 + 3 * 24 * 60 * MIN).toISOString() },
    ],
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /Continues in/ }))?.text).toBe('Continues in 15m')
  await ui.unmount()
  await clock.advance(14 * MIN)
  expect(sent).toEqual([])
  await clock.advance(2 * MIN)
  expect(sent).toHaveLength(1)
})

test('both windows used up: the later reset decides, and nothing goes on its own', { timeoutMs: 20000 }, async ($, on) => {
  const { clock, sent } = stopped(on, {
    prefs: { autoContinue: true },
    rate: () => [
      { kind: 'five_hour', percentUsed: 100, resetsAt: new Date(T0 + 10 * MIN).toISOString() },
      { kind: 'seven_day', percentUsed: 100, resetsAt: new Date(T0 + 3 * 24 * 60 * MIN).toISOString() },
    ],
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: 'Limit reached' }))?.text).toBe('Limit reached')
  expect(await ui.find({ key: 'auto' })).toBeFalsy()
  await ui.unmount()
  await clock.advance(16 * MIN)
  expect(sent).toEqual([])
})

test('a draft in the box waits for the click instead', { timeoutMs: 20000 }, async ($, on) => {
  const { clock, sent } = stopped(on, { prefs: { autoContinue: true }, draft: 'half a thought' })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })
  await clock.advance(16 * MIN)
  expect(sent).toEqual([])

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: 'Limit reset' }))?.text).toBe('Limit reset')
  await ui.press(AUTO)
  expect(sent).toHaveLength(1)
  await ui.unmount()
})

test('a busy session (a background agent) gets it once it is idle', { timeoutMs: 20000 }, async ($, on) => {
  let isBusy = true
  const { clock, sent } = stopped(on, { prefs: { autoContinue: true }, isBusy: () => isBusy })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })
  await clock.advance(16 * MIN)
  expect(sent).toEqual([])
  isBusy = false
  await clock.advance(20 * 1000)
  expect(sent).toHaveLength(1)
})

test('a session busy until over half an hour past the reset waits for a click', { timeoutMs: 20000 }, async ($, on) => {
  let isBusy = true
  const { clock, sent } = stopped(on, { prefs: { autoContinue: true }, isBusy: () => isBusy })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })
  // Busy until 31 minutes past the reset (at ten minutes), then idle.
  await clock.advance(41 * MIN)
  isBusy = false
  await clock.advance(MIN)
  expect(sent).toEqual([])

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: 'Limit reset' }))?.text).toBe('Limit reset')
  await ui.press(AUTO)
  await ui.unmount()
  expect(sent).toHaveLength(1)
})

test('a session that cannot say whether it is busy still gets the message', { timeoutMs: 20000 }, async ($, on) => {
  const { clock, sent } = stopped(on, {
    prefs: { autoContinue: true },
    beforeInfo: async () => {
      throw new Error('session.info: not in this version')
    },
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })
  await clock.advance(16 * MIN)
  expect(sent).toHaveLength(1)
})

test('after three in a row it waits for a person, and a typed turn starts the count over', { timeoutMs: 20000 }, async ($, on) => {
  let resetAt = T0 + 10 * MIN
  const { clock, sent } = stopped(on, {
    prefs: { autoContinue: true },
    rate: () => [{ kind: 'five_hour', percentUsed: 100, resetsAt: new Date(resetAt).toISOString() }],
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const cycle = async () => {
    resetAt = clock.now() + 10 * MIN
    await $.classic.StopFailure({ error: 'rate_limit' })
    await clock.advance(16 * MIN)
  }
  for (let i = 1; i <= 3; i++) {
    await cycle()
    expect(sent).toHaveLength(i)
    await $.turn.start({ text: sent[i - 1] ?? '', turnId: `auto-${i}` })
  }
  // The fourth stop shows no countdown or Cancel, for a message that cannot go.
  resetAt = clock.now() + 10 * MIN
  await $.classic.StopFailure({ error: 'rate_limit' })
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: 'Limit reached' }))?.text).toBe('Limit reached')
  expect(await ui.find({ type: 'Text', text: /Continues in/ })).toBeFalsy()
  expect(await ui.find({ key: 'auto' })).toBeFalsy()
  await ui.unmount()
  await clock.advance(16 * MIN)
  expect(sent).toHaveLength(3)

  await $.turn.start({ text: 'thanks, keep going', turnId: 'me' })
  await cycle()
  expect(sent).toHaveLength(4)
})

// A clock the test moves by hand, ticked by a /resume: as if the PC slept.
// The session's reading: the five-hour window full, resetting at 10m.
function asleep($: any, on: any, rate: unknown[] = [{ kind: 'five_hour', percentUsed: 100, resetsAt: new Date(T0 + 10 * MIN).toISOString() }]) {
  let now = T0
  mock.store(on, { prefs: { autoContinue: true } })
  mock.env(on, { USERPROFILE: 'C:\\Users\\me' })
  const sent: string[] = []
  on('clock.now', () => ({ value: now }))
  on('clock.every', () => ({ value: undefined }))
  on('command.register', () => ({ value: { command: 'usagepeek-bar' } }))
  on('ui.toast', () => ({ value: undefined }))
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: rate } }) as any)
  on('session.info', () => ({ value: { transcriptPath: '', state: { status: 'idle' } } }))
  on('prompt.read', () => ({ value: { text: '', cursor: 0 } }))
  on('fs.stat', () => NO_FILE)
  on('prompt.submit', (_: unknown, e: any) => {
    sent.push(e.text)
    return { text: e.text }
  })
  on('classic.StopFailure', () => ({}))
  on('classic.SessionStart', () => ({}))
  const tick = () => $.classic.SessionStart({ source: 'resume' } as any)
  // The clock jumps to `at` (a sleep, when that is far from the last tick),
  // then the bar ticks every 10 s for `mins` minutes.
  const ticksFrom = async (at: number, mins: number) => {
    now = at
    await tick()
    for (let i = 0; i < mins * 6; i++) {
      now += 10 * 1000
      await tick()
    }
  }
  return { sent, ticksFrom }
}

test('if the PC slept through the reset, it asks instead of sending', { timeoutMs: 20000 }, async ($, on) => {
  const { sent, ticksFrom } = asleep($, on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })
  await ticksFrom(T0 + 50 * MIN, 7)
  expect(sent).toEqual([])

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: 'Limit reset' }))?.text).toBe('Limit reset')
  await ui.press(AUTO)
  expect(sent).toHaveLength(1)
  await ui.unmount()
})

test('woken a little after the reset, it still goes, five minutes after waking', { timeoutMs: 20000 }, async ($, on) => {
  const { sent, ticksFrom } = asleep($, on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })
  // The reset is at 10m and the send was due at 15m: woken at 12m, it waits to 17m.
  await ticksFrom(T0 + 12 * MIN, 4)
  expect(sent).toEqual([])
  await ticksFrom(T0 + 16 * MIN + 10 * 1000, 1)
  expect(sent).toHaveLength(1)
})

test('a weekly limit a day away is not continued on its own when it resets either', { timeoutMs: 20000 }, async ($, on) => {
  const { sent, ticksFrom } = asleep($, on, [
    { kind: 'five_hour', percentUsed: 40, resetsAt: new Date(T0 + 2 * 60 * MIN).toISOString() },
    { kind: 'seven_day', percentUsed: 100, resetsAt: new Date(T0 + 25 * 60 * MIN).toISOString() },
  ])
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })
  // From half a minute before the reset to past five minutes after it.
  await ticksFrom(T0 + 25 * 60 * MIN - 30 * 1000, 8)
  expect(sent).toEqual([])

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: 'Limit reset' }))?.text).toBe('Limit reset')
  expect((await ui.find({ key: 'auto' }))?.text).toMatch(/Continue/)
  await ui.unmount()
})

test('steps aside, auto-continue included, while UsagePeek AI draws its bar', { timeoutMs: 20000 }, async ($, on) => {
  const { clock, sent } = stopped(on, { prefs: { autoContinue: true }, app: { age: MIN } })
  on('ui.render', ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text' }))?.text).toBe('engine')
  await ui.unmount()
  await clock.advance(16 * MIN)
  expect(sent).toEqual([])
})

test('with the file of UsagePeek AI fresh but its plugin not on in this session, this bar stays in charge', { timeoutMs: 20000 }, async ($, on) => {
  let plugins = [{ name: 'usagepeek-bar', scope: 'user', state: 'enabled' }, { name: 'usagepeek', scope: 'user', state: 'failed' }]
  let resetAt = T0 + 10 * MIN
  const { clock, sent } = stopped(on, {
    prefs: { autoContinue: true },
    app: { age: MIN },
    plugins: () => plugins,
    rate: () => [{ kind: 'five_hour', percentUsed: 100, resetsAt: new Date(resetAt).toISOString() }],
  })
  on('ui.render', ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })
  let ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /Continues in/ }))?.text).toBe('Continues in 15m')
  await ui.unmount()
  await clock.advance(16 * MIN)
  expect(sent).toHaveLength(1)

  // Its plugin on: that bar shows instead of this one, and a stop whose limit
  // resets ahead is not this one's to send.
  plugins = BOTH_ON
  await clock.advance(20 * 1000)
  resetAt = clock.now() + 10 * MIN
  await $.classic.StopFailure({ error: 'rate_limit' })
  ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text' }))?.text).toBe('engine')
  await ui.unmount()
  await clock.advance(16 * MIN)
  expect(sent).toHaveLength(1)
})

test('a reading of the app over 6 hours old (UsagePeek AI closed) leaves this bar in charge', { timeoutMs: 20000 }, async ($, on) => {
  const { clock, sent } = stopped(on, { prefs: { autoContinue: true }, app: { age: 7 * 60 * MIN } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /Continues in/ }))?.text).toBe('Continues in 15m')
  await ui.unmount()
  await clock.advance(30 * MIN)
  expect(sent).toHaveLength(1)
})

test('a stop while UsagePeek AI draws its bar is left to that bar, and the settings say so', { timeoutMs: 20000 }, async ($, on) => {
  const { clock, sent } = stopped(on, { prefs: { autoContinue: true }, app: { age: MIN }, plugins: () => BOTH_ON })
  on('ui.render', ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text' }))?.text).toBe('engine')
  await ui.unmount()

  const pane = await $.ui.mount(PANE('desktop'))
  expect((await pane.find({ type: 'Text', text: /instead of this one/ }))?.text).toBe(HANDOFF)
  expect(await pane.find({ type: 'Text', text: /^(Continues in|Limit reached|Limit reset)/ })).toBeFalsy()
  await pane.unmount()
  const widget = PANE('desktop')
  const glance = await $.ui.mount({ ...widget, props: { ...widget.props, placement: 'widget' } })
  expect((await glance.find({ type: 'Text', text: /^Session/ }))?.text).toBe('Session 100% · 10m')
  expect((await glance.find({ type: 'Text', text: /instead of this one/ }))?.text).toBe(HANDOFF)
  expect(await glance.find({ type: 'Text', text: /^(Continues in|Limit reached|Limit reset)/ })).toBeFalsy()
  await glance.unmount()

  await clock.advance(16 * MIN)
  expect(sent).toEqual([])
})

// The bar's texts, then the label of its link in brackets when it has one.
async function band($: any): Promise<string[]> {
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  const texts = (await ui.findAll({ type: 'Text' })).map((t: any) => t.text)
  const action = await ui.find({ key: 'auto' })
  await ui.unmount()
  return action ? [...texts, `[${action.text.replace(/^\[(.*)\]\(.*\)$/, '$1')}]`] : texts
}

test('a stop made while UsagePeek AI drew its bar waits for a click once that bar is gone', { timeoutMs: 20000 }, async ($, on) => {
  // UsagePeek AI closed since the morning: its reading turns six hours old two
  // minutes after the stop, whatever its bar did with it meanwhile (a
  // countdown, a Cancel).
  const { clock, sent } = stopped(on, {
    prefs: { autoContinue: true },
    plugins: () => BOTH_ON,
    fetchedAt: () => T0 - 6 * 60 * MIN + 2 * MIN,
  })
  on('ui.render', ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })
  expect(await band($)).toEqual(['engine'])

  // This bar shows it again, with no countdown and nothing to press until
  // the reset, then Continue.
  await clock.advance(3 * MIN)
  const reached = await band($)
  expect(reached).toContain('Limit reached')
  expect(reached.some(t => /Continues in|\[/.test(t))).toBe(false)
  await clock.advance(13 * MIN)
  expect(sent).toEqual([])
  expect(await band($)).toEqual(expect.arrayContaining(['Limit reset', '[Continue]']))
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await ui.press(AUTO)
  await ui.unmount()
  expect(sent).toHaveLength(1)
})

test('with auto-continue off, a stop held while UsagePeek AI drew its bar offers nothing to press until the reset', { timeoutMs: 20000 }, async ($, on) => {
  let fetchedAt: number | null = T0 - MIN
  const { clock, sent } = stopped(on, { plugins: () => BOTH_ON, fetchedAt: () => fetchedAt })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })
  // That bar turned off before the reset: the stop shows here with no
  // Auto-continue, which could not make it go.
  fetchedAt = null
  await clock.advance(20 * 1000)
  const reached = await band($)
  expect(reached).toContain('Limit reached')
  expect(reached.some(t => /\[/.test(t))).toBe(false)
  const pane = await $.ui.mount(PANE('desktop'))
  expect(await pane.find({ type: 'Text', text: 'Limit reached' })).toBeTruthy()
  expect(await pane.find({ key: 'pane-auto' })).toBeFalsy()
  await pane.unmount()
  await clock.advance(16 * MIN)
  expect(sent).toEqual([])
  expect(await band($)).toEqual(expect.arrayContaining(['Limit reset', '[Continue]']))
})

test('with auto-continue off, the fourth stop in a row offers nothing to press until the reset', { timeoutMs: 20000 }, async ($, on) => {
  let fetchedAt: number | null = T0 - MIN
  let resetAt = T0 + 10 * MIN
  const { clock, sent } = stopped(on, {
    plugins: () => BOTH_ON,
    fetchedAt: () => fetchedAt,
    rate: () => [{ kind: 'five_hour', percentUsed: 100, resetsAt: new Date(resetAt).toISOString() }],
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  // UsagePeek AI's bar continued three stops in a row; then it was turned off.
  for (let i = 1; i <= 3; i++) await $.turn.start({ text: APP_PROMPT, turnId: `app-${i}` })
  fetchedAt = null
  await clock.advance(20 * 1000)
  resetAt = clock.now() + 10 * MIN
  await $.classic.StopFailure({ error: 'rate_limit' })
  const reached = await band($)
  expect(reached).toContain('Limit reached')
  expect(reached.some(t => /\[/.test(t))).toBe(false)
  await clock.advance(11 * MIN)
  expect(sent).toEqual([])
  expect(await band($)).toEqual(expect.arrayContaining(['Limit reset', '[Continue]']))
})

test('a stop made while UsagePeek AI drew its bar, that bar gone only after the reset, waits for a click', { timeoutMs: 20000 }, async ($, on) => {
  // Its reading turns six hours old twenty minutes after the stop.
  const { clock, sent } = stopped(on, {
    prefs: { autoContinue: true },
    plugins: () => BOTH_ON,
    fetchedAt: () => T0 - 6 * 60 * MIN + 20 * MIN,
  })
  on('ui.render', ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })
  await clock.advance(19 * MIN + 50 * 1000)
  expect(await band($)).toEqual(['engine'])
  expect(sent).toEqual([])

  await clock.advance(20 * 1000)
  expect(await band($)).toEqual(expect.arrayContaining(['Limit reset', '[Continue]']))
  await clock.advance(5 * MIN)
  expect(sent).toEqual([])
})

test('a stop made while UsagePeek AI drew its bar waits for a click if that bar is turned off before this one looks again', { timeoutMs: 20000 }, async ($, on) => {
  let fetchedAt: number | null = T0 - MIN
  const { clock, sent } = stopped(on, { prefs: { autoContinue: true }, plugins: () => BOTH_ON, fetchedAt: () => fetchedAt })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })
  // Its bar turned off in the app: its file goes.
  fetchedAt = null
  await clock.advance(20 * 1000)
  const reached = await band($)
  expect(reached).toContain('Limit reached')
  expect(reached.some(t => /Continues in|\[/.test(t))).toBe(false)
  await clock.advance(16 * MIN)
  expect(sent).toEqual([])
  expect(await band($)).toEqual(expect.arrayContaining(['Limit reset', '[Continue]']))
})

test('a stop made as UsagePeek AI writes its file goes by what the tick last saw: that bar, so it waits for a click', { timeoutMs: 20000 }, async ($, on) => {
  let fetchedAt: number | null = T0 - MIN
  let isGarbled = false
  const { clock, sent } = stopped(on, {
    prefs: { autoContinue: true },
    plugins: () => BOTH_ON,
    fetchedAt: () => fetchedAt,
    isGarbled: () => isGarbled,
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  // The file caught mid-write as the limit stops the turn; then that bar is
  // turned off in the app (its file goes) before this one looks again.
  isGarbled = true
  await $.classic.StopFailure({ error: 'rate_limit' })
  isGarbled = false
  fetchedAt = null
  await clock.advance(20 * 1000)
  const reached = await band($)
  expect(reached).toContain('Limit reached')
  expect(reached.some(t => /Continues in|\[/.test(t))).toBe(false)
  await clock.advance(16 * MIN)
  expect(sent).toEqual([])
})

test("a countdown this bar showed is held once UsagePeek AI's bar comes up, and stays held when that bar goes", { timeoutMs: 20000 }, async ($, on) => {
  // When UsagePeek AI's reading was fetched; null: no file yet.
  let fetchedAt: number | null = null
  const { clock, sent } = stopped(on, { prefs: { autoContinue: true }, plugins: () => BOTH_ON, fetchedAt: () => fetchedAt })
  on('ui.render', ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })
  expect(await band($)).toEqual(expect.arrayContaining(['Continues in 15m', '[Cancel]']))

  // UsagePeek AI opened two minutes in, its bar on: that bar shows in this
  // one's place.
  await clock.advance(2 * MIN)
  fetchedAt = clock.now()
  await clock.advance(20 * 1000)
  expect(await band($)).toEqual(['engine'])

  // Its bar turned off a minute later (its file goes): the stop is back here,
  // waiting for a click.
  await clock.advance(MIN)
  fetchedAt = null
  await clock.advance(20 * 1000)
  const reached = await band($)
  expect(reached).toContain('Limit reached')
  expect(reached.some(t => /Continues in|\[/.test(t))).toBe(false)
  await clock.advance(14 * MIN)
  expect(sent).toEqual([])
  expect(await band($)).toEqual(expect.arrayContaining(['Limit reset', '[Continue]']))
})

test("a countdown still showing when UsagePeek AI's bar comes up past its time waits for a click too", { timeoutMs: 20000 }, async ($, on) => {
  // When UsagePeek AI's reading was fetched; null: no file yet.
  let fetchedAt: number | null = null
  let isBusy = true
  const { clock, sent } = stopped(on, {
    prefs: { autoContinue: true },
    plugins: () => BOTH_ON,
    fetchedAt: () => fetchedAt,
    isBusy: () => isBusy,
  })
  on('ui.render', ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })
  // A background agent keeps the session busy past the time; then UsagePeek
  // AI is opened, and its reading turns six hours old (the test ages it
  // rather than move the clock six hours) once the session is idle.
  await clock.advance(17 * MIN)
  expect(await band($)).toEqual(expect.arrayContaining(['Continues in 0m', '[Cancel]']))
  fetchedAt = clock.now()
  await clock.advance(20 * 1000)
  expect(await band($)).toEqual(['engine'])
  isBusy = false
  fetchedAt = clock.now() - 7 * 60 * MIN
  await clock.advance(20 * 1000)
  expect(await band($)).toEqual(expect.arrayContaining(['Limit reset', '[Continue]']))
  await clock.advance(5 * MIN)
  expect(sent).toEqual([])
})

test("UsagePeek AI's bar coming up just as the message is about to go holds it", { timeoutMs: 20000 }, async ($, on) => {
  let fetchedAt: number | null = null
  const { clock, sent } = stopped(on, {
    prefs: { autoContinue: true },
    plugins: () => BOTH_ON,
    fetchedAt: () => fetchedAt,
    // UsagePeek AI writes its first reading while the session is asked whether
    // it is busy: after the tick looked for it, before the message goes.
    beforeInfo: async () => {
      fetchedAt ??= clock.now()
    },
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })
  await clock.advance(16 * MIN)
  expect(fetchedAt).toBe(T0 + 15 * MIN)
  expect(sent).toEqual([])
  await clock.advance(2 * MIN)
  expect(sent).toEqual([])

  // That bar turned off again: the stop waits here for a click.
  fetchedAt = null
  await clock.advance(20 * 1000)
  expect(await band($)).toEqual(expect.arrayContaining(['Limit reset', '[Continue]']))
  await clock.advance(5 * MIN)
  expect(sent).toEqual([])
})

test("UsagePeek AI's bar coming up and going again while the bar asks whether the session is busy leaves the stop held", { timeoutMs: 20000 }, async ($, on) => {
  let fetchedAt: number | null = null
  let isSlow = false
  let slowAnswers = 0
  const { clock, sent } = stopped(on, {
    prefs: { autoContinue: true },
    plugins: () => BOTH_ON,
    fetchedAt: () => fetchedAt,
    beforeInfo: async () => {
      if (!isSlow) return
      isSlow = false
      slowAnswers += 1
      await clock.sleep(30 * 1000)
    },
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })
  await clock.advance(15 * MIN - 5000)
  isSlow = true
  await clock.advance(10 * 1000)
  expect(slowAnswers).toBe(1)
  // UsagePeek AI's bar comes up: the next tick holds the stop here.
  fetchedAt = clock.now() - MIN
  await clock.advance(10 * 1000)
  // And goes again before the session answers: the stop stays held.
  fetchedAt = null
  await clock.advance(10 * 1000)
  await clock.advance(MIN)
  expect(sent).toEqual([])
  expect(await band($)).toEqual(expect.arrayContaining(['Limit reset', '[Continue]']))
})

test('a reading of UsagePeek AI caught mid-write at the last look leaves it to what the tick saw: none, so the message goes', { timeoutMs: 20000 }, async ($, on) => {
  let fetchedAt: number | null = null
  let isGarbled = false
  const { clock, sent } = stopped(on, {
    prefs: { autoContinue: true },
    plugins: () => BOTH_ON,
    fetchedAt: () => fetchedAt,
    isGarbled: () => isGarbled,
    // UsagePeek AI starts writing its first reading as the message is about
    // to go.
    beforeInfo: async () => {
      if (fetchedAt !== null) return
      fetchedAt = clock.now()
      isGarbled = true
    },
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })
  await clock.advance(15 * MIN + 1000)
  expect(fetchedAt).toBe(T0 + 15 * MIN)
  expect(sent).toHaveLength(1)
  expect(sent[0]).toMatch(SENT)
})

test('a reading of UsagePeek AI caught mid-write at the last look holds the message when the tick last saw that bar', { timeoutMs: 20000 }, async ($, on) => {
  let fetchedAt: number | null = null
  let isGarbled = false
  // As the message is about to go, UsagePeek AI writes its first reading and
  // a tick running meanwhile sees its bar on, but has not held the stop yet:
  // the last look reads that answer, and the app is writing again.
  let isSeen = false
  const { clock, sent } = stopped(on, {
    prefs: { autoContinue: true },
    plugins: () => BOTH_ON,
    fetchedAt: () => fetchedAt,
    isGarbled: () => isGarbled,
    beforeInfo: async () => {
      if (fetchedAt !== null) return
      fetchedAt = clock.now()
      isGarbled = true
      isSeen = true
    },
  })
  on('state.get', { plugin: 'usagepeek-bar', key: 'isAppBar' } as any, (_: unknown, e: any, next: any) =>
    isSeen ? { value: { value: true, version: 1 } } : next(e),
  )
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })
  await clock.advance(15 * MIN + 1000)
  expect(fetchedAt).toBe(T0 + 15 * MIN)
  expect(sent).toEqual([])
  isSeen = false
  isGarbled = false
  await clock.advance(2 * MIN)
  expect(sent).toEqual([])
})

test('a file of UsagePeek AI that never reads whole does not keep the message from going', { timeoutMs: 20000 }, async ($, on) => {
  const { clock, sent } = stopped(on, { prefs: { autoContinue: true }, plugins: () => BOTH_ON, app: { age: MIN }, isGarbled: () => true })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })
  expect(await band($)).toEqual(expect.arrayContaining(['Continues in 15m', '[Cancel]']))
  await clock.advance(16 * MIN)
  expect(sent).toHaveLength(1)
})

test('a look at the file of UsagePeek AI that fails for another reason than its not being there changes nothing', { timeoutMs: 20000 }, async ($, on) => {
  let statError: string | null = null
  const { clock, sent } = stopped(on, { prefs: { autoContinue: true }, plugins: () => BOTH_ON, app: { age: MIN }, statError: () => statError })
  on('ui.render', ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  // The file out of reach (busy, locked) from before the stop to past the
  // reset: UsagePeek AI's bar is still the one showing.
  statError = 'EBUSY'
  await $.classic.StopFailure({ error: 'rate_limit' })
  await clock.advance(16 * MIN)
  expect(await band($)).toEqual(['engine'])
  expect(sent).toEqual([])
})

test("UsagePeek AI's messages count in the three in a row: the fourth stop here waits for a click", { timeoutMs: 20000 }, async ($, on) => {
  let fetchedAt: number | null = T0 - MIN
  let resetAt = T0 + 10 * MIN
  const { clock, sent } = stopped(on, {
    prefs: { autoContinue: true },
    plugins: () => BOTH_ON,
    fetchedAt: () => fetchedAt,
    rate: () => [{ kind: 'five_hour', percentUsed: 100, resetsAt: new Date(resetAt).toISOString() }],
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  // UsagePeek AI's bar continued three stops in a row, its message starting
  // each turn; then its bar was turned off.
  for (let i = 1; i <= 3; i++) await $.turn.start({ text: APP_PROMPT, turnId: `app-${i}` })
  fetchedAt = null
  await clock.advance(20 * 1000)
  resetAt = clock.now() + 10 * MIN
  await $.classic.StopFailure({ error: 'rate_limit' })
  const reached = await band($)
  expect(reached).toContain('Limit reached')
  expect(reached.some(t => /Continues in|\[/.test(t))).toBe(false)
  await clock.advance(16 * MIN)
  expect(sent).toEqual([])

  // A turn of the person's starts the count over.
  await $.turn.start({ text: 'go on', turnId: 'me' })
  resetAt = clock.now() + 10 * MIN
  await $.classic.StopFailure({ error: 'rate_limit' })
  expect(await band($)).toEqual(expect.arrayContaining(['Continues in 15m', '[Cancel]']))
  await clock.advance(16 * MIN)
  expect(sent).toHaveLength(1)
})

test('a /resume into another conversation leaves nothing to continue', { timeoutMs: 20000 }, async ($, on) => {
  const { clock, sent } = stopped(on, { prefs: { autoContinue: true } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })
  await clock.advance(MIN)
  await $.classic.SessionStart({ source: 'resume', session_id: 'another-conversation' } as any)
  expect((await band($)).some(t => /Continues in|Limit/.test(t))).toBe(false)
  await clock.advance(15 * MIN)
  expect(sent).toEqual([])
})

test('a /resume of the same conversation keeps the stop', { timeoutMs: 20000 }, async ($, on) => {
  const { clock, sent } = stopped(on, { prefs: { autoContinue: true } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })
  await clock.advance(MIN)
  await $.classic.SessionStart({ source: 'resume' } as any)
  expect(await band($)).toContain('Continues in 14m')
  await clock.advance(15 * MIN)
  expect(sent).toHaveLength(1)
})

test('a stop kept with no conversation noted (from before it was) stays through a /resume', { timeoutMs: 20000 }, async ($, on) => {
  const { clock, sent } = stopped(on, { prefs: { autoContinue: true } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit', session_id: '' } as any)
  await clock.advance(MIN)
  await $.classic.SessionStart({ source: 'resume', session_id: 'another-conversation' } as any)
  expect(await band($)).toContain('Continues in 14m')
  await clock.advance(15 * MIN)
  expect(sent).toHaveLength(1)
})

test('with the bar off, auto-continue neither holds a stop nor sends', { timeoutMs: 20000 }, async ($, on) => {
  const { clock, sent } = stopped(on, { prefs: { autoContinue: true, isOn: false } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })
  await clock.advance(16 * MIN)
  expect(sent).toEqual([])
})

test('turning the bar off drops a stop it was holding', { timeoutMs: 20000 }, async ($, on) => {
  const { clock, sent } = stopped(on, { prefs: { autoContinue: true } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })
  await $.command.run({ command: 'usagepeek-bar', args: 'off' } as any)
  await clock.advance(30 * MIN)
  await $.command.run({ command: 'usagepeek-bar', args: 'on' } as any)
  await clock.advance(MIN)
  expect(sent).toEqual([])
})

test("turning the bar off drops a stop it held while UsagePeek AI's bar showed", { timeoutMs: 20000 }, async ($, on) => {
  let fetchedAt: number | null = T0 - MIN
  const { clock, sent } = stopped(on, { prefs: { autoContinue: true }, plugins: () => BOTH_ON, fetchedAt: () => fetchedAt })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })
  await $.command.run({ command: 'usagepeek-bar', args: 'off' } as any)
  await clock.advance(MIN)

  // UsagePeek AI's bar turned off in the app (its file goes), and this one
  // back on, before the time.
  fetchedAt = null
  await $.command.run({ command: 'usagepeek-bar', args: 'on' } as any)
  await clock.advance(20 * 1000)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: '100%' }))?.text).toBe('100%')
  expect(await ui.find({ key: 'pause' })).toBeFalsy()
  await ui.unmount()
  await clock.advance(16 * MIN)
  expect(sent).toEqual([])
})

test('turning the bar off in the settings takes the stop out of them at once', async ($, on) => {
  stopped(on, { prefs: { autoContinue: true } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })

  const pane = await $.ui.mount(PANE('desktop'))
  expect((await pane.find({ type: 'Text', text: /Continues in/ }))?.text).toBe('Continues in 15m')
  await pane.press({ key: 'off-isOn' } as any)
  expect(await pane.find({ type: 'Text', text: /Continues in/ })).toBeFalsy()
  expect(await pane.find({ key: 'pane-auto' })).toBeFalsy()
  await pane.unmount()
  const widget = PANE('desktop')
  const glance = await $.ui.mount({ ...widget, props: { ...widget.props, placement: 'widget' } })
  expect(await glance.find({ type: 'Text', text: /Continues in/ })).toBeFalsy()
  await glance.unmount()
})

test('a refused message says so and leaves Continue in the bar', { timeoutMs: 20000 }, async ($, on) => {
  let isRefused = true
  const { clock, sent, toasts } = stopped(on, { prefs: { autoContinue: true }, isRefused: () => isRefused })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })
  await clock.advance(16 * MIN)
  expect(sent).toHaveLength(1)
  expect(toasts.some(t => /could not continue/.test(t))).toBe(true)
  expect(toasts.some(t => /continuing this session/.test(t))).toBe(false)
  await clock.advance(10 * MIN)
  expect(sent).toHaveLength(1)

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: 'Limit reset' }))?.text).toBe('Limit reset')
  isRefused = false
  await ui.press(AUTO)
  expect(sent).toHaveLength(2)
  expect(await ui.find({ type: 'Text', text: 'Limit reset' })).toBeFalsy()
  await ui.unmount()
})

test('the 90% notice names the limit and its reset, nothing else', async ($, on) => {
  const at = new Date(T0 + 60 * MIN).toISOString()
  const { toasts } = stopped(on, { rate: () => [{ kind: 'five_hour', percentUsed: 85, resetsAt: at }] })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.session.measure({ changed: ['rateLimits'], context: {}, rateLimits: [{ kind: 'five_hour', percentUsed: 92, resetsAt: at }] } as any)
  expect(toasts).toEqual(['Session limit at 92%, resets in 1h 00m.'])
})

test('the 90% notice can be turned off', async ($, on) => {
  const at = new Date(T0 + 60 * MIN).toISOString()
  const { toasts } = stopped(on, { prefs: { warn: false }, rate: () => [{ kind: 'five_hour', percentUsed: 85, resetsAt: at }] })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.session.measure({ changed: ['rateLimits'], context: {}, rateLimits: [{ kind: 'five_hour', percentUsed: 92, resetsAt: at }] } as any)
  expect(toasts).toEqual([])
})

test('on a narrow band the limits give way, never the pause and its action', { timeoutMs: 20000 }, async ($, on) => {
  const { clock } = stopped(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })
  await clock.advance(30 * MIN)
  for (const surface of ['desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...BAND, props: { ...BAND.props, bodyColumns: 50 }, surface })
    expect(await ui.findAll({ type: 'Svg' })).toHaveLength(1)
    expect((await ui.find({ key: 'pause' }))?.props.flexShrink).toBe(0)
    expect((await ui.find({ key: 'auto' }))?.text).toMatch(/Continue/)
    await ui.unmount()
  }
})

test('minimized, the settings pane is a glance; on the terminal it draws no logo', async ($, on) => {
  stopped(on, { prefs: { autoContinue: true } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })

  const widget = PANE('desktop')
  const glance = await $.ui.mount({ ...widget, props: { ...widget.props, placement: 'widget' } })
  expect((await glance.find({ type: 'Text', text: /^Session/ }))?.text).toBe('Session 100% · 10m')
  expect((await glance.find({ type: 'Text', text: /Continues in/ }))?.text).toBe('Continues in 15m')
  expect(await glance.findAll({ type: 'Button' })).toHaveLength(0)
  await glance.unmount()

  const term = await $.ui.mount(PANE('terminal'))
  expect(await term.findAll({ type: 'Svg' })).toHaveLength(0)
  expect(await term.find({ key: 'off-isOn' })).toBeTruthy()
  await term.unmount()
})

test('minimized before the first answer, the settings pane says when the limits show', async ($, on) => {
  stopped(on, { rate: () => [] })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const widget = PANE('desktop')
  const glance = await $.ui.mount({ ...widget, props: { ...widget.props, placement: 'widget' } })
  expect((await glance.findAll({ type: 'Text' })).map(t => t.text)).toEqual(["Limits show after Claude's first answer, on a Pro, Max or Ultra plan."])
  await glance.unmount()
})

// Background agents a limit stopped (a workflow's): the bar says so until the
// reset, and sends nothing for them.
async function agentsShow($: any, surface: 'desktop' | 'terminal' = 'desktop'): Promise<string | undefined> {
  const ui = await $.ui.mount({ ...BAND, surface })
  const text = (await ui.find({ type: 'Text', text: /^Agents/ }))?.text
  await ui.unmount()
  return text
}

// Subagent runs starting, as a workflow starts its agents: a limit that
// refuses one of them is what the bar shows.
async function runAgents($: any, ...agentIds: string[]): Promise<void> {
  for (const agentId of agentIds) await $.turn.start({ text: 'work', turnId: `${agentId}-run`, agentId })
}

test('a limit that stops background agents shows until it resets, in the bar and the settings, and sends nothing', { timeoutMs: 20000 }, async ($, on) => {
  const { clock, sent, toasts } = stopped(on, { prefs: { autoContinue: true } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await runAgents($, 'wf-1')
  await $.classic.StopFailure({ error: 'rate_limit', agent_id: 'wf-1' })

  for (const surface of ['desktop', 'terminal'] as const) {
    expect(await agentsShow($, surface)).toBe('Agents stopped: resets in 10m')
    const ui = await $.ui.mount({ ...BAND, surface })
    expect(await ui.find({ key: 'auto' })).toBeFalsy()
    await ui.unmount()
  }
  const pane = await $.ui.mount(PANE('desktop'))
  expect((await pane.find({ type: 'Text', text: /^Agents/ }))?.text).toBe('Agents stopped: resets in 10m')
  expect(await pane.find({ key: 'pane-auto' })).toBeFalsy()
  await pane.unmount()

  await clock.advance(10 * MIN)
  expect(await agentsShow($)).toBeUndefined()
  await clock.advance(30 * MIN)
  expect(sent).toEqual([])
  expect(toasts).toEqual([])
})

test('an agent run starting ends the notice before the reset; agent runs that end do not', { timeoutMs: 20000 }, async ($, on) => {
  const { clock, sent } = stopped(on, { prefs: { autoContinue: true } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ends = (agentId: string | undefined, reason: 'answer' | 'error' | 'aborted' | 'refusal') => {
    const end = { answer: '', durationMs: 1000, isAborted: reason === 'aborted', turnId: `${agentId}-end`, agentId }
    return $.turn.complete(reason === 'refusal' ? { ...end, reason, refusal: { category: null, explanation: null } } : { ...end, reason })
  }

  // A workflow's agents, all started before the limit. The stopped agent's
  // own end (in an error) and the main conversation's turns leave it.
  await runAgents($, 'wf-1', 'wf-2', 'wf-4', 'wf-6')
  await $.classic.StopFailure({ error: 'rate_limit', agent_id: 'wf-1' })
  await ends('wf-1', 'error')
  await $.turn.start({ text: 'how is it going?', turnId: 'me' })
  await ends(undefined, 'answer')
  expect(await agentsShow($)).toBe('Agents stopped: resets in 10m')
  // So do runs that began before the limit and end without an error (their
  // last request got in before the window filled): the stopped one still
  // waits.
  await ends('wf-2', 'answer')
  await ends('wf-4', 'aborted')
  await ends('wf-6', 'refusal')
  expect(await agentsShow($)).toBe('Agents stopped: resets in 10m')

  // An agent's run starting (the workflow running them again) ends it, and a
  // run the limit refuses at once shows it again.
  await runAgents($, 'wf-3')
  expect(await agentsShow($)).toBeUndefined()
  await $.classic.StopFailure({ error: 'rate_limit', agent_id: 'wf-3' })
  expect(await agentsShow($)).toBe('Agents stopped: resets in 10m')
  await runAgents($, 'wf-5')
  expect(await agentsShow($)).toBeUndefined()
  await clock.advance(30 * MIN)
  expect(sent).toEqual([])
})

test("a refusal under an agent id no run started with (one of the engine's own forks) shows nothing", { timeoutMs: 20000 }, async ($, on) => {
  const { clock, sent } = stopped(on, { prefs: { autoContinue: true } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  // A compaction or a plugin's model call, refused once the window is full.
  await $.classic.StopFailure({ error: 'rate_limit', agent_id: 'fork-1' })
  expect(await agentsShow($)).toBeUndefined()
  // Also once runs have started and ended: only a run's own id counts.
  await runAgents($, 'wf-0')
  await $.turn.complete({ answer: '', durationMs: 1000, isAborted: false, turnId: 'wf-0-end', agentId: 'wf-0', reason: 'answer' })
  await $.classic.StopFailure({ error: 'rate_limit', agent_id: 'fork-2' })
  expect(await agentsShow($)).toBeUndefined()
  // A run that started shows, also when its stop and its end come together.
  await runAgents($, 'wf-1')
  const stopping = $.classic.StopFailure({ error: 'rate_limit', agent_id: 'wf-1' })
  await $.turn.complete({ answer: '', durationMs: 1000, isAborted: false, turnId: 'wf-1-end', agentId: 'wf-1', reason: 'error' })
  await stopping
  expect(await agentsShow($)).toBe('Agents stopped: resets in 10m')
  await clock.advance(30 * MIN)
  expect(sent).toEqual([])
})

test('only the latest 500 agent runs count: a refusal of an older one shows nothing', { timeoutMs: 60000 }, async ($, on) => {
  stopped(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  // 501 runs: the first is no longer kept.
  await runAgents($, ...Array.from({ length: 501 }, (_, i) => `wf-${i}`))
  await $.classic.StopFailure({ error: 'rate_limit', agent_id: 'wf-0' })
  expect(await agentsShow($)).toBeUndefined()
  await $.classic.StopFailure({ error: 'rate_limit', agent_id: 'wf-500' })
  expect(await agentsShow($)).toBe('Agents stopped: resets in 10m')
})

test("the main conversation's stop shows first, and waiting agents once it is gone", { timeoutMs: 20000 }, async ($, on) => {
  const { clock, sent } = stopped(on, { prefs: { autoContinue: true } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.StopFailure({ error: 'rate_limit' })
  await runAgents($, 'wf-1')
  await $.classic.StopFailure({ error: 'rate_limit', agent_id: 'wf-1' })
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /^Continues in/ }))?.text).toBe('Continues in 15m')
  expect(await ui.find({ type: 'Text', text: /^Agents/ })).toBeFalsy()
  // Cancel: the agents' stop shows.
  await ui.press(AUTO)
  await ui.unmount()
  expect(await agentsShow($)).toBe('Agents stopped: resets in 10m')
  await clock.advance(30 * MIN)
  expect(sent).toEqual([])
})

test('agents a limit a day or more away stopped, or no full window, show nothing', { timeoutMs: 20000 }, async ($, on) => {
  let rate = [{ kind: 'seven_day', percentUsed: 100, resetsAt: new Date(T0 + 3 * 24 * 60 * MIN).toISOString() }]
  const { clock, sent } = stopped(on, { prefs: { autoContinue: true }, rate: () => rate })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await runAgents($, 'wf-1', 'wf-2')
  await $.classic.StopFailure({ error: 'rate_limit', agent_id: 'wf-1' })
  expect((await band($)).some(t => /Agents|Limit/.test(t))).toBe(false)

  rate = [{ kind: 'five_hour', percentUsed: 60, resetsAt: new Date(T0 + 10 * MIN).toISOString() }]
  await $.classic.StopFailure({ error: 'rate_limit', agent_id: 'wf-2' })
  expect((await band($)).some(t => /Agents|Limit/.test(t))).toBe(false)
  await clock.advance(30 * MIN)
  expect(sent).toEqual([])
})

test('agents stopped on both windows wait for the later reset', { timeoutMs: 20000 }, async ($, on) => {
  let weekly = 100
  const { clock } = stopped(on, {
    rate: () => [
      { kind: 'five_hour', percentUsed: 100, resetsAt: new Date(T0 + 10 * MIN).toISOString() },
      { kind: 'seven_day', percentUsed: weekly, resetsAt: new Date(T0 + 10 * 60 * MIN).toISOString() },
    ],
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await runAgents($, 'wf-1', 'wf-2')
  await $.classic.StopFailure({ error: 'rate_limit', agent_id: 'wf-1' })
  expect(await agentsShow($)).toBe('Agents stopped: resets in 10h 00m')
  // A later stop timed by the session window alone keeps the later reset.
  weekly = 97
  await $.classic.StopFailure({ error: 'rate_limit', agent_id: 'wf-2' })
  await clock.advance(15 * MIN)
  expect(await agentsShow($)).toBe('Agents stopped: resets in 9h 45m')
})

test('a /clear or another conversation drops waiting agents; a resume of this one keeps them', { timeoutMs: 20000 }, async ($, on) => {
  stopped(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await runAgents($, 'wf-1')
  await $.classic.StopFailure({ error: 'rate_limit', agent_id: 'wf-1', session_id: 'this' })
  await $.classic.SessionStart({ source: 'resume', session_id: 'this' } as any)
  expect(await agentsShow($)).toBe('Agents stopped: resets in 10m')
  await $.classic.SessionStart({ source: 'resume', session_id: 'another' } as any)
  expect(await agentsShow($)).toBeUndefined()

  await runAgents($, 'wf-2')
  await $.classic.StopFailure({ error: 'rate_limit', agent_id: 'wf-2', session_id: 'another' })
  expect(await agentsShow($)).toBe('Agents stopped: resets in 10m')
  await $.classic.SessionStart({ source: 'clear', session_id: 'cleared' } as any)
  expect(await agentsShow($)).toBeUndefined()
})

test("while UsagePeek AI draws its bar, waiting agents show there, and here once that bar is gone", { timeoutMs: 20000 }, async ($, on) => {
  let fetchedAt: number | null = T0 - MIN
  const { clock, sent } = stopped(on, { prefs: { autoContinue: true }, plugins: () => BOTH_ON, fetchedAt: () => fetchedAt })
  on('ui.render', ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await runAgents($, 'wf-1')
  await $.classic.StopFailure({ error: 'rate_limit', agent_id: 'wf-1' })
  expect(await band($)).toEqual(['engine'])
  const pane = await $.ui.mount(PANE('desktop'))
  expect(await pane.find({ type: 'Text', text: /^Agents/ })).toBeFalsy()
  await pane.unmount()
  // A minute on, while that bar shows: the agents still wait.
  await clock.advance(MIN)

  // UsagePeek AI's bar turned off in the app (its file goes).
  fetchedAt = null
  await clock.advance(20 * 1000)
  expect(await agentsShow($)).toBe('Agents stopped: resets in 8m')
  await clock.advance(30 * MIN)
  expect(sent).toEqual([])
})

test('with the bar off, waiting agents show nothing, and turning it off drops them', { timeoutMs: 20000 }, async ($, on) => {
  stopped(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await runAgents($, 'wf-1', 'wf-2')
  await $.classic.StopFailure({ error: 'rate_limit', agent_id: 'wf-1' })
  expect(await agentsShow($)).toBe('Agents stopped: resets in 10m')
  await $.command.run({ command: 'usagepeek-bar', args: 'off' } as any)
  await $.classic.StopFailure({ error: 'rate_limit', agent_id: 'wf-2' })
  await $.command.run({ command: 'usagepeek-bar', args: 'on' } as any)
  expect(await agentsShow($)).toBeUndefined()
})

test('the bar turned off in another session drops waiting agents here at the next tick', { timeoutMs: 20000 }, async ($, on) => {
  const store: Record<string, unknown> = {}
  const { clock } = stopped(on, { store })
  on('ui.render', ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await runAgents($, 'wf-1')
  await $.classic.StopFailure({ error: 'rate_limit', agent_id: 'wf-1' })
  expect(await agentsShow($)).toBe('Agents stopped: resets in 10m')

  // The settings are shared, the session's state is not: another session
  // writes them, with no word to this one, which reads them at its next tick.
  store.prefs = { isOn: false }
  await clock.advance(MIN)
  expect(await band($)).toEqual(['engine'])
  let pane = await $.ui.mount(PANE('desktop'))
  expect(await pane.find({ type: 'Text', text: /^Agents/ })).toBeFalsy()
  await pane.unmount()

  // Turned on again before the reset: the agents' wait is gone, here too.
  await $.command.run({ command: 'usagepeek-bar', args: 'on' } as any)
  expect(await agentsShow($)).toBeUndefined()
  pane = await $.ui.mount(PANE('desktop'))
  expect(await pane.find({ type: 'Text', text: /^Agents/ })).toBeFalsy()
  await pane.unmount()
})
