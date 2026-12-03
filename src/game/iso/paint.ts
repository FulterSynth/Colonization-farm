/**
 * Small vector drawing kit for the Flash-style art: fills with soft inner lines, wobbly blobs, iso
 * boxes, roofs, logs and cylinders, plus the sprite baker that turns a drawing into a cached bitmap
 * lit like the pre-rendered pictures of old Flash farm games (no ink outline unless asked for).
 */
import type { RotationStep } from '../types';
import { HH, HW, INK, inkOf, isoX, isoY, shade, TAU, VH } from './iso';
import { lightArt, type LightOpts } from './lighting';

export type Ctx = CanvasRenderingContext2D;
export type Pt = [number, number];

// ---------------------------------------------------------------------------------------------
// Paths
// ---------------------------------------------------------------------------------------------

/** Closed smooth curve through the midpoints of a polygon (soft cartoon shapes) */
export function smoothClosed(ctx: Ctx, pts: Pt[]): void {
  const n = pts.length;
  if (n < 3) return;
  ctx.beginPath();
  const mx = (pts[n - 1][0] + pts[0][0]) / 2;
  const my = (pts[n - 1][1] + pts[0][1]) / 2;
  ctx.moveTo(mx, my);
  for (let i = 0; i < n; i += 1) {
    const p = pts[i];
    const q = pts[(i + 1) % n];
    ctx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
  }
  ctx.closePath();
}

/** Open smooth curve */
export function smoothOpen(ctx: Ctx, pts: Pt[], moveTo = true): void {
  const n = pts.length;
  if (n < 2) return;
  if (moveTo) ctx.moveTo(pts[0][0], pts[0][1]);
  if (n === 2) {
    ctx.lineTo(pts[1][0], pts[1][1]);
    return;
  }
  for (let i = 1; i < n - 1; i += 1) {
    const p = pts[i];
    const q = pts[i + 1];
    const ex = i === n - 2 ? q[0] : (p[0] + q[0]) / 2;
    const ey = i === n - 2 ? q[1] : (p[1] + q[1]) / 2;
    ctx.quadraticCurveTo(p[0], p[1], ex, ey);
  }
}

export function polyPath(ctx: Ctx, pts: Pt[]): void {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
}

/** Wobbly ellipse ("hand drawn" circle) */
export function blobPath(
  ctx: Ctx,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  rnd: () => number,
  n = 9,
  wob = 0.1,
  rot = 0,
): void {
  const pts: Pt[] = [];
  for (let i = 0; i < n; i += 1) {
    const a = rot + (i / n) * TAU;
    const r = 1 + (rnd() - 0.5) * 2 * wob;
    pts.push([cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r]);
  }
  smoothClosed(ctx, pts);
}

export function ellipsePath(ctx: Ctx, cx: number, cy: number, rx: number, ry: number, rot = 0): void {
  ctx.beginPath();
  ctx.ellipse(cx, cy, Math.max(0.01, rx), Math.max(0.01, ry), rot, 0, TAU);
}

/** Ground circle of radius r (world units) seen in iso: a 2:1 ellipse */
export function isoCirclePath(ctx: Ctx, cx: number, cy: number, r: number): void {
  ellipsePath(ctx, cx, cy, r * HW * Math.SQRT2, r * HH * Math.SQRT2);
}

/** Leaf / frond / petal: pointed both ends, curved */
export function leafPath(
  ctx: Ctx,
  x: number,
  y: number,
  angle: number,
  len: number,
  width: number,
  bend = 0.25,
): void {
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  const px = -sa;
  const py = ca;
  const tx = x + ca * len + px * len * bend * 0.4;
  const ty = y + sa * len + py * len * bend * 0.4;
  const m1x = x + ca * len * 0.5 + px * (width + len * bend * 0.3);
  const m1y = y + sa * len * 0.5 + py * (width + len * bend * 0.3);
  const m2x = x + ca * len * 0.5 - px * (width - len * bend * 0.3);
  const m2y = y + sa * len * 0.5 - py * (width - len * bend * 0.3);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(m1x, m1y, tx, ty);
  ctx.quadraticCurveTo(m2x, m2y, x, y);
  ctx.closePath();
}

export function starPath(ctx: Ctx, cx: number, cy: number, r1: number, r2: number, n = 5, rot = -Math.PI / 2): void {
  ctx.beginPath();
  for (let i = 0; i < n * 2; i += 1) {
    const r = i % 2 === 0 ? r1 : r2;
    const a = rot + (i / (n * 2)) * TAU;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

// ---------------------------------------------------------------------------------------------
// Fill + outline
// ---------------------------------------------------------------------------------------------

/** Inner lines are drawn this much thinner than the widths the art asks for: fine, hand-inked lines */
export const LINE_K = 0.62;

/** Fills the current path and outlines it with a darker shade of the fill (or a given colour) */
export function fillInk(
  ctx: Ctx,
  fill: string | CanvasGradient | CanvasPattern,
  stroke: string | null = null,
  lw = 1.3,
): void {
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke !== '') {
    ctx.lineWidth = lw * LINE_K;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = stroke ?? (typeof fill === 'string' ? inkOf(fill) : INK);
    ctx.stroke();
  }
}

export function strokeLine(ctx: Ctx, pts: Pt[], color: string, lw: number, smooth = false): void {
  ctx.beginPath();
  if (smooth) smoothOpen(ctx, pts);
  else {
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i][0], pts[i][1]);
  }
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  ctx.stroke();
}

/** Soft painted highlight: a warm light that fades out at its edges (no hard white gloss spot) */
export function shine(ctx: Ctx, x: number, y: number, rx: number, ry: number, alpha = 0.55, rot = -0.5): void {
  const r = Math.max(0.01, rx * 1.35);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(1, Math.max(0.05, ry / rx));
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
  g.addColorStop(0, `rgba(255,252,236,${alpha * 0.85})`);
  g.addColorStop(0.5, `rgba(255,252,236,${alpha * 0.4})`);
  g.addColorStop(1, 'rgba(255,252,236,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();
  ctx.restore();
}

export function vGrad(ctx: Ctx, y0: number, y1: number, stops: Array<[number, string]>): CanvasGradient {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  for (const [o, c] of stops) g.addColorStop(o, c);
  return g;
}

export function lGrad(
  ctx: Ctx,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  stops: Array<[number, string]>,
): CanvasGradient {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [o, c] of stops) g.addColorStop(o, c);
  return g;
}

export function rGrad(
  ctx: Ctx,
  x: number,
  y: number,
  r: number,
  stops: Array<[number, string]>,
  fx = x,
  fy = y,
): CanvasGradient {
  const g = ctx.createRadialGradient(fx, fy, 0, x, y, Math.max(0.01, r));
  for (const [o, c] of stops) g.addColorStop(o, c);
  return g;
}

// ---------------------------------------------------------------------------------------------
// Iso pen: draws boxes, roofs, logs and cylinders in local world units around a sprite anchor
// ---------------------------------------------------------------------------------------------

export interface BoxColors {
  top: string;
  left: string;
  right: string;
  line?: string;
}

export function boxColors(base: string, topLift = 0.18, rightDark = 0.22): BoxColors {
  return { top: shade(base, topLift), left: base, right: shade(base, -rightDark) };
}

function lerpPt(a: Pt, b: Pt, u: number): Pt {
  return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
}

/** Rows of staggered shingles on a roof slope given by its ridge edge r0-r1 and eave edge e0-e1 */
function shingles(ctx: Ctx, r0: Pt, r1: Pt, e0: Pt, e1: Pt, base: string, rows: number, cols: number): void {
  ctx.save();
  polyPath(ctx, [r0, r1, e1, e0]);
  ctx.clip();
  // the slope catches more light up by the ridge
  const g = ctx.createLinearGradient((r0[0] + r1[0]) / 2, (r0[1] + r1[1]) / 2, (e0[0] + e1[0]) / 2, (e0[1] + e1[1]) / 2);
  g.addColorStop(0, 'rgba(255,240,210,0.16)');
  g.addColorStop(1, 'rgba(40,16,0,0.14)');
  ctx.fillStyle = g;
  ctx.fill();
  const dark = shade(base, -0.5);
  const light = shade(base, 0.35);
  ctx.beginPath();
  for (let k = 1; k < rows; k += 1) {
    const u = k / rows;
    const a = lerpPt(r0, e0, u);
    const b = lerpPt(r1, e1, u);
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
  }
  ctx.lineWidth = 0.9;
  ctx.strokeStyle = dark;
  ctx.globalAlpha = 0.5;
  ctx.stroke();
  ctx.beginPath();
  for (let k = 0; k < rows; k += 1) {
    const u0 = k / rows;
    const u1 = (k + 1) / rows;
    for (let j = 0; j <= cols; j += 1) {
      const v = (j + (k % 2) * 0.5) / cols;
      if (v <= 0.03 || v >= 0.97) continue;
      const a = lerpPt(lerpPt(r0, r1, v), lerpPt(e0, e1, v), u0);
      const b = lerpPt(lerpPt(r0, r1, v), lerpPt(e0, e1, v), u1);
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
    }
  }
  ctx.lineWidth = 0.7;
  ctx.globalAlpha = 0.35;
  ctx.stroke();
  // sun on the lower lip of each row
  ctx.beginPath();
  for (let k = 1; k <= rows; k += 1) {
    const u = k / rows - 0.6 / rows;
    const a = lerpPt(r0, e0, u);
    const b = lerpPt(r1, e1, u);
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
  }
  ctx.lineWidth = 0.8;
  ctx.strokeStyle = light;
  ctx.globalAlpha = 0.3;
  ctx.stroke();
  ctx.restore();
}

/** Vertical boards on a gable triangle */
function gableBoards(ctx: Ctx, a: Pt, apex: Pt, b: Pt, base: string, n: number): void {
  ctx.save();
  polyPath(ctx, [a, apex, b]);
  ctx.clip();
  ctx.beginPath();
  for (let i = 1; i < n; i += 1) {
    const p = lerpPt(a, b, i / n);
    ctx.moveTo(p[0], p[1] + 2);
    ctx.lineTo(p[0], Math.min(a[1], b[1]) - 60);
  }
  ctx.lineWidth = 0.8;
  ctx.strokeStyle = shade(base, -0.4);
  ctx.globalAlpha = 0.45;
  ctx.stroke();
  // the eaves throw a little shade under the roof edge
  const g = ctx.createLinearGradient(apex[0], apex[1], apex[0], Math.max(a[1], b[1]));
  g.addColorStop(0, 'rgba(40,20,5,0.3)');
  g.addColorStop(0.5, 'rgba(40,20,5,0)');
  ctx.globalAlpha = 1;
  ctx.fillStyle = g;
  ctx.fillRect(Math.min(a[0], b[0]) - 2, apex[1] - 2, Math.abs(b[0] - a[0]) + 4, Math.max(a[1], b[1]) - apex[1] + 4);
  ctx.restore();
}

/** Ridge cap along the top of a roof */
function ridgeCap(ctx: Ctx, a: Pt, b: Pt, roof: string): void {
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.lineTo(b[0], b[1]);
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.strokeStyle = shade(roof, -0.32);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(a[0], a[1] - 0.8);
  ctx.lineTo(b[0], b[1] - 0.8);
  ctx.lineWidth = 0.9;
  ctx.strokeStyle = shade(roof, 0.3);
  ctx.stroke();
}

export class IsoPen {
  ctx: Ctx;
  rot: RotationStep;
  private cos: number;
  private sin: number;

  constructor(ctx: Ctx, rot: RotationStep = 0) {
    this.ctx = ctx;
    this.rot = rot;
    const th = (-rot * Math.PI) / 2;
    this.cos = Math.round(Math.cos(th));
    this.sin = Math.round(Math.sin(th));
  }

  /** Local (building) coordinates to world offsets, matching the old 3D group rotation */
  w(lx: number, lz: number): [number, number] {
    return [lx * this.cos + lz * this.sin, -lx * this.sin + lz * this.cos];
  }

  /** Local point to design px */
  P(lx: number, lz: number, ly = 0): Pt {
    const [x, z] = this.w(lx, lz);
    return [isoX(x, z), isoY(x, z, ly)];
  }

  /** World offset point to design px (no rotation) */
  Pw(x: number, z: number, y = 0): Pt {
    return [isoX(x, z), isoY(x, z, y)];
  }

  /** Painter's depth of a local point (bigger = nearer the viewer) */
  depth(lx: number, lz: number): number {
    const [x, z] = this.w(lx, lz);
    return x + z;
  }

  /** Axis-aligned box given in LOCAL coords; rotation keeps it axis aligned */
  box(lx0: number, lz0: number, lx1: number, lz1: number, y0: number, y1: number, c: BoxColors, lw = 1.2): void {
    const [ax, az] = this.w(lx0, lz0);
    const [bx, bz] = this.w(lx1, lz1);
    this.boxW(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz), y0, y1, c, lw);
  }

  /** Box in WORLD offsets. Tall faces get a soft vertical shade (light at the top, darker at the foot) */
  boxW(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, c: BoxColors, lw = 1.2): void {
    const ctx = this.ctx;
    const P = (x: number, z: number, y: number): Pt => [isoX(x, z), isoY(x, z, y)];
    const line = c.line;
    const tall = y1 - y0 > 0.14;
    const face = (pts: Pt[], col: string, lift: number, drop: number): string | CanvasGradient => {
      if (!tall) return col;
      let lo = Infinity;
      let hi = -Infinity;
      for (const p of pts) {
        lo = Math.min(lo, p[1]);
        hi = Math.max(hi, p[1]);
      }
      return vGrad(ctx, lo, hi, [
        [0, shade(col, lift)],
        [1, shade(col, -drop)],
      ]);
    };
    // +z face (lower left, lit)
    const zf = [P(x0, z1, y1), P(x1, z1, y1), P(x1, z1, y0), P(x0, z1, y0)];
    polyPath(ctx, zf);
    fillInk(ctx, face(zf, c.left, 0.06, 0.1), line ?? inkOf(c.left), lw);
    // +x face (lower right, shaded)
    const xf = [P(x1, z0, y1), P(x1, z1, y1), P(x1, z1, y0), P(x1, z0, y0)];
    polyPath(ctx, xf);
    fillInk(ctx, face(xf, c.right, 0.04, 0.12), line ?? inkOf(c.right), lw);
    // top
    polyPath(ctx, [P(x0, z0, y1), P(x1, z0, y1), P(x1, z1, y1), P(x0, z1, y1)]);
    fillInk(ctx, c.top, line ?? inkOf(c.top), lw);
  }

  /** Flat diamond (rectangle on the ground) in local coords */
  quad(lx0: number, lz0: number, lx1: number, lz1: number, y: number): void {
    polyPath(this.ctx, [this.P(lx0, lz0, y), this.P(lx1, lz0, y), this.P(lx1, lz1, y), this.P(lx0, lz1, y)]);
  }

  /**
   * Gable roof over a local rectangle. The ridge runs along the LOCAL x axis when alongX.
   * Faces are drawn back to front so the near slope and gable cover the far ones.
   */
  gableRoof(
    lx0: number,
    lz0: number,
    lx1: number,
    lz1: number,
    yEave: number,
    yRidge: number,
    alongX: boolean,
    roof: string,
    gable: string,
    lw = 1.3,
  ): void {
    const [ax, az] = this.w(lx0, lz0);
    const [bx, bz] = this.w(lx1, lz1);
    const x0 = Math.min(ax, bx);
    const x1 = Math.max(ax, bx);
    const z0 = Math.min(az, bz);
    const z1 = Math.max(az, bz);
    // a 90-degree turn swaps which world axis the ridge follows
    const ridgeX = (this.rot % 2 === 0) === alongX;
    const ctx = this.ctx;
    const P = (x: number, z: number, y: number): Pt => [isoX(x, z), isoY(x, z, y)];
    const roofDark = shade(roof, -0.2);
    if (ridgeX) {
      const zc = (z0 + z1) / 2;
      const rows = Math.max(3, Math.round((z1 - z0) * 2.6));
      const cols = Math.max(3, Math.round((x1 - x0) * 3.4));
      // back slope (towards -z)
      polyPath(ctx, [P(x0, zc, yRidge), P(x1, zc, yRidge), P(x1, z0, yEave), P(x0, z0, yEave)]);
      fillInk(ctx, roofDark, inkOf(roof), lw);
      // gable at +x end
      polyPath(ctx, [P(x1, z0, yEave), P(x1, zc, yRidge), P(x1, z1, yEave)]);
      fillInk(ctx, gable, inkOf(gable), lw);
      gableBoards(ctx, P(x1, z0, yEave), P(x1, zc, yRidge), P(x1, z1, yEave), gable, Math.max(3, Math.round((z1 - z0) * 4)));
      // front slope (towards +z)
      polyPath(ctx, [P(x0, zc, yRidge), P(x1, zc, yRidge), P(x1, z1, yEave), P(x0, z1, yEave)]);
      fillInk(ctx, roof, inkOf(roof), lw);
      shingles(ctx, P(x0, zc, yRidge), P(x1, zc, yRidge), P(x0, z1, yEave), P(x1, z1, yEave), roof, rows, cols);
      ridgeCap(ctx, P(x0, zc, yRidge), P(x1, zc, yRidge), roof);
    } else {
      const xc = (x0 + x1) / 2;
      const rows = Math.max(3, Math.round((x1 - x0) * 2.6));
      const cols = Math.max(3, Math.round((z1 - z0) * 3.4));
      // back slope (towards -x)
      polyPath(ctx, [P(xc, z0, yRidge), P(xc, z1, yRidge), P(x0, z1, yEave), P(x0, z0, yEave)]);
      fillInk(ctx, roofDark, inkOf(roof), lw);
      shingles(ctx, P(xc, z0, yRidge), P(xc, z1, yRidge), P(x0, z0, yEave), P(x0, z1, yEave), roofDark, rows, cols);
      // gable at +z end
      polyPath(ctx, [P(x0, z1, yEave), P(xc, z1, yRidge), P(x1, z1, yEave)]);
      fillInk(ctx, gable, inkOf(gable), lw);
      gableBoards(ctx, P(x0, z1, yEave), P(xc, z1, yRidge), P(x1, z1, yEave), gable, Math.max(3, Math.round((x1 - x0) * 4)));
      // front slope (towards +x)
      polyPath(ctx, [P(xc, z0, yRidge), P(xc, z1, yRidge), P(x1, z1, yEave), P(x1, z0, yEave)]);
      fillInk(ctx, shade(roof, -0.08), inkOf(roof), lw);
      shingles(ctx, P(xc, z0, yRidge), P(xc, z1, yRidge), P(x1, z0, yEave), P(x1, z1, yEave), shade(roof, -0.08), rows, cols);
      ridgeCap(ctx, P(xc, z0, yRidge), P(xc, z1, yRidge), roof);
    }
  }

  /** Upright cylinder at a local point */
  cylinder(lx: number, lz: number, r: number, y0: number, y1: number, side: string, top: string, lw = 1.2): void {
    const [x, z] = this.w(lx, lz);
    const cx = isoX(x, z);
    const rx = r * HW * Math.SQRT2;
    const ry = r * HH * Math.SQRT2;
    const yb = isoY(x, z, y0);
    const yt = isoY(x, z, y1);
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(cx - rx, yt);
    ctx.lineTo(cx - rx, yb);
    ctx.ellipse(cx, yb, rx, ry, 0, Math.PI, 0, true);
    ctx.lineTo(cx + rx, yt);
    ctx.closePath();
    const g = this.ctx.createLinearGradient(cx - rx, 0, cx + rx, 0);
    g.addColorStop(0, shade(side, 0.12));
    g.addColorStop(0.45, side);
    g.addColorStop(1, shade(side, -0.25));
    fillInk(ctx, g, inkOf(side), lw);
    ellipsePath(ctx, cx, yt, rx, ry);
    fillInk(ctx, top, inkOf(top), lw);
  }

  /**
   * Lying log between two local points at height y, radius r (world units).
   * The cut end nearer the viewer shows its rings.
   */
  log(ax: number, az: number, bx: number, bz: number, y: number, r: number, bark: string, cut: string, lw = 1.2): void {
    const A = this.w(ax, az);
    const B = this.w(bx, bz);
    const near = A[0] + A[1] >= B[0] + B[1] ? A : B;
    const far = near === A ? B : A;
    const ctx = this.ctx;
    const axis: Pt = [isoX(near[0] - far[0], near[1] - far[1]), isoY(near[0] - far[0], near[1] - far[1])];
    // conjugate radii of the end circle: world up, and world horizontal perpendicular to the log
    const len = Math.hypot(near[0] - far[0], near[1] - far[1]) || 1;
    const px = -(near[1] - far[1]) / len;
    const pz = (near[0] - far[0]) / len;
    const U: Pt = [0, -r * VH];
    const V: Pt = [isoX(px, pz) * r, isoY(px, pz) * r];
    const capPts = (c: [number, number]): Pt[] => {
      const cx = isoX(c[0], c[1]);
      const cy = isoY(c[0], c[1], y);
      const pts: Pt[] = [];
      for (let i = 0; i < 18; i += 1) {
        const a = (i / 18) * TAU;
        pts.push([cx + Math.cos(a) * U[0] + Math.sin(a) * V[0], cy + Math.cos(a) * U[1] + Math.sin(a) * V[1]]);
      }
      return pts;
    };
    const farPts = capPts(far);
    const nearPts = capPts(near);
    // silhouette: extreme points of both caps across the axis direction
    const al = Math.hypot(axis[0], axis[1]) || 1;
    const nx = -axis[1] / al;
    const ny = axis[0] / al;
    const ext = (pts: Pt[]) => {
      let mx = -Infinity;
      let mn = Infinity;
      let pMax = pts[0];
      let pMin = pts[0];
      for (const p of pts) {
        const d = p[0] * nx + p[1] * ny;
        if (d > mx) {
          mx = d;
          pMax = p;
        }
        if (d < mn) {
          mn = d;
          pMin = p;
        }
      }
      return [pMax, pMin] as const;
    };
    const [f1, f2] = ext(farPts);
    const [n1, n2] = ext(nearPts);
    polyPath(ctx, farPts);
    fillInk(ctx, shade(bark, -0.15), inkOf(bark), lw);
    polyPath(ctx, [f1, n1, n2, f2]);
    const g = ctx.createLinearGradient(n1[0], n1[1], n2[0], n2[1]);
    g.addColorStop(0, shade(bark, -0.2));
    g.addColorStop(0.55, bark);
    g.addColorStop(1, shade(bark, 0.15));
    ctx.fillStyle = g;
    ctx.fill();
    // outline only the two long edges
    ctx.beginPath();
    ctx.moveTo(f1[0], f1[1]);
    ctx.lineTo(n1[0], n1[1]);
    ctx.moveTo(f2[0], f2[1]);
    ctx.lineTo(n2[0], n2[1]);
    ctx.lineWidth = lw;
    ctx.strokeStyle = inkOf(bark);
    ctx.stroke();
    polyPath(ctx, nearPts);
    fillInk(ctx, cut, inkOf(cut), lw);
    // rings
    const cx = isoX(near[0], near[1]);
    const cy = isoY(near[0], near[1], y);
    ctx.beginPath();
    for (let i = 0; i < 18; i += 1) {
      const a = (i / 18) * TAU;
      const x = cx + (Math.cos(a) * U[0] + Math.sin(a) * V[0]) * 0.5;
      const yy = cy + (Math.cos(a) * U[1] + Math.sin(a) * V[1]) * 0.5;
      if (i === 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.closePath();
    ctx.lineWidth = lw * 0.7;
    ctx.strokeStyle = shade(cut, -0.3);
    ctx.stroke();
  }
}

// ---------------------------------------------------------------------------------------------
// Sprite baking
// ---------------------------------------------------------------------------------------------

export interface SpriteBounds {
  l: number;
  t: number;
  r: number;
  b: number;
}

export interface Sprite {
  canvas: HTMLCanvasElement;
  /** Anchor (ground centre of the object) inside the canvas, in canvas px */
  ax: number;
  ay: number;
  /** canvas px per design px */
  k: number;
  /** 1 byte per canvas px: solid enough to click */
  mask: Uint8Array | null;
}

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
}

/**
 * Draws `draw` (design px around the anchor) at scale k, lights it like a pre-rendered bitmap
 * (see lighting.ts), optionally adds a thin outer outline in a dark shade of the colours at the
 * picture's edge, crops to the visible pixels and keeps a click mask.
 */
export function bakeSprite(
  draw: (ctx: Ctx) => void,
  bounds: SpriteBounds,
  k: number,
  opts: {
    outline?: number;
    after?: (ctx: Ctx) => void;
    keepMask?: boolean;
    /** colour the outline leans towards, and how far (0..1) */
    ink?: string;
    inkMix?: number;
    /** painted light, shade and grain over the art; false keeps the flat vector look */
    light?: LightOpts | false;
  } = {},
): Sprite {
  const outline = opts.outline ?? 0;
  const ow = outline > 0 ? Math.max(0.9, outline * k) : 0;
  const pad = Math.ceil(ow + 3);
  const W = Math.ceil((bounds.r - bounds.l) * k) + pad * 2;
  const H = Math.ceil((bounds.b - bounds.t) * k) + pad * 2;
  const art = makeCanvas(W, H);
  const actx = art.getContext('2d')!;
  const ox = pad - bounds.l * k;
  const oy = pad - bounds.t * k;
  actx.setTransform(k, 0, 0, k, ox, oy);
  actx.lineJoin = 'round';
  actx.lineCap = 'round';
  draw(actx);
  if (opts.light !== false) {
    actx.setTransform(1, 0, 0, 1, 0, 0);
    lightArt(art, k, ox, oy, opts.light ?? {});
  }

  const out = makeCanvas(W, H);
  const octx = out.getContext('2d', { willReadFrequently: true })!;
  if (ow > 0) {
    const sil = makeCanvas(W, H);
    const sctx = sil.getContext('2d')!;
    sctx.drawImage(art, 0, 0);
    sctx.globalCompositeOperation = 'source-atop';
    sctx.globalAlpha = opts.inkMix ?? 0.74;
    sctx.fillStyle = opts.ink ?? INK;
    sctx.fillRect(0, 0, W, H);
    const steps = 12;
    for (let i = 0; i < steps; i += 1) {
      const a = (i / steps) * TAU;
      octx.drawImage(sil, Math.cos(a) * ow, Math.sin(a) * ow);
    }
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * TAU + 0.3;
      octx.drawImage(sil, Math.cos(a) * ow * 0.5, Math.sin(a) * ow * 0.5);
    }
  }
  octx.drawImage(art, 0, 0);
  if (opts.after) {
    octx.save();
    octx.setTransform(k, 0, 0, k, ox, oy);
    opts.after(octx);
    octx.restore();
  }

  // crop to what was drawn
  const data = octx.getImageData(0, 0, W, H).data;
  let minX = W;
  let minY = H;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < H; y += 1) {
    const row = y * W * 4;
    for (let x = 0; x < W; x += 1) {
      if (data[row + x * 4 + 3] > 6) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) {
    return { canvas: makeCanvas(1, 1), ax: 0, ay: 0, k, mask: null };
  }
  const cw = maxX - minX + 1;
  const ch = maxY - minY + 1;
  const crop = makeCanvas(cw, ch);
  crop.getContext('2d')!.drawImage(out, minX, minY, cw, ch, 0, 0, cw, ch);
  let mask: Uint8Array | null = null;
  if (opts.keepMask !== false) {
    mask = new Uint8Array(cw * ch);
    for (let y = 0; y < ch; y += 1) {
      const row = (y + minY) * W * 4;
      for (let x = 0; x < cw; x += 1) {
        mask[y * cw + x] = data[row + (x + minX) * 4 + 3] > 60 ? 1 : 0;
      }
    }
  }
  return { canvas: crop, ax: ox - minX, ay: oy - minY, k, mask };
}

/** A copy of the sprite washed with a colour (build ghosts: green = fits, red = blocked) */
export function tintSprite(s: Sprite, color: string, amount: number): Sprite {
  const c = makeCanvas(s.canvas.width, s.canvas.height);
  const ctx = c.getContext('2d')!;
  ctx.drawImage(s.canvas, 0, 0);
  ctx.globalCompositeOperation = 'source-atop';
  ctx.globalAlpha = amount;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, c.width, c.height);
  return { canvas: c, ax: s.ax, ay: s.ay, k: s.k, mask: s.mask };
}
