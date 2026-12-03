/**
 * Flash-style buildings: farm plots with their crops, the lumberjack and stonecutter yards
 * (shed, chopping block, stacked piles, beach lounger), the field kitchen and scaffolding.
 * Every part is placed in the building's own coordinates and turned with its rotation, so a
 * rotated building really shows another side, and parts are painted back to front.
 */
import { CROPS, getEffectiveFootprint, RECIPES, RESOURCE_META } from '../catalog';
import type { CropId, EntityKind, FoodId, RotationStep, StationStoredItem } from '../types';
import { HH, HW, inkOf, mixHex, mulberry32, shade, TAU, VH } from './iso';
import {
  blobPath,
  boxColors,
  ellipsePath,
  fillInk,
  IsoPen,
  leafPath,
  polyPath,
  shine,
  smoothClosed,
  starPath,
  type Ctx,
  type Pt,
  type SpriteBounds,
} from './paint';
import { textureFill, type TextureKind } from './textures';

/** Where the worker's beach lounger stands in a yard (same spot the 3D yard used) */
export const LOUNGER_LOCAL_X = 0.62;
export const LOUNGER_LOCAL_Z = -0.58;
export const PILE_OFFSETS: ReadonlyArray<[number, number]> = [
  [-0.84, 0.68],
  [0.0, 0.76],
  [0.84, 0.68],
];
/** Kitchen chimney top (local x, z, height) for the live smoke */
export const KITCHEN_CHIMNEY: [number, number, number] = [-0.72, -0.72, 2.12];
/** Kitchen serving table (local x, z, height) */
export const KITCHEN_TABLE: [number, number, number] = [0.42, 0.62, 0.66];

const WOOD = '#b97a3e';
const WOOD_DARK = '#7c4a22';
const WOOD_LIGHT = '#dcac6c';
const PLANK = '#c98d4c';

type Part = { d: number; draw: () => void };
function paintParts(parts: Part[]): void {
  parts.sort((a, b) => a.d - b.d);
  for (const p of parts) p.draw();
}

/** Rounded rectangle on the ground (local coords) with a visible rim thickness */
function groundPad(
  pen: IsoPen,
  half: number,
  round: number,
  thick: number,
  top: string | CanvasGradient,
  side: string,
  line: string,
  tex: TextureKind = 'sand',
  texAlpha = 0.7,
): void {
  const ctx = pen.ctx;
  const pts: Pt[] = [];
  const corners: Array<[number, number]> = [
    [-half, -half],
    [half, -half],
    [half, half],
    [-half, half],
  ];
  for (let i = 0; i < 4; i += 1) {
    const [cx, cz] = corners[i];
    const [px, pz] = corners[(i + 3) % 4];
    const [nx, nz] = corners[(i + 1) % 4];
    const toPrev = [px - cx, pz - cz];
    const toNext = [nx - cx, nz - cz];
    const lp = Math.hypot(toPrev[0], toPrev[1]);
    const ln = Math.hypot(toNext[0], toNext[1]);
    pts.push(pen.P(cx + (toPrev[0] / lp) * round, cz + (toPrev[1] / lp) * round, 0));
    pts.push(pen.P(cx, cz, 0));
    pts.push(pen.P(cx + (toNext[0] / ln) * round, cz + (toNext[1] / ln) * round, 0));
  }
  const dy = thick * VH;
  // rim (the same outline pushed down)
  smoothClosed(ctx, pts.map(([x, y]) => [x, y + dy] as Pt));
  fillInk(ctx, side, line, 1.3);
  smoothClosed(ctx, pts);
  fillInk(ctx, top, line, 1.3);
  // grains of earth and gravel over the flat top
  textureFill(ctx, tex, texAlpha, pts[0][0] * 0.7, pts[0][1] * 0.9);
}

// ---------------------------------------------------------------------------------------------
// Farm plot and crops
// ---------------------------------------------------------------------------------------------

export type CropStage = 0 | 1 | 2 | 3;

function drawSprout(ctx: Ctx, x: number, y: number, s: number): void {
  leafPath(ctx, x, y, -Math.PI / 2 - 0.7, 7 * s, 2.6 * s, 0.3);
  fillInk(ctx, '#6fcf3c', '#1f4a10', 0.9);
  leafPath(ctx, x, y, -Math.PI / 2 + 0.7, 7 * s, 2.6 * s, -0.3);
  fillInk(ctx, '#8fe04f', '#1f4a10', 0.9);
}

function drawWheat(ctx: Ctx, x: number, y: number, stage: CropStage, rnd: () => number): void {
  if (stage === 2) {
    for (let i = -2; i <= 2; i += 1) {
      leafPath(ctx, x + i * 1.6, y, -Math.PI / 2 + i * 0.22, 15 + rnd() * 4, 1.8, i * 0.12);
      fillInk(ctx, i % 2 === 0 ? '#62b83a' : '#7fcf48', '#1f4a10', 0.8);
    }
    return;
  }
  for (let i = -2; i <= 2; i += 1) {
    const bend = i * 0.18 + (rnd() - 0.5) * 0.1;
    const h = 22 + rnd() * 5;
    const tx = x + i * 2.2 + Math.sin(bend) * h;
    const ty = y - Math.cos(bend) * h;
    ctx.beginPath();
    ctx.moveTo(x + i * 1.2, y);
    ctx.quadraticCurveTo(x + i * 1.8, y - h * 0.5, tx, ty);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#b8902c';
    ctx.stroke();
    // grain head
    ellipsePath(ctx, tx, ty - 3.5, 2.6, 6, bend);
    fillInk(ctx, '#f7d04a', '#7a5408', 0.9);
    ctx.beginPath();
    for (let k = 0; k < 3; k += 1) {
      ctx.moveTo(tx - 2, ty - 1 - k * 2.4);
      ctx.lineTo(tx, ty - 2.4 - k * 2.4);
      ctx.lineTo(tx + 2, ty - 1 - k * 2.4);
    }
    ctx.lineWidth = 0.7;
    ctx.strokeStyle = '#b58614';
    ctx.stroke();
    // whiskers
    ctx.beginPath();
    ctx.moveTo(tx, ty - 9);
    ctx.lineTo(tx + Math.sin(bend) * 5, ty - 14);
    ctx.lineWidth = 0.6;
    ctx.strokeStyle = '#d8b040';
    ctx.stroke();
  }
}

function drawPotato(ctx: Ctx, x: number, y: number, stage: CropStage, rnd: () => number): void {
  const big = stage === 3;
  const n = big ? 6 : 4;
  for (let i = 0; i < n; i += 1) {
    const a = -Math.PI / 2 + (i / (n - 1) - 0.5) * 2.4;
    leafPath(ctx, x, y - 2, a, (big ? 12 : 9) + rnd() * 2, big ? 4.4 : 3.4, 0.2);
    fillInk(ctx, i % 2 === 0 ? '#4fa832' : '#6cc444', '#173f0c', 0.9);
  }
  if (big) {
    for (let i = 0; i < 3; i += 1) {
      const fx = x + (rnd() - 0.5) * 12;
      const fy = y - 10 - rnd() * 5;
      starPath(ctx, fx, fy, 2.4, 1.1, 5, rnd());
      fillInk(ctx, i === 1 ? '#c9a6ff' : '#ffffff', '#5a3a6a', 0.6);
    }
    for (let i = 0; i < 2; i += 1) {
      const px = x + (i === 0 ? -6 : 5);
      const py = y + 1;
      ellipsePath(ctx, px, py, 4.6, 3.4, 0.2);
      fillInk(ctx, '#c8955a', '#4a2a0c', 1);
      shine(ctx, px - 1.4, py - 1.2, 1.5, 0.8, 0.6, 0);
    }
  }
}

function drawCorn(ctx: Ctx, x: number, y: number, stage: CropStage, rnd: () => number): void {
  const h = stage === 3 ? 34 + rnd() * 4 : 20 + rnd() * 4;
  // stalk
  ctx.beginPath();
  ctx.moveTo(x - 1.6, y);
  ctx.lineTo(x - 1, y - h);
  ctx.lineTo(x + 1, y - h);
  ctx.lineTo(x + 1.6, y);
  ctx.closePath();
  fillInk(ctx, '#5aa83a', '#1a420c', 0.9);
  for (let i = 0; i < 3; i += 1) {
    const ly = y - h * (0.3 + i * 0.22);
    const side = i % 2 === 0 ? -1 : 1;
    leafPath(ctx, x, ly, -Math.PI / 2 + side * 1.0, 14 + rnd() * 3, 2.6, side * 0.5);
    fillInk(ctx, '#6cc444', '#1a420c', 0.9);
  }
  if (stage === 3) {
    // cob in its husk
    const cy = y - h * 0.55;
    ellipsePath(ctx, x + 4, cy, 3.4, 7.5, 0.25);
    fillInk(ctx, '#ffd23a', '#7a5408', 1);
    ctx.beginPath();
    for (let k = -2; k <= 2; k += 1) {
      ctx.moveTo(x + 2 + k * 0.4, cy - 5 + k);
      ctx.lineTo(x + 6 + k * 0.4, cy - 4 + k);
    }
    ctx.lineWidth = 0.6;
    ctx.strokeStyle = '#c99a14';
    ctx.stroke();
    leafPath(ctx, x + 2, cy + 6, -Math.PI / 2 + 0.3, 12, 2.6, 0.2);
    fillInk(ctx, '#86d44e', '#1a420c', 0.8);
    // tassel
    ctx.beginPath();
    for (let k = -1; k <= 1; k += 1) {
      ctx.moveTo(x, y - h);
      ctx.lineTo(x + k * 4, y - h - 6);
    }
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = '#e8c45a';
    ctx.stroke();
  }
}

function drawPumpkinPlant(ctx: Ctx, x: number, y: number, stage: CropStage, rnd: () => number): void {
  // broad leaves
  const leaves = stage === 3 ? 3 : 4;
  for (let i = 0; i < leaves; i += 1) {
    const a = -Math.PI / 2 + (i / Math.max(1, leaves - 1) - 0.5) * 2.6;
    const lx = x + Math.cos(a) * 6;
    const ly = y - 3 + Math.sin(a) * 3;
    blobPath(ctx, lx, ly, 6.5, 4.6, rnd, 7, 0.18);
    fillInk(ctx, i % 2 === 0 ? '#4c9e30' : '#62b83a', '#173f0c', 0.9);
  }
  if (stage === 3) {
    const py = y - 4;
    const w = 11 + rnd() * 2;
    const h = 8.5;
    for (const [ox, f] of [
      [-w * 0.45, 0.62],
      [w * 0.45, 0.62],
      [0, 0.75],
    ] as Array<[number, number]>) {
      ellipsePath(ctx, x + ox * 0.7, py, w * f, h);
      fillInk(ctx, ox === 0 ? '#ff9a2e' : '#e9781c', '#5a2604', 1.1);
    }
    shine(ctx, x - 3, py - 4, 2.6, 1.4, 0.7, -0.3);
    ctx.beginPath();
    ctx.moveTo(x, py - h + 1);
    ctx.quadraticCurveTo(x + 1, py - h - 4, x + 3.5, py - h - 4.5);
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = '#5a7a1c';
    ctx.stroke();
  }
}

export function drawPlot(ctx: Ctx, cropId: CropId | undefined, stage: CropStage, rot: RotationStep = 0): void {
  const pen = new IsoPen(ctx, rot);
  const soilTop = ctx.createLinearGradient(0, -32, 0, 32);
  soilTop.addColorStop(0, '#9a6638');
  soilTop.addColorStop(1, '#7e5029');
  groundPad(pen, 0.93, 0.18, 0.2, soilTop, '#5a3518', '#2e1a0a');
  // furrows along local x
  const rows = [-0.66, -0.22, 0.22, 0.66];
  for (const rz of rows) {
    const a = pen.P(-0.78, rz - 0.13, 0);
    const b = pen.P(0.78, rz - 0.13, 0);
    const c = pen.P(0.78, rz + 0.13, 0);
    const d = pen.P(-0.78, rz + 0.13, 0);
    smoothClosed(ctx, [a, b, c, d]);
    ctx.fillStyle = '#a8713f';
    ctx.fill();
    // groove shadow on the near side of every ridge
    ctx.beginPath();
    const g0 = pen.P(-0.8, rz + 0.17, 0);
    const g1 = pen.P(0.8, rz + 0.17, 0);
    ctx.moveTo(g0[0], g0[1]);
    ctx.lineTo(g1[0], g1[1]);
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = 'rgba(60,32,12,0.55)';
    ctx.stroke();
    ctx.beginPath();
    const h0 = pen.P(-0.7, rz - 0.06, 0);
    const h1 = pen.P(0.7, rz - 0.06, 0);
    ctx.moveTo(h0[0], h0[1]);
    ctx.lineTo(h1[0], h1[1]);
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = 'rgba(214,164,104,0.6)';
    ctx.stroke();
  }
  // a few clods
  const rnd = mulberry32(31 + (cropId ? cropId.length * 7 : 0) + stage);
  for (let i = 0; i < 7; i += 1) {
    const [x, y] = pen.P((rnd() - 0.5) * 1.6, (rnd() - 0.5) * 1.6, 0);
    ellipsePath(ctx, x, y, 1.8, 1.1);
    ctx.fillStyle = 'rgba(70,40,16,0.6)';
    ctx.fill();
  }
  if (!cropId || stage === 0) return;
  const plants: Array<{ x: number; y: number; d: number }> = [];
  if (cropId === 'pumpkin' && stage >= 2) {
    for (const lx of [-0.45, 0.45]) {
      for (const lz of [-0.45, 0.45]) {
        const [x, y] = pen.P(lx, lz, 0.02);
        plants.push({ x, y, d: pen.depth(lx, lz) });
      }
    }
  } else {
    for (const rz of rows) {
      for (const lx of [-0.55, 0, 0.55]) {
        const [x, y] = pen.P(lx, rz, 0.03);
        plants.push({ x, y, d: pen.depth(lx, rz) });
      }
    }
  }
  plants.sort((a, b) => a.d - b.d);
  const prnd = mulberry32(7 + stage * 13 + cropId.length);
  for (const p of plants) {
    if (stage === 1) {
      drawSprout(ctx, p.x, p.y, cropId === 'pumpkin' || cropId === 'corn' ? 1.15 : 1);
      continue;
    }
    switch (cropId) {
      case 'wheat':
        drawWheat(ctx, p.x, p.y, stage, prnd);
        break;
      case 'potato':
        drawPotato(ctx, p.x, p.y, stage, prnd);
        break;
      case 'corn':
        drawCorn(ctx, p.x, p.y, stage, prnd);
        break;
      case 'pumpkin':
        drawPumpkinPlant(ctx, p.x, p.y, stage, prnd);
        break;
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Worker yards
// ---------------------------------------------------------------------------------------------

function drawLounger(pen: IsoPen, lx: number, lz: number, fabricA: string, fabricB: string): Part[] {
  const ctx = pen.ctx;
  const parts: Part[] = [];
  // lounger runs along local z, backrest at -z
  parts.push({
    d: pen.depth(lx, lz),
    draw: () => {
      const L = 0.42;
      const Wd = 0.2;
      // legs
      for (const [ox, oz] of [
        [-Wd, -L],
        [Wd, -L],
        [-Wd, L],
        [Wd, L],
      ]) {
        const a = pen.P(lx + ox, lz + oz, 0);
        const b = pen.P(lx + ox, lz + oz, 0.2);
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.lineWidth = 2;
        ctx.strokeStyle = WOOD_DARK;
        ctx.stroke();
      }
      // seat (flat part) and backrest (raised)
      const seat: Pt[] = [
        pen.P(lx - Wd, lz - 0.05, 0.22),
        pen.P(lx + Wd, lz - 0.05, 0.22),
        pen.P(lx + Wd, lz + L, 0.2),
        pen.P(lx - Wd, lz + L, 0.2),
      ];
      const back: Pt[] = [
        pen.P(lx - Wd, lz - L - 0.08, 0.62),
        pen.P(lx + Wd, lz - L - 0.08, 0.62),
        pen.P(lx + Wd, lz - 0.05, 0.22),
        pen.P(lx - Wd, lz - 0.05, 0.22),
      ];
      polyPath(ctx, back);
      fillInk(ctx, fabricA, WOOD_DARK, 1.4);
      polyPath(ctx, seat);
      fillInk(ctx, fabricA, WOOD_DARK, 1.4);
      // stripes
      ctx.save();
      polyPath(ctx, back);
      ctx.clip();
      for (let i = -2; i <= 2; i += 1) {
        const s0 = pen.P(lx + i * 0.09, lz - L - 0.1, 0.65);
        const s1 = pen.P(lx + i * 0.09, lz - 0.04, 0.2);
        ctx.beginPath();
        ctx.moveTo(s0[0], s0[1]);
        ctx.lineTo(s1[0], s1[1]);
        ctx.lineWidth = 3;
        ctx.strokeStyle = fabricB;
        ctx.stroke();
      }
      ctx.restore();
      ctx.save();
      polyPath(ctx, seat);
      ctx.clip();
      for (let i = -2; i <= 2; i += 1) {
        const s0 = pen.P(lx + i * 0.09, lz - 0.06, 0.22);
        const s1 = pen.P(lx + i * 0.09, lz + L + 0.02, 0.2);
        ctx.beginPath();
        ctx.moveTo(s0[0], s0[1]);
        ctx.lineTo(s1[0], s1[1]);
        ctx.lineWidth = 3;
        ctx.strokeStyle = fabricB;
        ctx.stroke();
      }
      ctx.restore();
    },
  });
  // umbrella behind the lounger
  const ux = lx + 0.34;
  const uz = lz - 0.42;
  parts.push({
    d: pen.depth(ux, uz) - 0.2,
    draw: () => {
      const base = pen.P(ux, uz, 0);
      const top = pen.P(ux, uz, 1.55);
      ctx.beginPath();
      ctx.moveTo(base[0], base[1]);
      ctx.lineTo(top[0], top[1]);
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = '#efe6d2';
      ctx.stroke();
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = '#5a4a30';
      ctx.stroke();
      // canopy: scalloped cone seen from above
      const cx = top[0];
      const cy = top[1] + 6;
      const R = 30;
      const n = 8;
      for (let i = 0; i < n; i += 1) {
        const a0 = (i / n) * TAU;
        const a1 = ((i + 1) / n) * TAU;
        ctx.beginPath();
        ctx.moveTo(cx, cy - 12);
        ctx.lineTo(cx + Math.cos(a0) * R, cy + Math.sin(a0) * R * 0.45);
        ctx.quadraticCurveTo(
          cx + Math.cos((a0 + a1) / 2) * R * 0.92,
          cy + Math.sin((a0 + a1) / 2) * R * 0.45 + 3,
          cx + Math.cos(a1) * R,
          cy + Math.sin(a1) * R * 0.45,
        );
        ctx.closePath();
        const lit = Math.cos((a0 + a1) / 2 + 2.2) * 0.5 + 0.5;
        const col = i % 2 === 0 ? fabricA : fabricB;
        fillInk(ctx, shade(col, (lit - 0.5) * 0.3), inkOf(fabricA), 1.1);
      }
      ellipsePath(ctx, cx, cy - 12, 2.6, 2);
      fillInk(ctx, '#ffffff', '#5a4a30', 0.9);
    },
  });
  return parts;
}

function drawPallet(pen: IsoPen, px: number, pz: number): void {
  pen.box(px - 0.3, pz - 0.26, px + 0.3, pz + 0.26, 0.02, 0.09, boxColors(WOOD_LIGHT, 0.1, 0.25), 1);
}

function drawLogPile(pen: IsoPen, px: number, pz: number, items: StationStoredItem[]): void {
  drawPallet(pen, px, pz);
  const slots: Array<[number, number]> = [
    [-0.12, 0.19],
    [0.12, 0.19],
    [0, 0.37],
  ];
  // back log first so the near one overlaps it
  const order = [0, 1, 2];
  for (const i of order) {
    const it = items[i];
    if (!it) continue;
    const [oz, y] = slots[i];
    const tropical = it.res === 'tropicalWood';
    pen.log(px - 0.26, pz + oz, px + 0.26, pz + oz, y, 0.1, tropical ? '#b86d2c' : '#8a5428', tropical ? '#f0c27a' : '#e0b277', 1);
  }
  const top = items[2] ?? items[1] ?? items[0];
  if (top && top.bonusLeaves) {
    const [x, y] = pen.P(px, pz, items.length >= 3 ? 0.5 : 0.32);
    const ctx = pen.ctx;
    for (let i = 0; i < 3; i += 1) {
      leafPath(ctx, x - 2, y, -Math.PI / 2 + (i - 1) * 0.8, 14, 3.4, (i - 1) * 0.3);
      fillInk(ctx, i === 1 ? '#6cc444' : '#4fa832', '#173f0c', 1);
    }
  }
}

function drawStonePile(pen: IsoPen, px: number, pz: number, items: StationStoredItem[]): void {
  drawPallet(pen, px, pz);
  const slots: Array<[number, number, number]> = [
    [-0.13, 0.0, 0.09],
    [0.13, 0.02, 0.09],
    [0.0, -0.02, 0.27],
  ];
  for (let i = 0; i < 3; i += 1) {
    if (!items[i]) continue;
    const [ox, oz, y] = slots[i];
    const b = 0.13;
    pen.box(px + ox - b, pz + oz - b, px + ox + b, pz + oz + b, y, y + 0.18, boxColors('#a9b2b8', 0.2, 0.28), 1.1);
  }
}

function drawStump(pen: IsoPen, lx: number, lz: number): void {
  pen.cylinder(lx, lz, 0.2, 0, 0.3, '#7a4a22', '#e3b77a');
  const ctx = pen.ctx;
  const [cx, cy] = pen.P(lx, lz, 0.3);
  // rings
  ellipsePath(ctx, cx, cy, 6, 3);
  ctx.lineWidth = 0.8;
  ctx.strokeStyle = '#b07e45';
  ctx.stroke();
  // axe stuck in it
  ctx.beginPath();
  ctx.moveTo(cx + 2, cy - 1);
  ctx.lineTo(cx + 14, cy - 22);
  ctx.lineWidth = 3.6;
  ctx.strokeStyle = '#3a210c';
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#d9a35c';
  ctx.stroke();
  polyPath(ctx, [
    [cx - 6, cy - 4],
    [cx + 4, cy - 6],
    [cx + 5, cy + 1],
    [cx - 5, cy + 2],
  ]);
  fillInk(ctx, '#c9d3d9', '#2a3238', 1.1);
}

function drawShed(pen: IsoPen, lx: number, lz: number, size: number, wall: string, roof: string, icon: 'axe' | 'pick'): Part {
  return {
    d: pen.depth(lx, lz),
    draw: () => {
      const h = size / 2;
      const ctx = pen.ctx;
      pen.box(lx - h, lz - h, lx + h, lz + h, 0.04, 0.95, { top: shade(wall, 0.15), left: wall, right: shade(wall, -0.22) }, 1.3);
      // plank / stone courses on both visible walls
      const isStone = icon === 'pick';
      for (const face of [
        [pen.P(lx - h, lz + h, 0.04), pen.P(lx + h, lz + h, 0.04), pen.P(lx + h, lz + h, 0.95), pen.P(lx - h, lz + h, 0.95)],
        [pen.P(lx + h, lz - h, 0.04), pen.P(lx + h, lz + h, 0.04), pen.P(lx + h, lz + h, 0.95), pen.P(lx + h, lz - h, 0.95)],
      ]) {
        polyPath(ctx, face);
        textureFill(ctx, isStone ? 'stone' : 'sand', isStone ? 0.75 : 0.5, lx * 40, lz * 30);
      }
      const courses = isStone ? 4 : 6;
      ctx.save();
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = isStone ? 'rgba(50,46,40,0.4)' : 'rgba(80,40,12,0.42)';
      ctx.beginPath();
      for (let k = 1; k < courses; k += 1) {
        const y = 0.04 + (k / courses) * 0.91;
        for (const [a0, a1] of [
          [pen.P(lx - h, lz + h, y), pen.P(lx + h, lz + h, y)],
          [pen.P(lx + h, lz - h, y), pen.P(lx + h, lz + h, y)],
        ]) {
          ctx.moveTo(a0[0], a0[1]);
          ctx.lineTo(a1[0], a1[1]);
        }
        if (isStone) {
          // staggered joints between the stones of each course
          const y0 = 0.04 + ((k - 1) / courses) * 0.91;
          for (let j = 1; j < 4; j += 1) {
            const u = (j + (k % 2) * 0.5) / 4;
            if (u >= 1) continue;
            const ta = pen.P(lx - h + u * size, lz + h, y0);
            const tb = pen.P(lx - h + u * size, lz + h, y);
            const sa = pen.P(lx + h, lz - h + u * size, y0);
            const sb = pen.P(lx + h, lz - h + u * size, y);
            ctx.moveTo(ta[0], ta[1]);
            ctx.lineTo(tb[0], tb[1]);
            ctx.moveTo(sa[0], sa[1]);
            ctx.lineTo(sb[0], sb[1]);
          }
        }
      }
      ctx.stroke();
      // shade under the eaves along the top of both walls
      for (const pts of [
        [pen.P(lx - h, lz + h, 0.95), pen.P(lx + h, lz + h, 0.95), pen.P(lx + h, lz + h, 0.8), pen.P(lx - h, lz + h, 0.8)],
        [pen.P(lx + h, lz - h, 0.95), pen.P(lx + h, lz + h, 0.95), pen.P(lx + h, lz + h, 0.8), pen.P(lx + h, lz - h, 0.8)],
      ]) {
        polyPath(ctx, pts);
        ctx.fillStyle = 'rgba(40,20,5,0.22)';
        ctx.fill();
      }
      // corner posts (timber) or corner stones
      for (const [cx, cz] of [
        [lx - h, lz + h],
        [lx + h, lz + h],
        [lx + h, lz - h],
      ]) {
        const a = pen.P(cx, cz, 0.04);
        const b = pen.P(cx, cz, 0.95);
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.lineWidth = isStone ? 2.4 : 2.6;
        ctx.strokeStyle = isStone ? shade(wall, 0.18) : shade(wall, -0.32);
        ctx.stroke();
      }
      ctx.restore();
      // door on the local +z face (only when it faces the viewer)
      const [fx, fz] = pen.w(0, 1);
      if (fx + fz > 0) {
        const d0 = pen.P(lx - 0.16, lz + h, 0.04);
        const d1 = pen.P(lx + 0.16, lz + h, 0.04);
        const d2 = pen.P(lx + 0.16, lz + h, 0.62);
        const d3 = pen.P(lx - 0.16, lz + h, 0.62);
        polyPath(ctx, [d0, d1, d2, d3]);
        fillInk(ctx, '#5a3216', '#2a1406', 1.2);
        ellipsePath(ctx, d1[0] - 3, (d1[1] + d2[1]) / 2, 1.2, 1.2);
        ctx.fillStyle = '#f2c24a';
        ctx.fill();
      }
      pen.gableRoof(lx - h - 0.1, lz - h - 0.1, lx + h + 0.1, lz + h + 0.1, 0.92, 1.55, true, roof, shade(wall, 0.1), 1.4);
      // round sign with the tool on the local +x face
      const [sx, sz] = pen.w(1, 0);
      const signFace = sx + sz > 0 ? 1 : -1;
      const [px, py] = pen.P(lx + h * signFace, lz, 0.62);
      ellipsePath(ctx, px, py, 7, 7);
      fillInk(ctx, '#f6e7c1', '#3a2410', 1.3);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(-0.6);
      ctx.beginPath();
      ctx.moveTo(0, 5);
      ctx.lineTo(0, -4);
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = '#7a4a22';
      ctx.stroke();
      if (icon === 'axe') {
        polyPath(ctx, [
          [0, -5],
          [4.5, -6],
          [4.5, -1],
          [0, -2],
        ]);
      } else {
        ctx.beginPath();
        ctx.moveTo(-5, -3);
        ctx.quadraticCurveTo(0, -7, 5, -3);
        ctx.lineTo(0, -4.5);
        ctx.closePath();
      }
      fillInk(ctx, '#8d9aa3', '#2a3238', 0.8);
      ctx.restore();
    },
  };
}

function yardItems(items: StationStoredItem[], pile: number): StationStoredItem[] {
  return items.slice(pile * 3, pile * 3 + 3);
}

export function drawLumberYard(ctx: Ctx, rot: RotationStep, items: StationStoredItem[]): void {
  const pen = new IsoPen(ctx, rot);
  const rnd = mulberry32(51);
  const dirt = ctx.createLinearGradient(0, -48, 0, 48);
  dirt.addColorStop(0, '#b98149');
  dirt.addColorStop(1, '#9c6a38');
  groundPad(pen, 1.42, 0.35, 0.09, dirt, '#6e4520', '#2c1808');
  // wood chips and sawdust
  for (let i = 0; i < 26; i += 1) {
    const [x, y] = pen.P((rnd() - 0.5) * 2.5, (rnd() - 0.5) * 2.5, 0);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rnd() * TAU);
    ctx.fillStyle = rnd() < 0.5 ? '#e8c38a' : '#7a4c24';
    ctx.fillRect(-2.2, -0.8, 4.4, 1.6);
    ctx.restore();
  }
  const parts: Part[] = [];
  parts.push(drawShed(pen, -0.82, -0.82, 1.08, '#c58a4a', '#b5532c', 'axe'));
  parts.push({ d: pen.depth(0.5, -1.0), draw: () => drawStump(pen, 0.5, -1.0) });
  parts.push({
    d: pen.depth(-1.05, 0.05),
    draw: () => {
      pen.box(-1.25, -0.15, -0.85, 0.25, 0.04, 0.42, boxColors(PLANK, 0.16, 0.25), 1.2);
      const ctx2 = pen.ctx;
      const a = pen.P(-1.25, 0.25, 0.23);
      const b = pen.P(-0.85, 0.25, 0.23);
      ctx2.beginPath();
      ctx2.moveTo(a[0], a[1]);
      ctx2.lineTo(b[0], b[1]);
      ctx2.lineWidth = 1;
      ctx2.strokeStyle = 'rgba(70,35,10,0.5)';
      ctx2.stroke();
    },
  });
  PILE_OFFSETS.forEach(([px, pz], p) => {
    parts.push({ d: pen.depth(px, pz), draw: () => drawLogPile(pen, px, pz, yardItems(items, p)) });
  });
  parts.push(...drawLounger(pen, LOUNGER_LOCAL_X, LOUNGER_LOCAL_Z, '#ff8a2a', '#fff4dc'));
  paintParts(parts);
}

export function drawStoneYard(ctx: Ctx, rot: RotationStep, items: StationStoredItem[]): void {
  const pen = new IsoPen(ctx, rot);
  const rnd = mulberry32(77);
  const paving = ctx.createLinearGradient(0, -48, 0, 48);
  paving.addColorStop(0, '#c9bfae');
  paving.addColorStop(1, '#ab9f8c');
  groundPad(pen, 1.42, 0.35, 0.09, paving, '#7a6e5c', '#2c2418');
  // flagstones
  for (let gx = -1; gx <= 1; gx += 1) {
    for (let gz = -1; gz <= 1; gz += 1) {
      for (let k = 0; k < 2; k += 1) {
        const cx = gx * 0.9 + (k - 0.5) * 0.42 + (rnd() - 0.5) * 0.12;
        const cz = gz * 0.9 + (rnd() - 0.5) * 0.3;
        const s = 0.17 + rnd() * 0.05;
        const pts: Pt[] = [];
        for (let i = 0; i < 6; i += 1) {
          const a = (i / 6) * TAU + rnd() * 0.4;
          pts.push(pen.P(cx + Math.cos(a) * s, cz + Math.sin(a) * s, 0));
        }
        smoothClosed(ctx, pts);
        fillInk(ctx, mixHex('#d8cfbf', '#bfb3a0', rnd()), 'rgba(70,58,40,0.55)', 0.9);
      }
    }
  }
  const parts: Part[] = [];
  parts.push(drawShed(pen, -0.82, -0.82, 1.08, '#a8a196', '#5b6b7a', 'pick'));
  // work stone with a chisel
  parts.push({
    d: pen.depth(0.5, -1.0),
    draw: () => {
      pen.box(0.3, -1.2, 0.7, -0.8, 0.04, 0.22, boxColors(WOOD, 0.15, 0.25), 1.1);
      const [x, y] = pen.P(0.5, -1.0, 0.22);
      const r2 = mulberry32(9);
      blobPath(ctx, x, y - 8, 13, 10, r2, 8, 0.15);
      const g = ctx.createLinearGradient(x - 12, y - 18, x + 10, y);
      g.addColorStop(0, '#d5dbdf');
      g.addColorStop(1, '#7f8a92');
      fillInk(ctx, g, '#2a3238', 1.2);
      ctx.beginPath();
      ctx.moveTo(x + 6, y - 12);
      ctx.lineTo(x + 16, y - 24);
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#3a210c';
      ctx.stroke();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = '#c9d3d9';
      ctx.stroke();
    },
  });
  // cart wheel leaning on the shed side
  parts.push({
    d: pen.depth(-1.1, 0.1),
    draw: () => {
      const [x, y] = pen.P(-1.12, 0.1, 0.32);
      ellipsePath(ctx, x, y, 9, 12, 0.3);
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#7a4a22';
      ctx.stroke();
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#2c1606';
      ctx.stroke();
      ctx.beginPath();
      for (let i = 0; i < 4; i += 1) {
        const a = (i / 4) * Math.PI;
        ctx.moveTo(x - Math.cos(a) * 8, y - Math.sin(a) * 11);
        ctx.lineTo(x + Math.cos(a) * 8, y + Math.sin(a) * 11);
      }
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = '#a06a34';
      ctx.stroke();
    },
  });
  PILE_OFFSETS.forEach(([px, pz], p) => {
    parts.push({ d: pen.depth(px, pz), draw: () => drawStonePile(pen, px, pz, yardItems(items, p)) });
  });
  parts.push(...drawLounger(pen, LOUNGER_LOCAL_X, LOUNGER_LOCAL_Z, '#3aa0e8', '#eaf6ff'));
  paintParts(parts);
}

// ---------------------------------------------------------------------------------------------
// Field kitchen
// ---------------------------------------------------------------------------------------------

export type KitchenStatus = 'idle' | 'cooking' | 'ready';

export function drawKitchen(ctx: Ctx, rot: RotationStep, status: KitchenStatus, dish?: FoodId): void {
  const pen = new IsoPen(ctx, rot);
  pen.box(-0.95, -0.95, 0.95, 0.95, 0, 0.16, boxColors('#b9ad98', 0.12, 0.26), 1.3);
  // flagstones on the plinth
  const rnd = mulberry32(5);
  for (let i = 0; i < 10; i += 1) {
    const [x, y] = pen.P((rnd() - 0.5) * 1.6, (rnd() - 0.5) * 1.6, 0.16);
    ellipsePath(ctx, x, y, 6 + rnd() * 3, 3 + rnd() * 1.5);
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = 'rgba(80,66,48,0.45)';
    ctx.stroke();
  }
  const parts: Part[] = [];
  // cook-house
  parts.push({
    d: pen.depth(-0.48, -0.5),
    draw: () => {
      pen.box(-1.0, -1.0, 0.05, -0.05, 0.16, 1.12, { top: '#f6ead0', left: '#f0dfbd', right: '#d3bf98' }, 1.3);
      // timber frame on the visible faces
      ctx.save();
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = '#7c4a22';
      const posts: Array<[number, number]> = [
        [-1.0, -0.05],
        [-0.48, -0.05],
        [0.05, -0.05],
        [0.05, -0.55],
        [0.05, -1.0],
      ];
      for (const [px, pz] of posts) {
        const a = pen.P(px, pz, 0.16);
        const b = pen.P(px, pz, 1.12);
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.stroke();
      }
      ctx.restore();
      // door + window (only when the front faces the viewer)
      const [fx, fz] = pen.w(0, 1);
      if (fx + fz > 0) {
        const d0 = pen.P(-0.36, -0.05, 0.16);
        const d1 = pen.P(-0.06, -0.05, 0.16);
        const d2 = pen.P(-0.06, -0.05, 0.78);
        const d3 = pen.P(-0.36, -0.05, 0.78);
        polyPath(ctx, [d0, d1, d2, d3]);
        fillInk(ctx, '#6b3a18', '#2a1406', 1.2);
        const w0 = pen.P(-0.86, -0.05, 0.5);
        const w1 = pen.P(-0.62, -0.05, 0.5);
        const w2 = pen.P(-0.62, -0.05, 0.82);
        const w3 = pen.P(-0.86, -0.05, 0.82);
        polyPath(ctx, [w0, w1, w2, w3]);
        fillInk(ctx, '#ffd98a', '#3a2410', 1.2);
      }
      pen.gableRoof(-1.1, -1.1, 0.15, 0.05, 1.08, 1.72, true, '#d2452e', '#f6ead0', 1.4);
      // chimney
      pen.cylinder(KITCHEN_CHIMNEY[0], KITCHEN_CHIMNEY[1], 0.12, 1.3, KITCHEN_CHIMNEY[2], '#8a8278', '#4a443e');
    },
  });
  // stone oven
  parts.push({
    d: pen.depth(0.5, -0.45),
    draw: () => {
      pen.cylinder(0.5, -0.45, 0.36, 0.16, 0.42, '#7d756b', '#9a9184');
      const [cx, cy] = pen.P(0.5, -0.45, 0.42);
      ctx.beginPath();
      ctx.ellipse(cx, cy, 22, 11, 0, 0, Math.PI);
      ctx.ellipse(cx, cy, 22, 26, 0, Math.PI, 0);
      ctx.closePath();
      const g = ctx.createRadialGradient(cx - 8, cy - 16, 2, cx, cy - 6, 28);
      g.addColorStop(0, '#d9d0c2');
      g.addColorStop(0.6, '#a59a8a');
      g.addColorStop(1, '#7a7064');
      fillInk(ctx, g, '#2f2a24', 1.4);
      // bricks
      ctx.beginPath();
      for (let k = 0; k < 3; k += 1) {
        ctx.moveTo(cx - 20 + k * 3, cy - 6 - k * 6);
        ctx.quadraticCurveTo(cx, cy - 12 - k * 7, cx + 20 - k * 3, cy - 6 - k * 6);
      }
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = 'rgba(60,50,40,0.45)';
      ctx.stroke();
      // mouth facing the viewer
      const glow = status === 'cooking';
      ctx.beginPath();
      ctx.moveTo(cx - 8, cy + 6);
      ctx.lineTo(cx - 8, cy - 2);
      ctx.quadraticCurveTo(cx, cy - 12, cx + 8, cy - 2);
      ctx.lineTo(cx + 8, cy + 6);
      ctx.closePath();
      if (glow) {
        const fg = ctx.createRadialGradient(cx, cy + 2, 1, cx, cy, 10);
        fg.addColorStop(0, '#fff4a0');
        fg.addColorStop(0.5, '#ffb02e');
        fg.addColorStop(1, '#e0480f');
        fillInk(ctx, fg, '#3a1406', 1.3);
      } else {
        fillInk(ctx, '#2e2620', '#1a1410', 1.3);
      }
      shine(ctx, cx - 9, cy - 17, 5, 2.5, 0.5, -0.4);
    },
  });
  // firewood
  parts.push({
    d: pen.depth(0.82, -0.88),
    draw: () => {
      pen.log(0.62, -0.92, 0.95, -0.92, 0.25, 0.08, '#8a5428', '#e0b277', 1);
      pen.log(0.62, -0.76, 0.95, -0.76, 0.25, 0.08, '#8a5428', '#e0b277', 1);
      pen.log(0.62, -0.84, 0.95, -0.84, 0.4, 0.08, '#8a5428', '#e0b277', 1);
    },
  });
  // serving table
  parts.push({
    d: pen.depth(KITCHEN_TABLE[0], KITCHEN_TABLE[1]),
    draw: () => {
      const [tx, tz] = [KITCHEN_TABLE[0], KITCHEN_TABLE[1]];
      for (const [ox, oz] of [
        [-0.36, -0.18],
        [0.36, -0.18],
        [-0.36, 0.18],
        [0.36, 0.18],
      ]) {
        const a = pen.P(tx + ox, tz + oz, 0.16);
        const b = pen.P(tx + ox, tz + oz, 0.58);
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = WOOD_DARK;
        ctx.stroke();
      }
      pen.box(tx - 0.42, tz - 0.24, tx + 0.42, tz + 0.24, 0.56, 0.64, boxColors(WOOD_LIGHT, 0.12, 0.25), 1.2);
      if (status === 'ready') {
        const [px, py] = pen.P(tx, tz, 0.64);
        ellipsePath(ctx, px, py, 12, 6);
        fillInk(ctx, '#ffffff', '#5a4a3a', 1.1);
        const col = dish ? RESOURCE_META[dish].color : '#c98a3d';
        ctx.beginPath();
        ctx.ellipse(px, py - 1, 9, 4.5, 0, 0, Math.PI);
        ctx.ellipse(px, py - 1, 9, 8, 0, Math.PI, 0);
        ctx.closePath();
        fillInk(ctx, col, inkOf(col), 1.1);
        shine(ctx, px - 3, py - 5, 3, 1.5, 0.7, -0.3);
      } else {
        // bowls and a ladle
        const [px, py] = pen.P(tx - 0.12, tz, 0.64);
        ellipsePath(ctx, px, py - 2, 6, 3.4);
        fillInk(ctx, '#d9a35c', '#5a3216', 1);
        const [qx, qy] = pen.P(tx + 0.18, tz + 0.02, 0.64);
        ellipsePath(ctx, qx, qy - 1, 4.5, 2.4);
        fillInk(ctx, '#f3ead8', '#5a4a3a', 1);
      }
    },
  });
  paintParts(parts);
}

// ---------------------------------------------------------------------------------------------
// Scaffolding (anything under construction)
// ---------------------------------------------------------------------------------------------

export function drawScaffold(ctx: Ctx, w: number, d: number, stage: number, maxStages: number): void {
  const pen = new IsoPen(ctx, 0);
  const hw = w / 2 - 0.08;
  const hd = d / 2 - 0.08;
  // trampled dirt
  const dirt = ctx.createLinearGradient(0, -32, 0, 32);
  dirt.addColorStop(0, '#b48553');
  dirt.addColorStop(1, '#9a6c3e');
  groundPad(pen, Math.min(hw, hd) + 0.04, 0.3, 0.05, dirt, '#6e4520', '#2c1808');
  // deck
  pen.box(-hw * 0.92, -hd * 0.92, hw * 0.92, hd * 0.92, 0.08, 0.2, boxColors(PLANK, 0.18, 0.28), 1.2);
  ctx.save();
  ctx.lineWidth = 0.9;
  ctx.strokeStyle = 'rgba(80,40,12,0.5)';
  for (let k = -3; k <= 3; k += 1) {
    const x = (k / 3.6) * hw;
    const a = pen.P(x, -hd * 0.92, 0.2);
    const b = pen.P(x, hd * 0.92, 0.2);
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.stroke();
  }
  ctx.restore();
  const ratio = Math.max(0, Math.min(1, stage / Math.max(1, maxStages)));
  const corners: Array<[number, number]> = [
    [-hw * 0.84, -hd * 0.84],
    [hw * 0.84, -hd * 0.84],
    [-hw * 0.84, hd * 0.84],
    [hw * 0.84, hd * 0.84],
  ];
  const poleH = 1.7;
  const drawPole = (x: number, z: number) => {
    const a = pen.P(x, z, 0.2);
    const b = pen.P(x, z, poleH);
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#3a210c';
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.strokeStyle = WOOD;
    ctx.stroke();
  };
  const brace = (x0: number, z0: number, y0: number, x1: number, z1: number, y1: number) => {
    const a = pen.P(x0, z0, y0);
    const b = pen.P(x1, z1, y1);
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.lineWidth = 3.4;
    ctx.strokeStyle = '#3a210c';
    ctx.stroke();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = WOOD_LIGHT;
    ctx.stroke();
  };
  if (stage >= 1) {
    // back poles first
    drawPole(corners[0][0], corners[0][1]);
    drawPole(corners[1][0], corners[1][1]);
    drawPole(corners[2][0], corners[2][1]);
    const wallH = 0.25 + ratio * 0.75;
    pen.box(-hw * 0.7, -hd * 0.7, hw * 0.7, hd * 0.7, 0.2, 0.2 + wallH, { top: '#e8d8b0', left: '#f2e4c4', right: '#d4c098' }, 1.3);
    // unfinished brick rows
    ctx.save();
    ctx.lineWidth = 0.9;
    ctx.strokeStyle = 'rgba(110,80,40,0.5)';
    for (let k = 1; k < 4; k += 1) {
      const y = 0.2 + (wallH * k) / 4;
      const a = pen.P(-hw * 0.7, hd * 0.7, y);
      const b = pen.P(hw * 0.7, hd * 0.7, y);
      const c = pen.P(hw * 0.7, -hd * 0.7, y);
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.lineTo(c[0], c[1]);
      ctx.stroke();
    }
    ctx.restore();
    drawPole(corners[3][0], corners[3][1]);
    // cross braces on the two faces we see
    brace(corners[2][0], corners[2][1], 0.3, corners[3][0], corners[3][1], poleH - 0.2);
    brace(corners[3][0], corners[3][1], 0.3, corners[1][0], corners[1][1], poleH - 0.2);
    brace(corners[2][0], corners[2][1], poleH - 0.15, corners[3][0], corners[3][1], poleH - 0.15);
    brace(corners[3][0], corners[3][1], poleH - 0.15, corners[1][0], corners[1][1], poleH - 0.15);
  } else {
    // stage 0: planks dropped on the deck
    const rnd = mulberry32(3);
    for (let i = 0; i < 3; i += 1) {
      const oz = -0.3 + i * 0.28;
      pen.box(-hw * 0.6, oz - 0.08, hw * 0.5, oz + 0.08, 0.2 + i * 0.05, 0.27 + i * 0.05, boxColors(i % 2 ? PLANK : WOOD_LIGHT, 0.14, 0.25), 1.1);
      void rnd;
    }
  }
  if (stage >= 2) {
    // rafters
    const ridgeY = poleH + 0.6;
    brace(-hw * 0.84, -hd * 0.84, poleH, -hw * 0.84, 0, ridgeY);
    brace(-hw * 0.84, hd * 0.84, poleH, -hw * 0.84, 0, ridgeY);
    brace(hw * 0.84, -hd * 0.84, poleH, hw * 0.84, 0, ridgeY);
    brace(hw * 0.84, hd * 0.84, poleH, hw * 0.84, 0, ridgeY);
    brace(-hw * 0.84, 0, ridgeY, hw * 0.84, 0, ridgeY);
  }
  // bucket and a saw horse in front
  pen.cylinder(hw * 0.9, hd * 1.02, 0.12, 0.0, 0.24, '#8a959c', '#4a545a');
}

// ---------------------------------------------------------------------------------------------
// Sprite bounds for the composite pictures
// ---------------------------------------------------------------------------------------------

export function buildingBounds(kind: EntityKind, building: boolean): SpriteBounds {
  const fp = getEffectiveFootprint(kind, 0);
  const half = Math.max(fp.w, fp.d) / 2;
  const sideX = half * 2 * HW + 30;
  const top = building ? 150 : 90;
  return { l: -sideX, t: -top - half * HH, r: sideX, b: half * 2 * HH + 20 };
}

export function cropStageOf(cropId: CropId | undefined, plantedAt: number | undefined, now: number): CropStage {
  if (!cropId || !plantedAt) return 0;
  const def = CROPS[cropId];
  const progress = (now - plantedAt) / (def.growDurationSec * 1000);
  return progress >= 1 ? 3 : progress >= 0.45 ? 2 : 1;
}

export function kitchenStatusOf(recipe: FoodId | undefined, startedAt: number | undefined, now: number): KitchenStatus {
  if (!recipe) return 'idle';
  const ready = startedAt ? now - startedAt >= RECIPES[recipe].cookSec * 1000 : false;
  return ready ? 'ready' : 'cooking';
}
