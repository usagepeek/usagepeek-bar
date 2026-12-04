import { expect, test } from 'claude-code/testing'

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

function engine(on: any, opts: { rate: unknown[]; appFile?: boolean; prefs?: unknown }) {
  const store: Record<string, unknown> = opts.prefs ? { prefs: opts.prefs } : {}
  on('command.register', () => ({ value: { command: 'usagepeek-bar' } }))
  on('store.get', (_: unknown, e: any) => ({ value: store[e.key] }))
  on('store.set', (_: unknown, e: any) => {
    store[e.key] = e.value
    return { value: { isSet: true, version: 1 } }
  })
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: opts.rate } }))
  on('env.get', () => ({ value: '/home/me' }))
  on('fs.stat', () => {
    if (!opts.appFile) throw new Error('ENOENT')
    return { value: { kind: 'file', mtimeMs: Date.now() - 60000, size: 10 } }
  })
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

test('the settings pane turns the bar off', async ($, on) => {
  engine(on, { rate: RATE })
  on('ui.render', { plugin: '*' } as any, ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const pane = await $.ui.mount({
    plugin: 'usagepeek-bar',
    component: 'Pane',
    requestId: 'usagepeek-bar-settings',
    surface: 'desktop',
    props: { title: 'UsagePeek Bar', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} },
  } as any)
  await pane.press({ key: 'toggle-isOn' } as any)
  await pane.unmount()

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text' }))?.text).toBe('engine')
  await ui.unmount()
})
