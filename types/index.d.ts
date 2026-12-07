// Separate values: each timer (hit, rage, quip, star) writes its own without waiting
// for the others. Grouped into one value, they fought over writes (tried, reverted).
export type Hits = number

declare module 'claude-code' {
  interface PluginState {
    whip: {
      hits: Hits
      quipShown: boolean
      frame: number
      star: number
      seconds: number
      blink: boolean
      rage: number
      hidden: boolean
    }
  }
}
