/**
 * Trees and rocks painted the way 2010-era Flash farm games did them: thin outlines in a darker shade
 * of the object's own colour, and volume built up from layered tones (a dark mass, mid-tone clumps,
 * sunlit clumps, a few bright flecks) instead of flat fills with white gloss spots.
 * The sun is at the upper left. Every drawing is centred on the ground point under the object (0, 0)
 * in design px.
 */
import type { EntityKind, ResourceSize } from '../types';
import { clamp, mixHex, mulberry32, shade, TAU, VH } from './iso';
import { blobPath, leafPath, lGrad, rGrad, smoothClosed, starPath, type Ctx, type Pt, type SpriteBounds } from './paint';
import { textureFill } from './textures';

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
// Shared helpers
// ---------------------------------------------------------------------------------------------

function rgba(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** A leafy clump: a blob whose rim is a row of little bulges */
function clumpPath(ctx: Ctx, cx: number, cy: number, rx: number, ry: number, rnd: () => number, n = 8, bump = 0.4): void {
  const pts: Pt[] = [];
  const a0 = rnd() * TAU;
  for (let i = 0; i < n; i += 1) {
    const a = a0 + ((i + (rnd() - 0.5) * 0.5) / n) * TAU;
    const r = 0.88 + rnd() * 0.2;
    pts.push([cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r]);
  }
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 0; i < n; i += 1) {
    const p = pts[i];
    const q = pts[(i + 1) % n];
    const mx = (p[0] + q[0]) / 2;
    const my = (p[1] + q[1]) / 2;
    const ox = mx - cx;
    const oy = my - cy;
    const ol = Math.hypot(ox, oy) || 1;
    const k = Math.hypot(q[0] - p[0], q[1] - p[1]) * bump * (0.7 + rnd() * 0.6);
    ctx.quadraticCurveTo(mx + (ox / ol) * k, my + (oy / ol) * k, q[0], q[1]);
  }
  ctx.closePath();
}

/**
 * One clump of leaves with its own little shadow: the shadow is the same shape pushed down-right,
 * so where a clump overlaps the one below it there is a soft dark rim, not an ink line.
 */
function leafClump(
  ctx: Ctx,
  x: number,
  y: number,
  r: number,
  seed: number,
  body: string,
  lit: string,
  shadow: string,
  shadowAlpha: number,
): void {
  const squash = 0.84;
  clumpPath(ctx, x + r * 0.1, y + r * 0.17, r, r * squash, mulberry32(seed), 8, 0.42);
  ctx.fillStyle = rgba(shadow, shadowAlpha);
  ctx.fill();
  clumpPath(ctx, x, y, r, r * squash, mulberry32(seed), 8, 0.42);
  ctx.fillStyle = rGrad(ctx, x - r * 0.32, y - r * 0.42, r * 1.25, [
    [0, lit],
    [0.62, body],
    [1, body],
  ]);
  ctx.fill();
  textureFill(ctx, 'leaf', 0.62, (seed % 97) * 1.3, (seed % 61) * 1.7);
}

// ---------------------------------------------------------------------------------------------
// Trees
// ---------------------------------------------------------------------------------------------

interface LeafPalette {
  deep: string;
  dark: string;
  mid: string;
  light: string;
  sun: string;
}

/** Bark: a tapered trunk with a root flare, a lit left edge, bark grain and the crown's shade on top */
function drawTrunk(ctx: Ctx, s: number, topY: number, lean: number, bark: string, rnd: () => number, width = 1): void {
  const bw = 8 * s * width;
  const tw = 4.6 * s * width;
  const dark = shade(bark, -0.42);
  ctx.beginPath();
  ctx.moveTo(-bw - 6 * s, 2.5 * s);
  ctx.quadraticCurveTo(-bw * 0.95, 0, -bw * 0.92, -6 * s);
  ctx.quadraticCurveTo(-tw * 1.05 + lean * 0.45, topY * 0.55, -tw + lean, topY);
  ctx.lineTo(tw + lean, topY);
  ctx.quadraticCurveTo(tw * 1.05 + lean * 0.45, topY * 0.55, bw * 0.92, -6 * s);
  ctx.quadraticCurveTo(bw * 0.95, 0, bw + 6.5 * s, 2.5 * s);
  ctx.quadraticCurveTo(bw * 0.4, 4.5 * s, 0, 3 * s);
  ctx.quadraticCurveTo(-bw * 0.45, 5 * s, -bw - 6 * s, 2.5 * s);
  ctx.closePath();
  ctx.fillStyle = lGrad(ctx, -bw, 0, bw, 0, [
    [0, shade(bark, 0.22)],
    [0.42, bark],
    [1, shade(bark, -0.3)],
  ]);
  ctx.fill();
  ctx.lineWidth = 0.8;
  ctx.strokeStyle = dark;
  ctx.stroke();
  ctx.save();
  ctx.clip();
  // bark grain
  ctx.beginPath();
  const lines = 3 + Math.floor(rnd() * 2);
  for (let i = 0; i < lines; i += 1) {
    const u = (i + 0.5) / lines - 0.5;
    const x0 = u * bw * 1.5;
    ctx.moveTo(x0, -2 * s);
    ctx.bezierCurveTo(
      x0 + (rnd() - 0.5) * 3 * s,
      topY * 0.35,
      x0 * 0.6 + lean * 0.5 + (rnd() - 0.5) * 3 * s,
      topY * 0.65,
      x0 * 0.55 + lean,
      topY,
    );
  }
  ctx.lineWidth = 0.7;
  ctx.strokeStyle = rgba(dark, 0.55);
  ctx.stroke();
  // the crown's shade on the top of the trunk
  ctx.fillStyle = lGrad(ctx, 0, topY, 0, topY * 0.35, [
    [0, rgba(shade(bark, -0.6), 0.75)],
    [1, rgba(shade(bark, -0.6), 0)],
  ]);
  ctx.fillRect(-bw * 2, topY - 2, bw * 4, -topY * 0.7);
  ctx.restore();
}

/** Broadleaf tree: a crown built from layers of leaf clumps, darkest underneath, sunlit on top */
export function drawOak(ctx: Ctx, seed: number, size: ResourceSize): void {
  const rnd = mulberry32(seed * 7919 + 13);
  const s = treeScale(size);
  const lean = (rnd() - 0.5) * 8 * s;
  const hue = rnd();
  const pal: LeafPalette = {
    deep: mixHex('#1c4519', '#2b4914', hue),
    dark: mixHex('#2d6824', '#3e6c1e', hue),
    mid: mixHex('#4c9430', '#5c992c', hue),
    light: mixHex('#7dbf3e', '#91c243', hue),
    sun: mixHex('#bfe36a', '#d0e46c', hue),
  };
  const rx = 55 * s * (0.92 + rnd() * 0.14);
  const ry = 44 * s * (0.92 + rnd() * 0.12);
  const cx = lean;
  const cy = -92 * s;
  const trunkTop = cy + ry * 0.3;
  drawTrunk(ctx, s, trunkTop, lean * 0.8, '#7f5634', rnd, 1.2);
  // limbs reaching into the crown
  const bark = '#6e4a2c';
  ctx.beginPath();
  ctx.moveTo(lean * 0.8 - 3 * s, trunkTop + 8 * s);
  ctx.quadraticCurveTo(cx - rx * 0.25, cy + ry * 0.25, cx - rx * 0.55, cy - ry * 0.02);
  ctx.moveTo(lean * 0.8 + 2 * s, trunkTop + 6 * s);
  ctx.quadraticCurveTo(cx + rx * 0.2, cy + ry * 0.2, cx + rx * 0.5, cy - ry * 0.08);
  ctx.lineWidth = 4.2 * s;
  ctx.lineCap = 'round';
  ctx.strokeStyle = bark;
  ctx.stroke();

  // 1. the dark mass of the whole crown, a little flatter underneath
  clumpPath(ctx, cx, cy + ry * 0.04, rx, ry * 0.96, rnd, 10, 0.5);
  ctx.fillStyle = rGrad(ctx, cx - rx * 0.3, cy - ry * 0.45, rx * 1.35, [
    [0, pal.dark],
    [0.65, pal.deep],
    [1, pal.deep],
  ]);
  ctx.fill();
  textureFill(ctx, 'leaf', 0.7, seed * 3.1, seed * 1.9);
  // a limb glimpsed through a gap
  ctx.beginPath();
  ctx.moveTo(cx - rx * 0.1, cy + ry * 0.55);
  ctx.quadraticCurveTo(cx - rx * 0.02, cy + ry * 0.2, cx + rx * 0.25, cy + ry * 0.1);
  ctx.lineWidth = 2.6 * s;
  ctx.strokeStyle = shade(bark, -0.3);
  ctx.stroke();

  interface Clump {
    x: number;
    y: number;
    r: number;
  }
  const clumpAt = (a: number, d: number, r: number, dx = 0, dy = 0): Clump => ({
    x: cx + Math.cos(a) * rx * d + dx,
    y: cy + Math.sin(a) * ry * d + dy,
    r,
  });
  // 2. big mid-tone clumps in a ring over the top, plus one low in the middle;
  //    the shaded rim of the dark mass stays visible underneath and on the right
  const mids: Clump[] = [];
  const m = 6 + Math.floor(rnd() * 2);
  for (let i = 0; i < m; i += 1) {
    const a = (150 + (i / (m - 1)) * 225 + (rnd() - 0.5) * 18) * (Math.PI / 180);
    mids.push(clumpAt(a, 0.5 + rnd() * 0.12, rx * (0.36 + rnd() * 0.1), -rx * 0.04, -ry * 0.06));
  }
  mids.push(clumpAt(Math.PI / 2 + (rnd() - 0.5) * 0.6, 0.32, rx * (0.36 + rnd() * 0.06), -rx * 0.08));
  mids.sort((p, q) => q.y - p.y);
  const leafEdges = (c: Clump, col: string, alpha: number) => {
    // little scalloped leaf edges inside a clump, on its sunny side
    ctx.beginPath();
    for (let j = 0; j < 3; j += 1) {
      const b = (205 + j * 42 + (rnd() - 0.5) * 20) * (Math.PI / 180);
      const ex = c.x + Math.cos(b) * c.r * 0.52;
      const ey = c.y + Math.sin(b) * c.r * 0.46;
      const er = c.r * (0.2 + rnd() * 0.08);
      ctx.moveTo(ex - er, ey + er * 0.25);
      ctx.quadraticCurveTo(ex, ey - er * 0.9, ex + er, ey + er * 0.25);
    }
    ctx.lineWidth = 1.3 * s;
    ctx.strokeStyle = rgba(col, alpha);
    ctx.stroke();
  };
  for (const c of mids) {
    const lit = clamp(0.5 - ((c.x - cx) / rx) * 0.45 - ((c.y - cy) / ry) * 0.6, 0, 1);
    const body = mixHex(pal.dark, pal.mid, 0.25 + lit * 0.75);
    leafClump(ctx, c.x, c.y, c.r, (rnd() * 1e9) | 0, body, mixHex(body, pal.light, 0.4), pal.deep, 0.65);
    leafEdges(c, mixHex(body, pal.light, 0.7), 0.7);
  }

  // 3. sunlit clumps on the upper left
  const lights: Clump[] = [];
  const nLight = 3 + Math.floor(rnd() * 2);
  for (let i = 0; i < nLight; i += 1) {
    const a = (195 + (i / Math.max(1, nLight - 1)) * 95 + (rnd() - 0.5) * 20) * (Math.PI / 180);
    lights.push(clumpAt(a, 0.36 + rnd() * 0.16, rx * (0.27 + rnd() * 0.07), -rx * 0.1, -ry * 0.14));
  }
  lights.sort((p, q) => q.y - p.y);
  for (const c of lights) {
    const lit = clamp(0.6 - ((c.x - cx) / rx) * 0.5 - ((c.y - cy) / ry) * 0.4, 0, 1);
    const body = mixHex(pal.mid, pal.light, 0.4 + lit * 0.6);
    leafClump(ctx, c.x, c.y, c.r, (rnd() * 1e9) | 0, body, mixHex(body, pal.sun, 0.6), pal.dark, 0.6);
    leafEdges(c, pal.sun, 0.75);
  }

  // 4. a few bright leaves where the sun hits the tips
  for (let i = 0; i < 5; i += 1) {
    const c = lights[Math.floor(rnd() * lights.length)];
    const a = (215 + rnd() * 90) * (Math.PI / 180);
    const fx = c.x + Math.cos(a) * c.r * 0.7;
    const fy = c.y + Math.sin(a) * c.r * 0.6;
    leafPath(ctx, fx, fy, a + Math.PI * 0.5 + (rnd() - 0.5), 5.5 * s, 2.1 * s, 0.25);
    ctx.fillStyle = rgba(pal.sun, 0.9);
    ctx.fill();
  }
  // 5. loose leaves sticking out of the crown's rim
  for (let i = 0; i < 7; i += 1) {
    const a = rnd() * TAU;
    const lx = cx + Math.cos(a) * rx * 0.98;
    const ly = cy + ry * 0.04 + Math.sin(a) * ry * 0.93;
    leafPath(ctx, lx, ly, a + (rnd() - 0.5) * 0.8, 6.5 * s, 2.4 * s, 0.2);
    ctx.fillStyle = Math.sin(a) < 0 && Math.cos(a) < 0.3 ? pal.mid : pal.deep;
    ctx.fill();
  }
}

/** Tropical palm: ringed curving trunk, arching feathery fronds and a cluster of coconuts */
export function drawPalm(ctx: Ctx, seed: number, size: ResourceSize): void {
  const rnd = mulberry32(seed * 6151 + 7);
  const s = treeScale(size);
  const h = 112 * s;
  const bend = (rnd() < 0.5 ? -1 : 1) * (12 + rnd() * 16) * s;
  const at = (u: number): Pt => [bend * u * u, -h * u];
  // trunk: stacked ring segments, each a little wider at its top like old leaf scars
  const seg = 11;
  for (let i = seg - 1; i >= 0; i -= 1) {
    const u0 = i / seg;
    const u1 = (i + 1) / seg;
    const [x0, y0] = at(u0);
    const [x1, y1] = at(u1);
    const w0 = (9 - u0 * 3.8) * s;
    const w1 = (9 - u1 * 3.8) * s;
    ctx.beginPath();
    ctx.moveTo(x0 - w0 * 0.92, y0 + 1.5 * s);
    ctx.lineTo(x1 - w1 * 1.1, y1 + 1.2 * s);
    ctx.quadraticCurveTo(x1, y1 - 2.6 * s, x1 + w1 * 1.1, y1 + 1.2 * s);
    ctx.lineTo(x0 + w0 * 0.92, y0 + 1.5 * s);
    ctx.quadraticCurveTo(x0, y0 + 4 * s, x0 - w0 * 0.92, y0 + 1.5 * s);
    ctx.closePath();
    ctx.fillStyle = lGrad(ctx, x0 - w0, 0, x0 + w0, 0, [
      [0, '#cfa877'],
      [0.35, '#a98052'],
      [1, '#6a4a2c'],
    ]);
    ctx.fill();
    ctx.lineWidth = 0.7;
    ctx.strokeStyle = '#4e3520';
    ctx.stroke();
    // fibrous lower lip of the ring
    ctx.beginPath();
    ctx.moveTo(x0 - w0 * 0.8, y0 + 1.2 * s);
    ctx.quadraticCurveTo(x0, y0 + 3.6 * s, x0 + w0 * 0.8, y0 + 1.2 * s);
    ctx.lineWidth = 1.1 * s;
    ctx.strokeStyle = 'rgba(70,46,26,0.45)';
    ctx.stroke();
  }
  const [tx, ty] = at(1);

  // fronds go out all round the crown: each rises, arches over and droops at the tip,
  // with long leaflets angled off both sides of its midrib like a feather
  interface Frond {
    phi: number;
    len: number;
  }
  const fronds: Frond[] = [];
  const n = size === 'small' ? 8 : size === 'large' ? 11 : 10;
  const phi0 = rnd() * TAU;
  for (let i = 0; i < n; i += 1) {
    let phi = phi0 + (i / n) * TAU + (rnd() - 0.5) * 0.35;
    // few fronds point straight at the viewer: they would hang down over the trunk
    const fz = Math.sin(phi);
    if (fz > 0.75) phi += (Math.cos(phi) >= 0 ? -1 : 1) * 0.45;
    fronds.push({ phi, len: (56 + rnd() * 14) * s });
  }
  const drawFrond = (f: Frond) => {
    const fx = Math.cos(f.phi);
    const fz = Math.sin(f.phi); // > 0: towards the viewer
    const pt = (t: number): Pt => {
      const r = f.len * t;
      const lift = f.len * (0.62 * t - 0.98 * t * t);
      return [tx + fx * r, ty + fz * r * 0.5 - lift];
    };
    const front = fz > 0.2;
    const back = fz < -0.2;
    const base = back ? '#2c6626' : front ? '#4f9d34' : '#3f852d';
    const tip = back ? '#418631' : front ? '#93cf53' : '#70b440';
    const steps = 10;
    interface Leaflet {
      x: number;
      y: number;
      a: number;
      len: number;
      side: number;
      col: string;
    }
    const leaflets: Leaflet[] = [];
    for (let k = 1; k <= steps; k += 1) {
      const t = 0.1 + (k / steps) * 0.88;
      const [px, py] = pt(t);
      const q = pt(Math.min(1, t + 0.03));
      const dl = Math.hypot(q[0] - px, q[1] - py) || 1;
      const dx = (q[0] - px) / dl;
      const dy = (q[1] - py) / dl;
      const len = f.len * 0.4 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.04)), 0.55) * (1 - t * 0.25) + 3 * s;
      const col = mixHex(base, tip, t);
      for (const side of [-1, 1]) {
        // out sideways from the midrib, swept towards the tip, sagging a little
        let lx = -dy * side + dx * 0.75;
        let ly = dx * side + dy * 0.75 + 0.42;
        const ll = Math.hypot(lx, ly) || 1;
        lx /= ll;
        ly /= ll;
        leaflets.push({ x: px, y: py, a: Math.atan2(ly, lx), len, side, col });
      }
    }
    // the feather's body: the leaflets' inner halves joined into one shape
    for (const side of [-1, 1]) {
      const edge = leaflets.filter((q) => q.side === side);
      ctx.beginPath();
      const s0 = pt(0.06);
      ctx.moveTo(s0[0], s0[1]);
      for (const q of edge) ctx.lineTo(q.x + Math.cos(q.a) * q.len * 0.55, q.y + Math.sin(q.a) * q.len * 0.55);
      const e = pt(1);
      ctx.lineTo(e[0], e[1]);
      for (let k = edge.length - 1; k >= 0; k -= 1) ctx.lineTo(edge[k].x, edge[k].y);
      ctx.closePath();
      ctx.fillStyle = side > 0 ? mixHex(base, tip, 0.4) : shade(mixHex(base, tip, 0.4), -0.1);
      ctx.fill();
    }
    for (const q of leaflets) {
      leafPath(ctx, q.x, q.y, q.a, q.len, q.len * 0.18, 0.32 * q.side);
      ctx.fillStyle = q.side > 0 ? q.col : shade(q.col, -0.1);
      ctx.fill();
    }
    // midrib
    ctx.beginPath();
    const p0 = pt(0);
    ctx.moveTo(p0[0], p0[1]);
    for (let k = 1; k <= 12; k += 1) {
      const p = pt(k / 12);
      ctx.lineTo(p[0], p[1]);
    }
    ctx.lineWidth = 1.6 * s;
    ctx.strokeStyle = back ? '#2a5b20' : '#7aa63c';
    ctx.stroke();
  };
  const order = [...fronds].sort((p, q) => Math.sin(p.phi) - Math.sin(q.phi));
  const backOnes = order.filter((f) => Math.sin(f.phi) <= 0.1);
  const frontOnes = order.filter((f) => Math.sin(f.phi) > 0.1);
  for (const f of backOnes) drawFrond(f);
  // coconuts
  const nuts = size === 'small' ? 2 : 3 + Math.floor(rnd() * 2);
  for (let i = 0; i < nuts; i += 1) {
    const cxn = tx + (i - (nuts - 1) / 2) * 6 * s + (rnd() - 0.5) * 2 * s;
    const cyn = ty + 5 * s + (i % 2) * 3 * s;
    const r = 5 * s;
    blobPath(ctx, cxn, cyn, r, r * 0.95, rnd, 7, 0.06);
    ctx.fillStyle = rGrad(ctx, cxn - r * 0.35, cyn - r * 0.4, r * 1.3, [
      [0, '#a07a3a'],
      [0.55, '#6e5226'],
      [1, '#3e2c14'],
    ]);
    ctx.fill();
    ctx.lineWidth = 0.6;
    ctx.strokeStyle = '#2e1f0c';
    ctx.stroke();
  }
  for (const f of frontOnes) drawFrond(f);
}

/** Island spruce: tiers of drooping branches, sunlit on the left, each tier shading the one below */
export function drawPine(ctx: Ctx, seed: number, size: ResourceSize): void {
  const rnd = mulberry32(seed * 4091 + 3);
  const s = treeScale(size);
  const lean = (rnd() - 0.5) * 6 * s;
  const hue = rnd();
  const pal: LeafPalette = {
    deep: mixHex('#133c2b', '#193f27', hue),
    dark: mixHex('#1f5939', '#275e35', hue),
    mid: mixHex('#317a49', '#3d8044', hue),
    light: mixHex('#529e5b', '#63a758', hue),
    sun: mixHex('#94cb7c', '#a9d174', hue),
  };
  drawTrunk(ctx, s * 0.8, -30 * s, lean * 0.2, '#6b4426', rnd, 0.9);
  const tiers = size === 'small' ? 4 : 5 + (rnd() < 0.45 ? 1 : 0);
  const baseY = -18 * s;
  const topY = -152 * s;
  const span = baseY - topY;
  for (let i = 0; i < tiers; i += 1) {
    const u = i / tiers;
    const tierBase = baseY - span * u * 0.86;
    const th = span * (0.4 - u * 0.1) * (0.94 + rnd() * 0.12);
    const apexY = i === tiers - 1 ? topY : tierBase - th;
    const w = 54 * s * (1 - u * 0.8) * (0.92 + rnd() * 0.14);
    const cx = lean * u;
    const tips = Math.max(3, Math.round(w / (10 * s)) + 1);
    const tipPts: Pt[] = [];
    for (let k = 0; k < tips; k += 1) {
      const t = (k / (tips - 1)) * 2 - 1;
      const x = cx + t * w + (rnd() - 0.5) * 3 * s * (1 - Math.abs(t));
      // branch ends at the sides hang lower
      const y = tierBase + (2 + Math.abs(t) * 6 + rnd() * 2.5) * s;
      tipPts.push([x, y]);
    }
    const path = () => {
      ctx.beginPath();
      ctx.moveTo(cx, apexY);
      const L = tipPts[0];
      ctx.bezierCurveTo(cx - w * 0.15, apexY + th * 0.4, L[0] + w * 0.1, L[1] - th * 0.35, L[0], L[1]);
      for (let k = 1; k < tipPts.length; k += 1) {
        const p = tipPts[k - 1];
        const q = tipPts[k];
        const lift = 3.5 * s + Math.abs(q[0] - p[0]) * 0.3;
        ctx.quadraticCurveTo((p[0] + q[0]) / 2, Math.min(p[1], q[1]) - lift, q[0], q[1]);
      }
      const R = tipPts[tipPts.length - 1];
      ctx.bezierCurveTo(R[0] - w * 0.1, R[1] - th * 0.35, cx + w * 0.15, apexY + th * 0.4, cx, apexY);
      ctx.closePath();
    };
    // this tier's shadow on the tier below
    if (i > 0) {
      ctx.save();
      ctx.translate(1.5 * s, 4.5 * s);
      path();
      ctx.fillStyle = rgba(pal.deep, 0.6);
      ctx.fill();
      ctx.restore();
    }
    path();
    ctx.fillStyle = lGrad(ctx, cx - w, 0, cx + w, 0, [
      [0, pal.light],
      [0.4, pal.mid],
      [0.8, pal.dark],
      [1, pal.deep],
    ]);
    ctx.fill();
    textureFill(ctx, 'needle', 0.7, seed * 2.3 + i * 17, i * 11);
    ctx.save();
    ctx.clip();
    // darker up near the trunk, under the tier above
    ctx.fillStyle = lGrad(ctx, 0, apexY, 0, tierBase + 6 * s, [
      [0, rgba(pal.deep, i === tiers - 1 ? 0 : 0.5)],
      [0.55, rgba(pal.deep, 0.05)],
      [1, rgba(pal.deep, 0)],
    ]);
    ctx.fillRect(cx - w - 4, apexY - 2, w * 2 + 8, tierBase - apexY + 14 * s);
    // sunlit needle tufts at the hanging branch ends, irregular like real twigs
    for (let k = 0; k < tipPts.length; k += 1) {
      const [px, py] = tipPts[k];
      const lit = clamp(0.8 - (px - cx) / w, 0, 1);
      if (lit < 0.25) continue;
      ctx.beginPath();
      const n = 2 + Math.floor(rnd() * 3);
      for (let j = 0; j < n; j += 1) {
        const nx = px + (rnd() - 0.5) * 7 * s;
        const ny = py - (1.5 + rnd() * 3) * s;
        const len = (3 + rnd() * 3) * s;
        const a = -Math.PI / 2 + (rnd() - 0.5) * 0.9;
        ctx.moveTo(nx, ny);
        ctx.lineTo(nx + Math.cos(a) * len, ny + Math.sin(a) * len);
      }
      ctx.lineWidth = 1.1 * s;
      ctx.strokeStyle = rgba(pal.sun, 0.6 * lit);
      ctx.stroke();
    }
    ctx.restore();
  }
}

// ---------------------------------------------------------------------------------------------
// Rocks
// ---------------------------------------------------------------------------------------------

interface StonePalette {
  light: string;
  mid: string;
  dark: string;
  deep: string;
  edge: string;
}

function stonePalette(base: string): StonePalette {
  return {
    light: shade(mixHex(base, '#fff4dc', 0.25), 0.28),
    mid: base,
    dark: shade(base, -0.3),
    deep: shade(base, -0.55),
    edge: mixHex(shade(base, -0.62), '#2a1708', 0.3),
  };
}

/**
 * A boulder with a sunlit top face, a shaded right side, cracks and speckles.
 * Painted inside its own silhouette so every tone change is soft-edged paint, not an ink line.
 */
function stone(ctx: Ctx, cx: number, cy: number, rx: number, ry: number, rnd: () => number, base: string, moss = 0): void {
  const pal = stonePalette(base);
  const n = 9;
  const pts: Pt[] = [];
  const a0 = rnd() * 0.6;
  for (let i = 0; i < n; i += 1) {
    const a = a0 + (i / n) * TAU + (rnd() - 0.5) * 0.25;
    const r = 0.86 + rnd() * 0.24;
    const sy = Math.sin(a);
    // flat where it sits on the ground, a little peaked on top
    const yy = sy > 0 ? sy * 0.62 : sy * (1 + (rnd() - 0.3) * 0.12);
    pts.push([cx + Math.cos(a) * rx * r, cy + yy * ry * r]);
  }
  smoothClosed(ctx, pts);
  ctx.fillStyle = lGrad(ctx, cx - rx * 0.6, cy - ry, cx + rx * 0.5, cy + ry * 0.7, [
    [0, pal.light],
    [0.42, pal.mid],
    [1, pal.dark],
  ]);
  ctx.fill();
  ctx.lineWidth = 0.8;
  ctx.strokeStyle = pal.edge;
  ctx.stroke();
  ctx.save();
  ctx.clip();
  // sunlit top face with a ridge running across the stone
  const ridgeL: Pt = [cx - rx * 0.95, cy - ry * (0.05 + rnd() * 0.15)];
  const ridgeM: Pt = [cx + rx * (0.05 + rnd() * 0.15), cy - ry * (0.32 + rnd() * 0.12)];
  const ridgeR: Pt = [cx + rx * 1.05, cy - ry * (0.0 + rnd() * 0.2)];
  ctx.beginPath();
  ctx.moveTo(ridgeL[0], ridgeL[1]);
  ctx.quadraticCurveTo(ridgeM[0] - rx * 0.4, ridgeM[1] + ry * 0.05, ridgeM[0], ridgeM[1]);
  ctx.quadraticCurveTo(ridgeM[0] + rx * 0.35, ridgeM[1] + ry * 0.08, ridgeR[0], ridgeR[1]);
  ctx.lineTo(cx + rx * 1.1, cy - ry * 1.3);
  ctx.lineTo(cx - rx * 1.1, cy - ry * 1.3);
  ctx.closePath();
  ctx.fillStyle = lGrad(ctx, cx - rx * 0.5, cy - ry, cx + rx * 0.4, cy - ry * 0.2, [
    [0, rgba(pal.light, 0.95)],
    [1, rgba(pal.light, 0.25)],
  ]);
  ctx.fill();
  // shaded right flank
  ctx.beginPath();
  ctx.moveTo(ridgeM[0], ridgeM[1]);
  ctx.quadraticCurveTo(ridgeM[0] + rx * 0.12, cy + ry * 0.2, cx + rx * 0.1, cy + ry * 1.2);
  ctx.lineTo(cx + rx * 1.2, cy + ry * 1.2);
  ctx.lineTo(cx + rx * 1.2, ridgeM[1] - ry * 0.2);
  ctx.closePath();
  ctx.fillStyle = rgba(pal.deep, 0.28);
  ctx.fill();
  // ground shade along the bottom
  ctx.fillStyle = lGrad(ctx, 0, cy + ry * 0.1, 0, cy + ry * 0.7, [
    [0, rgba(pal.deep, 0)],
    [1, rgba(pal.deep, 0.55)],
  ]);
  ctx.fillRect(cx - rx * 1.2, cy - ry * 0.2, rx * 2.4, ry * 1.2);
  // crack: a dark line with a light lip under it
  const crX = cx + rx * (-0.15 + rnd() * 0.4);
  const crack: Pt[] = [[crX, ridgeM[1] + ry * 0.05]];
  for (let i = 1; i <= 3; i += 1) crack.push([crX + (rnd() - 0.5) * rx * 0.25, ridgeM[1] + ry * (0.05 + i * 0.28)]);
  ctx.beginPath();
  ctx.moveTo(crack[0][0] + 0.9, crack[0][1] + 0.8);
  for (const p of crack.slice(1)) ctx.lineTo(p[0] + 0.9, p[1] + 0.8);
  ctx.lineWidth = 0.9;
  ctx.strokeStyle = rgba(pal.light, 0.6);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(crack[0][0], crack[0][1]);
  for (const p of crack.slice(1)) ctx.lineTo(p[0], p[1]);
  ctx.lineWidth = 1;
  ctx.strokeStyle = rgba(pal.deep, 0.75);
  ctx.stroke();
  // speckles
  for (let i = 0; i < 14; i += 1) {
    const sx = cx + (rnd() - 0.5) * rx * 1.7;
    const sy = cy + (rnd() - 0.6) * ry * 1.5;
    ctx.beginPath();
    ctx.arc(sx, sy, 0.5 + rnd() * 0.8, 0, TAU);
    ctx.fillStyle = rnd() < 0.5 ? rgba(pal.deep, 0.35) : rgba(pal.light, 0.5);
    ctx.fill();
  }
  // grain of the stone itself
  ctx.beginPath();
  ctx.rect(cx - rx * 1.3, cy - ry * 1.5, rx * 2.6, ry * 3);
  textureFill(ctx, 'stone', 0.8, cx * 1.7 + rx, cy * 1.3);
  // moss on the top face
  if (moss > 0) {
    const mx = cx - rx * (0.1 + rnd() * 0.3);
    const my = cy - ry * (0.62 + rnd() * 0.15);
    clumpPath(ctx, mx, my, rx * 0.45 * moss, ry * 0.26 * moss, rnd, 9, 0.35);
    ctx.fillStyle = rGrad(ctx, mx - rx * 0.12, my - ry * 0.1, rx * 0.5 * moss, [
      [0, '#8cc04a'],
      [0.6, '#5f9a32'],
      [1, '#477a26'],
    ]);
    ctx.fill();
    for (let i = 0; i < 6; i += 1) {
      ctx.beginPath();
      ctx.arc(mx + (rnd() - 0.5) * rx * 0.6 * moss, my + (rnd() - 0.4) * ry * 0.3 * moss, 0.6 + rnd() * 0.7, 0, TAU);
      ctx.fillStyle = 'rgba(200,232,120,0.8)';
      ctx.fill();
    }
  }
  ctx.restore();
}

export function drawRock(ctx: Ctx, seed: number, size: ResourceSize, gold: boolean): void {
  const rnd = mulberry32(seed * 3307 + (gold ? 99 : 1));
  const s = rockScale(size);
  const base = gold ? '#9a8f80' : mixHex('#9c968c', '#a69a88', rnd());
  const moss = !gold && rnd() < 0.55 ? 0.8 + rnd() * 0.4 : 0;
  // back stone
  if (size !== 'small') stone(ctx, 19 * s, -21 * s, 21 * s, 17 * s, rnd, shade(base, -0.08));
  // main stone
  stone(ctx, -4 * s, -23 * s, 36 * s, 27 * s, rnd, base, moss);
  // front stones
  stone(ctx, 22 * s, -6 * s, 13 * s, 9.5 * s, rnd, shade(base, 0.03));
  if (size !== 'small') stone(ctx, -30 * s, -4 * s, 10 * s, 7.5 * s, rnd, shade(base, -0.04));
  // a tuft of grass growing against the stone
  if (rnd() < 0.7) {
    const gx = (rnd() < 0.5 ? -1 : 1) * (14 + rnd() * 8) * s;
    ctx.beginPath();
    for (let i = 0; i < 5; i += 1) {
      const bx = gx + (i - 2) * 2 * s;
      ctx.moveTo(bx, 1 * s);
      ctx.quadraticCurveTo(bx + (i - 2) * 1.5 * s, -5 * s, bx + (i - 2) * 3 * s, -(8 + rnd() * 5) * s);
    }
    ctx.lineWidth = 1.5 * s;
    ctx.strokeStyle = '#4f8f2c';
    ctx.stroke();
  }
  if (gold) {
    for (let i = 0; i < 6; i += 1) {
      const gx = -24 * s + rnd() * 44 * s;
      const gy = -40 * s + rnd() * 30 * s;
      const r = (3.5 + rnd() * 3.5) * s;
      // an angular chunk of ore with a bright facet on its upper left
      const pts: Pt[] = [];
      const m = 5 + Math.floor(rnd() * 2);
      const a0 = rnd() * TAU;
      for (let k = 0; k < m; k += 1) {
        const a = a0 + (k / m) * TAU;
        const rr = r * (0.75 + rnd() * 0.4);
        pts.push([gx + Math.cos(a) * rr, gy + Math.sin(a) * rr * 0.8]);
      }
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (const p of pts) ctx.lineTo(p[0], p[1]);
      ctx.closePath();
      ctx.fillStyle = lGrad(ctx, gx - r, gy - r, gx + r, gy + r, [
        [0, '#ffe066'],
        [0.5, '#f2b21c'],
        [1, '#b8680a'],
      ]);
      ctx.fill();
      ctx.lineWidth = 0.7;
      ctx.strokeStyle = '#7a4a06';
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(gx - r * 0.55, gy - r * 0.05);
      ctx.lineTo(gx - r * 0.1, gy - r * 0.6);
      ctx.lineTo(gx + r * 0.2, gy - r * 0.2);
      ctx.lineTo(gx - r * 0.2, gy + r * 0.1);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,246,190,0.85)';
      ctx.fill();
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
    starPath(ctx, gx, gy, 5 * s, 1.2 * s, 4, 0);
    ctx.fillStyle = 'rgba(255,251,224,0.95)';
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
