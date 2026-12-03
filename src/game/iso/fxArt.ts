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
    { outline: 1.1, ink: '#7ea4c6', inkMix: 0.85, keepMask: false, light: false },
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

// ---------------------------------------------------------------------------------------------
// Plates over trees and rocks (drawn in device pixels, `u` = pixels per CSS px)
// ---------------------------------------------------------------------------------------------

export interface ResourcePlate {
  kind: 'tree' | 'rock';
  name: string;
  hp: number;
  maxHp: number;
  pending: number;
  progress: number;
  order: number | null;
  role: 'lumberjack' | 'miner' | null;
  auto: boolean;
  blocked: boolean;
  hovered: boolean;
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(r, h / 2, w / 2));
}

function toolIcon(ctx: Ctx, x: number, y: number, u: number, kind: 'tree' | 'rock', color: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(u, u);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // handle
  ctx.beginPath();
  ctx.moveTo(-4.5, 5.5);
  ctx.lineTo(3.5, -3.5);
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.beginPath();
  if (kind === 'tree') {
    // axe head
    ctx.moveTo(0.6, -6.2);
    ctx.quadraticCurveTo(5.8, -6.8, 6.6, -1.4);
    ctx.lineTo(3.6, -0.8);
    ctx.lineTo(1.4, -3.4);
    ctx.closePath();
  } else {
    // pick head
    ctx.moveTo(-1.8, -5.6);
    ctx.quadraticCurveTo(3.4, -7.4, 7.2, -2.2);
    ctx.quadraticCurveTo(3.6, -4.6, 0.2, -3.6);
    ctx.closePath();
  }
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

export function drawResourcePlate(ctx: Ctx, x: number, y: number, u: number, p: ResourcePlate): void {
  const segW = (p.maxHp <= 2 ? 20 : p.maxHp <= 3 ? 15 : 11) * u;
  const barH = 11 * u;
  const R = 10.5 * u;
  const barW = p.maxHp * segW + 4 * u;
  const total = R * 2 + barW - 5 * u;
  const x0 = Math.round(x - total / 2);
  const cy = Math.round(y - R - 2 * u);
  const bx = x0 + R * 2 - 6 * u;
  const by = cy - barH / 2;

  ctx.save();
  // soft shadow on the world below
  ctx.fillStyle = 'rgba(20,12,4,0.28)';
  roundRect(ctx, bx + 1.5 * u, by + 2.5 * u, barW, barH, barH / 2);
  ctx.fill();

  // bar frame and track
  roundRect(ctx, bx, by, barW, barH, barH / 2);
  ctx.fillStyle = '#3b210b';
  ctx.fill();
  roundRect(ctx, bx + 2 * u, by + 2 * u, barW - 4 * u, barH - 4 * u, (barH - 4 * u) / 2);
  ctx.fillStyle = '#1f1208';
  ctx.fill();

  // one segment per item still to gather; queued ones in amber, the one being worked on drains
  const firstQueued = Math.max(0, p.hp - p.pending);
  const sx0 = bx + 2 * u;
  const sh = barH - 4 * u;
  ctx.save();
  roundRect(ctx, sx0, by + 2 * u, barW - 4 * u, sh, sh / 2);
  ctx.clip();
  for (let i = 0; i < p.maxHp; i += 1) {
    if (i >= p.hp) continue;
    const queued = i >= firstQueued;
    const active = queued && i === p.hp - 1 && p.progress > 0;
    const fill = active ? Math.max(0, 1 - p.progress) : 1;
    const gx = sx0 + i * segW;
    const g = ctx.createLinearGradient(0, by + 2 * u, 0, by + 2 * u + sh);
    if (queued) {
      g.addColorStop(0, '#ffe58a');
      g.addColorStop(1, '#e98612');
    } else {
      g.addColorStop(0, '#b9f06c');
      g.addColorStop(1, '#3f9a1c');
    }
    ctx.fillStyle = g;
    ctx.fillRect(gx, by + 2 * u, segW * fill, sh);
  }
  // gloss and separators
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.fillRect(sx0, by + 2.5 * u, barW - 4 * u, sh * 0.34);
  ctx.fillStyle = '#1f1208';
  for (let i = 1; i < p.maxHp; i += 1) ctx.fillRect(Math.round(sx0 + i * segW - 0.75 * u), by + 2 * u, 1.5 * u, sh);
  ctx.restore();

  // medallion: tool, or the order number
  const mx = x0 + R;
  ctx.beginPath();
  ctx.arc(mx + 1.2 * u, cy + 2 * u, R, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(20,12,4,0.28)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(mx, cy, R, 0, Math.PI * 2);
  let top = '#fff7dc';
  let bottom = '#e3b468';
  let ink = '#4a2508';
  if (p.blocked) {
    top = '#ecebe7';
    bottom = '#a19a90';
    ink = '#5a1a10';
  } else if (p.order !== null && p.role === 'miner') {
    top = '#d6f6ff';
    bottom = '#4fb3dd';
    ink = '#0b3550';
  } else if (p.order !== null) {
    top = '#fff1a6';
    bottom = '#f0a321';
    ink = '#4a2105';
  }
  const mg = ctx.createLinearGradient(0, cy - R, 0, cy + R);
  mg.addColorStop(0, top);
  mg.addColorStop(1, bottom);
  ctx.fillStyle = mg;
  ctx.fill();
  ctx.lineWidth = 2 * u;
  ctx.strokeStyle = '#3b210b';
  ctx.stroke();
  if (p.order !== null) {
    ctx.font = `800 ${Math.round((p.order > 9 ? 10 : 12) * u)}px Rubik, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = ink;
    ctx.fillText(String(p.order), mx, cy + 0.8 * u);
  } else {
    toolIcon(ctx, mx, cy, u * 1.05, p.kind, ink);
  }
  if (p.blocked) {
    ctx.beginPath();
    ctx.moveTo(mx - R * 0.55, cy - R * 0.55);
    ctx.lineTo(mx + R * 0.55, cy + R * 0.55);
    ctx.lineWidth = 2.4 * u;
    ctx.strokeStyle = '#d0281a';
    ctx.stroke();
  }

  // name and what a click does, while hovered
  if (p.hovered && p.name) {
    const hint =
      p.order !== null
        ? `#${p.order} у черзі · клік: скасувати`
        : p.auto
          ? `${p.kind === 'tree' ? 'Рубає лісоруб' : "Б'є каменяр"} · клік: зробити першим`
          : p.kind === 'tree'
            ? 'Доручити лісорубу'
            : 'Доручити каменяру';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';
    const tx = x0 + total / 2;
    ctx.font = `800 ${Math.round(13 * u)}px Rubik, system-ui, sans-serif`;
    ctx.lineWidth = 3.4 * u;
    ctx.strokeStyle = 'rgba(40,20,4,0.95)';
    ctx.strokeText(p.name, tx, by - 17 * u);
    ctx.fillStyle = '#fffdf3';
    ctx.fillText(p.name, tx, by - 17 * u);
    ctx.font = `700 ${Math.round(10.5 * u)}px Rubik, system-ui, sans-serif`;
    ctx.lineWidth = 3 * u;
    ctx.strokeText(hint, tx, by - 4.5 * u);
    ctx.fillStyle = '#ffe9b0';
    ctx.fillText(hint, tx, by - 4.5 * u);
  }
  ctx.restore();
}
