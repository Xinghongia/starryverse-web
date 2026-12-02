/**
 * 生成 32×32 像素光标 PNG。运行：node scripts/generate-cursors.mjs
 * 产物在 public/cursors/，不参与打包，只作为静态资源。
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const W = 32;
const H = 32;
const OUTLINE = '#1c1914';
const CREAM = '#fffdf7';

const THEMES = {
  sakura: { primary: '#f2a6b7', accent: '#e0b25c' },
  star: { primary: '#e0b25c', accent: '#f2a6b7' },
  tv: { primary: '#e2452c', accent: '#e0b25c' },
};

function hexToRgba(hex) {
  const value = hex.replace('#', '');
  return [
    Number.parseInt(value.slice(0, 2), 16),
    Number.parseInt(value.slice(2, 4), 16),
    Number.parseInt(value.slice(4, 6), 16),
    255,
  ];
}

function createCanvas() {
  return new Uint8ClampedArray(W * H * 4);
}

function setPixel(canvas, x, y, color) {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const index = (y * W + x) * 4;
  canvas[index] = color[0];
  canvas[index + 1] = color[1];
  canvas[index + 2] = color[2];
  canvas[index + 3] = color[3];
}

function getAlpha(canvas, x, y) {
  if (x < 0 || y < 0 || x >= W || y >= H) return 0;
  return canvas[(y * W + x) * 4 + 3];
}

function fillPolygon(canvas, points, color) {
  const minY = Math.max(0, Math.floor(Math.min(...points.map((p) => p[1]))));
  const maxY = Math.min(H - 1, Math.ceil(Math.max(...points.map((p) => p[1]))));
  for (let y = minY; y <= maxY; y += 1) {
    const scanY = y + 0.5;
    const intersections = [];
    for (let i = 0; i < points.length; i += 1) {
      const [x1, y1] = points[i];
      const [x2, y2] = points[(i + 1) % points.length];
      if ((y1 <= scanY && y2 > scanY) || (y2 <= scanY && y1 > scanY)) {
        intersections.push(x1 + ((scanY - y1) / (y2 - y1)) * (x2 - x1));
      }
    }
    intersections.sort((a, b) => a - b);
    for (let i = 0; i + 1 < intersections.length; i += 2) {
      const start = Math.max(0, Math.ceil(intersections[i] - 0.5));
      const end = Math.min(W - 1, Math.floor(intersections[i + 1] - 0.5));
      for (let x = start; x <= end; x += 1) setPixel(canvas, x, y, color);
    }
  }
}

function fillRoundedRect(canvas, x, y, width, height, radius, color) {
  for (let py = y; py < y + height; py += 1) {
    for (let px = x; px < x + width; px += 1) {
      const dx = Math.max(x + radius - px, 0, px - (x + width - radius - 1));
      const dy = Math.max(y + radius - py, 0, py - (y + height - radius - 1));
      if (dx * dx + dy * dy <= radius * radius) setPixel(canvas, px, py, color);
    }
  }
}

function outline(canvas, radius, color) {
  const source = new Uint8ClampedArray(canvas);
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      if (getAlpha(source, x, y) > 0) continue;
      let near = false;
      for (let dy = -radius; dy <= radius && !near; dy += 1) {
        for (let dx = -radius; dx <= radius; dx += 1) {
          if (getAlpha(source, x + dx, y + dy) > 0) {
            near = true;
            break;
          }
        }
      }
      if (near) setPixel(canvas, x, y, color);
    }
  }
}

function drawStar(canvas, cx, cy, color) {
  const dark = hexToRgba(OUTLINE);
  const points = [];
  for (let i = 0; i < 8; i += 1) {
    const angle = (Math.PI / 4) * i - Math.PI / 2;
    const radius = i % 2 === 0 ? 4.5 : 1.8;
    points.push([cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius]);
  }
  fillPolygon(canvas, points, dark);
  const inner = [];
  for (let i = 0; i < 8; i += 1) {
    const angle = (Math.PI / 4) * i - Math.PI / 2;
    const radius = i % 2 === 0 ? 3.2 : 1.1;
    inner.push([cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius]);
  }
  fillPolygon(canvas, inner, color);
}

function makeArrow(theme) {
  const canvas = createCanvas();
  const primary = hexToRgba(theme.primary);
  const accent = hexToRgba(theme.accent);
  fillPolygon(
    canvas,
    [
      [5, 3],
      [5, 25],
      [10, 20],
      [15, 29],
      [20, 27],
      [15, 17],
      [25, 17],
    ],
    primary,
  );
  drawStar(canvas, 25, 23, accent);
  outline(canvas, 2, hexToRgba(OUTLINE));
  return canvas;
}

function drawHeart(canvas, cx, cy, color) {
  fillRoundedRect(canvas, cx - 4, cy - 2, 4, 4, 2, color);
  fillRoundedRect(canvas, cx, cy - 2, 4, 4, 2, color);
  fillPolygon(
    canvas,
    [
      [cx - 4, cy],
      [cx + 4, cy],
      [cx, cy + 5],
    ],
    color,
  );
}

function makePaw(theme) {
  const canvas = createCanvas();
  const cream = hexToRgba(CREAM);
  const accent = hexToRgba(theme.primary);
  fillRoundedRect(canvas, 9, 17, 14, 10, 4, cream);
  fillRoundedRect(canvas, 6, 9, 5, 6, 2, accent);
  fillRoundedRect(canvas, 12, 6, 5, 7, 2, accent);
  fillRoundedRect(canvas, 18, 7, 5, 7, 2, accent);
  fillRoundedRect(canvas, 23, 11, 4, 5, 2, accent);
  drawHeart(canvas, 16, 21, accent);
  outline(canvas, 2, hexToRgba(OUTLINE));
  return canvas;
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let i = 0; i < 8; i += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeBuffer = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function encodePng(canvas) {
  const raw = Buffer.alloc((W * 4 + 1) * H);
  for (let y = 0; y < H; y += 1) {
    raw[y * (W * 4 + 1)] = 0;
    for (let x = 0; x < W; x += 1) {
      const source = (y * W + x) * 4;
      const target = y * (W * 4 + 1) + 1 + x * 4;
      raw[target] = canvas[source];
      raw[target + 1] = canvas[source + 1];
      raw[target + 2] = canvas[source + 2];
      raw[target + 3] = canvas[source + 3];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, '..', 'public', 'cursors');
mkdirSync(outDir, { recursive: true });

for (const [name, theme] of Object.entries(THEMES)) {
  for (const [kind, make] of [
    ['arrow', makeArrow],
    ['pointer', makePaw],
  ]) {
    const png = encodePng(make(theme));
    const file = join(outDir, `${name}-${kind}.png`);
    writeFileSync(file, png);
    console.log(`${file} ${png.length} bytes`);
  }
}
