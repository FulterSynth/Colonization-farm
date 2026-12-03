/**
 * Flash-style 2:1 isometric projection, shared by the island renderer, the sprites and the shop pictures.
 *
 * World: x / z on the ground (one grid cell = 1 unit, cells are centred on whole numbers), y is up.
 * "Design pixels": the art is drawn for a cell that is 64 x 32 px. The viewport scales design pixels
 * to the screen. The camera looks from +x +z, so bigger x + z is closer to the viewer (lower on screen)
 * and the locked cliff (small x + z) is at the back.
 */
import { getTerrainHeight } from '../terrain';

/** Half a cell's width in design px */
export const HW = 32;
/** Half a cell's height in design px (2:1 diamonds) */
export const HH = 16;
/** Design px per world unit of height */
export const VH = HW * 1.2247;
/** How far along x + z a view ray moves per unit of height */
const RAY_T_PER_Y = VH / HH;

export const TAU = Math.PI * 2;

export function isoX(x: number, z: number): number {
  return (x - z) * HW;
}

export function isoY(x: number, z: number, y = 0): number {
  return (x + z) * HH - y * VH;
}

/** Design px at a known height back to the ground point */
export function unIso(sx: number, sy: number, y = 0): { x: number; z: number } {
  const d = sx / HW;
  const t = (sy + y * VH) / HH;
  return { x: (t + d) / 2, z: (t - d) / 2 };
}

/**
 * The terrain point the viewer sees at design px (sx, sy): walks down the view ray from above the
 * cliff plateau and returns the first spot where the ray meets the ground.
 */
export function pickGroundAt(sx: number, sy: number): { x: number; z: number; y: number } {
  const d = sx / HW;
  const t0 = sy / HH;
  const heightAt = (y: number) => {
    const t = t0 + y * RAY_T_PER_Y;
    return getTerrainHeight((t + d) / 2, (t - d) / 2);
  };
  let hi = 3.4;
  let found = false;
  for (let y = 3.4; y >= -1.4; y -= 0.1) {
    if (heightAt(y) >= y) {
      hi = y + 0.1;
      found = true;
      break;
    }
  }
  if (!found) {
    const g = unIso(sx, sy, 0);
    return { x: g.x, z: g.z, y: 0 };
  }
  let lo = hi - 0.1;
  // lo is under the ground, hi is above it: bisect to the surface
  for (let i = 0; i < 10; i += 1) {
    const mid = (lo + hi) / 2;
    if (heightAt(mid) >= mid) lo = mid;
    else hi = mid;
  }
  const y = (lo + hi) / 2;
  const t = t0 + y * RAY_T_PER_Y;
  return { x: (t + d) / 2, z: (t - d) / 2, y: Math.max(0, y) };
}

// ---------------------------------------------------------------------------------------------
// Seeded randomness and noise (so every island and every tree looks the same on every visit)
// ---------------------------------------------------------------------------------------------

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Stable 32-bit hash of a string (FNV-1a) */
export function hashString(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i += 1) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const PERM = (() => {
  const rnd = mulberry32(90210);
  const p = new Uint8Array(512);
  const base = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i -= 1) {
    const j = Math.floor(rnd() * (i + 1));
    [base[i], base[j]] = [base[j], base[i]];
  }
  for (let i = 0; i < 512; i += 1) p[i] = base[i & 255];
  return p;
})();

const GRAD = (() => {
  const rnd = mulberry32(4242);
  const g = new Float32Array(256);
  for (let i = 0; i < 256; i += 1) g[i] = rnd();
  return g;
})();

/** Smooth value noise in 0..1 */
export function noise2(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const X = xi & 255;
  const Y = yi & 255;
  const a = GRAD[PERM[PERM[X] + Y]];
  const b = GRAD[PERM[PERM[X + 1] + Y]];
  const c = GRAD[PERM[PERM[X] + Y + 1]];
  const d = GRAD[PERM[PERM[X + 1] + Y + 1]];
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// ---------------------------------------------------------------------------------------------
// Colour helpers
// ---------------------------------------------------------------------------------------------

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

export function mixHex(a: string, b: string, t: number): string {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  return rgbToHex(ca[0] + (cb[0] - ca[0]) * t, ca[1] + (cb[1] - ca[1]) * t, ca[2] + (cb[2] - ca[2]) * t);
}

/** f > 0 lightens towards white, f < 0 darkens towards black */
export function shade(hex: string, f: number): string {
  return f >= 0 ? mixHex(hex, '#ffffff', f) : mixHex(hex, '#000000', -f);
}

/** Deep brown ink used for every outline */
export const INK = '#2a1708';

/** Outline colour for a fill: a darker shade of the same colour, warmed a little towards the ink */
export function inkOf(hex: string): string {
  return mixHex(shade(hex, -0.55), INK, 0.3);
}

export function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
