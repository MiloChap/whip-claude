import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { BACKGROUND, framed, gif, rageStill, renderMedia, timeline } from './render-media.mjs'
import { HIT, view } from '../hooks/scene.ts'

const PNG = [0x89, 0x50, 0x4e, 0x47]
const pngSize = bytes => [bytes.readUInt32BE(16), bytes.readUInt32BE(20)]

test('framed: the scene sits on the background with a margin, and may overflow into it', () => {
  const svg = framed(view(0, 0, false, false))
  assert.match(svg, /viewBox="0 0 264 112"/)
  assert.ok(svg.includes(`fill="${BACKGROUND}"`))
  assert.match(svg, /<svg x="12" y="12" width="240" height="88" overflow="visible" xmlns=/)
})

test('timeline: one full hit per rage level, in order, from calm to golden hair', () => {
  const frames = timeline()
  const hitFrames = new Set(HIT.map((_, k) => k + 1))
  for (const rage of [0, 1, 2, 3]) {
    const hit = frames.filter(f => f.rage === rage && [...hitFrames].some(i => f.svg === view(i, rage, false, true) || f.svg === view(i, rage, false, false)))
    assert.equal(hit.length, HIT.length, `rage ${rage}`)
  }
  const firstAt = rage => frames.findIndex(f => f.rage === rage)
  assert.ok(firstAt(0) < firstAt(1) && firstAt(1) < firstAt(2) && firstAt(2) < firstAt(3))
})

test('timeline: it starts and ends calm, so the loop joins up', () => {
  const frames = timeline()
  assert.equal(frames[0].rage, 0)
  assert.equal(frames.at(-1).rage, 0)
})

test('timeline: identical frames in a row are merged, every delay fits a GIF (10 ms steps)', () => {
  const frames = timeline()
  frames.slice(1).forEach((f, k) => assert.notEqual(f.svg, frames[k].svg))
  for (const f of frames) assert.equal(f.ms % 10, 0)
  const total = frames.reduce((s, f) => s + f.ms, 0)
  assert.ok(total > 3000 && total < 10000, `${total} ms`)
})

test('timeline: the hit plays at the mod’s pace (40 ms a frame)', () => {
  const frames = timeline()
  const impact = frames.find(f => f.svg === view(5, 0, false, true) || f.svg === view(5, 0, false, false))
  assert.equal(impact.ms, 40)
})

test('gif: a looping GIF at the scale asked', () => {
  const { width, height, bytes } = gif(timeline().slice(0, 3), 1)
  assert.deepEqual([width, height], [264, 112])
  assert.equal(Buffer.from(bytes.slice(0, 6)).toString('ascii'), 'GIF89a')
  assert.ok(Buffer.from(bytes).includes(Buffer.from('NETSCAPE2.0')))
})

test('rageStill: a PNG of Clawd at rest, at the scale asked', () => {
  const png = Buffer.from(rageStill(3, 2))
  assert.deepEqual([...png.subarray(0, 4)], PNG)
  assert.deepEqual(pngSize(png), [528, 224])
})

test('renderMedia: writes the GIF and the four rage stills', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'whip-media-'))
  try {
    const written = await renderMedia({ outDir, scale: 1 })
    assert.deepEqual(written, ['whip.gif', 'rage-0.png', 'rage-1.png', 'rage-2.png', 'rage-3.png'])
    const stills = await Promise.all([0, 1, 2, 3].map(r => readFile(join(outDir, `rage-${r}.png`))))
    for (const png of stills) assert.deepEqual(pngSize(png), [264, 112])
    assert.equal(new Set(stills.map(png => png.toString('base64'))).size, 4, 'each level looks different')
    assert.equal((await readFile(join(outDir, 'whip.gif'))).subarray(0, 6).toString('ascii'), 'GIF89a')
  } finally {
    await rm(outDir, { recursive: true, force: true })
  }
})
