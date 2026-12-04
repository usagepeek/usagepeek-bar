// One rate-limit window as the bar shows it.
export type Limit = { kind: string; pct: number; resetsAt: string | null }

declare module 'claude-code' {
  interface PluginState {
    'usagepeek-bar': {
      limits: Limit[]
      // The current minute, rewritten once a minute so the countdowns redraw.
      minute: number
      // Whether UsagePeek AI's own bar is on: then this one steps aside.
      isAppBar: boolean
    }
  }
}
