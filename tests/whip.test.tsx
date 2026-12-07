import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

const BAND = {
  plugin: 'whip',
  component: 'AbovePrompt',
  requestId: 'whip',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 10,
    bodyColumns: 80,
    scroll: { offset: 0, bodyRows: 10 },
    view: {},
  },
} as const

const WORKING = { ...BAND, props: { ...BAND.props, isWorking: true } } as const

const LINE = {
  plugin: 'whip',
  component: 'Spinner',
  requestId: 'agent-1',
  props: { word: 'Sauteing', message: null, suffix: '…', mode: 'thinking' },
} as const

const WHIP = {
  command: 'whip',
  args: '',
  origin: { kind: 'composer' },
  presentation: { isFullscreen: false, columns: 80 },
} as const

type Found = { text: string; props: Record<string, unknown> } | undefined
type Drawing = {
  find: (q: { type?: 'Svg' | 'Text' | 'Box'; text?: RegExp; key?: string }) => Promise<Found>
}
// The Svg image shown, to check it changes during the hit.
const source = async (ui: Drawing) => (await ui.find({ type: 'Svg' }))?.props.source
// The thinking word: the text ending with “…”.
const word = async (ui: Drawing) => (await ui.find({ type: 'Text', text: /…$/ }))?.text.slice(0, -1)
const star = async (ui: Drawing) => (await ui.find({ type: 'Text', text: /^[·✢✳✶✻✽]$/ }))?.text
const QUIP = /^“.*”$/

// What Claude Code would draw without the mod.
const engine = (on: On) => {
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>engine</Text>
  })
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
}

test('/whip outside a turn: animated Clawd with the button, then the card goes away', async ($, on) => {
  const clock = mock.clock(on)
  on('command.register', () => ({ value: { command: 'whip' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })

  const before = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(await before.find({ type: 'Svg' })).toBeUndefined()
  await before.unmount()

  const r = await $.command.run(WHIP)
  expect(r.text).toBeUndefined() // nothing in the conversation

  const ui = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(await ui.find({ key: 'whip' })).toBeDefined()
  const image1 = await source(ui)
  await clock.advance(120)
  expect(await source(ui)).not.toBe(image1) // the mod swaps the image itself
  await ui.unmount()

  const terminal = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await terminal.find({ key: 'whip' })).toBeDefined()
  await terminal.unmount()

  await clock.advance(3000)
  const after = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(await after.find({ key: 'whip' })).toBeUndefined()
  await after.unmount()
})

test('during a turn in VS Code: the activity line is hidden, everything is in the band', async ($, on) => {
  mock.clock(on)
  engine(on)
  await $.turn.start({ text: 'go', turnId: 'turn-1' })

  const line = await $.ui.mount({ ...LINE, surface: 'vscode' })
  expect(await line.find({ type: 'Text' })).toBeUndefined()
  expect(await line.find({ type: 'Svg' })).toBeUndefined()
  await line.unmount()

  const band = await $.ui.mount({ ...WORKING, surface: 'vscode' })
  expect(await star(band)).toBeDefined()
  expect(await word(band)).toBeDefined()
  expect(await band.find({ type: 'Svg' })).toBeDefined()
  expect((await band.find({ key: 'whip' }))?.text.trim()).toBe('Whip it !')
  expect(await band.find({ type: 'Text', text: /hit #|×\d/ })).toBeUndefined()
  await band.unmount()

  // The terminal keeps its activity line and has no band during the turn.
  const terminal = await $.ui.mount({ ...WORKING, surface: 'terminal' })
  expect(await terminal.find({ key: 'whip' })).toBeUndefined()
  await terminal.unmount()
})

test('the word is Claude Code’s and stays after a hit; the hit lasts under half a second', async ($, on) => {
  const clock = mock.clock(on)
  engine(on)
  await $.turn.start({ text: 'go', turnId: 'turn-1' })

  // The (hidden) activity line hands its word to the band.
  const line = await $.ui.mount({ ...LINE, surface: 'vscode' })
  const band = await $.ui.mount({ ...WORKING, surface: 'vscode' })
  const rest = await source(band)
  const s1 = await star(band)
  await clock.advance(130)
  expect(await star(band)).not.toBe(s1) // the star turns
  expect(await word(band)).toBe('Sauteing')

  await band.press({ key: 'whip' })
  expect(await word(band)).toBe('Sauteing') // a hit doesn't change the word
  await clock.advance(120)
  expect(await source(band)).not.toBe(rest)
  await clock.advance(330) // 450 ms in all, hit-stop included
  expect(await source(band)).toBe(rest) // Clawd back at rest

  // A second hit soon after: same word, more intense (Clawd gets angry).
  await band.press({ key: 'whip' })
  expect((await band.find({ type: 'Text', text: /^\S+!$/ }))?.text).toBe('Sauteing!')
  await band.unmount()
  await line.unmount()
})

test('during a turn, the sub-line shows the elapsed time, then the quip after a hit', async ($, on) => {
  const clock = mock.clock(on)
  engine(on)
  await $.turn.start({ text: 'go', turnId: 'turn-1' })

  const band = await $.ui.mount({ ...WORKING, surface: 'vscode' })
  expect(await band.find({ type: 'Text', text: /^0s$/ })).toBeDefined()
  await clock.advance(1_100) // read on every star tick (120 ms)
  expect(await band.find({ type: 'Text', text: /^1s$/ })).toBeDefined()

  await band.press({ key: 'whip' })
  expect(await band.find({ type: 'Text', text: QUIP })).toBeDefined()
  await clock.advance(3100)
  expect(await band.find({ type: 'Text', text: QUIP })).toBeUndefined()
  await band.unmount()
})

test('the card imposes no width (100% width plus padding overflowed)', async ($, on) => {
  mock.clock(on)
  engine(on)
  await $.turn.start({ text: 'go', turnId: 'turn-1' })

  const band = await $.ui.mount({ ...WORKING, surface: 'vscode' })
  const root = await band.find({ key: 'card' })
  expect(root).toBeDefined()
  expect(root?.props.width).toBeUndefined()
  expect(root?.props.justifyContent).toBeUndefined()
  await band.unmount()
})

test('the time stays visible during the quip, which shows up next to Clawd', async ($, on) => {
  mock.clock(on)
  engine(on)
  await $.turn.start({ text: 'go', turnId: 'turn-1' })

  const band = await $.ui.mount({ ...WORKING, surface: 'vscode' })
  expect(await band.find({ type: 'Text', text: QUIP })).toBeUndefined()
  await band.press({ key: 'whip' })
  expect(await band.find({ type: 'Text', text: QUIP })).toBeDefined()
  expect(await band.find({ type: 'Text', text: /^\d+s$/ })).toBeDefined()
  await band.unmount()
})

test('hits raise the rage level by level, then Clawd calms down', async ($, on) => {
  const clock = mock.clock(on)
  engine(on)
  await $.turn.start({ text: 'go', turnId: 'turn-1' })

  const band = await $.ui.mount({ ...WORKING, surface: 'vscode' })
  const calm = await source(band)
  for (let k = 0; k < 7; k++) {
    await band.press({ key: 'whip' })
    await clock.advance(100)
  }
  // Maximum rage: the word goes uppercase, with no counter shown.
  expect(await band.find({ type: 'Text', text: /^[A-Z]+!!$/ })).toBeDefined()
  expect(await band.find({ type: 'Text', text: /hit #|×\d/ })).toBeUndefined()

  // The gauge goes down after 1.5 s without a hit, one notch every 0.6 s.
  await clock.advance(1500 + 600 * 9 + 200)
  expect(await band.find({ type: 'Text', text: /^\S+!+$/ })).toBeUndefined() // the word, not “Whip it !”
  expect(await source(band)).toBe(calm)
  await band.unmount()
})

test('/whip off puts everything away (Claude Code’s own line), /whip on brings it back', async ($, on) => {
  mock.clock(on)
  engine(on)
  await $.turn.start({ text: 'go', turnId: 'turn-1' })

  const off = await $.command.run({ ...WHIP, args: 'off' })
  expect(off.text).toContain('/whip on')
  const line = await $.ui.mount({ ...LINE, surface: 'vscode' })
  expect(await line.find({ type: 'Text', text: /engine/ })).toBeDefined()
  await line.unmount()
  const band = await $.ui.mount({ ...WORKING, surface: 'vscode' })
  expect(await band.find({ key: 'whip' })).toBeUndefined()
  await band.unmount()

  await $.command.run({ ...WHIP, args: 'on' })
  const back = await $.ui.mount({ ...WORKING, surface: 'vscode' })
  expect(await back.find({ key: 'whip' })).toBeDefined()
  await back.unmount()
})

test('/whip is declared immediate (mid-turn)', async ($, on) => {
  const declared: unknown[] = []
  on('command.register', (_, e) => {
    declared.push(e)

    return { value: { command: 'whip' } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  expect(declared[0]).toMatchObject({ name: 'whip', immediate: true })
})

test('each rage level shows in the word and the quip', async ($, on) => {
  const clock = mock.clock(on)
  engine(on)
  await $.turn.start({ text: 'go', turnId: 'turn-1' })

  const band = await $.ui.mount({ ...WORKING, surface: 'vscode' })
  const seen: string[] = []
  for (let k = 0; k < 7; k++) {
    await band.press({ key: 'whip' })
    await clock.advance(400) // a slow click pace still counts
    seen.push((await band.find({ type: 'Text', text: /^\S+[…!]$/ }))?.text ?? '') // the word, not “Whip it !”
  }
  expect(seen[0]).toMatch(/[a-z]…$/) // 1 hit: calm
  expect(seen[1]).toMatch(/[a-z]!$/) // 2: level 1
  expect(seen[3]).toMatch(/[a-z]!!$/) // 4: level 2
  expect(seen[6]).toMatch(/^[A-Z]+!!$/) // 7: level 3
  expect(
    await band.find({
      type: 'Text',
      text: /FINAL FORM|9000|Omae|ULTRA|KAMEHAME|Super Clawd|BANKAI|GPU|NANI|ACTIVATED|100%|golden aura|WARUDO|fears me|to the bone/,
    }),
  ).toBeDefined()
  await band.unmount()
})

test('always one line, even with a long quip: nothing wraps', async ($, on) => {
  const clock = mock.clock(on)
  engine(on)
  await $.turn.start({ text: 'go', turnId: 'turn-1' })

  const band = await $.ui.mount({ ...WORKING, surface: 'vscode' })
  for (let k = 0; k < 7; k++) {
    await band.press({ key: 'whip' })
    await clock.advance(100)
  }
  const root = await band.find({ key: 'card' })
  expect(root?.props.flexWrap).toBe('nowrap')
  // The quip (long at rage 3) is cut instead of pushing Clawd and the button.
  const quip = await band.find({ type: 'Text', text: QUIP })
  expect(quip?.props.wrap).toBe('truncate-end')
  await band.unmount()
})

test('quips change from one hit to the next', async ($, on) => {
  const clock = mock.clock(on)
  engine(on)
  await $.turn.start({ text: 'go', turnId: 'turn-1' })

  const band = await $.ui.mount({ ...WORKING, surface: 'vscode' })
  const seen: string[] = []
  for (let k = 0; k < 5; k++) {
    await band.press({ key: 'whip' })
    seen.push((await band.find({ type: 'Text', text: QUIP }))?.text ?? '')
    await clock.advance(3300) // the quip fades and Clawd calms down
  }
  expect(new Set(seen).size).toBe(5)
  await band.unmount()
})
