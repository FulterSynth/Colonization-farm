/**
 * Decorations for the market's Decor tab, painted in the island's lit style: a sand path tile, a clipped
 * box hedge, a flower bed in a ring of stones, a woven wattle fence and the colony's flag.
 * Every drawing is centred on the middle of its cell on the ground (0, 0), in design px, facing left.
 */
import type { EntityKind } from '../types';
import { isoX, isoY, mulberry32, shade } from './iso';
import { ellipsePath, IsoPen, lGrad, polyPath, smoothClosed, type Ctx, type Pt, type SpriteBounds } from './paint';
import { textureFill } from './textures';

export const DECOR_VARIANTS: Partial<Record<EntityKind, number>> = {
  decor_path: 4,
  decor_hedge: 3,
  decor_flowers: 5,
  decor_fence: 1,
  decor_flag: 1,
};

export function decorBounds(kind: EntityKind): SpriteBounds {
  switch (kind) {
    case 'decor_path':
      return { l: -42, t: -26, r: 42, b: 26 };
    case 'decor_flag':
      return { l: -34, t: -150, r: 78, b: 26 };
    default:
      return { l: -44, t: -64, r: 44, b: 28 };
  }
}

/** A soft round shadow on the grass, darkest under the object and fading out (no hard edge) */
function softShade(ctx: Ctx, cx: number, cy: number, rx: number, ry: number, alpha: number): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0, `rgba(14,34,6,${alpha})`);
  g.addColorStop(0.7, `rgba(14,34,6,${alpha * 0.8})`);
  g.addColorStop(1, 'rgba(14,34,6,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** A wobbly diamond outline in local units, a little bigger than the cell so neighbours overlap */
function wobblyCell(pen: IsoPen, half: number, wobble: number, rnd: () => number, y = 0): Pt[] {
  const corners: Array<[number, number]> = [
    [-half, -half],
    [half, -half],
    [half, half],
    [-half, half],
  ];
  const pts: Pt[] = [];
  for (let i = 0; i < 4; i += 1) {
    const [ax, az] = corners[i];
    const [bx, bz] = corners[(i + 1) % 4];
    for (let j = 0; j < 4; j += 1) {
      const t = j / 4;
      // push points out or in along the edge's outward normal
      const nx = (az + bz) === 0 ? Math.sign(ax + bx) : 0;
      const nz = (ax + bx) === 0 ? Math.sign(az + bz) : 0;
      const off = j === 0 ? -wobble * 0.6 : (rnd() - 0.4) * wobble;
      pts.push(pen.P(ax + (bx - ax) * t + nx * off, az + (bz - az) * t + nz * off, y));
    }
  }
  return pts;
}

// ---------------------------------------------------------------------------------------------
// Sand path
// ---------------------------------------------------------------------------------------------

export function drawSandPath(ctx: Ctx, variant: number): void {
  const rnd = mulberry32(variant * 131 + 7);
  const pen = new IsoPen(ctx, 0);
  smoothClosed(ctx, wobblyCell(pen, 0.6, 0.04, rnd));
  ctx.fillStyle = '#d9bd7f';
  ctx.fill();
  textureFill(ctx, 'sand', 0.85, variant * 23, variant * 11);
  // trodden darker patches and a few pebbles
  for (let i = 0; i < 3; i += 1) {
    const [x, y] = pen.P((rnd() - 0.5) * 0.6, (rnd() - 0.5) * 0.6);
    ellipsePath(ctx, x, y, 7 + rnd() * 6, 3 + rnd() * 2.5);
    ctx.fillStyle = 'rgba(150,112,56,0.13)';
    ctx.fill();
  }
  for (let i = 0; i < 4 + Math.floor(rnd() * 3); i += 1) {
    const [x, y] = pen.P((rnd() - 0.5) * 0.8, (rnd() - 0.5) * 0.8);
    const r = 1.1 + rnd() * 1.3;
    ellipsePath(ctx, x + 0.4, y + 0.5, r, r * 0.62);
    ctx.fillStyle = 'rgba(90,64,30,0.35)';
    ctx.fill();
    ellipsePath(ctx, x, y, r, r * 0.62);
    ctx.fillStyle = rnd() < 0.5 ? '#bfae8e' : '#d9cdb3';
    ctx.fill();
  }
}

// ---------------------------------------------------------------------------------------------
// Box hedge
// ---------------------------------------------------------------------------------------------

export function drawHedge(ctx: Ctx, variant: number): void {
  const rnd = mulberry32(variant * 977 + 3);
  const pen = new IsoPen(ctx, 0);
  const h = 0.48;
  const H = 0.7 + variant * 0.05;
  const base = ['#3f8a2a', '#448f2c', '#3a8530'][variant % 3];
  const topC = shade(base, 0.22);
  const leftC = base;
  const rightC = shade(base, -0.24);
  // soft contact shade on the grass, a little towards the lower right (the sun is upper left)
  softShade(ctx, 4, 6, 39, 17, 0.42);
  const faceL: Pt[] = [pen.P(-h, h, 0), pen.P(h, h, 0), pen.P(h, h, H), pen.P(-h, h, H)];
  const faceR: Pt[] = [pen.P(h, -h, 0), pen.P(h, h, 0), pen.P(h, h, H), pen.P(h, -h, H)];
  const faceT: Pt[] = [pen.P(-h, -h, H), pen.P(h, -h, H), pen.P(h, h, H), pen.P(-h, h, H)];
  polyPath(ctx, faceL);
  ctx.fillStyle = lGrad(ctx, 0, faceL[3][1], 0, faceL[0][1], [
    [0, shade(leftC, 0.06)],
    [1, shade(leftC, -0.18)],
  ]);
  ctx.fill();
  textureFill(ctx, 'leaf', 0.8, variant * 17, 3);
  polyPath(ctx, faceR);
  ctx.fillStyle = lGrad(ctx, 0, faceR[3][1], 0, faceR[0][1], [
    [0, shade(rightC, 0.04)],
    [1, shade(rightC, -0.2)],
  ]);
  ctx.fill();
  textureFill(ctx, 'leaf', 0.8, variant * 29 + 40, 9);
  polyPath(ctx, faceT);
  ctx.fillStyle = lGrad(ctx, faceT[0][0], faceT[0][1], faceT[2][0], faceT[2][1], [
    [0, shade(topC, 0.1)],
    [1, topC],
  ]);
  ctx.fill();
  textureFill(ctx, 'leaf', 0.85, variant * 7 + 11, 21);
  // a leafy, softly rounded rim instead of hard box edges
  const rim = (a: Pt, b: Pt, col: string, n: number, r: number) => {
    for (let i = 0; i <= n; i += 1) {
      const t = i / n;
      const x = a[0] + (b[0] - a[0]) * t + (rnd() - 0.5) * 1.6;
      const y = a[1] + (b[1] - a[1]) * t + (rnd() - 0.5) * 1.6;
      ctx.beginPath();
      ctx.arc(x, y, r * (0.75 + rnd() * 0.5), 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
    }
  };
  // back edges of the top (silhouette), then the two front edges where the top meets the sides
  rim(faceT[0], faceT[1], shade(topC, 0.04), 7, 2.6);
  rim(faceT[3], faceT[0], shade(topC, 0.08), 7, 2.6);
  rim(faceT[3], faceT[2], shade(topC, -0.05), 7, 2.5);
  rim(faceT[2], faceT[1], shade(topC, -0.1), 7, 2.5);
  // vertical silhouette edges
  rim(faceL[0], faceL[3], shade(leftC, -0.04), 5, 2.2);
  rim(faceR[0], faceR[3], shade(rightC, -0.04), 5, 2.2);
  // re-texture the rim so the bumps read as leaves too
  ctx.beginPath();
  ctx.rect(-50, -70, 100, 100);
  textureFill(ctx, 'leaf', 0.35, 5, 5, true);
  // a few sunlit leaves on top
  for (let i = 0; i < 9; i += 1) {
    const [x, y] = pen.P((rnd() - 0.6) * 0.7, (rnd() - 0.6) * 0.7, H + 0.02);
    ellipsePath(ctx, x, y, 1.6, 1);
    ctx.fillStyle = 'rgba(210,240,140,0.55)';
    ctx.fill();
  }
}

// ---------------------------------------------------------------------------------------------
// Flower bed
// ---------------------------------------------------------------------------------------------

const BLOOMS: Array<[string, string, string]> = [
  ['#e8434a', '#ff9a9e', '#ffd23a'],
  ['#ffcf2e', '#fff3a6', '#c46a10'],
  ['#9b6be0', '#d9c4ff', '#ffe56a'],
  ['#ff86bd', '#ffd5e8', '#ffe56a'],
  ['#ffffff', '#ffffff', '#f2b51e'],
];

export function drawFlowerBed(ctx: Ctx, variant: number): void {
  const rnd = mulberry32(variant * 613 + 29);
  const pen = new IsoPen(ctx, 0);
  const [petal, petalLight, heart] = BLOOMS[variant % BLOOMS.length];
  // raised soil inside a ring of stones
  const ringH = 0.08;
  smoothClosed(ctx, wobblyCell(pen, 0.45, 0.02, rnd, 0));
  ctx.fillStyle = 'rgba(14,34,6,0.28)';
  ctx.fill();
  smoothClosed(ctx, wobblyCell(pen, 0.42, 0.02, rnd, ringH));
  ctx.fillStyle = lGrad(ctx, 0, -14, 0, 14, [
    [0, '#7a5230'],
    [1, '#5d3c20'],
  ]);
  ctx.fill();
  textureFill(ctx, 'sand', 0.7, variant * 9, 5);
  // stones around the edge, the back ones first
  const stones: Array<{ x: number; z: number; d: number }> = [];
  const n = 7;
  for (let side = 0; side < 4; side += 1) {
    for (let i = 0; i < n; i += 1) {
      const t = (i + 0.5) / n - 0.5;
      const e = 0.45;
      const [x, z] = side === 0 ? [t, -e] : side === 1 ? [e, t] : side === 2 ? [-t, e] : [-e, -t];
      stones.push({ x, z, d: x + z });
    }
  }
  stones.sort((a, b) => a.d - b.d);
  const stone = (s: { x: number; z: number }) => {
    const [x, y] = pen.P(s.x, s.z, ringH * 0.6);
    const r = 2.6 + rnd() * 1.2;
    ellipsePath(ctx, x + 0.4, y + 0.9, r, r * 0.7);
    ctx.fillStyle = 'rgba(40,30,20,0.45)';
    ctx.fill();
    ellipsePath(ctx, x, y, r, r * 0.7);
    ctx.fillStyle = lGrad(ctx, x - r, y - r, x + r, y + r, [
      [0, '#e6ded0'],
      [0.6, '#b8ad9c'],
      [1, '#8c8170'],
    ]);
    ctx.fill();
  };
  for (const s of stones) if (s.d < 0.2) stone(s);
  // leaves, then blooms back to front
  const plants: Array<{ x: number; z: number }> = [];
  for (let i = 0; i < 4; i += 1) {
    for (let j = 0; j < 4; j += 1) {
      plants.push({ x: -0.3 + i * 0.2 + (rnd() - 0.5) * 0.08, z: -0.3 + j * 0.2 + (rnd() - 0.5) * 0.08 });
    }
  }
  plants.sort((a, b) => a.x + a.z - (b.x + b.z));
  for (const p of plants) {
    const [x, y] = pen.P(p.x, p.z, ringH);
    const tall = 7 + rnd() * 5;
    // leaves
    for (let k = 0; k < 3; k += 1) {
      const a = -Math.PI / 2 + (k - 1) * 0.9 + (rnd() - 0.5) * 0.4;
      ctx.save();
      ctx.translate(x + Math.cos(a) * 3, y - 2 + Math.sin(a) * 2);
      ctx.rotate(a + Math.PI / 2);
      ellipsePath(ctx, 0, 0, 1.6, 4);
      ctx.fillStyle = k === 1 ? '#3f8a2a' : '#2f7020';
      ctx.fill();
      ctx.restore();
    }
    // stem
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + (rnd() - 0.5) * 3, y - tall * 0.5, x + (rnd() - 0.5) * 2, y - tall);
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = '#2f7020';
    ctx.stroke();
    // bloom: five petals round a heart, lit from the upper left
    const bx = x + (rnd() - 0.5) * 2;
    const by = y - tall;
    const pr = 1.9 + rnd() * 0.6;
    for (let k = 0; k < 5; k += 1) {
      const a = (k / 5) * Math.PI * 2 + rnd() * 0.3;
      ellipsePath(ctx, bx + Math.cos(a) * pr * 0.95, by + Math.sin(a) * pr * 0.7, pr, pr * 0.8);
      ctx.fillStyle = Math.cos(a) + Math.sin(a) < 0 ? petalLight : petal;
      ctx.fill();
    }
    ellipsePath(ctx, bx, by, pr * 0.55, pr * 0.45);
    ctx.fillStyle = heart;
    ctx.fill();
  }
  for (const s of stones) if (s.d >= 0.2) stone(s);
}

// ---------------------------------------------------------------------------------------------
// Wattle fence
// ---------------------------------------------------------------------------------------------

export function drawWattleFence(ctx: Ctx): void {
  const pen = new IsoPen(ctx, 0);
  const rnd = mulberry32(4242);
  const H = 0.66;
  // shade on the grass along the fence
  const g0 = pen.P(-0.52, 0.06);
  const g1 = pen.P(0.52, 0.06);
  ctx.lineCap = 'round';
  for (const [w, a] of [
    [12, 0.1],
    [7, 0.12],
    [3.5, 0.12],
  ]) {
    ctx.beginPath();
    ctx.moveTo(g0[0], g0[1]);
    ctx.lineTo(g1[0], g1[1]);
    ctx.lineWidth = w;
    ctx.strokeStyle = `rgba(14,34,6,${a})`;
    ctx.stroke();
  }
  const posts = [-0.47, 0, 0.47];
  const post = (x: number) => {
    const a = pen.P(x, 0, -0.02);
    const b = pen.P(x, 0, H + 0.08);
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1] + 1);
    ctx.lineWidth = 3.6;
    ctx.strokeStyle = '#5a3a1e';
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(a[0] - 0.8, a[1]);
    ctx.lineTo(b[0] - 0.8, b[1] + 1.5);
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = '#a8794a';
    ctx.stroke();
    // a cut top
    ellipsePath(ctx, b[0], b[1] + 1, 1.8, 1.1);
    ctx.fillStyle = '#d6b07a';
    ctx.fill();
  };
  // woven rods: each goes in front of one post and behind the next
  const rows = 5;
  for (let r = 0; r < rows; r += 1) {
    const y = 0.1 + (r / (rows - 1)) * (H - 0.16);
    const pts: Pt[] = [];
    for (let i = 0; i <= 8; i += 1) {
      const x = -0.52 + (i / 8) * 1.04;
      const weave = Math.sin((i / 8) * Math.PI * 2 + r * Math.PI) * 0.05;
      pts.push(pen.P(x, weave, y + (rnd() - 0.5) * 0.02));
    }
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1] + 1);
    for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i][0], pts[i][1] + 1);
    ctx.lineWidth = 3.4;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#6e4a26';
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = r % 2 ? '#a47544' : '#b48452';
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1] - 0.7);
    for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i][0], pts[i][1] - 0.7);
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = 'rgba(240,206,150,0.8)';
    ctx.stroke();
    if (r === 1) for (const x of posts) post(x);
  }
  // twig ends and a couple of leaves
  for (const x of [-0.52, 0.52]) {
    for (let k = 0; k < 2; k += 1) {
      const [px, py] = pen.P(x, 0, 0.2 + rnd() * 0.4);
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + (x < 0 ? -3 : 3), py - 2 - rnd() * 2);
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#7a5530';
      ctx.stroke();
    }
  }
  const [lx, ly] = pen.P(-0.2, 0, H - 0.05);
  ellipsePath(ctx, lx, ly, 2.4, 1.3, -0.5);
  ctx.fillStyle = '#5a9a32';
  ctx.fill();
}

// ---------------------------------------------------------------------------------------------
// Colony flag
// ---------------------------------------------------------------------------------------------

export function drawColonyFlag(ctx: Ctx): void {
  const pen = new IsoPen(ctx, 0);
  // a cairn of stones holding the pole
  softShade(ctx, 4, 4, 23, 10, 0.42);
  const cairn: Array<[number, number, number]> = [
    [-9, -2, 6],
    [8, -1, 6.5],
    [0, 2, 7],
    [-4, -7, 5.5],
    [5, -7, 5],
    [0, -11, 4.5],
  ];
  for (const [x, y, r] of cairn) {
    ellipsePath(ctx, x, y, r, r * 0.72);
    ctx.fillStyle = lGrad(ctx, x - r, y - r, x + r, y + r, [
      [0, '#ece4d4'],
      [0.55, '#b4a996'],
      [1, '#7f7462'],
    ]);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.rect(-16, -18, 32, 26);
  textureFill(ctx, 'stone', 0.6, 3, 3, true);
  // the pole
  const top = -132;
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.lineTo(0, top);
  ctx.lineWidth = 3.6;
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#6b4626';
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-0.9, -8);
  ctx.lineTo(-0.9, top);
  ctx.lineWidth = 1.1;
  ctx.strokeStyle = '#b98a58';
  ctx.stroke();
  // golden knob
  ellipsePath(ctx, 0, top - 2.5, 3.4, 3.4);
  ctx.fillStyle = lGrad(ctx, -3, top - 6, 3, top + 1, [
    [0, '#fff1a8'],
    [0.5, '#f2c230'],
    [1, '#a8740c'],
  ]);
  ctx.fill();
  // the flag, waving in the breeze
  const fy = top + 3;
  const fw = 64;
  const fh = 38;
  const wave = (t: number) => Math.sin(t * Math.PI * 1.6) * 4.5;
  const flag = () => {
    ctx.beginPath();
    ctx.moveTo(1.5, fy);
    for (let i = 1; i <= 12; i += 1) {
      const t = i / 12;
      ctx.lineTo(1.5 + t * fw, fy + wave(t) + t * 3);
    }
    for (let i = 12; i >= 0; i -= 1) {
      const t = i / 12;
      ctx.lineTo(1.5 + t * fw - (i === 12 ? 2 : 0), fy + fh + wave(t + 0.08) + t * 2);
    }
    ctx.closePath();
  };
  flag();
  ctx.fillStyle = lGrad(ctx, 0, fy, fw, fy + fh, [
    [0, '#2fbfae'],
    [0.6, '#169a8e'],
    [1, '#0d7a72'],
  ]);
  ctx.fill();
  ctx.save();
  flag();
  ctx.clip();
  // folds: soft light and shade bands following the wave
  for (let i = 0; i < 4; i += 1) {
    const x0 = 6 + i * 16;
    const g = ctx.createLinearGradient(x0, 0, x0 + 16, 0);
    g.addColorStop(0, 'rgba(255,255,255,0.16)');
    g.addColorStop(0.5, 'rgba(255,255,255,0)');
    g.addColorStop(1, 'rgba(0,40,40,0.22)');
    ctx.fillStyle = g;
    ctx.fillRect(x0, fy - 10, 16, fh + 20);
  }
  // white band along the hoist and a golden palm on the field
  ctx.fillStyle = 'rgba(255,250,235,0.92)';
  ctx.fillRect(1.5, fy - 6, 7, fh + 14);
  const cx = 1.5 + fw * 0.55;
  const cy = fy + fh * 0.52 + wave(0.55);
  ctx.beginPath();
  ctx.moveTo(cx - 1, cy + 11);
  ctx.quadraticCurveTo(cx + 2, cy + 2, cx, cy - 6);
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = '#ffd34a';
  ctx.stroke();
  for (const [a, len] of [
    [-2.6, 11],
    [-2.0, 12],
    [-1.1, 11],
    [-0.5, 10],
    [0.1, 9],
  ] as Array<[number, number]>) {
    ctx.beginPath();
    ctx.moveTo(cx, cy - 6);
    ctx.quadraticCurveTo(
      cx + Math.cos(a) * len * 0.6,
      cy - 6 + Math.sin(a) * len * 0.6 - 3,
      cx + Math.cos(a) * len,
      cy - 6 + Math.sin(a) * len + 2,
    );
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = '#ffd34a';
    ctx.stroke();
  }
  ctx.restore();
  // a thin darker hem
  flag();
  ctx.lineWidth = 0.8;
  ctx.strokeStyle = 'rgba(8,70,64,0.7)';
  ctx.stroke();
}

/** Shop picture: a few pieces laid out the way players use them (a bend of path, a row of hedge) */
export function drawDecorPreview(ctx: Ctx, kind: EntityKind): void {
  const cells: Array<[number, number, number]> =
    kind === 'decor_path'
      ? [
          [0, -1, 0],
          [1, -1, 1],
          [0, 0, 2],
          [0, 1, 3],
        ]
      : kind === 'decor_hedge' || kind === 'decor_fence'
        ? [
            [-1, 0, 0],
            [0, 0, 1],
            [1, 0, 2],
          ]
        : kind === 'decor_flowers'
          ? [
              [0, -0.5, 2],
              [0, 0.5, 0],
            ]
          : [[0, 0, 0]];
  cells.sort((a, b) => a[0] + a[1] - (b[0] + b[1]));
  for (const [x, z, v] of cells) {
    ctx.save();
    ctx.translate(isoX(x, z), isoY(x, z));
    drawDecor(ctx, kind, v);
    ctx.restore();
  }
}

export function decorPreviewBounds(kind: EntityKind): SpriteBounds {
  const b = decorBounds(kind);
  if (kind === 'decor_flag') return b;
  return { l: b.l - 70, t: b.t - 40, r: b.r + 70, b: b.b + 40 };
}

export function drawDecor(ctx: Ctx, kind: EntityKind, variant: number): void {
  switch (kind) {
    case 'decor_path':
      drawSandPath(ctx, variant);
      break;
    case 'decor_hedge':
      drawHedge(ctx, variant);
      break;
    case 'decor_flowers':
      drawFlowerBed(ctx, variant);
      break;
    case 'decor_fence':
      drawWattleFence(ctx);
      break;
    case 'decor_flag':
    default:
      drawColonyFlag(ctx);
      break;
  }
}
