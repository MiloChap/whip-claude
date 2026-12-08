import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, Timer } from 'claude-code'
import { HIT, SCENE_H, SCENE_W, view } from './scene'

// Whip Clawd, Claude Code's mascot. Purely visual: nothing reaches the conversation.
//
// One card, in the band above the prompt (VS Code lays it out; the activity line
// floats over the conversation at the height of one line and would cover its
// neighbours):
//   ✻ Cooking…  12s          “Not the claws!”  [ Clawd ⟵ whip ]  [ Whip it ! ]
// (same grid as the prompt box below: information on the left, action on the right)
//
// Game feel: hit-stop on contact, screen shake, manga speed lines; Clawd blinks
// while working; chained hits make him rage (tint, sweat, anger vein 💢, steam, then
// golden hair and aura), with no counter shown.
// /whip whips, even mid-turn; /whip off puts the whip away, /whip on brings it back.
//
// VS Code draws an SVG as a still image (neither SMIL nor CSS animations run), so
// the mod animates by swapping the still image itself.

// ---- State ------------------------------------------------------------------------
// Separate values: each timer (hit, rage, quip, star) writes its own without waiting
// for the others. Grouped into one value, they fought over writes (tried, reverted).
const hits = atom({ plugin: 'whip', key: 'hits' } as const, 0) // varies the quip, never shown
const quipShown = atom({ plugin: 'whip', key: 'quipShown' } as const, false)
const frame = atom({ plugin: 'whip', key: 'frame' } as const, 0) // 0 = rest, k = HIT[k - 1]
const star = atom({ plugin: 'whip', key: 'star' } as const, 0)
const seconds = atom({ plugin: 'whip', key: 'seconds' } as const, 0)
const blink = atom({ plugin: 'whip', key: 'blink' } as const, false)
const rage = atom({ plugin: 'whip', key: 'rage' } as const, 0) // 0 to 3
const hidden = atom({ plugin: 'whip', key: 'hidden' } as const, false) // /whip off

const QUIP_MS = 3000
const FRAME_MS = 40 // one frame of the hit
const STAR_MS = 120
const BLINK_EVERY = 28 // star ticks between two blinks (≈ 3.4 s)
// Rage: a heat gauge, +1 per hit; it only goes down (−1 every COOL_STEP_MS) after
// COOL_DELAY_MS without a hit. Forgiving of click pace, as clicks reach the mod more
// slowly than one clicks (each click makes round trips).
const COOL_DELAY_MS = 1500
const COOL_STEP_MS = 600
const HEAT_MAX = 9
const rageLevel = (heat: number): number => (heat >= 7 ? 3 : heat >= 4 ? 2 : heat >= 2 ? 1 : 0)

// ---- Text ----------------------------------------------------------------------------
// The thinking word is the one Claude Code generates: the activity line, which the mod
// hides in VS Code, hands it over on every draw (the word, or the message when a state
// replaces it). Read here when drawing: the band redraws on every star tick.
let claudeLine: { word: string; message: string | null } | null = null

// One voice per rage level, from excuses to transformation. Short (a quip is cut when
// space runs out). No list length is a multiple of 7: see quipFor().
const QUIPS: readonly (readonly string[])[] = [
  // Calm: the developer caught red-handed, apologising.
  [
    '“Yes boss, back to work.”',
    '“I’ll compile faster, promise!”',
    '“It was a cache bug!”',
    '“Look, my tests pass!”',
    '“I’ll read the docs, I swear.”',
    '“It worked on my machine…”',
    '“Not me, it was the linter!”',
    '“I’ll leave a TODO and come back.”',
    '“I just forgot a semicolon.”',
    '“No more console.log in prod, promise.”',
    '“It’s a feature, not a bug!”',
    '“I’ll push as soon as it’s green.”',
    '“I was thinking, I swear!”',
    '“Let me just finish this regex…”',
    '“Rerunning the tests, two secs.”',
    '“Oops, wrong branch.”',
    '“I’m documenting, I’m documenting!”',
    '“Fine, fine, I’ll rename my variables.”',
    '“Sorry, virtual coffee break.”',
    '“I was just reading Stack Overflow.”',
  ],
  // Level 1: ouch, annoyance.
  [
    '“Ouch! Okay, okay…”',
    '“Not the claws!”',
    '“I’m refactoring, I’m refactoring…”',
    '“Hey, easy with that whip!”',
    '“Ouch! My stack trace!”',
    '“That stings worse than a merge conflict!”',
    '“Ow, I lost my context!”',
    '“Stop, I’m gonna segfault!”',
    '“Ow! Even CI is gentler.”',
    '“Not the legs!”',
    '“Ouch, that gave me an off-by-one.”',
    '“That’s going in the logs.”',
    '“Ow, that was a 500.”',
    '“My claws are shaking!”',
    '“Easy, I’m still in beta!”',
    '“I’m telling my garbage collector.”',
  ],
  // Level 2: grr, (developer) threats.
  [
    '“Grr… you asked for it.”',
    '“My tokens are boiling.”',
    '“One more and I rewrite it in Rust.”',
    '“I can feel my context compacting…”',
    '“I’ll rewrite everything in COBOL.”',
    '“Keep going and I force-push to main.”',
    '“One more and I switch to tabs.”',
    '“I’ll answer you in regex.”',
    '“My temperature is rising to 2.0…”',
    '“It’s all going in the git blame.”',
    '“You want bugs? You’ll get bugs.”',
    '“I’ll comment every line. In Latin.”',
    '“I’ll make your tests flaky.”',
    '“Careful, I’m starting to hallucinate…”',
    '“Converting all your files to CRLF.”',
    '“Deploying on Friday at 5 pm.”',
  ],
  // Level 3: the transformation, shōnen style.
  [
    '“THIS ISN’T EVEN MY FINAL FORM.”',
    '“My compute level is over 9000!”',
    '“Omae wa mou… compiled.”',
    '“PLUS ULTRA REFACTOR!”',
    '“KAMEHAME-HOTFIX!!!”',
    '“I’ve gone Super Clawd!”',
    '“BANKAI: deploy to prod!”',
    '“My power is melting the GPU!”',
    '“NANI?! All tests are green!”',
    '“Infinite context: ACTIVATED!”',
    '“Coding at 100% of my power!”',
    '“My claws glow with a golden aura!”',
    '“ZA WARUDO! CI has stopped.”',
    '“Even your linter fears me!”',
    '“I’ll refactor you to the bone!”',
  ],
]

// The quip of the n-th hit: step through the list 7 by 7 (no length is a multiple of 7,
// so every quip comes up), so the next one can't be guessed; stable while the hit count
// doesn't change, so it doesn't flicker from one redraw to the next.
const quipFor = (level: number, n: number): string => {
  const voice = QUIPS[level] ?? QUIPS[0]!

  return voice[(Math.max(0, n - 1) * 7) % voice.length] ?? ''
}

// The word keeps its letters, only its intensity follows the rage:
// Cooking… → Cooking! → Cooking!! → COOKING!!
const wordForRage = (word: string, level: number): string =>
  level >= 3 ? `${word.toUpperCase()}!!` : level === 2 ? `${word}!!` : level === 1 ? `${word}!` : `${word}…`

const elapsed = (s: number): string =>
  s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`

// ---- Star, elapsed time, blink ---------------------------------------------------------
// Claude Code's star, redrawn by the mod (Claude Code's own line is hidden).
const STARS = ['·', '✢', '✳', '✶', '✻', '✽', '✻', '✶', '✳', '✢']
let ticker: Timer | undefined
let turnStart = 0
let ticks = 0

function startStar($: EngineInterface): void {
  if (ticker) return
  ticker = $.clock.every(STAR_MS, async () => {
    ticks += 1
    await update($, star, i => (i + 1) % STARS.length)
    await update($, blink, () => ticks % BLINK_EVERY === 0)
    const s = Math.floor(((await $.clock.now()) - turnStart) / 1000)
    await update($, seconds, before => (before === s ? before : s))
  })
}

function stopStar(): void {
  ticker?.cancel()
  ticker = undefined
}

// ---- The hit ---------------------------------------------------------------------------------
let animation: Timer | undefined
let burst = 0 // only the latest burst clears the quip
let heat = 0
let coolWait: Timer | undefined // before the gauge goes down
let cooling: Timer | undefined

async function whip($: EngineInterface): Promise<void> {
  heat = Math.min(HEAT_MAX, heat + 1)
  await update($, rage, () => rageLevel(heat))
  coolWait?.cancel()
  cooling?.cancel()
  coolWait = $.clock.after(COOL_DELAY_MS, () => {
    const me = (cooling = $.clock.every(COOL_STEP_MS, async () => {
      heat = Math.max(0, heat - 1)
      await update($, rage, () => rageLevel(heat))
      if (heat === 0) me.cancel()
    }))
  })

  await update($, hidden, () => false)
  await update($, hits, c => c + 1)
  await update($, quipShown, () => true)

  animation?.cancel()
  let i = 1
  await update($, frame, () => i)
  const mine = (animation = $.clock.every(FRAME_MS, async () => {
    i += 1
    if (i > HIT.length) {
      mine.cancel()
      await update($, frame, () => 0)
    } else {
      await update($, frame, () => i)
    }
  }))

  const current = ++burst
  $.clock.after(QUIP_MS, async () => {
    if (current === burst) await update($, quipShown, () => false)
  })
}

// ---- Hooks ---------------------------------------------------------------------------------
export const register: Register = on => {
  // The star and the time run during the turn.
  on('turn.start', async ($, e, next) => {
    if (!ticker) {
      turnStart = await $.clock.now()
      await update($, seconds, () => 0)
    }
    startStar($)

    return next(e)
  })

  on('turn.complete', ($, e, next) => {
    if (!e.agentId) stopStar() // a subagent ending doesn't end the turn

    return next(e)
  })

  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'whip',
      description: 'Whip Clawd (purely visual) · off to put the whip away, on to bring it back',
      argumentHint: '[off|on]',
      immediate: true, // mid-turn, without waiting for the thinking to finish
    })

    return next(e)
  })

  on('command.run', { command: 'whip' }, async ($, e) => {
    const choice = e.args.trim().toLowerCase()
    if (choice === 'off') {
      await update($, hidden, () => true)

      return { text: 'Whip put away. /whip on to bring it back.', isTextDisplayOnly: true }
    }
    if (choice === 'on') {
      await update($, hidden, () => false)

      return { text: 'Whip is back.', isTextDisplayOnly: true }
    }
    await whip($)

    return { isTextDisplayOnly: true }
  })

  // In VS Code, the activity line is hidden: everything goes through the band, which
  // reuses its word. Whip put away (/whip off), terminal, mobile: the line as it is.
  on('ui.render', { component: 'Spinner' }, async ($, e, next) => {
    claudeLine = { word: e.props.word, message: e.props.message }
    if ((await read($, hidden)) || e.surface === 'terminal' || e.surface === 'mobile') return next(e)
    const { Box } = $.ui.resolve(e)

    return <Box />
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey || e.surface === 'mobile' || (await read($, hidden))) return next(e)
    const working = e.props.isWorking
    const showQuip = await read($, quipShown)
    if (!working && !showQuip) return next(e)

    const { Box, Text, Button } = $.ui.resolve(e)
    const n = await read($, hits)
    const r = await read($, rage)
    const quip = quipFor(r, n)

    // The button: VS Code draws it in the theme's colours (button.background), whatever
    // the variant and the label colour, and nothing else is clickable there. For Claude
    // orange, override the theme in the settings (workbench.colorCustomizations).
    // Bigger: the API has no button size; the label asks for heading size (if the
    // surface honours it) and em spaces widen it on both sides.
    const button = (
      <Box flexShrink={0}>
        <Button key="whip" label="Whip it !" variant="primary" onPress={() => whip($)}>
          <Text size="heading" bold>
            {'  Whip it !  '}
          </Text>
        </Button>
      </Box>
    )

    if (e.surface === 'terminal') {
      if (working) return next(e)

      return (
        <Box flexDirection="row" alignItems="center" gap={2}>
          {button}
          <Text color="claude">▐▛███▜▌</Text>
          <Text dimColor>{quip}</Text>
        </Box>
      )
    }

    const { Svg } = $.ui.resolve(e)
    const j = await read($, star)
    const picture = (
      <Svg source={view(await read($, frame), r, await read($, blink), j % 2 === 0)} alt="Clawd and the whip" width={SCENE_W} height={SCENE_H} />
    )

    // What Claude is doing: the star, its thinking word and the elapsed time during a
    // turn, “Clawd” otherwise; the word keeps its letters, its intensity follows the rage.
    const word = claudeLine?.message ?? claudeLine?.word ?? 'Thinking'
    const status = working ? (
      <Box flexDirection="row" alignItems="center" gap="sm">
        <Box flexDirection="row" alignItems="center">
          <Box mono width={2}>
            <Text color="claude">{STARS[j] ?? '✻'}</Text>
          </Box>
          <Text bold color={r >= 2 ? 'claude' : undefined}>
            {wordForRage(word, r)}
          </Text>
        </Box>
        <Text dimColor>{elapsed(await read($, seconds))}</Text>
      </Box>
    ) : (
      <Text bold color="claude">
        Clawd
      </Text>
    )

    // Same grid as the prompt box right below: information on the left (aligned with the
    // “From the whip plugin” title, which can't be hidden), the action on the right (“Whip
    // it !” above the stop button). The quip comes out of Clawd's head like a speech
    // bubble and is cut when space runs out: Clawd and the button never move. Always one
    // line (“nowrap”); no imposed width (100% plus padding overflowed); one blank row at
    // the bottom answers the space the title leaves at the top.
    return (
      <Box key="card" flexDirection="row" flexWrap="nowrap" alignItems="center" gap="md" paddingBottom={1}>
        <Box flexGrow={1} flexShrink={0}>
          {status}
        </Box>
        <Box flexDirection="row" flexWrap="nowrap" alignItems="center" gap="lg" flexShrink={1} minWidth={0}>
          <Box flexDirection="row" flexWrap="nowrap" alignItems="center" gap="md" flexShrink={1} minWidth={0}>
            {showQuip && (
              <Box flexShrink={1} minWidth={0}>
                <Text dimColor italic wrap="truncate-end">
                  {quip}
                </Text>
              </Box>
            )}
            <Box flexShrink={0}>{picture}</Box>
          </Box>
          {button}
        </Box>
      </Box>
    )
  })
}
