// Draws the README's pictures from the mod's own drawing code (hooks/scene.ts):
//   media/whip.gif       four hits, rage climbing from calm to golden hair, then cooling down
//   media/rage-0..3.png  Clawd at rest at each rage level
// Run: npm run media (in scripts/). Node strips the types of scene.ts itself.
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Resvg } from '@resvg/resvg-js'
import gifenc from 'gifenc'
import { HIT, view } from '../hooks/scene.ts'

const { GIFEncoder, quantize, applyPalette } = gifenc

// Dark background, VS Code's default dark theme, where the mod was tested.
export const BACKGROUND = '#1F1F1F'
const PAD = 12
const W = 240 + 2 * PAD // the scene is 240 × 88
const H = 88 + 2 * PAD
const FRAME_MS = 40 // one frame of the hit, as in the mod
const PULSE_MS = 120 // the aura alternates on each star tick, as in the mod

// The scene on a background with a margin around it.
export function framed(svg) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
<rect width="${W}" height="${H}" fill="${BACKGROUND}"/>
${svg.replace('<svg ', `<svg x="${PAD}" y="${PAD}" width="240" height="88" overflow="visible" `)}
</svg>`
}

// The GIF's frames: rest with a blink, one hit per rage level (the mod draws the hit at
// the level it raises), the aura pulsing, then the gauge going down. Identical frames in
// a row are merged into one, longer frame.
export function timeline() {
  const frames = []
  let t = 0
  const add = (i, rage, ms, blink = false) => {
    for (let left = ms; left > 0; left -= FRAME_MS) {
      const pulse = Math.floor(t / PULSE_MS) % 2 === 0
      frames.push({ svg: view(i, rage, blink, pulse), ms: Math.min(FRAME_MS, left), rage })
      t += Math.min(FRAME_MS, left)
    }
  }
  const hit = rage => HIT.forEach((_, k) => add(k + 1, rage, FRAME_MS))

  add(0, 0, 600)
  add(0, 0, 120, true)
  add(0, 0, 400)
  for (const rage of [0, 1, 2, 3]) {
    hit(rage)
    add(0, rage, rage === 3 ? 1440 : 240)
  }
  add(0, 2, 480)
  add(0, 1, 480)
  add(0, 0, 360)

  return frames.reduce((merged, f) => {
    const last = merged.at(-1)
    if (last && last.svg === f.svg) last.ms += f.ms
    else merged.push({ ...f })

    return merged
  }, [])
}

function raster(svg, scale) {
  const image = new Resvg(framed(svg), { fitTo: { mode: 'width', value: W * scale } }).render()

  return { width: image.width, height: image.height, pixels: image.pixels, png: () => image.asPng() }
}

export function gif(frames, scale) {
  const images = frames.map(f => raster(f.svg, scale))
  const { width, height } = images[0]
  // One palette for every frame, so the colours don't flicker: built from every 8th
  // pixel of each frame.
  const sample = []
  for (const { pixels } of images) for (let k = 0; k < pixels.length; k += 32) sample.push(pixels[k], pixels[k + 1], pixels[k + 2], pixels[k + 3])
  const palette = quantize(new Uint8Array(sample), 256)
  const encoder = GIFEncoder()
  images.forEach(({ pixels }, k) =>
    encoder.writeFrame(applyPalette(pixels, palette), width, height, { palette: k === 0 ? palette : undefined, delay: frames[k].ms, repeat: 0 }),
  )
  encoder.finish()

  return { width, height, bytes: encoder.bytes() }
}

export function rageStill(rage, scale) {
  return raster(view(0, rage, false, true), scale).png()
}

export async function renderMedia({ outDir, scale = 3 }) {
  await mkdir(outDir, { recursive: true })
  const written = []
  const save = async (name, bytes) => {
    await writeFile(join(outDir, name), bytes)
    written.push(name)
  }
  await save('whip.gif', gif(timeline(), scale).bytes)
  for (const rage of [0, 1, 2, 3]) await save(`rage-${rage}.png`, rageStill(rage, scale))

  return written
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'media')
  for (const name of await renderMedia({ outDir })) console.log(`media/${name}`)
}
