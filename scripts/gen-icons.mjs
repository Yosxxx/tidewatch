// Draws the Tidewatch logo (two waves on a rounded tile) into PNG app icons, with no image dependencies.
import { mkdirSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};
function png(size, pixel) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = pixel(x + 0.5, y + 0.5);
      const i = y * (size * 4 + 1) + 1 + x * 4;
      raw[i] = r; raw[i + 1] = g; raw[i + 2] = b; raw[i + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

const clamp = (v) => Math.max(0, Math.min(1, v));
// Signed distance to a rounded rect centred in [0,1]^2
function roundedRect(u, v, half, r) {
  const qx = Math.abs(u - 0.5) - half + r, qy = Math.abs(v - 0.5) - half + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}
// Distance to a sine wave segment, normalised units
function wave(u, v, cy, x0, x1, amp, width) {
  if (u < x0 - width || u > x1 + width) return Infinity;
  const t = Math.max(x0, Math.min(x1, u));
  const phase = ((t - x0) / (x1 - x0)) * Math.PI * 2;
  const y = cy - amp * Math.sin(phase);
  const slope = (-amp * Math.cos(phase) * Math.PI * 2) / (x1 - x0);
  return Math.hypot(u - t, (v - y) / Math.sqrt(1 + slope * slope));
}

function logo({ size, tile = 0.5, radius = 0.143, bgFull = false, mono = false }) {
  const px = 1 / size;
  return (x, y) => {
    const u = x / size, v = y / size;
    const s = tile; // half-extent of tile
    const k = (2 * s) / 28; // map 28-unit artwork to the tile
    const tu = (u - (0.5 - s)) / k, tv = (v - (0.5 - s)) / k; // artwork coords (0..28)
    const d = roundedRect(u, v, s, radius * 2 * s);
    const inTile = bgFull ? 1 : clamp(0.5 - d / px);
    const w1 = wave(tu, tv, 16.5, 6, 22, 2.4, 1) * k; // lower wave
    const w2 = wave(tu, tv, 10.5, 6, 22, 2.4, 1) * k; // upper wave
    const stroke = k * 1; // 2-unit stroke → 1 unit half-width
    const a1 = clamp(0.5 - (w1 - stroke) / px);
    const a2 = clamp(0.5 - (w2 - stroke) / px) * 0.55;
    const ink = Math.max(a1, a2);
    if (mono) return [255, 255, 255, Math.round(255 * ink)];
    const tileC = 250, inkC = 10, bg = 10;
    const c = Math.round(tileC + (inkC - tileC) * ink);
    if (bgFull) {
      const inner = clamp(0.5 - d / px);
      const col = Math.round(bg + (c - bg) * inner);
      return [col, col, col, 255];
    }
    return [c, c, c, Math.round(255 * inTile)];
  };
}

mkdirSync("public/icons", { recursive: true });
const out = [
  ["icon-192.png", 192, { size: 192, tile: 0.5 }],
  ["icon-512.png", 512, { size: 512, tile: 0.5 }],
  // Maskable: content within the 80% safe zone on a full-bleed background
  ["icon-maskable-512.png", 512, { size: 512, tile: 0.34, bgFull: true }],
  ["apple-touch-icon.png", 180, { size: 180, tile: 0.5, bgFull: true, radius: 0 }],
  // Android status-bar badge: white glyph on transparent
  ["badge-96.png", 96, { size: 96, tile: 0.5, mono: true }],
];
for (const [name, size, opts] of out) {
  writeFileSync(`public/icons/${name}`, png(size, logo(opts)));
  console.log("wrote public/icons/" + name);
}
