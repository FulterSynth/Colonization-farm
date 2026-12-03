/**
 * The island ground, painted once per island into a big bitmap (like a Flash background):
 * - a soft painted base computed per pixel from the same terrain maths the game uses
 *   (meadow grass, sandy beach, wet sand, shallow water, the rocky cliff wall and the grassy plateau)
 * - ink lines where the plateau meets the wall and the wall meets the meadow
 * - hand-drawn details on top: grass tufts, flowers, pebbles, shells, cracks, boulders, a grassy lip
 * The ocean, waves and lapping foam are drawn live every frame by drawWater / drawFoam.
 */
import {
  CLIFF_PLATEAU_HEIGHT,
  CLIFF_PLATEAU_START,
  CLIFF_WALL_START,
  getIslandSquircleMetric,
  getTerrainHeight,
  ISLAND_HALF_SPAN,
} from '../terrain';
import type { IslandDef } from '../types';
import { HH, HW, hexToRgb, isoX, isoY, mixHex, mulberry32, noise2, shade, TAU, VH } from './iso';
import { blobPath, ellipsePath, fillInk, leafPath, makeCanvas, smoothClosed, starPath, type Ctx, type Pt } from './paint';

/** Height of the sea surface (the old 3D ocean sat here too) */
export const SEA_LEVEL = -0.6;

/** Design-px rectangle the terrain bitmap covers */
export const TERRAIN_BOUNDS = { l: -1280, t: -760, r: 1280, b: 700 };

export interface TerrainLayer {
  canvas: HTMLCanvasElement;
  /** canvas px per design px */
  k: number;
  /** World points along the waterline (for the live foam) */
  waterline: Array<[number, number]>;
  /** Per waterline point: false where the plateau hides the shore behind it */
  foamVisible: boolean[];
}

const RAY_T = VH / HH;
// Local copies keep the per-pixel loop free of module look-ups
const WALL = CLIFF_WALL_START;
const PLATEAU = CLIFF_PLATEAU_START;
const PLATEAU_H = CLIFF_PLATEAU_HEIGHT;
const HALF_SPAN = ISLAND_HALF_SPAN;
const HWL = HW;
const HHL = HH;
function sstep(e0: number, e1: number, x: number): number {
  const t = x <= e0 ? 0 : x >= e1 ? 1 : (x - e0) / (e1 - e0);
  return t * t * (3 - 2 * t);
}

// Materials of the base pass
const M_NONE = 0;
const M_GRASS = 1;
const M_SAND = 2;
const M_ROCK = 3;
const M_PLATEAU = 4;
const M_WATER = 5;

type RGB = [number, number, number];

function lerp3(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

interface Palette {
  grassDark: RGB;
  grassMid: RGB;
  grassLight: RGB;
  grassSun: RGB;
  plateauDark: RGB;
  plateauLight: RGB;
  sand: RGB;
  sandDark: RGB;
  sandLight: RGB;
  wetSand: RGB;
  rockDark: RGB;
  rockMid: RGB;
  rockLight: RGB;
  shallow: RGB;
}

function makePalette(def: IslandDef): Palette {
  // Flash games used clean, bright, slightly yellow greens: push the island colours that way
  const grass = mixHex(def.grassHex, '#86cf3a', 0.35);
  const sand = mixHex(def.sandHex, '#f2d98c', 0.3);
  return {
    grassDark: hexToRgb(shade(mixHex(grass, '#2f7d2a', 0.25), -0.12)),
    grassMid: hexToRgb(grass),
    grassLight: hexToRgb(shade(mixHex(grass, '#b8e04a', 0.35), 0.06)),
    grassSun: hexToRgb(mixHex(grass, '#d8e870', 0.45)),
    plateauDark: hexToRgb(shade(mixHex(grass, '#3c8a2c', 0.4), -0.1)),
    plateauLight: hexToRgb(mixHex(grass, '#a6d84a', 0.4)),
    sand: hexToRgb(sand),
    sandDark: hexToRgb(shade(mixHex(sand, '#c9a45a', 0.5), -0.04)),
    sandLight: hexToRgb(shade(sand, 0.22)),
    wetSand: hexToRgb(mixHex(sand, '#a27f45', 0.62)),
    rockDark: hexToRgb('#5c5048'),
    rockMid: hexToRgb('#968876'),
    rockLight: hexToRgb('#d2c4aa'),
    shallow: hexToRgb(mixHex(def.waterHex, '#7ff0ee', 0.62)),
  };
}

// Fast copies of the terrain.ts formulas for the per-pixel painter. Along one screen column the
// diagonal coordinate d = x - z is fixed, so its trig terms are computed once per column.
// They must stay in step with src/game/terrain.ts.
function cragsOf(d: number): number {
  return Math.sin(d * 0.34 + 0.5) * 0.68 + Math.cos(d * 0.7 - 0.3) * 0.26;
}

// Table sine: the painter calls the coast formula millions of times
const SIN_N = 4096;
const SIN_TAB = (() => {
  const t = new Float32Array(SIN_N + 1);
  for (let i = 0; i <= SIN_N; i += 1) t[i] = Math.sin((i / SIN_N) * Math.PI * 2);
  return t;
})();
const SIN_K = SIN_N / (Math.PI * 2);
function fsin(a: number): number {
  let f = a * SIN_K;
  f -= Math.floor(f / SIN_N) * SIN_N;
  const i = f | 0;
  const r = f - i;
  return SIN_TAB[i] + (SIN_TAB[i + 1] - SIN_TAB[i]) * r;
}

function metricOf(x: number, z: number, colWave: number): number {
  const nx = x / HALF_SPAN;
  const nz = z / HALF_SPAN;
  const a = nx * nx;
  const b = nz * nz;
  return a * a + b * b - (fsin(x * 0.25 + 0.6) * 0.032 + fsin(z * 0.28 - 0.4 + Math.PI / 2) * 0.032 + colWave);
}

function heightOf(m: number, c: number): number {
  const land = sstep(WALL, PLATEAU, c) * PLATEAU_H;
  if (m <= 0.86) return Math.max(0, land);
  const drop = sstep(0.86, 1.24, m);
  return land * (1 - drop) - drop * 1.15;
}

interface Hit {
  x: number;
  z: number;
  y: number;
  m: number;
  c: number;
}

/** Where the view ray through design px (sx, sy) meets the ground; null = open sea */
function rayHit(sx: number, sy: number, crags: number, colWave: number): Hit | null {
  const d = sx / HWL;
  const t0 = sy / HHL;
  const x0 = (t0 + d) / 2;
  const z0 = (t0 - d) / 2;
  const c0 = -t0 + crags;
  const m0 = metricOf(x0, z0, colWave);
  if (c0 < WALL - 0.6) {
    // In front of the cliff the land is flat (or the beach slopes into the sea): no parallax worth tracing
    if (m0 > 1.3) return null;
    return { x: x0, z: z0, y: heightOf(m0, c0), m: m0, c: c0 };
  }
  // Behind the cliff line: the plateau top, the wall, or the plateau's sea cliffs
  const tTop = t0 + PLATEAU_H * RAY_T;
  const xT = (tTop + d) / 2;
  const zT = (tTop - d) / 2;
  const cT = -tTop + crags;
  const mT = metricOf(xT, zT, colWave);
  if (heightOf(mT, cT) >= PLATEAU_H - 0.06) {
    return { x: xT, z: zT, y: PLATEAU_H, m: mT, c: cT };
  }
  if (mT > 1.35 && m0 > 1.35) return null;
  const f = (y: number) => {
    const tt = t0 + y * RAY_T;
    return heightOf(metricOf((tt + d) / 2, (tt - d) / 2, colWave), -tt + crags) - y;
  };
  let hi = PLATEAU_H;
  let lo = -1.3;
  let found = false;
  for (let y = PLATEAU_H - 0.4; y >= -1.3; y -= 0.4) {
    if (f(y) >= 0) {
      lo = y;
      hi = y + 0.4;
      found = true;
      break;
    }
  }
  if (!found) return null;
  for (let i = 0; i < 6; i += 1) {
    const mid = (lo + hi) / 2;
    if (f(mid) >= 0) lo = mid;
    else hi = mid;
  }
  const y = (lo + hi) / 2;
  const tt = t0 + y * RAY_T;
  const x = (tt + d) / 2;
  const z = (tt - d) / 2;
  return { x, z, y, m: metricOf(x, z, colWave), c: -tt + crags };
}

/** How much the cliff wall turns to the light at column d (-1..1) */
function wallFacing(d: number): number {
  const dc = 0.34 * 0.68 * Math.cos(d * 0.34 + 0.5) - 0.7 * 0.26 * Math.sin(d * 0.7 - 0.3);
  // wall normal ~ (1 - dc, 1 + dc); light comes from the screen's upper left (+z side)
  const nx = 1 - dc;
  const nz = 1 + dc;
  const len = Math.hypot(nx, nz) || 1;
  return (nz - nx) / len;
}

/**
 * Per-pixel base colours and materials at resolution `kq` (canvas px per design px).
 * Pure maths (no DOM) so it can be timed and tested on its own.
 */
export function paintTerrainBase(
  def: IslandDef,
  W: number,
  H: number,
  kq: number,
): { rgba: Uint8ClampedArray; mat: Uint8Array; hitY: Float32Array } {
  const pal = makePalette(def);
  const rgba = new Uint8ClampedArray(W * H * 4);
  const mat = new Uint8Array(W * H);
  const hitY = new Float32Array(W * H);
  const { l, t } = TERRAIN_BOUNDS;
  const cragsCol = new Float32Array(W);
  const waveCol = new Float32Array(W);
  const facingCol = new Float32Array(W);
  for (let i = 0; i < W; i += 1) {
    const d = (l + (i + 0.5) / kq) / HWL;
    cragsCol[i] = cragsOf(d);
    waveCol[i] = Math.sin(d * 0.16) * 0.02;
    facingCol[i] = wallFacing(d);
  }
  for (let j = 0; j < H; j += 1) {
    const sy = t + (j + 0.5) / kq;
    for (let i = 0; i < W; i += 1) {
      const sx = l + (i + 0.5) / kq;
      const idx = j * W + i;
      const hit = rayHit(sx, sy, cragsCol[i], waveCol[i]);
      if (!hit) continue;
      const { x, z, y, m, c } = hit;
      hitY[idx] = y;
      let col: RGB;
      let a = 1;
      let material = M_GRASS;

      if (y < SEA_LEVEL - 0.01) {
        // Under the sea: sand seen through clear shallow water, fading into the deep ocean
        const depth = SEA_LEVEL - y;
        a = (1 - sstep(0.02, 0.5, depth)) * (1 - sstep(1.12, 1.4, m)) * 0.9;
        if (a <= 0.01) continue;
        material = M_WATER;
        const n = noise2(x * 1.3 + 7, z * 1.3 - 3);
        col = lerp3(lerp3(pal.wetSand, pal.shallow, 0.5 + depth * 0.8), pal.shallow, n * 0.25);
      } else {
        const lowMask = 1 - sstep(WALL - 0.8, WALL + 0.4, c);
        const inFrontWall =
          sstep(WALL - 0.35, WALL + 0.35, c) *
          (1 - sstep(PLATEAU - 0.15, PLATEAU + 0.45, c));
        const inBackCliff = sstep(WALL, PLATEAU, c) * sstep(0.76, 0.96, m);
        const rockF = Math.min(1, Math.max(inFrontWall, inBackCliff));
        const onWall = rockF > 0.45 || (y > 0.08 && y < PLATEAU_H - 0.12);
        if (onWall) {
          material = M_ROCK;
          const d = x - z;
          const streak = noise2(d * 1.25 + 3.1, y * 0.42);
          const strata = noise2(d * 0.35 - 2, y * 2.6) * 0.6 + noise2(d * 3.2, y * 5) * 0.4;
          let v = 0.16 + streak * 0.26 + strata * 0.18 + (y / PLATEAU_H) * 0.14 + facingCol[i] * 0.1;
          // darker at the foot of the wall, as if in its own shade
          v -= (1 - sstep(0.0, 0.9, y)) * 0.22;
          v = Math.max(0, Math.min(1, v));
          col = v < 0.5 ? lerp3(pal.rockDark, pal.rockMid, v * 2) : lerp3(pal.rockMid, pal.rockLight, (v - 0.5) * 2);
          // moss on the upper wall
          const moss = sstep(0.62, 0.78, noise2(d * 0.9 + 11, y * 1.4 + 4)) * sstep(1.6, 2.7, y);
          col = lerp3(col, pal.plateauDark, moss * 0.55);
        } else if (y >= PLATEAU_H - 0.12) {
          material = M_PLATEAU;
          const n1 = noise2(x * 0.24 + 40, z * 0.24 + 7);
          const n2 = noise2(x * 0.95 - 9, z * 0.95 + 21);
          const n3 = noise2(x * 3.3 + 2, z * 3.3 - 5);
          const v = Math.max(0, Math.min(1, 0.5 + (n1 - 0.5) * 0.9 + (n2 - 0.5) * 0.5 + (n3 - 0.5) * 0.28));
          col = lerp3(pal.plateauDark, pal.plateauLight, v);
          // sunny rim along the front lip
          col = lerp3(col, pal.grassSun, (1 - sstep(PLATEAU, PLATEAU + 1.1, c)) * 0.35);
        } else {
          const s = Math.max(sstep(0.74, 1.02, m), sstep(13.5, 23.5, x + z) * 0.85) * lowMask;
          const n1 = noise2(x * 0.22, z * 0.22);
          const n2 = noise2(x * 0.9 + 31, z * 0.9 + 17);
          const n3 = noise2(x * 3.1 + 5, z * 3.1 + 9);
          const v = Math.max(0, Math.min(1, 0.52 + (n1 - 0.5) * 0.95 + (n2 - 0.5) * 0.5 + (n3 - 0.5) * 0.25));
          let grass = v < 0.5 ? lerp3(pal.grassDark, pal.grassMid, v * 2) : lerp3(pal.grassMid, pal.grassLight, (v - 0.5) * 2);
          const sun = sstep(0.62, 0.8, noise2(x * 0.13 + 50, z * 0.13 - 20));
          grass = lerp3(grass, pal.grassSun, sun * 0.3);
          // shade of the cliff at its foot
          grass = lerp3(grass, pal.grassDark, sstep(WALL - 2.2, WALL - 0.2, c) * 0.55);
          let sand = pal.sand;
          if (s > 0.4) {
            const sn = noise2(x * 2.4 + 70, z * 2.4 + 3);
            sand = lerp3(pal.sand, pal.sandLight, sstep(0.55, 0.95, sn) * 0.5);
            sand = lerp3(sand, pal.sandDark, sstep(0.62, 0.9, noise2(x * 5.5, z * 5.5)) * 0.35);
          }
          // wet band down to the waterline
          const wet = sstep(0.94, 1.06, m);
          sand = lerp3(sand, pal.wetSand, wet);
          // cartoon edge between meadow and beach
          const edge = sstep(0.47, 0.53, s);
          if (edge > 0.5) {
            material = M_SAND;
            // grass throws a little shadow on the sand just past its edge
            sand = lerp3(sand, pal.sandDark, (1 - sstep(0.53, 0.62, s)) * 0.5);
          } else {
            grass = lerp3(grass, pal.grassDark, sstep(0.36, 0.47, s) * 0.55);
          }
          col = lerp3(grass, sand, edge);
          if (wet > 0.5) material = M_SAND;
        }
      }
      mat[idx] = material;
      const o = idx * 4;
      rgba[o] = col[0];
      rgba[o + 1] = col[1];
      rgba[o + 2] = col[2];
      rgba[o + 3] = a * 255;
    }
  }

  // Ink where the plateau meets the wall and where the wall meets the ground,
  // plus a darker fringe where the meadow ends at the sand
  const ink: RGB = [44, 30, 18];
  const out = new Uint8ClampedArray(rgba);
  for (let j = 1; j < H - 1; j += 1) {
    for (let i = 1; i < W - 1; i += 1) {
      const idx = j * W + i;
      const me = mat[idx];
      if (me === M_NONE) continue;
      const up = mat[idx - W];
      const down = mat[idx + W];
      const left = mat[idx - 1];
      const right = mat[idx + 1];
      let k = 0;
      // plateau lip (grass above, rock below) and plateau sides
      if (me === M_ROCK && (up === M_PLATEAU || left === M_PLATEAU || right === M_PLATEAU)) k = 0.92;
      else if (me === M_PLATEAU && (down === M_ROCK || left === M_ROCK || right === M_ROCK)) k = 0.6;
      // foot of the wall
      else if ((me === M_GRASS || me === M_SAND) && up === M_ROCK) k = 0.85;
      else if (me === M_ROCK && (down === M_GRASS || down === M_SAND)) k = 0.45;
      else if (me === M_GRASS && (down === M_SAND || up === M_SAND || left === M_SAND || right === M_SAND)) k = 0.28;
      if (k > 0) {
        const o = idx * 4;
        out[o] = out[o] + (ink[0] - out[o]) * k;
        out[o + 1] = out[o + 1] + (ink[1] - out[o + 1]) * k;
        out[o + 2] = out[o + 2] + (ink[2] - out[o + 2]) * k;
      }
    }
  }
  return { rgba: out, mat, hitY };
}

/**
 * Whether the camera can see a shore point: march from it toward the viewer (+x+z, rising)
 * and see if the ground gets in the way, as the plateau does for the island's back shore.
 */
export function waterlineVisibility(pts: Array<[number, number]>): boolean[] {
  const rise = (2 * HH) / VH;
  return pts.map(([x, z]) => {
    for (let t = 0.15; t < 4.4; t += 0.15) {
      if (getTerrainHeight(x + t, z + t) > SEA_LEVEL + t * rise + 0.05) return false;
    }
    return true;
  });
}

/** World points along the waterline, one per angle step around the island */
export function computeWaterline(steps = 220): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  for (let s = 0; s < steps; s += 1) {
    const a = (s / steps) * TAU;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    let lo = 8;
    let hi = 34;
    // find the last place where the ground is still above the sea
    let prevAbove = true;
    for (let r = 8; r <= 34; r += 0.25) {
      const above = getTerrainHeight(r * ca, r * sa) > SEA_LEVEL;
      if (prevAbove && !above) {
        lo = r - 0.25;
        hi = r;
      }
      prevAbove = above;
    }
    for (let i = 0; i < 14; i += 1) {
      const mid = (lo + hi) / 2;
      if (getTerrainHeight(mid * ca, mid * sa) > SEA_LEVEL) lo = mid;
      else hi = mid;
    }
    const r = (lo + hi) / 2;
    pts.push([r * ca, r * sa]);
  }
  return pts;
}

// ---------------------------------------------------------------------------------------------
// Hand-drawn details
// ---------------------------------------------------------------------------------------------

function drawTuft(ctx: Ctx, x: number, y: number, s: number, dark: string, light: string, rnd: () => number): void {
  const blades = 3 + Math.floor(rnd() * 3);
  ctx.beginPath();
  for (let b = 0; b < blades; b += 1) {
    const spread = (b / (blades - 1) - 0.5) * 1.5 + (rnd() - 0.5) * 0.3;
    const h = s * (0.75 + rnd() * 0.5) * (1 - Math.abs(spread) * 0.35);
    const bx = x + spread * s * 0.55;
    const tipX = x + spread * s * 1.25;
    const tipY = y - h;
    ctx.moveTo(bx - s * 0.16, y);
    ctx.quadraticCurveTo(bx - s * 0.05 + spread * s * 0.2, y - h * 0.55, tipX, tipY);
    ctx.quadraticCurveTo(bx + s * 0.08 + spread * s * 0.25, y - h * 0.5, bx + s * 0.16, y);
  }
  ctx.closePath();
  ctx.fillStyle = dark;
  ctx.fill();
  ctx.lineWidth = 0.8;
  ctx.strokeStyle = mixHex(dark, '#16300a', 0.6);
  ctx.stroke();
  // light inner blade
  ctx.beginPath();
  ctx.moveTo(x - s * 0.06, y - 0.5);
  ctx.quadraticCurveTo(x + s * 0.05, y - s * 0.4, x + s * 0.18, y - s * 0.75);
  ctx.lineWidth = 1.1;
  ctx.strokeStyle = light;
  ctx.stroke();
}

function drawFlower(ctx: Ctx, x: number, y: number, s: number, petal: string, rnd: () => number): void {
  // stem
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x + s * 0.3, y - s * 0.8, x, y - s * 1.5);
  ctx.lineWidth = 1.1;
  ctx.strokeStyle = '#2f6b1c';
  ctx.stroke();
  const cy = y - s * 1.6;
  const n = 5;
  const rot = rnd() * TAU;
  for (let i = 0; i < n; i += 1) {
    const a = rot + (i / n) * TAU;
    ellipsePath(ctx, x + Math.cos(a) * s * 0.55, cy + Math.sin(a) * s * 0.4, s * 0.5, s * 0.36, a);
    fillInk(ctx, petal, mixHex(petal, '#3a1c0c', 0.65), 0.8);
  }
  ellipsePath(ctx, x, cy, s * 0.34, s * 0.28);
  fillInk(ctx, '#ffd23a', '#8a5a0a', 0.7);
}

function drawPebble(ctx: Ctx, x: number, y: number, s: number, base: string, rnd: () => number): void {
  blobPath(ctx, x, y, s, s * 0.62, rnd, 7, 0.16);
  fillInk(ctx, base, mixHex(base, '#2a1708', 0.65), 0.9);
  ellipsePath(ctx, x - s * 0.3, y - s * 0.22, s * 0.32, s * 0.16, -0.3);
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fill();
}

function drawShell(ctx: Ctx, x: number, y: number, s: number, rnd: () => number): void {
  const rot = (rnd() - 0.5) * 0.8;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  ctx.moveTo(0, s * 0.35);
  ctx.quadraticCurveTo(-s * 1.1, -s * 0.2, -s * 0.2, -s * 0.75);
  ctx.quadraticCurveTo(0, -s * 0.85, s * 0.2, -s * 0.75);
  ctx.quadraticCurveTo(s * 1.1, -s * 0.2, 0, s * 0.35);
  ctx.closePath();
  fillInk(ctx, '#fbe3cf', '#7a4b2c', 0.9);
  ctx.beginPath();
  for (let i = -2; i <= 2; i += 1) {
    ctx.moveTo(0, s * 0.3);
    ctx.lineTo(i * s * 0.28, -s * 0.62);
  }
  ctx.lineWidth = 0.6;
  ctx.strokeStyle = '#d29a7a';
  ctx.stroke();
  ctx.restore();
}

function drawStarfish(ctx: Ctx, x: number, y: number, s: number, rnd: () => number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, 0.6);
  starPath(ctx, 0, 0, s, s * 0.45, 5, rnd() * TAU);
  fillInk(ctx, '#ff8a3d', '#7a2e0c', 1.1);
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.18, 0, TAU);
  ctx.fillStyle = '#ffd08a';
  ctx.fill();
  ctx.restore();
}

function drawBoulder(ctx: Ctx, x: number, y: number, s: number, rnd: () => number): void {
  blobPath(ctx, x, y - s * 0.45, s, s * 0.72, rnd, 8, 0.14);
  const g = ctx.createLinearGradient(x - s, y - s, x + s * 0.6, y + s * 0.3);
  g.addColorStop(0, '#c9bea9');
  g.addColorStop(0.5, '#998d7c');
  g.addColorStop(1, '#6a6056');
  fillInk(ctx, g, '#2c2016', 1.3);
  ellipsePath(ctx, x - s * 0.35, y - s * 0.8, s * 0.35, s * 0.16, -0.35);
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.fill();
}

/** Height on the front wall -> screen point, for wall column d (= x - z) */
function wallPoint(d: number, y: number): Pt {
  const s = Math.max(0, Math.min(1, y / PLATEAU_H));
  // inverse of smoothstep
  const t = 0.5 - Math.sin(Math.asin(1 - 2 * s) / 3);
  const c = WALL + t * (PLATEAU - WALL);
  const xz = cragsOf(d) - c;
  return [d * HWL, xz * HHL - y * VH];
}

function drawWallSlabs(ctx: Ctx, matAt: (sx: number, sy: number) => number, pal: Palette, rnd: () => number): void {
  const rows = [0.04, 0.78, 1.52, 2.28, PLATEAU_H - 0.06];
  const wave = (k: number, d: number) =>
    k === 0 || k === rows.length - 1
      ? rows[k]
      : rows[k] + Math.sin(d * 0.47 + k * 2.1) * 0.2 + Math.sin(d * 1.3 + k) * 0.08;
  const ink = '#3b2a1c';
  const toHex = (c: RGB) => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
  for (let k = 0; k < rows.length - 1; k += 1) {
    let d = -30 + rnd() * 1.4;
    let jPrevTop = 0;
    let jPrevBot = 0;
    while (d < 30) {
      const w = 1.3 + rnd() * 1.9;
      const jTop = (rnd() - 0.5) * 0.5;
      const jBot = (rnd() - 0.5) * 0.5;
      // a little crevice between slabs, wider here and there
      const gapX = 0.05 + rnd() * 0.07;
      const gapTop = 0.04 + rnd() * 0.08;
      const gapBot = 0.03 + rnd() * 0.05;
      const bulge = (rnd() - 0.3) * 0.12;
      const aTop = d + jPrevTop + gapX;
      const aBot = d + jPrevBot + gapX;
      const bTop = d + w + jTop - gapX;
      const bBot = d + w + jBot - gapX;
      const pts: Pt[] = [];
      for (let i = 0; i <= 4; i += 1) {
        const dd = aTop + ((bTop - aTop) * i) / 4;
        const lift = Math.sin((i / 4) * Math.PI) * bulge;
        pts.push(wallPoint(dd, wave(k + 1, dd) - gapTop + lift));
      }
      for (let i = 0; i <= 4; i += 1) {
        const dd = bBot + ((aBot - bBot) * i) / 4;
        pts.push(wallPoint(dd, wave(k, dd) + gapBot));
      }
      const mid = wallPoint(d + w / 2, (wave(k, d + w / 2) + wave(k + 1, d + w / 2)) / 2);
      const inside =
        matAt(mid[0], mid[1]) === M_ROCK &&
        [pts[0], pts[4], pts[5], pts[9]].every(([px, py]) => matAt(px, py) === M_ROCK || matAt(px, py + 2) === M_ROCK);
      if (inside) {
        const tone = rnd();
        const facing = wallFacing(d + w / 2);
        const lift = 0.25 + tone * 0.35 + facing * 0.12 + (k / rows.length) * 0.15;
        const top = lerp3(pal.rockMid, pal.rockLight, Math.min(1, lift + 0.25));
        const bot = lerp3(pal.rockDark, pal.rockMid, Math.min(1, lift + 0.2));
        const topY = Math.min(pts[0][1], pts[4][1]);
        const botY = Math.max(pts[5][1], pts[9][1]);
        ctx.beginPath();
        smoothClosed(ctx, pts);
        const g = ctx.createLinearGradient(0, topY, 0, botY);
        g.addColorStop(0, toHex(top));
        g.addColorStop(0.55, toHex(lerp3(top, bot, 0.45)));
        g.addColorStop(1, toHex(bot));
        fillInk(ctx, g, ink, 1.6);
        // sunlit upper rim of the slab
        ctx.beginPath();
        ctx.moveTo(pts[0][0] + 3, pts[0][1] + 2.5);
        for (let i = 1; i <= 4; i += 1) ctx.lineTo(pts[i][0] - (i === 4 ? 3 : 0), pts[i][1] + 2.5);
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = 'rgba(255,248,230,0.45)';
        ctx.stroke();
        // moss on the top layer
        if (k === rows.length - 2 && rnd() < 0.55) {
          const mx = pts[2][0] + (rnd() - 0.5) * 10;
          const my = pts[2][1] + 3;
          ctx.beginPath();
          ctx.moveTo(mx - 9, my - 1);
          ctx.quadraticCurveTo(mx - 6, my + 7, mx, my + 6);
          ctx.quadraticCurveTo(mx + 6, my + 8, mx + 10, my - 1);
          ctx.closePath();
          fillInk(ctx, toHex(lerp3(pal.plateauDark, [40, 90, 30], 0.3)), '', 0);
        }
      }
      jPrevTop = jTop;
      jPrevBot = jBot;
      d += w;
    }
  }
}

function drawCrack(ctx: Ctx, x: number, y: number, s: number, rnd: () => number): void {
  ctx.beginPath();
  ctx.moveTo(x, y);
  let cx = x;
  let cy = y;
  const n = 3 + Math.floor(rnd() * 3);
  for (let i = 0; i < n; i += 1) {
    cx += (rnd() - 0.5) * s * 0.7;
    cy += s * (0.35 + rnd() * 0.35);
    ctx.lineTo(cx, cy);
  }
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = 'rgba(44,30,18,0.75)';
  ctx.stroke();
}

/** Paints the whole island bitmap for one island */
export function buildTerrainLayer(def: IslandDef, k = 1, baseQuality = 0.5): TerrainLayer {
  const { l, t, r, b } = TERRAIN_BOUNDS;
  const W = Math.ceil((r - l) * k);
  const H = Math.ceil((b - t) * k);
  const kq = k * baseQuality;
  const W2 = Math.ceil((r - l) * kq);
  const H2 = Math.ceil((b - t) * kq);
  const base = paintTerrainBase(def, W2, H2, kq);

  const small = makeCanvas(W2, H2);
  const sctx = small.getContext('2d')!;
  const img = sctx.createImageData(W2, H2);
  img.data.set(base.rgba);
  sctx.putImageData(img, 0, 0);

  const canvas = makeCanvas(W, H);
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(small, 0, 0, W, H);
  ctx.setTransform(k, 0, 0, k, -l * k, -t * k);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const matAt = (sx: number, sy: number): number => {
    const i = Math.floor((sx - l) * kq);
    const j = Math.floor((sy - t) * kq);
    if (i < 0 || j < 0 || i >= W2 || j >= H2) return M_NONE;
    return base.mat[j * W2 + i];
  };

  const rnd = mulberry32(1337 + def.id.length * 101);
  type Deco = { y: number; draw: () => void };
  const decos: Deco[] = [];
  const pal = makePalette(def);
  const toHex = (c: RGB) => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
  const tuftDark = toHex(lerp3(pal.grassDark, [30, 80, 20], 0.35));
  const tuftLight = toHex(pal.grassLight);
  const plateauTuft = toHex(lerp3(pal.plateauDark, [20, 60, 18], 0.3));
  const flowerColors = ['#ffffff', '#fff27a', '#ff9ec4', '#c9a6ff', '#ffffff', '#ff7a5c'];

  // Meadow and plateau details on a jittered grid
  for (let gx = -22; gx <= 22; gx += 0.62) {
    for (let gz = -22; gz <= 22; gz += 0.62) {
      const x = gx + (rnd() - 0.5) * 0.6;
      const z = gz + (rnd() - 0.5) * 0.6;
      const m = getIslandSquircleMetric(x, z);
      if (m > 1.1) continue;
      const h = getTerrainHeight(x, z);
      const sx = isoX(x, z);
      const sy = isoY(x, z, h);
      const mt = matAt(sx, sy);
      const roll = rnd();
      const sz = rnd();
      if (mt === M_GRASS || mt === M_PLATEAU) {
        const dark = mt === M_GRASS ? tuftDark : plateauTuft;
        if (roll < 0.36) {
          const rr = mulberry32((rnd() * 1e9) | 0);
          decos.push({ y: sy, draw: () => drawTuft(ctx, sx, sy, 5 + sz * 5, dark, tuftLight, rr) });
        } else if (roll < 0.395) {
          const petal = flowerColors[Math.floor(rnd() * flowerColors.length)];
          const rr = mulberry32((rnd() * 1e9) | 0);
          const count = 1 + Math.floor(rnd() * 3);
          for (let f = 0; f < count; f += 1) {
            const fx = sx + (rnd() - 0.5) * 16;
            const fy = sy + (rnd() - 0.5) * 7;
            decos.push({ y: fy, draw: () => drawFlower(ctx, fx, fy, 2.6 + sz * 1.4, petal, rr) });
          }
        } else if (roll < 0.405 && mt === M_GRASS) {
          const rr = mulberry32((rnd() * 1e9) | 0);
          decos.push({ y: sy, draw: () => drawPebble(ctx, sx, sy, 2.5 + sz * 2.5, '#b3aa98', rr) });
        }
      } else if (mt === M_SAND && m < 1.0) {
        if (roll < 0.05) {
          const rr = mulberry32((rnd() * 1e9) | 0);
          decos.push({ y: sy, draw: () => drawPebble(ctx, sx, sy, 2 + sz * 2.6, sz > 0.5 ? '#d8c9a8' : '#a89f8e', rr) });
        } else if (roll < 0.068) {
          const rr = mulberry32((rnd() * 1e9) | 0);
          decos.push({ y: sy, draw: () => drawShell(ctx, sx, sy, 3.6 + sz * 2, rr) });
        } else if (roll < 0.073) {
          const rr = mulberry32((rnd() * 1e9) | 0);
          decos.push({ y: sy, draw: () => drawStarfish(ctx, sx, sy, 5 + sz * 2, rr) });
        } else if (roll < 0.11) {
          // little sand ripple
          decos.push({
            y: sy,
            draw: () => {
              ctx.beginPath();
              ctx.moveTo(sx - 7, sy);
              ctx.quadraticCurveTo(sx, sy - 3, sx + 7, sy);
              ctx.lineWidth = 1.1;
              ctx.strokeStyle = 'rgba(150,110,55,0.45)';
              ctx.stroke();
            },
          });
        }
      }
    }
  }

  // Cliff wall built of big outlined stone slabs in wavy layers, the way cartoon cliffs were drawn
  drawWallSlabs(ctx, matAt, pal, rnd);

  // Cliff wall: cracks, and boulders tumbled at its foot; a grassy lip hanging over its top edge
  const lipPts: Pt[] = [];
  const footPts: Pt[] = [];
  const colStep = 2 / kq;
  for (let sx = l; sx < r; sx += colStep) {
    let prev = M_NONE;
    for (let sy = t; sy < b; sy += 1 / kq) {
      const mt = matAt(sx, sy);
      if (prev === M_PLATEAU && mt === M_ROCK) lipPts.push([sx, sy]);
      if (prev === M_ROCK && (mt === M_GRASS || mt === M_SAND)) footPts.push([sx, sy]);
      prev = mt;
    }
  }
  for (let i = 0; i < 260; i += 1) {
    const sx = l + rnd() * (r - l);
    const sy = t + rnd() * (b - t);
    if (matAt(sx, sy) !== M_ROCK) continue;
    if (matAt(sx, sy - 10) !== M_ROCK || matAt(sx, sy + 14) !== M_ROCK) continue;
    const rr = mulberry32((rnd() * 1e9) | 0);
    decos.push({ y: sy - 400, draw: () => drawCrack(ctx, sx, sy, 7 + rr() * 6, rr) });
  }
  for (let i = 0; i < footPts.length; i += 1) {
    if (rnd() > 0.16) continue;
    const [fx, fy] = footPts[i];
    const rr = mulberry32((rnd() * 1e9) | 0);
    const s = 6 + rnd() * 9;
    decos.push({ y: fy + 2, draw: () => drawBoulder(ctx, fx + (rr() - 0.5) * 6, fy + 3, s, rr) });
  }
  // Grassy lip: a scalloped fringe of plateau grass over the wall
  const lipColor = toHex(lerp3(pal.plateauLight, pal.plateauDark, 0.35));
  for (let i = 0; i < lipPts.length; i += 1) {
    if (i % 2 === 1) continue;
    const [lx, ly] = lipPts[i];
    const w = 5 + rnd() * 4;
    const hang = 3 + rnd() * 6;
    decos.push({
      y: ly - 300,
      draw: () => {
        ctx.beginPath();
        ctx.moveTo(lx - w, ly - 2);
        ctx.quadraticCurveTo(lx - w * 0.5, ly + hang, lx, ly + hang * 0.9);
        ctx.quadraticCurveTo(lx + w * 0.6, ly + hang, lx + w, ly - 2);
        ctx.closePath();
        fillInk(ctx, lipColor, '#1f3a10', 1.1);
      },
    });
  }
  decos.sort((a, b2) => a.y - b2.y);
  for (const dco of decos) dco.draw();

  // Leaves on the wall from plants on the plateau, hanging down over the lip
  for (let i = 0; i < lipPts.length; i += 7) {
    if (rnd() > 0.45) continue;
    const [lx, ly] = lipPts[i];
    const rr = mulberry32((rnd() * 1e9) | 0);
    const n = 2 + Math.floor(rr() * 3);
    for (let v = 0; v < n; v += 1) {
      const a = Math.PI / 2 + (rr() - 0.5) * 0.9;
      leafPath(ctx, lx + (rr() - 0.5) * 10, ly + 1, a, 10 + rr() * 10, 2.4, 0.2);
      fillInk(ctx, toHex(pal.plateauDark), '#173208', 0.9);
    }
  }

  const waterline = computeWaterline();
  return { canvas, k, waterline, foamVisible: waterlineVisibility(waterline) };
}

// ---------------------------------------------------------------------------------------------
// Live water
// ---------------------------------------------------------------------------------------------

interface WaveMark {
  x: number;
  y: number;
  phase: number;
  size: number;
  sparkle: boolean;
}

let waveMarks: WaveMark[] | null = null;
function getWaveMarks(): WaveMark[] {
  if (waveMarks) return waveMarks;
  const rnd = mulberry32(777);
  const marks: WaveMark[] = [];
  for (let y = -2200; y <= 2000; y += 70) {
    for (let x = -3200; x <= 3200; x += 110) {
      const jx = x + (rnd() - 0.5) * 90;
      const jy = y + (rnd() - 0.5) * 50;
      marks.push({ x: jx, y: jy, phase: rnd() * TAU, size: 0.7 + rnd() * 0.7, sparkle: rnd() < 0.12 });
    }
  }
  waveMarks = marks;
  return marks;
}

export interface ViewRect {
  l: number;
  t: number;
  r: number;
  b: number;
}

/** Ocean base, drifting wave crests and twinkles. ctx is in design px; view is the visible design rect */
export function drawWater(ctx: Ctx, view: ViewRect, time: number, waterHex: string): void {
  const deep = shade(waterHex, -0.08);
  const g = ctx.createRadialGradient(0, -40, 300, 0, -40, 2600);
  g.addColorStop(0, mixHex(waterHex, '#3fd0e0', 0.35));
  g.addColorStop(0.45, waterHex);
  g.addColorStop(1, deep);
  ctx.fillStyle = g;
  ctx.fillRect(view.l - 10, view.t - 10, view.r - view.l + 20, view.b - view.t + 20);

  const crest = mixHex(waterHex, '#ffffff', 0.55);
  ctx.lineCap = 'round';
  for (const w of getWaveMarks()) {
    const wx = w.x + Math.sin(time * 0.35 + w.phase) * 10;
    const wy = w.y + Math.cos(time * 0.27 + w.phase) * 4;
    if (wx < view.l - 40 || wx > view.r + 40 || wy < view.t - 20 || wy > view.b + 20) continue;
    const a = 0.5 + 0.5 * Math.sin(time * 0.9 + w.phase);
    if (w.sparkle) {
      const s = (2 + a * 3) * w.size;
      ctx.globalAlpha = 0.25 + a * 0.6;
      ctx.beginPath();
      ctx.moveTo(wx, wy - s);
      ctx.lineTo(wx + s * 0.35, wy);
      ctx.lineTo(wx, wy + s);
      ctx.lineTo(wx - s * 0.35, wy);
      ctx.closePath();
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      continue;
    }
    const s = 13 * w.size;
    ctx.globalAlpha = 0.12 + a * 0.3;
    ctx.beginPath();
    ctx.moveTo(wx - s, wy);
    ctx.quadraticCurveTo(wx - s * 0.5, wy - s * 0.38, wx, wy);
    ctx.quadraticCurveTo(wx + s * 0.5, wy - s * 0.38, wx + s, wy);
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = crest;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** White surf lapping at the waterline: a steady line plus rings that roll out and fade */
export function drawFoam(ctx: Ctx, waterline: Array<[number, number]>, time: number, visible?: boolean[]): void {
  if (waterline.length < 3) return;
  const n = waterline.length;
  const ring = (scale: number, wobble: number) => {
    ctx.beginPath();
    let pen = false;
    for (let i = 0; i <= n; i += 1) {
      const ii = i % n;
      if (visible && !visible[ii]) {
        pen = false;
        continue;
      }
      const [x, z] = waterline[ii];
      const wob = 1 + Math.sin(ii * 0.9 + time * 1.7) * wobble;
      const sx = isoX(x * scale * wob, z * scale * wob);
      const sy = isoY(x * scale * wob, z * scale * wob, SEA_LEVEL);
      if (!pen) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
      pen = true;
    }
    if (!visible) ctx.closePath();
  };
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i += 1) {
    const f = (time * 0.22 + i / 3) % 1;
    ring(1.004 + f * 0.05, 0.002);
    ctx.globalAlpha = (1 - f) * 0.55;
    ctx.lineWidth = 3.5 - f * 2;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
  }
  ring(1.0, 0.0015);
  ctx.globalAlpha = 0.95;
  ctx.lineWidth = 3.2;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  ctx.globalAlpha = 1;
}
