// One rate-limit window as the bar shows it.
export type Limit = { kind: string; pct: number; resetsAt: string | null }

// A turn a limit stopped: the window that stopped it, when that window
// resets, and when auto-continue sends its message (ms since the epoch).
// `isFar`: the reset is over a day away, so it never goes on its own.
// `isHeld`: it waits for a click, the bar offering Continue once the limit
// resets: kept out of sight while UsagePeek AI's bar showed instead of this
// one, after three in a row, or past its time and not sent (the PC slept, a
// draft).
// `sessionId`: the conversation it stopped, which another one does not
// continue; none on a stop stored before it was noted.
export type Pause = { kind: string; resetsAt: string; at: number; isFar: boolean; isHeld: boolean; sessionId?: string }

// Background agents a usage limit stopped (a workflow may run its own again
// shortly after the reset): when that limit resets, and the conversation they
// ran in (as Pause's `sessionId`). The bar says so until the reset, or until
// a subagent runs again; nothing is sent for it.
export type AgentWait = { resetsAt: string; sessionId?: string }

declare module 'claude-code' {
  interface PluginState {
    'usagepeek-bar': {
      limits: Limit[]
      // The current minute, rewritten once a minute so the countdowns redraw.
      minute: number
      // Whether UsagePeek AI's own bar is on: then this one steps aside.
      isAppBar: boolean
      // The turn a limit stopped, until the session goes on.
      pause: Pause | null
      // Automatic continues in a row, this bar's and UsagePeek AI's, since a
      // turn nobody automated.
      autoCount: number
      // Background agents a limit stopped, until it resets.
      agentWait: AgentWait | null
      // Bumped on every settings change: $.store does not redraw a drawing
      // that read it, $.state does.
      rev: number
    }
  }
}
