// The scene: Clawd, the whip and the hit, as still SVG images. Pure functions with no
// engine import, so scripts/render-media.mjs draws the README's pictures from the same code.

// ---- Interpolation between key frames ----------------------------------------------------
type Key = readonly [number, readonly number[]]

export function interp(keys: readonly Key[], p: number): number[] {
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

export type View = {
  p: number // instant in the hit cycle (0 = rest)
  shake?: readonly [number, number] // shake of the whole scene
  lines?: boolean // speed lines (impact)
  rage?: number
  blink?: boolean
  pulse?: boolean // aura variant
}

// One still image of the scene, tightly framed (240 × 88), on a transparent background.
export function scene({ p, shake = [0, 0], lines = false, rage: r = 0, blink: shut = false, pulse = false }: View): string {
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
export const HIT: readonly Frame[] = [
  { p: 0.4 }, { p: 0.56 }, { p: 0.63 }, { p: 0.68 },
  { p: 0.7, lines: true }, { p: 0.7, lines: true, shake: [3, -2] },
  { p: 0.71, lines: true, shake: [-3, 2] }, { p: 0.72, shake: [2, 1] },
  { p: 0.78 }, { p: 0.86 }, { p: 0.95 },
]
export const SCENE_W = 144
export const SCENE_H = 53 // 240 × 88 scaled down

// Frames are computed on demand, then kept.
// (Arming the whip on button hover: tried; VS Code doesn't apply hover styles in the
// band, and the mod receives neither hover nor press-down.)
const cache = new Map<string, string>()
export function view(i: number, r: number, shut: boolean, pulse: boolean): string {
  const img = HIT[i - 1] ?? { p: 0 }
  const key = `${i}|${r}|${shut && i === 0}|${pulse && r >= 3}`
  let svg = cache.get(key)
  if (svg === undefined) {
    svg = scene({ ...img, rage: r, blink: shut && i === 0, pulse: pulse && r >= 3 })
    cache.set(key, svg)
  }

  return svg
}
