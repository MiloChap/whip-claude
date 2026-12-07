import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, Timer } from 'claude-code'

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

// ---- Interpolation between key frames ----------------------------------------------------
type Key = readonly [number, readonly number[]]

function interp(keys: readonly Key[], p: number): number[] {
  let i = 0
  while (i < keys.length - 2 && p >= keys[i + 1]![0]) i++
  const [t0, a] = keys[i]!
  const [t1, b] = keys[i + 1]!
  const u = Math.min(1, Math.max(0, (p - t0) / (t1 - t0)))

  return a.map((x, k) => +(x + ((b[k] ?? x) - x) * u).toFixed(2))
}

// ---- Clawd in pixel art ----------------------------------------------------------------------
// Silhouette taken from the terminal's welcome screen, one character = 2×2 pixels:
//    ▐▛███▜▌      body x3–14 over 4 rows, eyes at (5,1) and (12,1)
//   ▝▜█████▛▘     arms on row 2: x1–2 and x15–16
//     ▘▘ ▝▝       legs on row 4: x4, x6, x11, x13
// A terminal block pixel is twice as tall as it is wide.
const UX = 6
const UY = 12
const OX = 126 // top-left corner of Clawd's grid in the scene
const OY = 40
const RED = '#E5484D'

const px = (x: number, y: number, w = 1, h = 1, fill = '#000'): string =>
  `<rect x="${OX + x * UX}" y="${OY + y * UY}" width="${w * UX}" height="${h * UY}" fill="${fill}"/>`

// The body reddens one notch per rage level (tint, shade).
const TINTS = [
  ['#D77757', '#B85F43'],
  ['#DE6448', '#BC4E36'],
  ['#E44F37', '#BF3C28'],
  ['#EB3B26', '#C02C1A'],
] as const
const tint = (r: number) => TINTS[Math.min(3, Math.max(0, r))] ?? TINTS[0]
const body = (r: number): string => {
  const [c, s] = tint(r)

  return [px(3, 0, 12, 4, c), px(4, 4, 1, 1, c), px(6, 4, 1, 1, c), px(11, 4, 1, 1, c), px(13, 4, 1, 1, c), px(3, 3.5, 12, 0.5, s)].join('')
}
const armsDown = (r: number): string => [px(1, 2, 2, 1, tint(r)[0]), px(15, 2, 2, 1, tint(r)[0])].join('')
const armsUp = (r: number): string =>
  [px(2, 1, 1, 1, tint(r)[0]), px(1, 0, 1, 1, tint(r)[0]), px(15, 1, 1, 1, tint(r)[0]), px(16, 0, 1, 1, tint(r)[0])].join('')
// Steam above the head (rage 2).
const STEAM = `<g fill="#BDBDBD" opacity=".85" shape-rendering="geometricPrecision">
<circle cx="150" cy="31" r="4"/><circle cx="145" cy="26" r="3"/><circle cx="210" cy="31" r="4"/><circle cx="215" cy="25" r="3"/></g>`
// Golden spiky hair, transformation style (rage 3), planted on top of the body.
const HAIR = `<path d="M144 41 L148 26 L156 41 L163 22 L171 41 L180 21 L189 41 L197 22 L204 41 L212 26 L216 41 Z" fill="#FFD43B" stroke="#E0A800" stroke-width="1.5" stroke-linejoin="round" shape-rendering="geometricPrecision"/>`
const EYES_OPEN = [px(5, 1), px(12, 1)].join('')
const EYES_CLOSED = [px(4.75, 1.4, 1.5, 0.2), px(11.75, 1.4, 1.5, 0.2)].join('')
// “> <” in half pixels.
const EYES_SQUINT = [
  px(4.5, 0.75, 0.5, 0.25), px(5, 1, 0.5, 0.25), px(4.5, 1.25, 0.5, 0.25),
  px(13, 0.75, 0.5, 0.25), px(12.5, 1, 0.5, 0.25), px(13, 1.25, 0.5, 0.25),
].join('')
// Frowning brows (rage 2+), stepping down towards the middle.
const BROWS = [px(4, 0.45, 1, 0.2), px(5, 0.6, 1, 0.2), px(13, 0.45, 1, 0.2), px(12, 0.6, 1, 0.2)].join('')
const WELT = [px(7, 0, 1, 0.5, RED), px(8, 0.5, 1, 0.5, RED), px(9, 1, 1, 0.5, RED), px(10, 1.5, 1, 0.5, RED)].join('')
const GROUND = OY + 5 * UY // 100
const CENTER = OX + 9 * UX // 180

// Manga anger vein (💢), above the head on the right (rage 1–2).
const VEIN = `<g stroke="${RED}" stroke-width="2.5" fill="none" shape-rendering="geometricPrecision">
<path d="M208 30 v-4 h-4"/><path d="M214 30 v-4 h4"/><path d="M208 36 v4 h-4"/><path d="M214 36 v4 h4"/></g>`
// Second sweat drop (rage 1+), on the left.
const SWEAT = `<rect x="${OX + UX}" y="${OY - 4}" width="4" height="7" fill="#6CB6FF"/>`
// Aura (rage 3): golden outline of the body, two variants that alternate to vibrate.
const aura = (pulse: boolean): string => {
  const m = pulse ? 5 : 3
  const x = OX + 3 * UX - m, y = OY - m, w = 12 * UX + 2 * m, h = 4 * UY + 2 * m

  // A wide pale halo and a bright line: readable on light and dark backgrounds.
  return `<rect x="${x - 2}" y="${y - 2}" width="${w + 4}" height="${h + 4}" fill="none" stroke="#FFD43B" stroke-width="5" opacity=".3"/>
<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="#FFC53D" stroke-width="2"/>
<g fill="#FFD43B">${pulse ? '<rect x="140" y="26" width="3" height="6"/><rect x="200" y="22" width="3" height="6"/>' : '<rect x="150" y="22" width="3" height="6"/><rect x="214" y="28" width="3" height="6"/>'}</g>`
}

// Manga speed lines fanning out behind Clawd (impact).
const SPEED_LINES = (() => {
  const lines: string[] = []
  for (let k = 0; k < 18; k++) {
    const a = ((k * 20 + (k % 3) * 6) * Math.PI) / 180
    const r1 = 52 + (k % 2) * 6
    const r2 = 120
    const [x1, y1] = [CENTER + Math.cos(a) * r1, 66 + Math.sin(a) * r1 * 0.75]
    const [x2, y2] = [CENTER + Math.cos(a) * r2, 66 + Math.sin(a) * r2 * 0.75]
    lines.push(`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`)
  }

  return `<g stroke="#8A8A8A" stroke-width="1.6" opacity=".55" shape-rendering="geometricPrecision">${lines.join('')}</g>`
})()

// ---- The whip ----------------------------------------------------------------------------------
// Braided handle (pommel, braid, brass ferrule), drawn flat then tilted.
const HANDLE = [
  '<rect x="-7" y="-4.5" width="7" height="9" fill="#3E2716"/>',
  ...[0, 1, 2, 3, 4, 5].map(i => `<rect x="${i * 5}" y="-3" width="5" height="6" fill="${i % 2 ? '#8B5A2B' : '#6B4423'}"/>`),
  '<rect x="30" y="-3.5" width="3" height="7" fill="#C9A227"/>',
].join('')

// Lash: a curve from the handle (45,50) to the tip; the crack lands at 0.68 of the
// cycle, on Clawd at (156,42). The swing stays below the top of the tight frame.
const LASH: readonly Key[] = [
  [0, [70, 96, 100, 100, 124, 100]], // limp on the ground
  [0.2, [36, 34, 20, 44, 6, 62]], // pulled back
  [0.4, [36, 26, 16, 22, 4, 34]], // raised over the shoulder
  [0.56, [66, 22, 44, 16, 26, 28]], // the arm swings, the lash trails in a loop
  [0.63, [90, 22, 124, 20, 120, 36]], // it unrolls
  [0.68, [85, 30, 125, 26, 156, 42]], // crack
  [0.72, [88, 34, 126, 40, 150, 52]], // it lands
  [0.82, [70, 90, 100, 96, 126, 98]], // it drops
  [1, [70, 96, 100, 100, 124, 100]],
]
const WRIST: readonly Key[] = [[0, [0]], [0.4, [-16]], [0.6, [10]], [0.68, [0]], [1, [0]]]
// Clawd: x, y offset, x, y scale (around his feet).
const CLAWD: readonly Key[] = [
  [0, [0, 0, 1, 1]], [0.66, [0, 0, 1, 1]], [0.7, [2, 0, 1.2, 0.7]],
  [0.78, [0, -5, 0.95, 1.06]], [0.88, [0, 0, 1.04, 0.96]], [1, [0, 0, 1, 1]],
]
const SHADOW: readonly Key[] = [[0, [1]], [0.7, [1]], [0.78, [0.7]], [0.88, [1]], [1, [1]]]
const REDNESS: readonly Key[] = [[0, [0]], [0.68, [0]], [0.7, [1]], [1, [0.2]]]
const DROP: readonly Key[] = [[0, [0, 0, 0]], [0.68, [0, 0, 0]], [0.72, [1, 3, 3]], [1, [0, 16, 18]]]
const SPARK: readonly Key[] = [[0, [0, 0.4]], [0.67, [0, 0.4]], [0.7, [1, 1]], [0.84, [0, 1.4]], [1, [0, 1.4]]]
const WHOOSH: readonly Key[] = [[0, [0]], [0.58, [0]], [0.63, [0.5]], [0.7, [0]], [1, [0]]]

// Tapered: three stacked strokes, ever thinner and longer, light enough to stay
// readable on a dark theme.
function lash(p: number): string {
  const [a, b, c, d, e, f] = interp(LASH, p)
  const path = `M45 50 C ${a} ${b}, ${c} ${d}, ${e} ${f}`

  return [
    ['4.2', '30 300', '#6E4526'],
    ['2.6', '65 300', '#85562F'],
    ['1.4', '100 300', '#A8743F'],
  ]
    .map(
      ([width, dashes, color]) =>
        `<path pathLength="100" stroke-dasharray="${dashes}" stroke="${color}" stroke-width="${width}" fill="none" stroke-linecap="round" d="${path}"/>`,
    )
    .join('')
}

const around = (cx: number, cy: number, sx: number, sy: number): string =>
  `translate(${cx} ${cy}) scale(${sx} ${sy}) translate(${-cx} ${-cy})`

type View = {
  p: number // instant in the hit cycle (0 = rest)
  shake?: readonly [number, number] // shake of the whole scene
  lines?: boolean // speed lines (impact)
  rage?: number
  blink?: boolean
  pulse?: boolean // aura variant
}

// One still image of the scene, tightly framed (240 × 88), on a transparent background.
function scene({ p, shake = [0, 0], lines = false, rage: r = 0, blink: shut = false, pulse = false }: View): string {
  const [angle] = interp(WRIST, p)
  const [tx, ty, sx, sy] = interp(CLAWD, p)
  const [shadow] = interp(SHADOW, p)
  const [redness] = interp(REDNESS, p)
  const [drop, dx, dy] = interp(DROP, p)
  const [spark, size] = interp(SPARK, p)
  const [whoosh] = interp(WHOOSH, p)
  const hit = p >= 0.69 && p < 0.93
  const eyes = hit ? EYES_SQUINT : shut ? EYES_CLOSED : EYES_OPEN

  // Mirrored scene: the whip's handle is on the right, against the “Whip it !” button,
  // and Clawd, on the left, faces the band's text.
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 20 240 88" shape-rendering="crispEdges">
<g transform="matrix(-1 0 0 1 240 0) translate(${shake[0]} ${shake[1]})">
${lines ? SPEED_LINES : ''}
<ellipse cx="${CENTER}" cy="${GROUND + 3}" rx="44" ry="4" fill="#000" opacity=".18" transform="${around(CENTER, GROUND + 3, shadow ?? 1, shadow ?? 1)}"/>
<path d="M62 30 Q 112 14 150 34" stroke="#fff" stroke-width="1.5" stroke-dasharray="6 5" fill="none" opacity="${whoosh}" shape-rendering="geometricPrecision"/>
<g transform="rotate(${angle} 16 66)" shape-rendering="geometricPrecision">${lash(p)}<g transform="translate(16 66) rotate(-30)">${HANDLE}</g></g>
<g transform="translate(${tx} ${ty}) ${around(CENTER, GROUND, sx ?? 1, sy ?? 1)}">
${r >= 3 ? aura(pulse) + HAIR : ''}
${body(r)}${hit ? armsUp(r) : armsDown(r)}${eyes}${r >= 2 && !hit ? BROWS : ''}
<g opacity="${r >= 1 ? Math.max(redness ?? 0, 0.6) : redness}">${WELT}</g>
<rect x="${OX + 15 * UX + (dx ?? 0)}" y="${OY - 2 + (dy ?? 0)}" width="4" height="7" fill="#6CB6FF" opacity="${drop}"/>
${r >= 1 ? SWEAT : ''}${r === 1 || r === 2 ? VEIN : ''}${r === 2 ? STEAM : ''}
</g>
<g fill="#FFC53D" opacity="${spark}" transform="${around(154, 40, size ?? 1, size ?? 1)}">
<rect x="136" y="26" width="5" height="5"/><rect x="156" y="22" width="4" height="4"/><rect x="128" y="40" width="4" height="4"/><rect x="168" y="30" width="3" height="3"/>
<path d="M156 30 L159 39 L168 42 L159 45 L156 54 L153 45 L144 42 L153 39 Z" fill="#fff"/>
</g>
</g>
</svg>`
}

// The hit, frame by frame (40 ms): wind-up, crack, then hit-stop (the impact held for
// two frames), shake, drop.
type Frame = { p: number; shake?: readonly [number, number]; lines?: boolean }
const HIT: readonly Frame[] = [
  { p: 0.4 }, { p: 0.56 }, { p: 0.63 }, { p: 0.68 },
  { p: 0.7, lines: true }, { p: 0.7, lines: true, shake: [3, -2] },
  { p: 0.71, lines: true, shake: [-3, 2] }, { p: 0.72, shake: [2, 1] },
  { p: 0.78 }, { p: 0.86 }, { p: 0.95 },
]
const SCENE_W = 144
const SCENE_H = 53 // 240 × 88 scaled down

// Frames are computed on demand, then kept.
// (Arming the whip on button hover: tried; VS Code doesn't apply hover styles in the
// band, and the mod receives neither hover nor press-down.)
const cache = new Map<string, string>()
function view(i: number, r: number, shut: boolean, pulse: boolean): string {
  const img = HIT[i - 1] ?? { p: 0 }
  const key = `${i}|${r}|${shut && i === 0}|${pulse && r >= 3}`
  let svg = cache.get(key)
  if (svg === undefined) {
    svg = scene({ ...img, rage: r, blink: shut && i === 0, pulse: pulse && r >= 3 })
    cache.set(key, svg)
  }

  return svg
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
