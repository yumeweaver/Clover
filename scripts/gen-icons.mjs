/**
 * gen-icons.mjs — generate PWA icons with ZERO dependencies (pure Node PNG encoder).
 *
 *     node scripts/gen-icons.mjs
 *
 * Produces a money-green rounded-square "coin" icon:
 *   public/icons/icon-192.png          (any)
 *   public/icons/icon-512.png          (any)
 *   public/icons/icon-maskable-512.png (maskable — full-bleed bg, coin in safe zone)
 *   app/icon.png                       (favicon, auto-served by Next App Router)
 */

import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// ---- colors (match the app theme) ----
const BG = [22, 163, 74];     // primary green #16a34a
const BG2 = [12, 95, 53];     // darker green for gradient depth
const COIN = [255, 255, 255]; // white disc
const RING = [22, 163, 74];   // green ring detail

const clamp = (n) => Math.max(0, Math.min(255, Math.round(n)));
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
// coverage in [0,1]: 1 inside, 0 outside, smooth 1px edge
const cov = (d) => Math.max(0, Math.min(1, 0.5 - d));

function render(size, maskable) {
  const px = Buffer.alloc(size * size * 4);
  const r = size / 2;
  const corner = maskable ? 0 : size * 0.22; // maskable = square (full bleed)
  const coinR = size * (maskable ? 0.28 : 0.32);
  const ringR = coinR * 0.66;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const cx = x + 0.5, cy = y + 0.5;

      // --- background rounded square ---
      // distance outside the rounded-rect (negative inside)
      const dx = Math.max(Math.abs(cx - r) - (r - corner), 0);
      const dy = Math.max(Math.abs(cy - r) - (r - corner), 0);
      const dRect = Math.hypot(dx, dy) - corner;
      const bgA = cov(dRect);

      // vertical gradient for depth
      const grad = mix(BG, BG2, cy / size);
      const A = bgA;

      // --- coin disc ---
      const dCoin = Math.hypot(cx - r, cy - r) - coinR;
      const coinA = cov(dCoin);
      let col = mix(grad, COIN, coinA);
      // --- green ring detail inside the coin ---
      const dRing = Math.abs(Math.hypot(cx - r, cy - r) - ringR) - size * 0.012;
      const ringA = cov(dRing) * coinA;
      col = mix(col, RING, ringA);
      // small green center dot
      const dDot = Math.hypot(cx - r, cy - r) - size * 0.05;
      col = mix(col, RING, cov(dDot) * coinA);

      px[i] = clamp(col[0]);
      px[i + 1] = clamp(col[1]);
      px[i + 2] = clamp(col[2]);
      px[i + 3] = clamp(255 * A);
    }
  }
  return encodePNG(size, size, px);
}

// ---- minimal PNG encoder (RGBA, 8-bit) ----
function encodePNG(w, h, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;   // bit depth
  ihdr[9] = 6;   // color type RGBA
  ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;

  // raw scanlines with filter byte 0
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const idat = deflateSync(raw, { level: 9 });

  return Buffer.concat([
    sig,
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function chunk(type, data) {
  const t = Buffer.from(type, "ascii");
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])) >>> 0, 0);
  return Buffer.concat([len, t, data, crc]);
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return c ^ 0xffffffff;
}

// ---- write files ----
function out(relPath, buf) {
  const p = resolve(root, relPath);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, buf);
  console.log("  ✓ " + relPath + "  (" + buf.length + " bytes)");
}

console.log("Generating icons…");
out("public/icons/icon-192.png", render(192, false));
out("public/icons/icon-512.png", render(512, false));
out("public/icons/icon-maskable-512.png", render(512, true));
out("app/icon.png", render(192, false));
console.log("Done.");
