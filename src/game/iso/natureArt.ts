/**
 * Flash-style trees and rocks: bold ink outlines, flat colour with a lit side, glossy highlights.
 * Every drawing is centred on the ground point under the object (0, 0) in design px.
 */
import type { EntityKind, ResourceSize } from '../types';
import { mixHex, mulberry32, shade, TAU, VH } from './iso';
import {
  blobPath,
  ellipsePath,
  fillInk,
  leafPath,
  rGrad,
  shine,
  smoothClosed,
  starPath,
  type Ctx,
  type Pt,
  type SpriteBounds,
} from './paint';

export const NATURE_VARIANTS = 4;

export function treeScale(size: ResourceSize): number {
  return size === 'small' ? 0.6 : size === 'large' ? 1.28 : 1;
}

export function rockScale(size: ResourceSize): number {
  return size === 'small' ? 0.52 : size === 'large' ? 1.22 : 0.9;
}

/** Height (world units) of the top of a tree / rock picture, for hp bars and badges */
export function natureTopLift(kind: EntityKind, size: ResourceSize): number {
  if (kind.startsWith('rock_')) {
    const s = rockScale(size);
    return (52 * s) / VH + 0.25;
  }
  const s = treeScale(size);
  const top = kind === 'tree_palm' ? 158 : kind === 'tree_pine' ? 150 : 136;
  return (top * s) / VH + 0.2;
}

export function natureBounds(kind: EntityKind, size: ResourceSize): SpriteBounds {
  if (kind.startsWith('rock_')) {
    const s = rockScale(size);
    return { l: -60 * s, t: -80 * s, r: 60 * s, b: 26 * s };
  }
  const s = treeScale(size);
  return { l: -95 * s, t: -190 * s, r: 95 * s, b: 24 * s };
}

// ---------------------------------------------------------------------------------------------
// Trees
// ---------------------------------------------------------------------------------------------

function drawTrunk(ctx: Ctx, s: number, h: number, lean: number, bark: string): void {
  const bw = 9 * s;
  const tw = 5.5 * s;
  const pts: Pt[] = [
    [-bw - 4 * s, 2 * s],
    [-bw, -4 * s],
    [-tw + lean, -h],
    [tw + lean, -h],
    [bw, -4 * s],
    [bw + 5 * s, 2 * s],
    [0, 4 * s],
  ];
  smoothClosed(ctx, pts);
  const g = ctx.createLinearGradient(-bw, 0, bw, 0);
  g.addColorStop(0, shade(bark, 0.2));
  g.addColorStop(0.5, bark);
  g.addColorStop(1, shade(bark, -0.3));
  fillInk(ctx, g, shade(bark, -0.6), 1.3);
  // bark lines
  ctx.beginPath();
  ctx.moveTo(-2 * s + lean * 0.3, -h * 0.25);
  ctx.quadraticCurveTo(-3 * s + lean * 0.5, -h * 0.5, -1.5 * s + lean * 0.8, -h * 0.8);
  ctx.moveTo(3 * s + lean * 0.2, -h * 0.15);
  ctx.lineTo(3.5 * s + lean * 0.4, -h * 0.4);
  ctx.lineWidth = 1;
  ctx.strokeStyle = shade(bark, -0.45);
  ctx.stroke();
}

/** Broadleaf colonial oak: a bumpy cloud crown on a stout trunk */
export function drawOak(ctx: Ctx, seed: number, size: ResourceSize): void {
  const rnd = mulberry32(seed * 7919 + 13);
  const s = treeScale(size);
  const lean = (rnd() - 0.5) * 8 * s;
  const trunkH = 52 * s;
  drawTrunk(ctx, s, trunkH, lean, '#8a5a2c');
  const cx = lean;
  const cy = -92 * s;
  const rx = 46 * s;
  const ry = 40 * s;
  const hue = rnd();
  const dark = mixHex('#2f7a24', '#3d7f1c', hue);
  const mid = mixHex('#4fae2f', '#63b52c', hue);
  const light = mixHex('#83d24a', '#9bd84a', hue);
  const lineCol = '#1d4510';

  // shadowed under-mass
  blobPath(ctx, cx + 2 * s, cy + ry * 0.42, rx * 0.9, ry * 0.55, rnd, 9, 0.1);
  fillInk(ctx, dark, lineCol, 1.2);
  // bumps around the rim, back ones first
  const bumps: Array<{ x: number; y: number; r: number; a: number }> = [];
  const n = 7 + Math.floor(rnd() * 3);
  for (let i = 0; i < n; i += 1) {
    const a = (i / n) * TAU + rnd() * 0.4;
    bumps.push({
      x: cx + Math.cos(a) * rx * 0.62,
      y: cy + Math.sin(a) * ry * 0.55,
      r: (0.42 + rnd() * 0.16) * rx,
      a,
    });
  }
  bumps.sort((p, q) => p.y - q.y);
  for (const b of bumps) {
    const lit = Math.cos(b.a + 2.3) * 0.5 + 0.5; // upper-left bumps catch the sun
    ellipsePath(ctx, b.x, b.y, b.r, b.r * 0.88);
    const col = mixHex(dark, mid, 0.35 + lit * 0.65);
    fillInk(ctx, col, lineCol, 1.2);
  }
  // central mass
  blobPath(ctx, cx - 3 * s, cy - 2 * s, rx * 0.72, ry * 0.7, rnd, 8, 0.08);
  ctx.fillStyle = rGrad(ctx, cx - rx * 0.3, cy - ry * 0.4, rx * 1.1, [
    [0, light],
    [0.55, mid],
    [1, mixHex(mid, dark, 0.5)],
  ]);
  ctx.fill();
  // little leaf clusters on top
  for (let i = 0; i < 4; i += 1) {
    const a = -2.6 + i * 0.55 + rnd() * 0.2;
    const bx = cx + Math.cos(a) * rx * 0.45;
    const by = cy + Math.sin(a) * ry * 0.5;
    ellipsePath(ctx, bx, by, rx * 0.28, ry * 0.24);
    fillInk(ctx, mixHex(mid, light, 0.6), lineCol, 1.1);
  }
  shine(ctx, cx - rx * 0.38, cy - ry * 0.48, rx * 0.2, ry * 0.11, 0.55, -0.45);
  shine(ctx, cx - rx * 0.12, cy - ry * 0.7, rx * 0.08, ry * 0.05, 0.5, -0.45);
  // fruit on some trees
  if (rnd() < 0.4) {
    const fruit = rnd() < 0.5 ? '#e8402c' : '#ffb52e';
    for (let i = 0; i < 5; i += 1) {
      const fx = cx + (rnd() - 0.5) * rx * 1.4;
      const fy = cy + (rnd() - 0.2) * ry * 0.9;
      ellipsePath(ctx, fx, fy, 4 * s, 4 * s);
      fillInk(ctx, fruit, '#5a1408', 1);
      shine(ctx, fx - 1.3 * s, fy - 1.4 * s, 1.4 * s, 0.9 * s, 0.8, 0);
    }
  }
}

/** Tropical palm: ringed bending trunk, a burst of fronds and coconuts */
export function drawPalm(ctx: Ctx, seed: number, size: ResourceSize): void {
  const rnd = mulberry32(seed * 6151 + 7);
  const s = treeScale(size);
  const h = 118 * s;
  const bend = (rnd() < 0.5 ? -1 : 1) * (14 + rnd() * 14) * s;
  // trunk as stacked rings along a curve
  const seg = 9;
  const at = (u: number): Pt => [bend * u * u, -h * u];
  for (let i = seg - 1; i >= 0; i -= 1) {
    const u0 = i / seg;
    const u1 = (i + 1) / seg;
    const [x0, y0] = at(u0);
    const [x1, y1] = at(u1);
    const w0 = (10 - u0 * 4.5) * s;
    const w1 = (10 - u1 * 4.5) * s;
    ctx.beginPath();
    ctx.moveTo(x0 - w0, y0 + 2 * s);
    ctx.lineTo(x1 - w1 * 1.08, y1 + 1.5 * s);
    ctx.quadraticCurveTo(x1, y1 - 2.5 * s, x1 + w1 * 1.08, y1 + 1.5 * s);
    ctx.lineTo(x0 + w0, y0 + 2 * s);
    ctx.quadraticCurveTo(x0, y0 + 5 * s, x0 - w0, y0 + 2 * s);
    ctx.closePath();
    const g = ctx.createLinearGradient(x0 - w0, 0, x0 + w0, 0);
    g.addColorStop(0, '#d9a868');
    g.addColorStop(0.5, '#b88447');
    g.addColorStop(1, '#7d5228');
    fillInk(ctx, g, '#4a2c10', 1.2);
  }
  const [tx, ty] = at(1);
  // fronds: back ones dark, front ones bright
  const fronds: Array<{ a: number; len: number; back: boolean }> = [];
  const n = size === 'small' ? 6 : size === 'large' ? 9 : 8;
  for (let i = 0; i < n; i += 1) {
    const a = Math.PI + (i / (n - 1)) * Math.PI + (rnd() - 0.5) * 0.25;
    fronds.push({ a, len: (52 + rnd() * 14) * s, back: true });
  }
  for (let i = 0; i < 4; i += 1) {
    const a = (i < 2 ? 0.15 + i * 0.5 : Math.PI - 0.15 - (i - 2) * 0.5) + (rnd() - 0.5) * 0.2;
    fronds.push({ a, len: (46 + rnd() * 12) * s, back: false });
  }
  const drawFrond = (f: { a: number; len: number; back: boolean }) => {
    // fronds droop: the further sideways, the more they bend down
    const droop = Math.abs(Math.cos(f.a)) * 0.55 + 0.15;
    const ang = f.a + (Math.cos(f.a) > 0 ? droop : -droop) * 0.6;
    leafPath(ctx, tx, ty, ang, f.len, 9.5 * s, Math.cos(f.a) > 0 ? 0.45 : -0.45);
    const base = f.back ? '#3f9a2e' : '#5cc23a';
    const tip = f.back ? '#2f7a24' : '#8fdc4f';
    const g = ctx.createLinearGradient(tx, ty, tx + Math.cos(ang) * f.len, ty + Math.sin(ang) * f.len);
    g.addColorStop(0, shade(base, -0.1));
    g.addColorStop(1, tip);
    fillInk(ctx, g, '#173f0c', 1.2);
    // midrib + leaflet notches
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    const ex = tx + Math.cos(ang) * f.len * 0.92;
    const ey = ty + Math.sin(ang) * f.len * 0.92;
    const mx = tx + Math.cos(ang) * f.len * 0.5 - Math.sin(ang) * f.len * (Math.cos(f.a) > 0 ? 0.08 : -0.08);
    const my = ty + Math.sin(ang) * f.len * 0.5 + Math.cos(ang) * f.len * (Math.cos(f.a) > 0 ? 0.08 : -0.08);
    ctx.quadraticCurveTo(mx, my, ex, ey);
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = f.back ? '#25601a' : '#3e8f28';
    ctx.stroke();
    ctx.beginPath();
    for (let k = 1; k < 6; k += 1) {
      const u = k / 6;
      const px = tx + Math.cos(ang) * f.len * u;
      const py = ty + Math.sin(ang) * f.len * u;
      ctx.moveTo(px, py);
      ctx.lineTo(px - Math.sin(ang) * 6 * s, py + Math.cos(ang) * 6 * s);
    }
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = 'rgba(20,60,10,0.6)';
    ctx.stroke();
  };
  for (const f of fronds.filter((q) => q.back)) drawFrond(f);
  // coconuts
  for (let i = 0; i < 3; i += 1) {
    const cxn = tx + (i - 1) * 6 * s;
    const cyn = ty + 6 * s + (i === 1 ? 3 * s : 0);
    ellipsePath(ctx, cxn, cyn, 5.5 * s, 5.5 * s);
    fillInk(ctx, '#7a4a22', '#2c1606', 1.1);
    shine(ctx, cxn - 1.6 * s, cyn - 1.8 * s, 1.8 * s, 1.1 * s, 0.6, 0);
  }
  for (const f of fronds.filter((q) => !q.back)) drawFrond(f);
}

/** Island pine: stacked jagged tiers */
export function drawPine(ctx: Ctx, seed: number, size: ResourceSize): void {
  const rnd = mulberry32(seed * 4091 + 3);
  const s = treeScale(size);
  const lean = (rnd() - 0.5) * 5 * s;
  drawTrunk(ctx, s * 0.75, 30 * s, lean * 0.4, '#7a4a24');
  const tiers = size === 'small' ? 3 : 4;
  const dark = mixHex('#1f6a3c', '#2a7040', rnd());
  const mid = mixHex('#2f8a4a', '#3a9a4c', rnd());
  const light = '#6cc46a';
  let base = -24 * s;
  for (let i = 0; i < tiers; i += 1) {
    const u = i / tiers;
    const w = (54 - u * 34) * s;
    const th = (46 - u * 8) * s;
    const top = base - th;
    const cx = lean * (1 - u);
    // jagged skirt
    const pts: Pt[] = [[cx, top]];
    const teeth = 5;
    for (let k = 0; k <= teeth; k += 1) {
      const fx = cx + w - (k / teeth) * w * 2;
      const fy = base + (k % 2 === 0 ? 4 * s : -2 * s) + Math.sin(k * 1.3 + i) * 1.5 * s;
      pts.push([fx, fy]);
    }
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    ctx.quadraticCurveTo(cx + w * 0.45, top + th * 0.45, pts[1][0], pts[1][1]);
    for (let k = 2; k < pts.length; k += 1) {
      const p = pts[k - 1];
      const q = pts[k];
      ctx.quadraticCurveTo((p[0] + q[0]) / 2, Math.max(p[1], q[1]) + 3 * s, q[0], q[1]);
    }
    ctx.quadraticCurveTo(cx - w * 0.45, top + th * 0.45, pts[0][0], pts[0][1]);
    ctx.closePath();
    const g = ctx.createLinearGradient(cx - w, 0, cx + w, 0);
    g.addColorStop(0, mixHex(mid, light, 0.35));
    g.addColorStop(0.45, mid);
    g.addColorStop(1, dark);
    fillInk(ctx, g, '#0f3418', 1.2);
    // needle strokes
    ctx.beginPath();
    for (let k = 0; k < 4; k += 1) {
      const nx = cx - w * 0.5 + k * w * 0.28;
      ctx.moveTo(nx, base - th * 0.15);
      ctx.lineTo(nx + 2 * s, base - th * 0.45);
    }
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(15,52,24,0.55)';
    ctx.stroke();
    shine(ctx, cx - w * 0.3, top + th * 0.45, w * 0.12, th * 0.08, 0.35, -0.9);
    base = top + th * 0.42;
  }
}

// ---------------------------------------------------------------------------------------------
// Rocks
// ---------------------------------------------------------------------------------------------

function stone(ctx: Ctx, cx: number, cy: number, rx: number, ry: number, rnd: () => number, base: string): void {
  const n = 8;
  const pts: Pt[] = [];
  for (let i = 0; i < n; i += 1) {
    const a = (i / n) * TAU + rnd() * 0.3;
    const r = 0.85 + rnd() * 0.25;
    // flatter bottom
    const yy = Math.sin(a) > 0 ? Math.sin(a) * 0.75 : Math.sin(a);
    pts.push([cx + Math.cos(a) * rx * r, cy + yy * ry * r]);
  }
  smoothClosed(ctx, pts);
  const g = ctx.createLinearGradient(cx - rx, cy - ry, cx + rx * 0.7, cy + ry);
  g.addColorStop(0, shade(base, 0.32));
  g.addColorStop(0.45, base);
  g.addColorStop(1, shade(base, -0.32));
  fillInk(ctx, g, shade(base, -0.65), 1.3);
  // lit top facet
  ctx.beginPath();
  ctx.moveTo(cx - rx * 0.62, cy - ry * 0.1);
  ctx.quadraticCurveTo(cx - rx * 0.45, cy - ry * 0.78, cx + rx * 0.1, cy - ry * 0.8);
  ctx.quadraticCurveTo(cx + rx * 0.45, cy - ry * 0.7, cx + rx * 0.5, cy - ry * 0.35);
  ctx.quadraticCurveTo(cx, cy - ry * 0.45, cx - rx * 0.62, cy - ry * 0.1);
  ctx.closePath();
  ctx.fillStyle = shade(base, 0.38);
  ctx.globalAlpha = 0.75;
  ctx.fill();
  ctx.globalAlpha = 1;
  // crack
  ctx.beginPath();
  ctx.moveTo(cx + rx * (0.05 + rnd() * 0.2), cy - ry * 0.55);
  ctx.lineTo(cx + rx * (0.15 + rnd() * 0.15), cy - ry * 0.1);
  ctx.lineTo(cx + rx * (0.05 + rnd() * 0.15), cy + ry * 0.3);
  ctx.lineWidth = 1.1;
  ctx.strokeStyle = shade(base, -0.55);
  ctx.stroke();
  shine(ctx, cx - rx * 0.35, cy - ry * 0.55, rx * 0.18, ry * 0.1, 0.6, -0.35);
}

export function drawRock(ctx: Ctx, seed: number, size: ResourceSize, gold: boolean): void {
  const rnd = mulberry32(seed * 3307 + (gold ? 99 : 1));
  const s = rockScale(size);
  const base = gold ? '#9c9286' : mixHex('#99a2a8', '#a39c90', rnd());
  // back stone
  if (size !== 'small') stone(ctx, 18 * s, -22 * s, 22 * s, 18 * s, rnd, shade(base, -0.06));
  // main stone
  stone(ctx, -4 * s, -24 * s, 36 * s, 27 * s, rnd, base);
  // front pebble stones
  stone(ctx, 22 * s, -6 * s, 14 * s, 10 * s, rnd, shade(base, 0.04));
  if (size !== 'small') stone(ctx, -30 * s, -4 * s, 11 * s, 8 * s, rnd, shade(base, -0.04));
  // moss cap on some
  if (!gold && rnd() < 0.5) {
    blobPath(ctx, -10 * s, -46 * s, 15 * s, 6 * s, rnd, 8, 0.2);
    fillInk(ctx, '#6db33a', '#24501a', 1.1);
    ctx.beginPath();
    for (let i = 0; i < 3; i += 1) {
      const mx = -18 * s + i * 8 * s;
      ctx.moveTo(mx, -42 * s);
      ctx.quadraticCurveTo(mx + 1 * s, -38 * s, mx - 0.5 * s, -35 * s);
    }
    ctx.lineWidth = 2 * s;
    ctx.strokeStyle = '#5aa032';
    ctx.stroke();
  }
  if (gold) {
    for (let i = 0; i < 6; i += 1) {
      const gx = -24 * s + rnd() * 44 * s;
      const gy = -40 * s + rnd() * 30 * s;
      const r = (4 + rnd() * 4) * s;
      blobPath(ctx, gx, gy, r, r * 0.8, rnd, 6, 0.22);
      fillInk(ctx, '#ffcf2e', '#7a4c00', 1.1);
      shine(ctx, gx - r * 0.3, gy - r * 0.3, r * 0.4, r * 0.25, 0.85, -0.4);
    }
  }
}

/** Sparkles drawn after the outline so they glint above it (gold ore) */
export function drawGoldGlints(ctx: Ctx, seed: number, size: ResourceSize): void {
  const rnd = mulberry32(seed * 17 + 5);
  const s = rockScale(size);
  for (let i = 0; i < 3; i += 1) {
    const gx = -26 * s + rnd() * 48 * s;
    const gy = -50 * s + rnd() * 34 * s;
    starPath(ctx, gx, gy, 5 * s, 1.4 * s, 4, 0);
    ctx.fillStyle = '#fffbe0';
    ctx.fill();
  }
}

export function drawNature(ctx: Ctx, kind: EntityKind, size: ResourceSize, variant: number): void {
  switch (kind) {
    case 'tree_palm':
      drawPalm(ctx, variant + 1, size);
      break;
    case 'tree_pine':
      drawPine(ctx, variant + 1, size);
      break;
    case 'tree_oak':
      drawOak(ctx, variant + 1, size);
      break;
    case 'rock_gold':
      drawRock(ctx, variant + 1, size, true);
      break;
    default:
      drawRock(ctx, variant + 1, size, false);
      break;
  }
}

