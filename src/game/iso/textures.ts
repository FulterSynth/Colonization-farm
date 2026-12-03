/**
 * Seamless relief textures (leaves, needles, stone) laid over flat fills with an 'overlay' blend, so a
 * crown reads as hundreds of little lit leaves instead of one smooth vector blob.
 *
 * The tiles are grey (128 = no change), drawn once per zoom level at the screen's real resolution and
 * mapped back to design px with the pattern's own transform, so they stay crisp at every zoom.
 */
import type { Ctx } from './paint';

export type TextureKind = 'leaf' | 'needle' | 'stone' | 'thatch' | 'grass' | 'sand';

const TILE: Record<TextureKind, number> = { leaf: 84, needle: 72, stone: 90, thatch: 64, grass: 96, sand: 80 };
const tiles = new Map<string, HTMLCanvasElement>();

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Calls draw at (x, y) and at the copies needed so a shape crossing the tile edge wraps around */
function wrapped(T: number, x: number, y: number, reach: number, draw: (x: number, y: number) => void): void {
  for (const dx of [0, -T, T]) {
    if (dx !== 0 && (x + dx < -reach || x + dx > T + reach)) continue;
    for (const dy of [0, -T, T]) {
      if (dy !== 0 && (y + dy < -reach || y + dy > T + reach)) continue;
      draw(x + dx, y + dy);
    }
  }
}

function grey(v: number, a = 1): string {
  const c = Math.max(0, Math.min(255, Math.round(v)));
  return `rgba(${c},${c},${c},${a})`;
}

function paintLeafTile(ctx: Ctx, T: number, rnd: () => number): void {
  ctx.fillStyle = grey(112);
  ctx.fillRect(0, 0, T, T);
  const n = Math.round((T * T) / 6.2);
  for (let i = 0; i < n; i += 1) {
    const x = rnd() * T;
    const y = rnd() * T;
    const a = rnd() * Math.PI * 2;
    const len = 2.1 + rnd() * 1.6;
    const wid = len * (0.48 + rnd() * 0.16);
    const tone = 120 + rnd() * 95;
    wrapped(T, x, y, len + 1, (px, py) => {
      // a dark gap under each leaf, the leaf, and its sunny upper left edge
      ctx.beginPath();
      ctx.ellipse(px + 0.45, py + 0.55, len, wid, a, 0, Math.PI * 2);
      ctx.fillStyle = grey(58, 0.75);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(px, py, len, wid, a, 0, Math.PI * 2);
      ctx.fillStyle = grey(tone);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(px - wid * 0.28, py - wid * 0.32, len * 0.55, wid * 0.42, a, 0, Math.PI * 2);
      ctx.fillStyle = grey(tone + 45, 0.7);
      ctx.fill();
    });
  }
}

function paintNeedleTile(ctx: Ctx, T: number, rnd: () => number): void {
  ctx.fillStyle = grey(104);
  ctx.fillRect(0, 0, T, T);
  ctx.lineCap = 'round';
  // short needles hanging down in little sprays, each with a dark gap under it and a lit tip
  const sprays = Math.round((T * T) / 26);
  for (let i = 0; i < sprays; i += 1) {
    const x = rnd() * T;
    const y = rnd() * T;
    const tone = 130 + rnd() * 85;
    const lean = (rnd() - 0.5) * 0.7;
    const n = 4 + Math.floor(rnd() * 3);
    wrapped(T, x, y, 8, (px, py) => {
      for (let j = 0; j < n; j += 1) {
        const a = Math.PI / 2 + lean + (j / (n - 1) - 0.5) * 1.1;
        const len = 2.4 + rnd() * 1.8;
        const sx = px + (j - n / 2) * 0.55;
        const ex = sx + Math.cos(a) * len;
        const ey = py + Math.sin(a) * len;
        ctx.beginPath();
        ctx.moveTo(sx + 0.35, py + 0.6);
        ctx.lineTo(ex + 0.35, ey + 0.6);
        ctx.lineWidth = 0.95;
        ctx.strokeStyle = grey(52, 0.55);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(sx, py);
        ctx.lineTo(ex, ey);
        ctx.lineWidth = 0.75;
        ctx.strokeStyle = grey(tone + j * 4);
        ctx.stroke();
      }
    });
  }
}

function paintStoneTile(ctx: Ctx, T: number, rnd: () => number): void {
  ctx.fillStyle = grey(128);
  ctx.fillRect(0, 0, T, T);
  // soft mottling
  for (let i = 0; i < 70; i += 1) {
    const x = rnd() * T;
    const y = rnd() * T;
    const r = 3 + rnd() * 9;
    const tone = 90 + rnd() * 80;
    wrapped(T, x, y, r, (px, py) => {
      const g = ctx.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, grey(tone, 0.45));
      g.addColorStop(1, grey(tone, 0));
      ctx.fillStyle = g;
      ctx.fillRect(px - r, py - r, r * 2, r * 2);
    });
  }
  // speckles
  const n = Math.round((T * T) / 9);
  for (let i = 0; i < n; i += 1) {
    const x = rnd() * T;
    const y = rnd() * T;
    const r = 0.35 + rnd() * 0.7;
    const dark = rnd() < 0.55;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = dark ? grey(50 + rnd() * 40, 0.8) : grey(200 + rnd() * 50, 0.75);
    ctx.fill();
  }
  // hairline cracks with a lit lower lip
  for (let i = 0; i < 7; i += 1) {
    let x = rnd() * T;
    let y = rnd() * T;
    const pts: Array<[number, number]> = [[x, y]];
    let a = rnd() * Math.PI * 2;
    for (let j = 0; j < 4; j += 1) {
      a += (rnd() - 0.5) * 1.2;
      x += Math.cos(a) * (3 + rnd() * 5);
      y += Math.sin(a) * (2 + rnd() * 3);
      pts.push([x, y]);
    }
    for (const [ox, oy, col, w] of [
      [0.5, 0.6, grey(215, 0.5), 0.8],
      [0, 0, grey(40, 0.75), 0.7],
    ] as Array<[number, number, string, number]>) {
      wrapped(T, pts[0][0], pts[0][1], 30, (px, py) => {
        const sx = px - pts[0][0];
        const sy = py - pts[0][1];
        ctx.beginPath();
        ctx.moveTo(pts[0][0] + sx + ox, pts[0][1] + sy + oy);
        for (const p of pts.slice(1)) ctx.lineTo(p[0] + sx + ox, p[1] + sy + oy);
        ctx.lineWidth = w;
        ctx.strokeStyle = col;
        ctx.stroke();
      });
    }
  }
}

function paintThatchTile(ctx: Ctx, T: number, rnd: () => number): void {
  ctx.fillStyle = grey(124);
  ctx.fillRect(0, 0, T, T);
  ctx.lineCap = 'round';
  const n = Math.round((T * T) / 7);
  for (let i = 0; i < n; i += 1) {
    const x = rnd() * T;
    const y = rnd() * T;
    const a = (rnd() - 0.5) * 0.5;
    const len = 4 + rnd() * 6;
    const tone = 110 + rnd() * 110;
    wrapped(T, x, y, len, (px, py) => {
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + Math.cos(a) * len, py + Math.sin(a) * len);
      ctx.lineWidth = 0.7;
      ctx.strokeStyle = grey(tone, 0.8);
      ctx.stroke();
    });
  }
}

function paintGrassTile(ctx: Ctx, T: number, rnd: () => number): void {
  ctx.fillStyle = grey(128);
  ctx.fillRect(0, 0, T, T);
  // soft patches of richer and paler grass
  for (let i = 0; i < 40; i += 1) {
    const x = rnd() * T;
    const y = rnd() * T;
    const r = 4 + rnd() * 10;
    const tone = 95 + rnd() * 70;
    wrapped(T, x, y, r, (px, py) => {
      const g = ctx.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, grey(tone, 0.4));
      g.addColorStop(1, grey(tone, 0));
      ctx.fillStyle = g;
      ctx.fillRect(px - r, py - r, r * 2, r * 2);
    });
  }
  // short blades leaning a little, each with a darker root
  ctx.lineCap = 'round';
  const n = Math.round((T * T) / 3.2);
  for (let i = 0; i < n; i += 1) {
    const x = rnd() * T;
    const y = rnd() * T;
    const len = 1.2 + rnd() * 2.2;
    const lean = (rnd() - 0.5) * 1.2;
    const tone = rnd() < 0.42 ? 62 + rnd() * 40 : 150 + rnd() * 80;
    wrapped(T, x, y, 4, (px, py) => {
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + lean, py - len);
      ctx.lineWidth = 0.7;
      ctx.strokeStyle = grey(tone, 0.85);
      ctx.stroke();
    });
  }
}

function paintSandTile(ctx: Ctx, T: number, rnd: () => number): void {
  ctx.fillStyle = grey(128);
  ctx.fillRect(0, 0, T, T);
  for (let i = 0; i < 30; i += 1) {
    const x = rnd() * T;
    const y = rnd() * T;
    const r = 5 + rnd() * 12;
    const tone = 100 + rnd() * 60;
    wrapped(T, x, y, r, (px, py) => {
      const g = ctx.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, grey(tone, 0.35));
      g.addColorStop(1, grey(tone, 0));
      ctx.fillStyle = g;
      ctx.fillRect(px - r, py - r, r * 2, r * 2);
    });
  }
  const n = Math.round((T * T) / 4);
  for (let i = 0; i < n; i += 1) {
    const x = rnd() * T;
    const y = rnd() * T;
    const r = 0.3 + rnd() * 0.55;
    const dark = rnd() < 0.5;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = dark ? grey(70 + rnd() * 40, 0.7) : grey(190 + rnd() * 60, 0.7);
    ctx.fill();
  }
}

const LEVELS = [0.5, 0.71, 1, 1.41, 2, 2.83, 4];

function tileFor(kind: TextureKind, k: number): { tile: HTMLCanvasElement; q: number } {
  let q = LEVELS[LEVELS.length - 1];
  for (const l of LEVELS) {
    if (l >= k * 0.9) {
      q = l;
      break;
    }
  }
  const key = `${kind}@${q}`;
  let tile = tiles.get(key);
  if (!tile) {
    const T = TILE[kind];
    tile = document.createElement('canvas');
    tile.width = Math.max(1, Math.round(T * q));
    tile.height = tile.width;
    const ctx = tile.getContext('2d')!;
    ctx.scale(tile.width / T, tile.width / T);
    const rnd = rng(kind.length * 7919 + 17);
    if (kind === 'leaf') paintLeafTile(ctx, T, rnd);
    else if (kind === 'needle') paintNeedleTile(ctx, T, rnd);
    else if (kind === 'stone') paintStoneTile(ctx, T, rnd);
    else if (kind === 'grass') paintGrassTile(ctx, T, rnd);
    else if (kind === 'sand') paintSandTile(ctx, T, rnd);
    else paintThatchTile(ctx, T, rnd);
    tiles.set(key, tile);
  }
  return { tile, q };
}

/**
 * Lays the texture over the current path (clipped to it) with an overlay blend.
 * The path must already be set on ctx; (ox, oy) shifts the tile so neighbours don't line up.
 * With atop, only pixels that are already painted change (for a path that is wider than the art).
 */
export function textureFill(ctx: Ctx, kind: TextureKind, alpha: number, ox = 0, oy = 0, atop = false): void {
  if (alpha <= 0) return;
  const m = ctx.getTransform();
  const k = Math.hypot(m.a, m.b) || 1;
  const { tile } = tileFor(kind, k);
  const T = TILE[kind];
  const sc = T / tile.width;
  if (atop) {
    // the texture, cut to the art painted so far, then blended over it
    const src = ctx.canvas;
    const tmp = document.createElement('canvas');
    tmp.width = src.width;
    tmp.height = src.height;
    const t = tmp.getContext('2d')!;
    t.drawImage(src, 0, 0);
    t.globalCompositeOperation = 'source-in';
    t.setTransform(m);
    const pat = t.createPattern(tile, 'repeat');
    if (!pat) return;
    pat.setTransform(new DOMMatrix([sc, 0, 0, sc, ox, oy]));
    t.fillStyle = pat;
    t.fillRect(-400, -400, 800, 800);
    ctx.save();
    ctx.clip();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'overlay';
    ctx.globalAlpha = alpha;
    ctx.drawImage(tmp, 0, 0);
    ctx.restore();
    return;
  }
  const pat = ctx.createPattern(tile, 'repeat');
  if (!pat) return;
  pat.setTransform(new DOMMatrix([sc, 0, 0, sc, ox, oy]));
  ctx.save();
  ctx.clip();
  ctx.globalCompositeOperation = 'overlay';
  ctx.globalAlpha = alpha;
  ctx.fillStyle = pat;
  // fill the clip's area: a big rectangle in design px around the origin is enough for any sprite
  ctx.fillRect(-400, -400, 800, 800);
  ctx.restore();
}

/** A canvas of w x h canvas px tiled with the texture at k canvas px per design px */
export function textureCanvas(kind: TextureKind, w: number, h: number, k: number): HTMLCanvasElement {
  const { tile } = tileFor(kind, k);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  const ctx = c.getContext('2d')!;
  const ts = TILE[kind] * k;
  for (let y = 0; y < c.height; y += ts) {
    for (let x = 0; x < c.width; x += ts) ctx.drawImage(tile, x, y, ts, ts);
  }
  return c;
}
