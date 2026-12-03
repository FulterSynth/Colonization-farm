/**
 * Makes baked vector art read like the pre-rendered, hand-finished bitmaps of 2010 Flash farm games:
 * light from the upper left rolls over each silhouette, the far edges sink into a cool shade, the foot
 * sits in a little ambient occlusion and a fine painterly grain breaks up the flat fills.
 *
 * Everything here works on an already drawn canvas (canvas px) and never paints outside the picture's
 * own pixels, so sprites need no outline to stand out from the grass.
 */

export interface LightOpts {
  /** Overall strength, 0..1 (default 1) */
  amount?: number;
  /** Width of the shaded far edge, in design px (default 3.2) */
  rim?: number;
  /** How high the ambient occlusion at the foot reaches, in design px (0 turns it off; default 14) */
  ao?: number;
  /** Strength of the painterly grain, 0..1 (default 1) */
  grain?: number;
  /** Strength of the soft light/shade sweep across the whole picture, 0..1 (default 1) */
  sweep?: number;
}

function canvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
}

let grainTile: HTMLCanvasElement | null = null;

/**
 * A seamless 96 px tile of mid-grey value noise in two octaves: fine speckles over soft blotches,
 * like brush texture on a painted bitmap.
 */
function getGrainTile(): HTMLCanvasElement {
  if (grainTile) return grainTile;
  const N = 96;
  const c = canvas(N, N);
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(N, N);
  let seed = 1337;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  // coarse lattice for the blotches (wraps around so the tile is seamless)
  const G = 12;
  const lattice: number[] = [];
  for (let i = 0; i < G * G; i += 1) lattice.push(rnd());
  const lat = (x: number, y: number) => lattice[((y + G) % G) * G + ((x + G) % G)];
  for (let y = 0; y < N; y += 1) {
    for (let x = 0; x < N; x += 1) {
      const fx = (x / N) * G;
      const fy = (y / N) * G;
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const u = fx - x0;
      const v = fy - y0;
      const su = u * u * (3 - 2 * u);
      const sv = v * v * (3 - 2 * v);
      const blot =
        lat(x0, y0) * (1 - su) * (1 - sv) +
        lat(x0 + 1, y0) * su * (1 - sv) +
        lat(x0, y0 + 1) * (1 - su) * sv +
        lat(x0 + 1, y0 + 1) * su * sv;
      const fine = rnd();
      const val = 128 + (blot - 0.5) * 70 + (fine - 0.5) * 64;
      const o = (y * N + x) * 4;
      img.data[o] = val;
      img.data[o + 1] = val;
      img.data[o + 2] = val;
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  grainTile = c;
  return c;
}

/** The picture's pixels that the same picture, moved by (dx, dy), does not cover: one rim of it */
function rimOf(art: HTMLCanvasElement, dx: number, dy: number, color: string): HTMLCanvasElement {
  const c = canvas(art.width, art.height);
  const ctx = c.getContext('2d')!;
  ctx.drawImage(art, 0, 0);
  ctx.globalCompositeOperation = 'destination-out';
  ctx.drawImage(art, dx, dy);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, c.width, c.height);
  return c;
}

/**
 * Lights a freshly drawn sprite in place.
 * k: canvas px per design px. (ax, ay): the sprite's ground anchor in canvas px.
 */
export function lightArt(art: HTMLCanvasElement, k: number, ax: number, ay: number, opts: LightOpts = {}): void {
  const amount = opts.amount ?? 1;
  if (amount <= 0) return;
  const W = art.width;
  const H = art.height;
  const actx = art.getContext('2d')!;
  const layer = canvas(W, H);
  const lctx = layer.getContext('2d')!;

  // 1. Shade: the far (lower right) edges turn away from the sun and sink into a cool shade,
  //    fading in over a few px; plus a soft sweep from a lit upper left to a shaded lower right.
  const rimW = Math.max(1.2, (opts.rim ?? 3.2) * k);
  const shadeRim = rimOf(art, -rimW * 0.55, -rimW * 0.5, '#6d7a96');
  const steps = 5;
  for (let i = 0; i < steps; i += 1) {
    lctx.globalAlpha = 1 - i / steps;
    lctx.drawImage(shadeRim, (-i * rimW * 0.55) / steps, (-i * rimW * 0.5) / steps);
  }
  lctx.globalAlpha = 1;
  const sweep = (opts.sweep ?? 1) * amount;
  if (sweep > 0) {
    const g = lctx.createLinearGradient(W * 0.15, H * 0.05, W * 0.85, H * 0.95);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.55, 'rgba(255,255,255,0)');
    g.addColorStop(1, `rgba(120,128,150,${0.55 * sweep})`);
    lctx.globalCompositeOperation = 'source-over';
    lctx.fillStyle = g;
    lctx.fillRect(0, 0, W, H);
  }
  // ambient occlusion where the object meets the ground
  const ao = opts.ao ?? 14;
  if (ao > 0) {
    const g = lctx.createLinearGradient(0, ay + 2 * k, 0, ay - ao * k);
    g.addColorStop(0, 'rgba(70,58,46,0.85)');
    g.addColorStop(0.45, 'rgba(110,98,86,0.35)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    lctx.fillStyle = g;
    lctx.fillRect(0, 0, W, H);
  }
  lctx.globalCompositeOperation = 'destination-in';
  lctx.drawImage(art, 0, 0);
  actx.save();
  actx.globalCompositeOperation = 'multiply';
  actx.globalAlpha = 0.62 * amount;
  actx.drawImage(layer, 0, 0);
  actx.restore();

  // 2. Light: the edges facing the sun catch a warm glow that fades inwards
  lctx.globalCompositeOperation = 'copy';
  lctx.globalAlpha = 1;
  const litRim = rimOf(art, rimW * 0.5, rimW * 0.42, '#ffe7a8');
  lctx.drawImage(litRim, 0, 0);
  lctx.globalCompositeOperation = 'source-over';
  for (let i = 1; i < 4; i += 1) {
    lctx.globalAlpha = 1 - i / 4;
    lctx.drawImage(litRim, (i * rimW * 0.4) / 4, (i * rimW * 0.34) / 4);
  }
  lctx.globalAlpha = 1;
  lctx.globalCompositeOperation = 'destination-in';
  lctx.drawImage(art, 0, 0);
  actx.save();
  actx.globalCompositeOperation = 'screen';
  actx.globalAlpha = 0.34 * amount;
  actx.drawImage(layer, 0, 0);
  actx.restore();

  // 3. Painterly grain over everything (scaled with the art, so it looks the same at every zoom)
  const grain = (opts.grain ?? 1) * amount;
  if (grain > 0) {
    const tile = getGrainTile();
    const ts = tile.width * Math.max(0.5, k * 0.62);
    lctx.globalCompositeOperation = 'copy';
    lctx.globalAlpha = 1;
    for (let y = 0; y < H; y += ts) {
      for (let x = 0; x < W; x += ts) lctx.drawImage(tile, x, y, ts, ts);
    }
    lctx.globalCompositeOperation = 'destination-in';
    lctx.drawImage(art, 0, 0);
    actx.save();
    actx.globalCompositeOperation = 'overlay';
    actx.globalAlpha = 0.32 * grain;
    actx.drawImage(layer, 0, 0);
    actx.restore();
  }
}
