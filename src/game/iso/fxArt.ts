/**
 * Live effects in the Flash style: puffy clouds, flapping gulls, flying chips and stars,
 * spinning gold badges, sparkles, selection rings and chimney smoke.
 */
import { HH, HW, INK, mulberry32, shade } from './iso';
import { bakeSprite, blobPath, ellipsePath, fillInk, starPath, type Ctx, type Sprite } from './paint';

export function bakeCloud(seed: number, k: number): Sprite {
  const rnd = mulberry32(seed * 911 + 1);
  return bakeSprite(
    (ctx) => {
      const puffs: Array<[number, number, number]> = [];
      const n = 5 + Math.floor(rnd() * 3);
      for (let i = 0; i < n; i += 1) {
        const u = i / (n - 1) - 0.5;
        puffs.push([u * 150 + (rnd() - 0.5) * 20, -Math.cos(u * Math.PI) * 26 + (rnd() - 0.5) * 10, 34 + rnd() * 22 - Math.abs(u) * 26]);
      }
      // flat bottom shadow layer
      for (const [x, y, r] of puffs) {
        ellipsePath(ctx, x + 4, y + 8, r, r * 0.8);
        ctx.fillStyle = '#c4dcf0';
        ctx.fill();
      }
      for (const [x, y, r] of puffs) {
        ellipsePath(ctx, x, y, r, r * 0.8);
        const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.4, r * 0.1, x, y, r);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.7, '#f4f9ff');
        g.addColorStop(1, '#dbe9f6');
        ctx.fillStyle = g;
        ctx.fill();
      }
    },
    { l: -150, t: -100, r: 150, b: 60 },
    k,
    { outline: 1.6, keepMask: false },
  );
}

export function drawGull(ctx: Ctx, x: number, y: number, flap: number, s: number, flip: boolean): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(flip ? -s : s, s);
  const w = Math.sin(flap) * 7;
  ctx.beginPath();
  ctx.moveTo(-16, -w);
  ctx.quadraticCurveTo(-8, -6 - w * 0.4, 0, 0);
  ctx.quadraticCurveTo(8, -6 - w * 0.4, 16, -w);
  ctx.quadraticCurveTo(8, -2 - w * 0.2, 0, 3);
  ctx.quadraticCurveTo(-8, -2 - w * 0.2, -16, -w);
  ctx.closePath();
  fillInk(ctx, '#ffffff', INK, 1.4);
  // dark wing tips
  ctx.beginPath();
  ctx.moveTo(-16, -w);
  ctx.lineTo(-12, -2 - w * 0.75);
  ctx.moveTo(16, -w);
  ctx.lineTo(12, -2 - w * 0.75);
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = '#3a4650';
  ctx.stroke();
  ellipsePath(ctx, 2, 1, 4, 2.5);
  fillInk(ctx, '#ffffff', INK, 1.1);
  ctx.beginPath();
  ctx.moveTo(5.5, 0.5);
  ctx.lineTo(8.5, 1.5);
  ctx.lineTo(5.5, 2.3);
  ctx.closePath();
  ctx.fillStyle = '#ffb02e';
  ctx.fill();
  ctx.restore();
}

export type ChipKind = 'chip' | 'star' | 'leaf';

export function drawChip(ctx: Ctx, x: number, y: number, size: number, color: string, spin: number, kind: ChipKind): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(spin);
  if (kind === 'star') {
    starPath(ctx, 0, 0, size * 1.3, size * 0.55, 5, 0);
    fillInk(ctx, color, shade(color, -0.6), 1);
  } else if (kind === 'leaf') {
    ctx.beginPath();
    ctx.moveTo(-size, 0);
    ctx.quadraticCurveTo(0, -size * 0.9, size, 0);
    ctx.quadraticCurveTo(0, size * 0.9, -size, 0);
    fillInk(ctx, color, shade(color, -0.6), 0.9);
  } else {
    ctx.beginPath();
    ctx.rect(-size, -size * 0.7, size * 2, size * 1.4);
    fillInk(ctx, color, shade(color, -0.6), 1);
  }
  ctx.restore();
}

/** Spinning gold diamond over a building that needs the player (construction, dish ready) */
export function drawBadge(ctx: Ctx, x: number, y: number, t: number, color = '#ffd23a', scale = 1): void {
  const spin = Math.cos(t * 2.4);
  const w = 9 * Math.max(0.18, Math.abs(spin));
  const bob = Math.sin(t * 4.2) * 3;
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.moveTo(0, -13);
  ctx.lineTo(w, 0);
  ctx.lineTo(0, 13);
  ctx.lineTo(-w, 0);
  ctx.closePath();
  const g = ctx.createLinearGradient(-w, -13, w, 13);
  g.addColorStop(0, '#fff6b8');
  g.addColorStop(0.5, color);
  g.addColorStop(1, shade(color, -0.35));
  fillInk(ctx, g, INK, 2.2);
  ctx.beginPath();
  ctx.moveTo(0, -13);
  ctx.lineTo(0, 13);
  ctx.moveTo(-w, 0);
  ctx.lineTo(w, 0);
  ctx.lineWidth = 0.9;
  ctx.strokeStyle = 'rgba(120,70,0,0.5)';
  ctx.stroke();
  ctx.restore();
}

export function drawSparkle(ctx: Ctx, x: number, y: number, s: number, t: number): void {
  const a = 0.5 + 0.5 * Math.sin(t);
  if (a < 0.05) return;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.translate(x, y);
  ctx.rotate(t * 0.3);
  starPath(ctx, 0, 0, s * (0.7 + a * 0.5), s * 0.22, 4, 0);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(255,200,60,0.9)';
  ctx.stroke();
  ctx.restore();
}

/** Ground ring (radius in world units) centred on design px (cx, cy) */
export function drawRing(
  ctx: Ctx,
  cx: number,
  cy: number,
  r: number,
  color: string,
  opts: { width?: number; dash?: number; t?: number; alpha?: number; fill?: string } = {},
): void {
  const rx = r * HW * Math.SQRT2;
  const ry = r * HH * Math.SQRT2;
  ctx.save();
  ctx.globalAlpha = opts.alpha ?? 1;
  ellipsePath(ctx, cx, cy, rx, ry);
  if (opts.fill) {
    ctx.fillStyle = opts.fill;
    ctx.fill();
  }
  if (opts.dash) {
    ctx.setLineDash([opts.dash, opts.dash * 0.7]);
    ctx.lineDashOffset = -(opts.t ?? 0) * 18;
  }
  ctx.lineWidth = (opts.width ?? 3) + 2.4;
  ctx.strokeStyle = 'rgba(42,23,8,0.75)';
  ctx.stroke();
  ctx.lineWidth = opts.width ?? 3;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.restore();
}

export function drawSmokePuff(ctx: Ctx, x: number, y: number, r: number, alpha: number, seed: number): void {
  const rnd = mulberry32(seed);
  ctx.save();
  ctx.globalAlpha = alpha;
  blobPath(ctx, x, y, r, r * 0.85, rnd, 7, 0.12);
  fillInk(ctx, '#f6f3ec', 'rgba(90,80,70,0.8)', 1.3);
  ellipsePath(ctx, x - r * 0.3, y - r * 0.3, r * 0.35, r * 0.22, -0.4);
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.fill();
  ctx.restore();
}

/** Diamond outline of one grid cell (hover) */
export function cellDiamond(ctx: Ctx, cx: number, cy: number, w = 1, d = 1): void {
  // corners of a w x d rectangle centred at (cx, cy)
  const hx = w / 2;
  const hz = d / 2;
  const P = (x: number, z: number): [number, number] => [cx + (x - z) * HW, cy + (x + z) * HH];
  const a = P(-hx, -hz);
  const b = P(hx, -hz);
  const c = P(hx, hz);
  const e = P(-hx, hz);
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.lineTo(b[0], b[1]);
  ctx.lineTo(c[0], c[1]);
  ctx.lineTo(e[0], e[1]);
  ctx.closePath();
}
