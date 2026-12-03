/**
 * Chunky Flash-style item pictures for every resource: logs, leaves, stone blocks, crops and dishes.
 * Each icon is drawn around (0, 0) inside roughly ±40 design px; the outer ink outline is added when baked.
 */
import type { ResourceKey } from '../types';
import { boxColors, ellipsePath, fillInk, IsoPen, leafPath, rGrad, shine, strokeLine, vGrad, type Ctx } from './paint';
import { mulberry32, shade } from './iso';

// ---------------------------------------------------------------------------------------------
// Logs
// ---------------------------------------------------------------------------------------------

function logEnd(
  ctx: Ctx,
  ex: number,
  ey: number,
  r: number,
  dx: number,
  dy: number,
  bark: string,
  cut: string,
  rings: 'oak' | 'palm',
): void {
  const len = Math.hypot(dx, dy);
  const nx = -dy / len;
  const ny = dx / len;
  const bx = ex + dx;
  const by = ey + dy;
  const a = Math.atan2(ny, nx);
  // bark body: outer side of the back end plus the two tangents
  ctx.beginPath();
  ctx.moveTo(ex + nx * r, ey + ny * r);
  ctx.lineTo(bx + nx * r, by + ny * r);
  ctx.arc(bx, by, r, a, a + Math.PI, true);
  ctx.lineTo(ex - nx * r, ey - ny * r);
  ctx.closePath();
  const g = ctx.createLinearGradient(ex + nx * r, ey + ny * r, ex - nx * r, ey - ny * r);
  g.addColorStop(0, shade(bark, 0.25));
  g.addColorStop(0.45, bark);
  g.addColorStop(1, shade(bark, -0.35));
  fillInk(ctx, g, shade(bark, -0.7), 1.5);
  // bark streaks or palm rings
  ctx.save();
  ctx.clip();
  if (rings === 'palm') {
    for (let i = 1; i <= 4; i += 1) {
      const t = i / 5;
      const cx = ex + dx * t;
      const cy = ey + dy * t;
      ctx.beginPath();
      ctx.moveTo(cx + nx * r * 1.1, cy + ny * r * 1.1);
      ctx.quadraticCurveTo(cx + dx * 0.06, cy + dy * 0.06, cx - nx * r * 1.1, cy - ny * r * 1.1);
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = shade(bark, -0.45);
      ctx.stroke();
      ctx.lineWidth = 1;
      ctx.strokeStyle = shade(bark, 0.35);
      ctx.beginPath();
      ctx.moveTo(cx + nx * r * 1.1 + dx * 0.05, cy + ny * r * 1.1 + dy * 0.05);
      ctx.quadraticCurveTo(cx + dx * 0.11, cy + dy * 0.11, cx - nx * r * 1.1 + dx * 0.05, cy - ny * r * 1.1 + dy * 0.05);
      ctx.stroke();
    }
  } else {
    for (const off of [-0.55, -0.1, 0.4]) {
      ctx.beginPath();
      ctx.moveTo(ex + nx * r * off + dx * 0.15, ey + ny * r * off + dy * 0.15);
      ctx.lineTo(ex + nx * r * off + dx * 0.85, ey + ny * r * off + dy * 0.85);
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = shade(bark, -0.4);
      ctx.stroke();
    }
  }
  ctx.restore();
  // cut face
  ellipsePath(ctx, ex, ey, r, r);
  fillInk(ctx, rGrad(ctx, ex, ey, r, [[0, shade(cut, 0.25)], [0.7, cut], [1, shade(cut, -0.25)]]), shade(bark, -0.7), 1.6);
  ctx.lineWidth = 1.1;
  ctx.strokeStyle = 'rgba(120,62,20,0.55)';
  for (const f of [0.66, 0.38]) {
    ellipsePath(ctx, ex + r * 0.04, ey + r * 0.04, r * f, r * f);
    ctx.stroke();
  }
  ellipsePath(ctx, ex + r * 0.06, ey + r * 0.06, r * 0.1, r * 0.1);
  ctx.fillStyle = 'rgba(120,62,20,0.7)';
  ctx.fill();
  // a small crack
  ctx.beginPath();
  ctx.moveTo(ex + r * 0.15, ey - r * 0.1);
  ctx.lineTo(ex + r * 0.55, ey - r * 0.5);
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(110,55,15,0.6)';
  ctx.stroke();
  shine(ctx, ex - r * 0.35, ey - r * 0.4, r * 0.28, r * 0.14, 0.5, -0.7);
}

function drawLogs(ctx: Ctx, tropical: boolean): void {
  const bark = tropical ? '#c06f2a' : '#8a5428';
  const cut = tropical ? '#f6c983' : '#e6b779';
  const ring = tropical ? 'palm' : 'oak';
  const r = 13.5;
  const dx = 20;
  const dy = -11;
  logEnd(ctx, -2, 13, r, dx, dy, bark, cut, ring);
  logEnd(ctx, -25, 12, r, dx, dy, bark, cut, ring);
  logEnd(ctx, -13, -10, r, dx, dy, bark, cut, ring);
  if (tropical) {
    // a sprig of palm leaf tucked in the pile
    for (let i = 0; i < 3; i += 1) {
      leafPath(ctx, 12, -18, -1.2 + i * 0.42, 22 - i * 3, 4.2, 0.35);
      fillInk(ctx, i === 1 ? '#7ad24c' : '#4fae34', '#174a0c', 1.2);
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Palm leaves
// ---------------------------------------------------------------------------------------------

function frond(ctx: Ctx, x: number, y: number, angle: number, len: number, curl: number, light: string, dark: string): void {
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  const px = -sa;
  const py = ca;
  const pt = (t: number): [number, number, number] => {
    const along = len * t;
    const side = Math.sin(t * Math.PI * 0.9) * curl * len * 0.25 * t;
    const qx = x + ca * along + px * side;
    const qy = y + sa * along + py * side;
    // tangent angle
    const d = 0.01;
    const along2 = len * (t + d);
    const side2 = Math.sin((t + d) * Math.PI * 0.9) * curl * len * 0.25 * (t + d);
    const tx = x + ca * along2 + px * side2;
    const ty = y + sa * along2 + py * side2;
    return [qx, qy, Math.atan2(ty - qy, tx - qx)];
  };
  // leaflets on both sides, from the tip back to the stem
  const n = 9;
  for (let i = n; i >= 1; i -= 1) {
    const t = 0.16 + (i / n) * 0.84;
    const [qx, qy, ta] = pt(t);
    const l = len * (0.36 - Math.abs(t - 0.5) * 0.3) * (i === n ? 0.7 : 1);
    for (const s of [-1, 1]) {
      leafPath(ctx, qx, qy, ta + s * 0.95, l, 3.6, s * 0.18);
      fillInk(ctx, s < 0 ? light : dark, '#123f08', 1.15);
    }
  }
  // rib
  ctx.beginPath();
  ctx.moveTo(x, y);
  for (let i = 1; i <= 12; i += 1) {
    const [qx, qy] = pt(i / 12);
    ctx.lineTo(qx, qy);
  }
  ctx.lineWidth = 3.2;
  ctx.strokeStyle = '#123f08';
  ctx.stroke();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = '#a6dc63';
  ctx.stroke();
}

function drawLeaves(ctx: Ctx): void {
  frond(ctx, -2, 28, -2.25, 46, -0.6, '#5cbc3a', '#3e9a2a');
  frond(ctx, 2, 28, -0.9, 46, 0.6, '#5cbc3a', '#3e9a2a');
  frond(ctx, 0, 30, -1.57, 54, 0.15, '#74cf47', '#4aa831');
  // twine around the stems
  ctx.beginPath();
  ctx.roundRect(-6, 22, 12, 8, 3);
  fillInk(ctx, '#d9a35a', '#5a3216', 1.3);
  strokeLine(ctx, [[-5, 26], [5, 26]], 'rgba(90,50,20,0.6)', 1);
}

// ---------------------------------------------------------------------------------------------
// Stone blocks
// ---------------------------------------------------------------------------------------------

function drawStones(ctx: Ctx): void {
  ctx.save();
  ctx.translate(0, 14);
  const pen = new IsoPen(ctx, 0);
  const c = boxColors('#a9b2b8', 0.2, 0.3);
  const b = 0.3;
  pen.box(-0.62, -0.2 - b, -0.62 + b * 2, -0.2 + b, 0, 0.42, c, 1.4);
  pen.box(0.02, -0.1, 0.02 + b * 2, -0.1 + b * 2, 0, 0.42, c, 1.4);
  pen.box(-0.28, -0.48, -0.28 + b * 2, -0.48 + b * 2, 0.42, 0.84, boxColors('#b9c1c6', 0.2, 0.3), 1.4);
  // chisel marks and glints on the top block
  const [tx, ty] = pen.P(0.02, -0.18, 0.84);
  shine(ctx, tx - 8, ty - 1, 7, 2.6, 0.55, -0.45);
  strokeLine(ctx, [[tx + 2, ty + 3], [tx + 8, ty + 1]], 'rgba(60,70,80,0.45)', 1.2);
  const [fx, fy] = pen.P(-0.32, 0.4, 0.2);
  strokeLine(ctx, [[fx - 5, fy - 2], [fx + 3, fy + 2]], 'rgba(60,70,80,0.45)', 1.2);
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------
// Crops
// ---------------------------------------------------------------------------------------------

function drawWheatSheaf(ctx: Ctx): void {
  const rnd = mulberry32(77);
  const stalks: Array<[number, number, number, number]> = [];
  const n = 9;
  for (let i = 0; i < n; i += 1) {
    const u = i / (n - 1) - 0.5;
    const topX = u * 46 + (rnd() - 0.5) * 4;
    const topY = -26 + Math.abs(u) * 18 + (rnd() - 0.5) * 4;
    const botX = -u * 26;
    const botY = 34 - Math.abs(u) * 4;
    stalks.push([topX, topY, botX, botY]);
  }
  for (const [tx, ty, bx, by] of stalks) {
    strokeLine(ctx, [[bx, by], [0, 8], [tx, ty]], '#5a3a10', 4.2, true);
  }
  for (const [tx, ty, bx, by] of stalks) {
    strokeLine(ctx, [[bx, by], [0, 8], [tx, ty]], '#e8b43c', 2.2, true);
  }
  // ears
  for (const [tx, ty] of stalks) {
    const ang = Math.atan2(ty - 8, tx);
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    for (let k = 0; k < 4; k += 1) {
      const ox = tx + ca * (k * 4.2);
      const oy = ty + sa * (k * 4.2);
      for (const s of [-1, 1]) {
        ellipsePath(ctx, ox - sa * s * 2.6, oy + ca * s * 2.6, 3.4, 2, ang + s * 0.5);
        fillInk(ctx, k === 3 ? '#ffe27a' : '#f5c84a', '#6b4510', 1);
      }
    }
    // whiskers
    strokeLine(ctx, [[tx + ca * 14, ty + sa * 14], [tx + ca * 22 - sa * 3, ty + sa * 22 + ca * 3]], 'rgba(120,80,20,0.7)', 0.9);
  }
  // red ribbon tie
  ctx.beginPath();
  ctx.ellipse(0, 9, 11, 5.5, 0, 0, Math.PI * 2);
  fillInk(ctx, vGrad(ctx, 4, 14, [[0, '#ff6a4a'], [1, '#c0301c']]), '#4a0f06', 1.5);
  ctx.beginPath();
  ctx.moveTo(-2, 11);
  ctx.quadraticCurveTo(-12, 20, -9, 25);
  ctx.lineTo(-4, 20);
  ctx.closePath();
  fillInk(ctx, '#e8462c', '#4a0f06', 1.2);
  ctx.beginPath();
  ctx.moveTo(2, 11);
  ctx.quadraticCurveTo(12, 20, 9, 25);
  ctx.lineTo(4, 20);
  ctx.closePath();
  fillInk(ctx, '#e8462c', '#4a0f06', 1.2);
  shine(ctx, -4, 6.5, 4, 1.4, 0.6, -0.2);
}

function potato(ctx: Ctx, x: number, y: number, rx: number, ry: number, rot: number, seed: number): void {
  const rnd = mulberry32(seed);
  ctx.beginPath();
  const n = 10;
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < n; i += 1) {
    const a = (i / n) * Math.PI * 2;
    const w = 1 + (rnd() - 0.5) * 0.14;
    const px = Math.cos(a) * rx * w;
    const py = Math.sin(a) * ry * w;
    pts.push([x + px * Math.cos(rot) - py * Math.sin(rot), y + px * Math.sin(rot) + py * Math.cos(rot)]);
  }
  for (let i = 0; i <= n; i += 1) {
    const p0 = pts[i % n];
    const p1 = pts[(i + 1) % n];
    const mx = (p0[0] + p1[0]) / 2;
    const my = (p0[1] + p1[1]) / 2;
    if (i === 0) ctx.moveTo(mx, my);
    else ctx.quadraticCurveTo(p0[0], p0[1], mx, my);
  }
  ctx.closePath();
  fillInk(ctx, rGrad(ctx, x, y, Math.max(rx, ry), [[0, '#e9c08a'], [0.65, '#cf9a5c'], [1, '#a26a34']], x - rx * 0.35, y - ry * 0.45), '#4a2a0c', 1.6);
  // eyes
  for (let i = 0; i < 4; i += 1) {
    const ex = x + (rnd() - 0.5) * rx * 1.2;
    const ey = y + (rnd() - 0.3) * ry * 0.9;
    ctx.beginPath();
    ctx.arc(ex, ey, 1.6, 0.2, Math.PI - 0.2);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(90,50,15,0.75)';
    ctx.stroke();
  }
  shine(ctx, x - rx * 0.35, y - ry * 0.45, rx * 0.3, ry * 0.18, 0.55, rot - 0.4);
}

function drawPotatoes(ctx: Ctx): void {
  potato(ctx, -14, 10, 18, 13, 0.2, 11);
  potato(ctx, 14, 12, 17, 12, -0.25, 23);
  potato(ctx, 0, -8, 17, 13, 0.1, 37);
}

function drawCornCob(ctx: Ctx): void {
  ctx.save();
  ctx.translate(2, 2);
  ctx.rotate(-0.85);
  // husk behind
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(-26, 0);
    ctx.quadraticCurveTo(-8, s * 22, 18, s * 20);
    ctx.quadraticCurveTo(-2, s * 10, -26, s * 3);
    ctx.closePath();
    fillInk(ctx, s < 0 ? '#5fae34' : '#4b9a2a', '#173f0a', 1.4);
  }
  // cob
  ctx.beginPath();
  ctx.moveTo(-24, -9);
  ctx.quadraticCurveTo(10, -13, 30, -5);
  ctx.quadraticCurveTo(36, 0, 30, 5);
  ctx.quadraticCurveTo(10, 13, -24, 9);
  ctx.closePath();
  fillInk(ctx, vGrad(ctx, -12, 12, [[0, '#fff09a'], [0.5, '#ffd23a'], [1, '#e0a018']]), '#5a3a06', 1.6);
  ctx.save();
  ctx.clip();
  for (let row = -3; row <= 3; row += 1) {
    for (let i = 0; i < 12; i += 1) {
      const kx = -22 + i * 4.6 + (row % 2 === 0 ? 0 : 2.3);
      const ky = row * 3.3;
      ctx.beginPath();
      ctx.roundRect(kx - 1.9, ky - 1.5, 3.8, 3, 1.2);
      ctx.fillStyle = row < 0 ? '#ffe35c' : '#f7c22c';
      ctx.fill();
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = 'rgba(150,95,0,0.65)';
      ctx.stroke();
    }
  }
  ctx.restore();
  shine(ctx, 4, -6, 14, 2.2, 0.6, 0);
  // front husk leaves peeled back
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(-30, s * 2);
    ctx.quadraticCurveTo(-14, s * 18, 6, s * 12);
    ctx.quadraticCurveTo(-12, s * 6, -24, -s * 2);
    ctx.closePath();
    fillInk(ctx, s < 0 ? '#86cc4c' : '#69b83c', '#173f0a', 1.4);
  }
  // stem
  ctx.beginPath();
  ctx.roundRect(-38, -3.5, 10, 7, 2.5);
  fillInk(ctx, '#7fae3a', '#173f0a', 1.3);
  ctx.restore();
}

function drawPumpkin(ctx: Ctx): void {
  const lobes: Array<[number, number, string]> = [
    [-22, 13, '#e06a14'],
    [22, 13, '#e06a14'],
    [-12, 16, '#f08a24'],
    [12, 16, '#f08a24'],
    [0, 17, '#ff9e36'],
  ];
  for (const [x, w, col] of lobes) {
    ellipsePath(ctx, x, 6, w, 22);
    fillInk(ctx, rGrad(ctx, x, 6, 24, [[0, shade(col, 0.28)], [0.7, col], [1, shade(col, -0.3)]], x - w * 0.3, -6), '#5a2604', 1.6);
  }
  shine(ctx, -5, -6, 5, 8, 0.45, 0.1);
  shine(ctx, -16, 0, 2.4, 6, 0.35, 0.2);
  // stem
  ctx.beginPath();
  ctx.moveTo(-4, -12);
  ctx.quadraticCurveTo(-5, -24, 2, -30);
  ctx.lineTo(8, -27);
  ctx.quadraticCurveTo(3, -22, 4, -12);
  ctx.closePath();
  fillInk(ctx, vGrad(ctx, -30, -12, [[0, '#9cc24a'], [1, '#5c7a22']]), '#203808', 1.5);
  // curly tendril and leaf
  strokeLine(ctx, [[4, -16], [14, -22], [18, -16], [13, -13], [12, -18]], '#203808', 2.6, true);
  strokeLine(ctx, [[4, -16], [14, -22], [18, -16], [13, -13], [12, -18]], '#7fbe3a', 1.2, true);
  leafPath(ctx, -4, -16, -2.6, 20, 7, -0.3);
  fillInk(ctx, '#5fae34', '#173f0a', 1.4);
  strokeLine(ctx, [[-4, -16], [-20, -22]], 'rgba(20,60,10,0.6)', 1);
}

// ---------------------------------------------------------------------------------------------
// Dishes
// ---------------------------------------------------------------------------------------------

function drawBread(ctx: Ctx): void {
  ctx.beginPath();
  ctx.moveTo(-36, 12);
  ctx.quadraticCurveTo(-40, -14, -10, -20);
  ctx.quadraticCurveTo(18, -26, 34, -8);
  ctx.quadraticCurveTo(42, 6, 32, 16);
  ctx.quadraticCurveTo(0, 24, -36, 12);
  ctx.closePath();
  fillInk(ctx, rGrad(ctx, -4, -4, 42, [[0, '#f2be6a'], [0.6, '#d98d3a'], [1, '#a95a1c']], -10, -14), '#4a2206', 1.7);
  // bottom crust band
  ctx.beginPath();
  ctx.moveTo(-35, 10);
  ctx.quadraticCurveTo(0, 22, 32, 14);
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(110,50,10,0.45)';
  ctx.stroke();
  // scores
  for (let i = 0; i < 4; i += 1) {
    const x = -22 + i * 14;
    ctx.beginPath();
    ctx.moveTo(x - 4, -10 + Math.abs(i - 1.5) * 2);
    ctx.quadraticCurveTo(x + 2, -16 + Math.abs(i - 1.5) * 2, x + 9, -12 + Math.abs(i - 1.5) * 2);
    ctx.quadraticCurveTo(x + 3, -8 + Math.abs(i - 1.5) * 2, x - 4, -10 + Math.abs(i - 1.5) * 2);
    ctx.closePath();
    fillInk(ctx, '#f8dfa8', '#7a3e10', 1.2);
  }
  shine(ctx, -16, -14, 8, 3, 0.5, -0.3);
  // flour dust
  for (const [x, y] of [[-8, -2], [6, 0], [18, -4], [-20, 2]] as Array<[number, number]>) {
    ellipsePath(ctx, x, y, 1.3, 1);
    ctx.fillStyle = 'rgba(255,248,230,0.85)';
    ctx.fill();
  }
}

function steam(ctx: Ctx, x: number, y: number): void {
  for (let i = 0; i < 3; i += 1) {
    const sx = x + (i - 1) * 9;
    const pts: Array<[number, number]> = [
      [sx, y],
      [sx - 4, y - 7],
      [sx + 3, y - 13],
      [sx - 2, y - 19],
    ];
    strokeLine(ctx, pts, 'rgba(255,255,255,0.95)', 3, true);
  }
}

function bowl(ctx: Ctx, y: number, rx: number, body: string, band: string, food: string, foodDark: string): void {
  // body
  ctx.beginPath();
  ctx.moveTo(-rx, y);
  ctx.quadraticCurveTo(-rx * 0.95, y + rx * 0.85, 0, y + rx * 0.82);
  ctx.quadraticCurveTo(rx * 0.95, y + rx * 0.85, rx, y);
  ctx.closePath();
  fillInk(ctx, lGradX(ctx, -rx, rx, [[0, shade(body, 0.25)], [0.45, body], [1, shade(body, -0.35)]]), shade(body, -0.7), 1.7);
  // decorative band
  ctx.save();
  ctx.clip();
  ctx.beginPath();
  ctx.moveTo(-rx, y + rx * 0.26);
  ctx.quadraticCurveTo(0, y + rx * 0.48, rx, y + rx * 0.26);
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = band;
  ctx.stroke();
  ctx.restore();
  // foot
  ellipsePath(ctx, 0, y + rx * 0.82, rx * 0.42, rx * 0.12);
  fillInk(ctx, shade(body, -0.25), shade(body, -0.7), 1.4);
  // rim and food surface
  ellipsePath(ctx, 0, y, rx, rx * 0.34);
  fillInk(ctx, shade(body, 0.3), shade(body, -0.7), 1.7);
  ellipsePath(ctx, 0, y + 1, rx * 0.86, rx * 0.27);
  fillInk(ctx, rGrad(ctx, 0, y, rx, [[0, shade(food, 0.25)], [0.7, food], [1, foodDark]], -rx * 0.3, y - 2), foodDark, 1.1);
  shine(ctx, -rx * 0.55, y + rx * 0.3, rx * 0.14, rx * 0.3, 0.45, 0.2);
}

function lGradX(ctx: Ctx, x0: number, x1: number, stops: Array<[number, string]>): CanvasGradient {
  const g = ctx.createLinearGradient(x0, 0, x1, 0);
  for (const [o, c] of stops) g.addColorStop(o, c);
  return g;
}

function drawPotatoSoup(ctx: Ctx): void {
  const y = -2;
  bowl(ctx, y, 34, '#4f88cc', '#ffffff', '#ecc964', '#b8892c');
  // potato chunks and herbs
  const chunks: Array<[number, number]> = [[-14, 0], [-2, -4], [10, 1], [18, -3], [2, 4], [-22, -3]];
  for (const [x, cy] of chunks) {
    ctx.beginPath();
    ctx.roundRect(x - 3.4, y + cy - 2.4, 6.8, 4.8, 1.6);
    fillInk(ctx, '#f6dc9a', '#8a5a1c', 1);
  }
  for (const [x, cy] of [[-8, 3], [6, -2], [14, 4], [-18, 1]] as Array<[number, number]>) {
    ellipsePath(ctx, x, y + cy, 1.8, 1.1, 0.5);
    ctx.fillStyle = '#3e9a2a';
    ctx.fill();
  }
  steam(ctx, 0, y - 14);
}

function drawCornPie(ctx: Ctx): void {
  const y = 0;
  // tin and side crust
  ctx.beginPath();
  ctx.moveTo(-38, y);
  ctx.lineTo(-33, y + 14);
  ctx.quadraticCurveTo(0, y + 26, 33, y + 14);
  ctx.lineTo(38, y);
  ctx.closePath();
  fillInk(ctx, lGradX(ctx, -38, 38, [[0, '#d7dde2'], [0.5, '#a9b2b8'], [1, '#79838a']]), '#2d3338', 1.6);
  // fluted tin lines
  ctx.save();
  ctx.clip();
  for (let i = -6; i <= 6; i += 1) {
    strokeLine(ctx, [[i * 6, y + 2], [i * 5.2, y + 24]], 'rgba(60,70,80,0.35)', 1);
  }
  ctx.restore();
  // crust rim
  ellipsePath(ctx, 0, y, 38, 15);
  fillInk(ctx, rGrad(ctx, 0, y, 38, [[0, '#f6c46c'], [1, '#c77d2c']], -10, y - 6), '#4a2206', 1.7);
  // filling
  ellipsePath(ctx, 0, y, 30, 11);
  fillInk(ctx, '#ffd23a', '#8a5a06', 1.2);
  // lattice
  ctx.save();
  ellipsePath(ctx, 0, y, 30, 11);
  ctx.clip();
  for (let i = -3; i <= 3; i += 1) {
    ctx.beginPath();
    ctx.moveTo(i * 10 - 10, y - 14);
    ctx.lineTo(i * 10 + 10, y + 14);
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#7a3e10';
    ctx.stroke();
    ctx.lineWidth = 3.4;
    ctx.strokeStyle = '#eaa94e';
    ctx.stroke();
  }
  for (let i = -3; i <= 3; i += 1) {
    ctx.beginPath();
    ctx.moveTo(i * 10 + 10, y - 14);
    ctx.lineTo(i * 10 - 10, y + 14);
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#7a3e10';
    ctx.stroke();
    ctx.lineWidth = 3.4;
    ctx.strokeStyle = '#f0b65c';
    ctx.stroke();
  }
  ctx.restore();
  // crimped edge
  for (let i = 0; i < 22; i += 1) {
    const a = (i / 22) * Math.PI * 2;
    const cx = Math.cos(a) * 34;
    const cy = y + Math.sin(a) * 13;
    ellipsePath(ctx, cx, cy, 3.4, 2.4, a);
    fillInk(ctx, '#f2b75e', '#7a3e10', 0.9);
  }
  shine(ctx, -18, y - 8, 7, 2.2, 0.55, -0.15);
  steam(ctx, 6, y - 16);
}

function drawPumpkinPorridge(ctx: Ctx): void {
  const y = -4;
  // clay pot with two handles
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(s * 33, y + 8, 7, 5, 0, 0, Math.PI * 2);
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#4a2008';
    ctx.stroke();
    ctx.lineWidth = 3.4;
    ctx.strokeStyle = '#b8642e';
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(-31, y);
  ctx.quadraticCurveTo(-36, y + 30, 0, y + 30);
  ctx.quadraticCurveTo(36, y + 30, 31, y);
  ctx.closePath();
  fillInk(ctx, lGradX(ctx, -34, 34, [[0, '#d4834a'], [0.45, '#a9552a'], [1, '#6e3014']]), '#3a1404', 1.7);
  strokeLine(ctx, [[-30, y + 10], [0, y + 14], [30, y + 10]], 'rgba(255,220,180,0.35)', 2, true);
  // rim
  ellipsePath(ctx, 0, y, 32, 9);
  fillInk(ctx, '#c4703a', '#3a1404', 1.7);
  // porridge mound
  ctx.beginPath();
  ctx.moveTo(-27, y + 1);
  ctx.quadraticCurveTo(-20, y - 16, 0, y - 15);
  ctx.quadraticCurveTo(22, y - 16, 27, y + 1);
  ctx.quadraticCurveTo(0, y + 8, -27, y + 1);
  ctx.closePath();
  fillInk(ctx, rGrad(ctx, -4, y - 6, 28, [[0, '#ffc070'], [0.6, '#f28c2a'], [1, '#c45e10']], -8, y - 12), '#5a2604', 1.5);
  // butter pat and seeds
  ctx.beginPath();
  ctx.roundRect(-6, y - 13, 10, 6, 1.5);
  fillInk(ctx, '#fff2a0', '#8a6a10', 1);
  for (const [x, sy, a] of [[-16, -4, 0.4], [12, -6, -0.3], [18, -1, 0.9]] as Array<[number, number, number]>) {
    ellipsePath(ctx, x, y + sy, 2.6, 1.5, a);
    fillInk(ctx, '#f8ecc8', '#7a5a2a', 0.8);
  }
  shine(ctx, -14, y - 9, 5, 2, 0.55, -0.4);
  // wooden spoon
  ctx.beginPath();
  ctx.moveTo(14, y - 6);
  ctx.lineTo(32, y - 32);
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#4a2206';
  ctx.stroke();
  ctx.lineWidth = 3.6;
  ctx.strokeStyle = '#dcac6c';
  ctx.stroke();
  steam(ctx, -6, y - 18);
}

// ---------------------------------------------------------------------------------------------

export function drawResourceIcon(ctx: Ctx, key: ResourceKey): void {
  switch (key) {
    case 'wood':
      drawLogs(ctx, false);
      break;
    case 'tropicalWood':
      drawLogs(ctx, true);
      break;
    case 'tropicalLeaves':
      drawLeaves(ctx);
      break;
    case 'stone':
      drawStones(ctx);
      break;
    case 'wheat':
      drawWheatSheaf(ctx);
      break;
    case 'potato':
      drawPotatoes(ctx);
      break;
    case 'corn':
      drawCornCob(ctx);
      break;
    case 'pumpkin':
      drawPumpkin(ctx);
      break;
    case 'bread':
      drawBread(ctx);
      break;
    case 'potatoSoup':
      drawPotatoSoup(ctx);
      break;
    case 'cornPie':
      drawCornPie(ctx);
      break;
    case 'pumpkinPorridge':
    default:
      drawPumpkinPorridge(ctx);
      break;
  }
}

export const RESOURCE_ICON_BOUNDS = { l: -50, t: -50, r: 50, b: 50 };
