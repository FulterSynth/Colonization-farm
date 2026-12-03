/**
 * Chibi colonists drawn live every frame (they animate): big head, small body, a clean dark outline.
 * Two passes: first every part is stroked in dark brown (the silhouette), then filled with fine lines,
 * which gives the outer contour of Flash-era characters without the heavy sticker look.
 * Origin (0, 0) is between the feet; +y is down; design px.
 */
import { INK, inkOf, shade, TAU } from './iso';
import { ellipsePath, type Ctx } from './paint';

export type ColonistVariant = 'hero' | 'lumberjack' | 'miner';
export type ColonistTool = 'none' | 'shovel' | 'hammer' | 'axe' | 'pick';
export type ColonistCarry = 'none' | 'wood' | 'tropicalWood' | 'stone';

export interface ColonistPose {
  variant: ColonistVariant;
  /** true = facing the viewer (down the screen) */
  front: boolean;
  /** mirror: facing left */
  flip: boolean;
  /** walk cycle phase (radians), only used while moving */
  walk: number;
  moving: boolean;
  /** extra lift of the whole body (hops), design px */
  bob: number;
  /** tool arm angle: 0 rest, -1 raised back, 1 swung down */
  swing: number;
  tool: ColonistTool;
  carry: ColonistCarry;
  /** 0..1 arms up (cheering / dancing) */
  cheer: number;
  /** lying on a lounger: body angle in radians (0 = not lying) */
  lounge: number;
  /** eyes closed (sleeping / blinking) */
  eyesClosed: boolean;
}

interface Palette {
  coat: string;
  pants: string;
  hat: string;
  hair: string;
  scarf: string;
  skin: string;
  boots: string;
}

const PALETTES: Record<ColonistVariant, Palette> = {
  hero: { coat: '#2f6fae', pants: '#4a3524', hat: '#6b4423', hair: '#5a3418', scarf: '#e8582f', skin: '#f9cfa6', boots: '#3a2414' },
  lumberjack: { coat: '#d0412a', pants: '#2f4a66', hat: '#2f8a3e', hair: '#7a3e16', scarf: '#f2cf6e', skin: '#f6c49c', boots: '#3a2414' },
  miner: { coat: '#4f6a84', pants: '#3a4146', hat: '#f2b51e', hair: '#3a2a1e', scarf: '#dfe8ee', skin: '#f3c6a0', boots: '#2e2620' },
};

type Mode = 'ink' | 'fill';

/** The characters' outline: a warm dark brown, a little softer than pure ink */
const BODY_INK = '#3a2316';

function part(ctx: Ctx, mode: Mode, fill: string, thin = 0.8): void {
  if (mode === 'ink') {
    ctx.lineWidth = 2.7;
    ctx.strokeStyle = BODY_INK;
    ctx.stroke();
    ctx.fillStyle = BODY_INK;
    ctx.fill();
  } else {
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = thin;
    ctx.strokeStyle = inkOf(fill);
    ctx.stroke();
  }
}

function capsule(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, r: number): void {
  const a = Math.atan2(y1 - y0, x1 - x0);
  ctx.beginPath();
  ctx.arc(x0, y0, r, a + Math.PI / 2, a - Math.PI / 2);
  ctx.arc(x1, y1, r, a - Math.PI / 2, a + Math.PI / 2);
  ctx.closePath();
}

function drawTool(ctx: Ctx, mode: Mode, tool: ColonistTool, carryLen = 1): void {
  if (tool === 'none') return;
  // tool points along -y from the hand (0,0)
  const handle = tool === 'hammer' ? 13 : 21;
  capsule(ctx, 0, 4, 0, -handle * carryLen, 1.6);
  part(ctx, mode, '#c98d4c');
  const ty = -handle * carryLen;
  ctx.beginPath();
  if (tool === 'shovel') {
    ctx.moveTo(-4.5, ty + 1);
    ctx.lineTo(4.5, ty + 1);
    ctx.lineTo(4, ty - 7);
    ctx.quadraticCurveTo(0, ty - 12, -4, ty - 7);
    ctx.closePath();
    part(ctx, mode, '#c3ccd2');
  } else if (tool === 'hammer') {
    ctx.rect(-6, ty - 4, 12, 6);
    part(ctx, mode, '#8d989f');
  } else if (tool === 'axe') {
    ctx.moveTo(0, ty + 2);
    ctx.lineTo(8, ty - 1);
    ctx.quadraticCurveTo(10, ty + 5, 8, ty + 9);
    ctx.lineTo(0, ty + 6);
    ctx.closePath();
    part(ctx, mode, '#c9d3d9');
  } else if (tool === 'pick') {
    ctx.moveTo(-10, ty + 4);
    ctx.quadraticCurveTo(0, ty - 5, 10, ty + 4);
    ctx.lineTo(9, ty + 5.5);
    ctx.quadraticCurveTo(0, ty - 1.5, -9, ty + 5.5);
    ctx.closePath();
    part(ctx, mode, '#a9b4bb');
  }
}

function drawCarried(ctx: Ctx, mode: Mode, carry: ColonistCarry, y: number): void {
  if (carry === 'none') return;
  if (carry === 'stone') {
    ctx.beginPath();
    ctx.moveTo(-9, y + 4);
    ctx.quadraticCurveTo(-11, y - 6, -2, y - 8);
    ctx.quadraticCurveTo(9, y - 9, 10, y);
    ctx.quadraticCurveTo(8, y + 6, -9, y + 4);
    ctx.closePath();
    part(ctx, mode, '#a7b0b6');
    if (mode === 'fill') {
      ellipsePath(ctx, -3, y - 4, 4, 1.8, -0.3);
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.fill();
    }
    return;
  }
  const bark = carry === 'tropicalWood' ? '#b86d2c' : '#8a5428';
  capsule(ctx, -14, y, 14, y - 2, 5);
  part(ctx, mode, bark);
  ellipsePath(ctx, 14, y - 2, 3.6, 5);
  part(ctx, mode, '#ecc48a');
  if (carry === 'tropicalWood' && mode === 'fill') {
    ctx.beginPath();
    ctx.moveTo(-4, y - 5);
    ctx.quadraticCurveTo(-2, y - 14, 6, y - 15);
    ctx.quadraticCurveTo(2, y - 9, -4, y - 5);
    ctx.fillStyle = '#5cc23a';
    ctx.fill();
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = '#173f0c';
    ctx.stroke();
  }
}

function drawHat(ctx: Ctx, mode: Mode, v: ColonistVariant, pal: Palette, hy: number, front: boolean): void {
  if (v === 'hero') {
    // wide-brimmed explorer hat with a band
    ellipsePath(ctx, 0, hy - 8, 17, 5.5);
    part(ctx, mode, shade(pal.hat, 0.08));
    ctx.beginPath();
    ctx.moveTo(-9, hy - 9);
    ctx.quadraticCurveTo(-9, hy - 21, 0, hy - 21);
    ctx.quadraticCurveTo(9, hy - 21, 9, hy - 9);
    ctx.closePath();
    part(ctx, mode, pal.hat);
    if (mode === 'fill') {
      ctx.beginPath();
      ctx.moveTo(-9, hy - 11);
      ctx.quadraticCurveTo(0, hy - 13, 9, hy - 11);
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = '#e8582f';
      ctx.stroke();
      // feather
      ctx.beginPath();
      ctx.moveTo(6, hy - 13);
      ctx.quadraticCurveTo(14, hy - 24, 10, hy - 30);
      ctx.quadraticCurveTo(9, hy - 20, 4, hy - 13);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = '#6a6a6a';
      ctx.stroke();
    }
  } else if (v === 'lumberjack') {
    // knitted cap with a pompom
    ctx.beginPath();
    ctx.moveTo(-12, hy - 6);
    ctx.quadraticCurveTo(-12, hy - 22, 0, hy - 22);
    ctx.quadraticCurveTo(12, hy - 22, 12, hy - 6);
    ctx.closePath();
    part(ctx, mode, pal.hat);
    capsule(ctx, -12, hy - 6, 12, hy - 6, 3);
    part(ctx, mode, shade(pal.hat, -0.15));
    ellipsePath(ctx, 0, hy - 23, 4.5, 4.5);
    part(ctx, mode, '#fff4dc');
    if (mode === 'fill') {
      ctx.beginPath();
      for (let i = -2; i <= 2; i += 1) {
        ctx.moveTo(i * 4, hy - 9);
        ctx.lineTo(i * 3.6, hy - 19);
      }
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = 'rgba(0,40,0,0.35)';
      ctx.stroke();
    }
  } else {
    // miner's hard hat with a lamp
    ellipsePath(ctx, 0, hy - 7, 15, 4.5);
    part(ctx, mode, shade(pal.hat, -0.1));
    ctx.beginPath();
    ctx.moveTo(-11, hy - 7);
    ctx.quadraticCurveTo(-11, hy - 22, 0, hy - 22);
    ctx.quadraticCurveTo(11, hy - 22, 11, hy - 7);
    ctx.closePath();
    part(ctx, mode, pal.hat);
    if (front) {
      ellipsePath(ctx, 4, hy - 13, 4, 3.6);
      part(ctx, mode, '#fff6b0');
    }
    if (mode === 'fill') {
      ellipsePath(ctx, -4, hy - 17, 3.4, 1.8, -0.4);
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.fill();
    }
  }
}

function drawFace(ctx: Ctx, mode: Mode, pal: Palette, hy: number, closed: boolean, v: ColonistVariant): void {
  if (mode === 'ink') return;
  const ex = 3;
  // eyes
  if (closed) {
    ctx.beginPath();
    ctx.moveTo(ex - 5.5, hy + 1);
    ctx.quadraticCurveTo(ex - 3.5, hy + 2.6, ex - 1.5, hy + 1);
    ctx.moveTo(ex + 2.5, hy + 1);
    ctx.quadraticCurveTo(ex + 4.5, hy + 2.6, ex + 6.5, hy + 1);
    ctx.lineWidth = 1.3;
    ctx.strokeStyle = INK;
    ctx.stroke();
  } else {
    for (const ox of [-3.5, 4.5]) {
      ellipsePath(ctx, ex + ox, hy, 2.9, 3.7);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = 0.9;
      ctx.strokeStyle = INK;
      ctx.stroke();
      ellipsePath(ctx, ex + ox + 0.9, hy + 0.6, 1.7, 2.3);
      ctx.fillStyle = '#1b120c';
      ctx.fill();
      ellipsePath(ctx, ex + ox + 1.5, hy - 0.4, 0.7, 0.7);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
    }
  }
  // brows
  ctx.beginPath();
  ctx.moveTo(ex - 6, hy - 5.5);
  ctx.lineTo(ex - 1.5, hy - 6.2);
  ctx.moveTo(ex + 2.5, hy - 6.2);
  ctx.lineTo(ex + 7, hy - 5.5);
  ctx.lineWidth = 1.3;
  ctx.strokeStyle = shade(pal.hair, -0.3);
  ctx.stroke();
  // cheeks
  ellipsePath(ctx, ex - 6.5, hy + 5, 2.4, 1.5);
  ctx.fillStyle = 'rgba(240,110,100,0.55)';
  ctx.fill();
  ellipsePath(ctx, ex + 8.5, hy + 5, 2.2, 1.4);
  ctx.fill();
  // nose and smile
  ellipsePath(ctx, ex + 1.5, hy + 3.4, 1.8, 1.4);
  ctx.fillStyle = shade(pal.skin, -0.12);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(ex - 2, hy + 6.5);
  ctx.quadraticCurveTo(ex + 1.5, hy + 9.4, ex + 5, hy + 6.3);
  ctx.lineWidth = 1.3;
  ctx.strokeStyle = '#6a2a14';
  ctx.stroke();
  if (v === 'lumberjack') {
    // stubble beard
    ctx.beginPath();
    ctx.moveTo(ex - 8, hy + 4);
    ctx.quadraticCurveTo(ex + 1, hy + 14, ex + 10, hy + 4);
    ctx.quadraticCurveTo(ex + 1, hy + 10, ex - 8, hy + 4);
    ctx.fillStyle = 'rgba(122,62,22,0.55)';
    ctx.fill();
  }
}

/** Draws one colonist with its feet at (0, 0) */
export function drawColonist(ctx: Ctx, p: ColonistPose): void {
  const pal = PALETTES[p.variant];
  ctx.save();
  if (p.flip) ctx.scale(-1, 1);
  if (p.lounge) {
    ctx.translate(0, -6);
    ctx.rotate(p.lounge);
  }
  ctx.translate(0, -p.bob);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const walking = p.moving && !p.lounge;
  const st = walking ? Math.sin(p.walk) : 0;
  const legSwing = st * 4.2;
  const lift = walking ? Math.max(0, Math.cos(p.walk)) * 1.6 : 0;
  const hipY = -15;
  const shoulderY = -28;
  const headY = -43;
  const carrying = p.carry !== 'none';
  const toolArmAngle = p.lounge
    ? -2.6
    : carrying
      ? 1.0
      : p.cheer > 0
        ? -2.7 + Math.sin(p.walk * 2) * 0.3
        : 0.25 + p.swing * 1.25 - (walking ? st * 0.5 : 0);
  const backArmAngle = p.lounge
    ? -2.5
    : carrying
      ? 0.9
      : p.cheer > 0
        ? -2.7 - Math.sin(p.walk * 2) * 0.3
        : 0.3 + (walking ? st * 0.55 : 0);

  for (const mode of ['ink', 'fill'] as Mode[]) {
    // far arm (behind the body)
    {
      const sx = -7;
      const len = 11;
      const ex = sx + Math.sin(backArmAngle) * len * -1;
      const ey = shoulderY + Math.cos(backArmAngle) * len;
      capsule(ctx, sx, shoulderY + 1, ex, ey, 3.3);
      part(ctx, mode, shade(pal.coat, -0.18));
      ellipsePath(ctx, ex, ey, 3.3, 3.3);
      part(ctx, mode, pal.skin);
    }
    // legs
    for (const side of [-1, 1]) {
      const fx = side * 4 + (side === 1 ? legSwing : -legSwing);
      const fy = -2 - (side === 1 ? lift : walking ? Math.max(0, -Math.cos(p.walk)) * 1.6 : 0);
      capsule(ctx, side * 3.6, hipY, fx, fy - 2, 3.4);
      part(ctx, mode, side === -1 ? shade(pal.pants, -0.15) : pal.pants);
      ellipsePath(ctx, fx + 1.5, fy, 4.8, 2.9);
      part(ctx, mode, pal.boots);
    }
    // backpack (hero) shows behind / to the side
    if (p.variant === 'hero' && !p.front) {
      ctx.beginPath();
      ctx.rect(-8, shoulderY - 1, 16, 15);
      part(ctx, mode, '#b07a3c');
    }
    // torso
    ctx.beginPath();
    ctx.moveTo(-9, shoulderY - 1);
    ctx.quadraticCurveTo(-11, hipY + 2, -8, hipY + 3);
    ctx.lineTo(8, hipY + 3);
    ctx.quadraticCurveTo(11, hipY + 2, 9, shoulderY - 1);
    ctx.quadraticCurveTo(0, shoulderY - 4, -9, shoulderY - 1);
    ctx.closePath();
    part(ctx, mode, pal.coat);
    if (mode === 'fill') {
      // belt + buckle
      ctx.beginPath();
      ctx.rect(-9.5, hipY - 1, 19, 3.4);
      ctx.fillStyle = '#3a2414';
      ctx.fill();
      if (p.front) {
        ctx.beginPath();
        ctx.rect(1, hipY - 1.6, 4.6, 4.6);
        ctx.fillStyle = '#f2c24a';
        ctx.fill();
        ctx.lineWidth = 0.8;
        ctx.strokeStyle = '#5a3a08';
        ctx.stroke();
        // coat buttons
        for (let i = 0; i < 2; i += 1) {
          ellipsePath(ctx, 2.5, shoulderY + 3 + i * 4.5, 1.1, 1.1);
          ctx.fillStyle = '#f6e7c1';
          ctx.fill();
        }
      } else if (p.variant === 'hero') {
        ctx.beginPath();
        ctx.moveTo(-6, shoulderY - 1);
        ctx.lineTo(-6, hipY);
        ctx.moveTo(6, shoulderY - 1);
        ctx.lineTo(6, hipY);
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#6b4423';
        ctx.stroke();
      }
      // shading on the far side
      ctx.beginPath();
      ctx.moveTo(-9, shoulderY);
      ctx.quadraticCurveTo(-11, hipY + 2, -8, hipY + 2);
      ctx.lineTo(-5, hipY + 2);
      ctx.quadraticCurveTo(-7, hipY - 4, -6, shoulderY);
      ctx.closePath();
      ctx.fillStyle = 'rgba(0,0,0,0.14)';
      ctx.fill();
    }
    // scarf
    ctx.beginPath();
    ctx.ellipse(0, shoulderY - 1.5, 8.5, 3.4, 0, 0, TAU);
    part(ctx, mode, pal.scarf);
    // head
    ellipsePath(ctx, 0, headY, 12.5, 12);
    part(ctx, mode, pal.skin);
    if (mode === 'fill') {
      // hair
      if (p.front) {
        ctx.beginPath();
        ctx.moveTo(-12, headY - 1);
        ctx.quadraticCurveTo(-13, headY - 11, -3, headY - 11);
        ctx.quadraticCurveTo(-6, headY - 6, -9, headY + 3);
        ctx.closePath();
        ctx.fillStyle = pal.hair;
        ctx.fill();
        // ear
        ellipsePath(ctx, -10.5, headY + 2, 2.6, 3.4);
        ctx.fillStyle = shade(pal.skin, -0.06);
        ctx.fill();
        ctx.lineWidth = 0.9;
        ctx.strokeStyle = inkOf(pal.skin);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.ellipse(0, headY + 1, 12, 10.5, 0, 0, TAU);
        ctx.fillStyle = pal.hair;
        ctx.fill();
        ellipsePath(ctx, 10.5, headY + 2, 2.6, 3.4);
        ctx.fillStyle = shade(pal.skin, -0.06);
        ctx.fill();
      }
      if (p.front) drawFace(ctx, mode, pal, headY + 1, p.eyesClosed, p.variant);
    }
    drawHat(ctx, mode, p.variant, pal, headY - 1, p.front);
    // near arm + tool (in front of the body)
    {
      const sx = 8;
      const len = 11;
      const ex = sx + Math.sin(-toolArmAngle) * len * -1;
      const ey = shoulderY + Math.cos(toolArmAngle) * len;
      if (!carrying) {
        ctx.save();
        ctx.translate(ex, ey);
        ctx.rotate(toolArmAngle - 0.2);
        drawTool(ctx, mode, p.tool);
        ctx.restore();
      }
      capsule(ctx, sx, shoulderY + 1, ex, ey, 3.4);
      part(ctx, mode, pal.coat);
      ellipsePath(ctx, ex, ey, 3.4, 3.4);
      part(ctx, mode, pal.skin);
    }
    if (carrying) drawCarried(ctx, mode, p.carry, hipY - 4);
  }
  ctx.restore();
}

/** The "Zzz" puffs over a sleeper (t grows with time) */
export function drawSleepZs(ctx: Ctx, x: number, y: number, t: number): void {
  ctx.save();
  ctx.font = '900 14px Rubik, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < 3; i += 1) {
    const u = (t * 0.55 + i / 3) % 1;
    const zx = x + 6 + u * 16 + Math.sin(u * Math.PI * 3) * 3;
    const zy = y - u * 30;
    const s = 0.6 + u * 0.8;
    const a = Math.min(1, u * 5) * (1 - Math.max(0, u - 0.65) / 0.35);
    ctx.globalAlpha = a;
    ctx.save();
    ctx.translate(zx, zy);
    ctx.scale(s, s);
    ctx.lineWidth = 2.8;
    ctx.strokeStyle = BODY_INK;
    ctx.strokeText('Z', 0, 0);
    ctx.fillStyle = '#ffffff';
    ctx.fillText('Z', 0, 0);
    ctx.restore();
  }
  ctx.restore();
}
