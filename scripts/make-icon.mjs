// Draws the app icon (a pink paw on a soft pink rounded square) to build/icon.png.
// No dependencies: shapes are rasterized with 4×4 supersampling and written as a
// PNG with node:zlib. Run with `npm run icon`.
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateSync } from 'node:zlib'

const SIZE = 256
const SS = 4 // samples per pixel, per axis

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
const BG = hex('#ffe4ec')
const BORDER = hex('#f6a9c0')
const PAW = hex('#f27aa0')

// ---------- shapes (in 256-px icon coordinates) ----------

function inRoundedRect(x, y, left, top, size, r) {
  const cx = Math.min(Math.max(x, left + r), left + size - r)
  const cy = Math.min(Math.max(y, top + r), top + size - r)
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r
}

// Same paw as public/favicon.svg (64-px viewBox), scaled 3× and centered.
const S = 3
const O = (SIZE - 64 * S) / 2
const pads = [
  [32, 42, 14, 12],
  [14, 28, 6, 8],
  [25, 16, 6, 8],
  [39, 16, 6, 8],
  [50, 28, 6, 8],
].map(([cx, cy, rx, ry]) => ({ cx: O + cx * S, cy: O + cy * S, rx: rx * S, ry: ry * S }))

const inPaw = (x, y) =>
  pads.some((p) => ((x - p.cx) / p.rx) ** 2 + ((y - p.cy) / p.ry) ** 2 <= 1)

/** Color of one sample point, or null when it is outside the icon. */
function sample(x, y) {
  if (!inRoundedRect(x, y, 4, 4, SIZE - 8, 56)) return null
  if (inPaw(x, y)) return PAW
  if (!inRoundedRect(x, y, 12, 12, SIZE - 24, 48)) return BORDER
  return BG
}

// ---------- rasterize ----------

const rgba = Buffer.alloc(SIZE * SIZE * 4)
for (let py = 0; py < SIZE; py++) {
  for (let px = 0; px < SIZE; px++) {
    let r = 0, g = 0, b = 0, a = 0
    for (let sy = 0; sy < SS; sy++) {
      for (let sx = 0; sx < SS; sx++) {
        const c = sample(px + (sx + 0.5) / SS, py + (sy + 0.5) / SS)
        if (!c) continue
        r += c[0]; g += c[1]; b += c[2]; a++
      }
    }
    const i = (py * SIZE + px) * 4
    if (a) {
      // Average only the covered samples (straight, not premultiplied, alpha).
      rgba[i] = Math.round(r / a)
      rgba[i + 1] = Math.round(g / a)
      rgba[i + 2] = Math.round(b / a)
      rgba[i + 3] = Math.round((a / (SS * SS)) * 255)
    }
  }
}

// ---------- PNG encode ----------

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
function crc32(buf) {
  let c = 0xffffffff
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}

const ihdr = Buffer.alloc(13)
ihdr.writeUInt32BE(SIZE, 0)
ihdr.writeUInt32BE(SIZE, 4)
ihdr[8] = 8 // bit depth
ihdr[9] = 6 // color type: RGBA
// compression, filter and interlace bytes stay 0

// Each scanline starts with filter type 0 (none).
const raw = Buffer.alloc(SIZE * (SIZE * 4 + 1))
for (let y = 0; y < SIZE; y++) {
  rgba.copy(raw, y * (SIZE * 4 + 1) + 1, y * SIZE * 4, (y + 1) * SIZE * 4)
}

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
])

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'build', 'icon.png')
mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, png)
console.log(`Wrote ${out} (${png.length} bytes)`)
