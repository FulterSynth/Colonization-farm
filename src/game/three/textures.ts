import * as THREE from 'three';

export interface IslandTextureSet {
  grassMap: THREE.CanvasTexture;
  grassBump: THREE.CanvasTexture;
  sandMap: THREE.CanvasTexture;
  cliffMap: THREE.CanvasTexture;
  cliffBump: THREE.CanvasTexture;
  soilMap: THREE.CanvasTexture;
  soilBump: THREE.CanvasTexture;
  woodMap: THREE.CanvasTexture;
  woodBump: THREE.CanvasTexture;
  barkMap: THREE.CanvasTexture;
  stoneMap: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  roofRedMap: THREE.CanvasTexture;
  roofBlueMap: THREE.CanvasTexture;
  stuccoMap: THREE.CanvasTexture;
  foliageMap: THREE.CanvasTexture;
  awningMap: THREE.CanvasTexture;
  waterMap: THREE.CanvasTexture;
  shadowDisc: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(size = 256): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

/** Deterministic fast hash PRNG so every procedural texture is crisp, reproducible, and seamless */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Toroidal wrap helper: draws shapes across 3x3 periodic offsets when near canvas edges
 * so every tiled texture has ZERO visible tiling seams!
 */
function drawSeamless(
  size: number,
  x: number,
  y: number,
  margin: number,
  drawFn: (ox: number, oy: number) => void,
): void {
  const oxList = [0];
  if (x < margin) oxList.push(size);
  if (x > size - margin) oxList.push(-size);

  const oyList = [0];
  if (y < margin) oyList.push(size);
  if (y > size - margin) oyList.push(-size);

  for (let i = 0; i < oxList.length; i += 1) {
    for (let j = 0; j < oyList.length; j += 1) {
      drawFn(x + oxList[i], y + oyList[j]);
    }
  }
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  maxAniso: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAniso;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** Seamless hand-painted Vizor sunlit meadow grass (albedo detail + soft bump) */
function createGrassTextures(maxAniso: number): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const size = 256;
  const rng = mulberry32(1013);
  const [c, ctx] = makeCanvas(size);

  // Neutral-bright warm painterly base (multiplied by rich terrain biome colors in shader)
  ctx.fillStyle = '#e7ecd9';
  ctx.fillRect(0, 0, size, size);

  // Soft watercolor mottling clouds
  for (let i = 0; i < 420; i += 1) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 8 + rng() * 18;
    const pick = i % 3;
    ctx.fillStyle =
      pick === 0
        ? 'rgba(255, 255, 224, 0.22)'
        : pick === 1
          ? 'rgba(156, 186, 128, 0.22)'
          : 'rgba(206, 224, 174, 0.20)';
    drawSeamless(size, x, y, r + 2, (ox, oy) => {
      ctx.beginPath();
      ctx.arc(ox, oy, r, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // Hand-painted Vizor clover & grass-blade tufts (curved 3-blade fans!)
  ctx.lineCap = 'round';
  for (let i = 0; i < 210; i += 1) {
    const x = rng() * size;
    const y = rng() * size;
    const h = 5 + rng() * 6;
    const isLight = i % 2 === 0;
    ctx.strokeStyle = isLight ? 'rgba(252, 255, 226, 0.34)' : 'rgba(110, 142, 82, 0.30)';
    ctx.lineWidth = 1.4;
    drawSeamless(size, x, y, 10, (ox, oy) => {
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.quadraticCurveTo(ox - 2.2, oy - h * 0.6, ox - 3.6, oy - h);
      ctx.moveTo(ox, oy);
      ctx.quadraticCurveTo(ox + 0.5, oy - h * 0.7, ox + 0.4, oy - h * 1.1);
      ctx.moveTo(ox, oy);
      ctx.quadraticCurveTo(ox + 2.4, oy - h * 0.55, ox + 3.8, oy - h * 0.9);
      ctx.stroke();
    });
  }

  // Tiny warm sunlit daisy/clover flecks
  for (let i = 0; i < 45; i += 1) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 1.4 + rng() * 1.1;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255, 252, 214, 0.52)' : 'rgba(130, 168, 92, 0.32)';
    drawSeamless(size, x, y, 4, (ox, oy) => {
      ctx.beginPath();
      ctx.arc(ox, oy, r, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // Matching soft seamless height/bump map
  const [bc, bctx] = makeCanvas(size);
  const brng = mulberry32(1013);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 420; i += 1) {
    const x = brng() * size;
    const y = brng() * size;
    const r = 8 + brng() * 16;
    const lum = i % 2 === 0 ? 150 : 106;
    bctx.fillStyle = `rgba(${lum},${lum},${lum},0.28)`;
    drawSeamless(size, x, y, r + 2, (ox, oy) => {
      bctx.beginPath();
      bctx.arc(ox, oy, r, 0, Math.PI * 2);
      bctx.fill();
    });
  }

  return {
    map: configureTexture(c, true, maxAniso, 1, 1),
    bump: configureTexture(bc, false, maxAniso, 1, 1),
  };
}

/** Seamless warm golden tropical beach sand with gentle wind-blown dune ripples */
function createSandTexture(maxAniso: number, sandHex = '#e6c873'): THREE.CanvasTexture {
  const size = 256;
  const rng = mulberry32(2027);
  const [c, ctx] = makeCanvas(size);

  ctx.fillStyle = sandHex;
  ctx.fillRect(0, 0, size, size);

  // Soft seamless sinusoidal sand ripples (strictly periodic across 256px!)
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 8) {
      const wave = Math.sin((y / size) * Math.PI * 10 + Math.sin((x / size) * Math.PI * 2) * 1.4);
      if (wave > 0.1) {
        ctx.fillStyle = `rgba(255, 246, 206, ${(wave * 0.15).toFixed(3)})`;
      } else {
        ctx.fillStyle = `rgba(164, 118, 52, ${(-wave * 0.12).toFixed(3)})`;
      }
      ctx.fillRect(x, y, 8, 2);
    }
  }

  // Fine warm mineral grains & tiny sunlit shell specks
  for (let i = 0; i < 620; i += 1) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 1 + rng() * 1.8;
    ctx.fillStyle =
      i % 4 === 0
        ? 'rgba(255, 250, 224, 0.42)'
        : i % 4 === 1
          ? 'rgba(154, 108, 48, 0.24)'
          : 'rgba(218, 178, 96, 0.28)';
    drawSeamless(size, x, y, 4, (ox, oy) => {
      ctx.beginPath();
      ctx.arc(ox, oy, r, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  return configureTexture(c, true, maxAniso, 1, 1);
}

/**
 * Seamless natural wild granite & basalt rock texture + matching organic bump map
 * for island boulders and sculpted cliff faces (ZERO man-made brick rows or mortar grids!).
 */
function createNaturalRockTextures(maxAniso: number): {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const size = 256;
  const rng = mulberry32(3037);
  const [c, ctx] = makeCanvas(size);
  const [bc, bctx] = makeCanvas(size);

  // Warm-cool weathered natural basalt/granite base
  ctx.fillStyle = '#737972';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  // Broad painterly irregular mineral planes (organic rotated blobs — never rectangular bricks!)
  for (let i = 0; i < 160; i += 1) {
    const x = rng() * size;
    const y = rng() * size;
    const rx = 14 + rng() * 34;
    const ry = 10 + rng() * 24;
    const rot = rng() * Math.PI;
    const tone = i % 5;
    ctx.fillStyle =
      tone === 0
        ? 'rgba(156, 163, 150, 0.24)'
        : tone === 1
          ? 'rgba(126, 132, 124, 0.24)'
          : tone === 2
            ? 'rgba(72, 78, 74, 0.26)'
            : tone === 3
              ? 'rgba(104, 111, 98, 0.22)'
              : 'rgba(176, 182, 168, 0.16)';
    const bumpLum = tone === 0 || tone === 4 ? 168 : tone === 2 ? 92 : 126;
    bctx.fillStyle = `rgba(${bumpLum},${bumpLum},${bumpLum},0.26)`;

    drawSeamless(size, x, y, Math.max(rx, ry) + 4, (ox, oy) => {
      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      bctx.save();
      bctx.translate(ox, oy);
      bctx.rotate(rot);
      bctx.beginPath();
      bctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      bctx.fill();
      bctx.restore();
    });
  }

  // Medium chipped stone facets & natural weathered rock dimples
  for (let i = 0; i < 240; i += 1) {
    const x = rng() * size;
    const y = rng() * size;
    const rx = 4 + rng() * 13;
    const ry = 3 + rng() * 10;
    const rot = rng() * Math.PI;
    const pick = i % 7;
    ctx.fillStyle =
      pick === 0
        ? 'rgba(92, 136, 56, 0.20)'
        : pick === 1 || pick === 2
          ? 'rgba(196, 202, 190, 0.18)'
          : pick === 3 || pick === 4
            ? 'rgba(52, 58, 54, 0.22)'
            : 'rgba(136, 140, 128, 0.18)';
    const bLum = pick === 1 || pick === 2 ? 176 : pick === 3 || pick === 4 ? 84 : 132;
    bctx.fillStyle = `rgba(${bLum},${bLum},${bLum},0.22)`;

    drawSeamless(size, x, y, Math.max(rx, ry) + 2, (ox, oy) => {
      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      bctx.save();
      bctx.translate(ox, oy);
      bctx.rotate(rot);
      bctx.beginPath();
      bctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      bctx.fill();
      bctx.restore();
    });
  }

  // Subtle irregular organic rock fissures (short crooked natural hairline cracks, NOT a grid!)
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  bctx.lineCap = 'round';
  bctx.lineJoin = 'round';
  for (let i = 0; i < 26; i += 1) {
    const sx = rng() * size;
    const sy = rng() * size;
    const baseAngle = rng() * Math.PI * 2;
    const segs = 3 + Math.floor(rng() * 3);
    const pts: Array<[number, number]> = [[0, 0]];
    let cx = 0;
    let cy = 0;
    let ang = baseAngle;
    for (let s = 0; s < segs; s += 1) {
      ang += (rng() - 0.5) * 1.15;
      const step = 7 + rng() * 11;
      cx += Math.cos(ang) * step;
      cy += Math.sin(ang) * step;
      pts.push([cx, cy]);
    }
    const maxR = Math.hypot(cx, cy) + 12;

    drawSeamless(size, sx, sy, maxR, (ox, oy) => {
      // Soft sunlit rim beside fissure
      ctx.strokeStyle = 'rgba(202, 208, 196, 0.24)';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      pts.forEach(([px, py], idx) => {
        if (idx === 0) ctx.moveTo(ox + px + 1.2, oy + py + 1.2);
        else ctx.lineTo(ox + px + 1.2, oy + py + 1.2);
      });
      ctx.stroke();

      // Natural rock hairline crack
      ctx.strokeStyle = 'rgba(38, 43, 40, 0.34)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      pts.forEach(([px, py], idx) => {
        if (idx === 0) ctx.moveTo(ox + px, oy + py);
        else ctx.lineTo(ox + px, oy + py);
      });
      ctx.stroke();

      // Matching bump groove
      bctx.strokeStyle = 'rgba(42, 42, 42, 0.45)';
      bctx.lineWidth = 2.0;
      bctx.beginPath();
      pts.forEach(([px, py], idx) => {
        if (idx === 0) bctx.moveTo(ox + px, oy + py);
        else bctx.lineTo(ox + px, oy + py);
      });
      bctx.stroke();
    });
  }

  // Fine mineral granite speckles (quartz flecks & dark mica)
  for (let i = 0; i < 480; i += 1) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 0.8 + rng() * 1.6;
    ctx.fillStyle =
      i % 3 === 0
        ? 'rgba(222, 228, 218, 0.26)'
        : i % 3 === 1
          ? 'rgba(44, 48, 46, 0.28)'
          : 'rgba(116, 134, 88, 0.16)';
    drawSeamless(size, x, y, 3, (ox, oy) => {
      ctx.beginPath();
      ctx.arc(ox, oy, r, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  return {
    map: configureTexture(c, true, maxAniso, 1, 1),
    bump: configureTexture(bc, false, maxAniso, 1, 1),
  };
}

/** Rich seamless tilled dark garden loam with sculpted furrows */
function createSoilTextures(maxAniso: number): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const size = 256;
  const rng = mulberry32(4049);
  const [c, ctx] = makeCanvas(size);
  const [bc, bctx] = makeCanvas(size);

  ctx.fillStyle = '#5c381c';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  // Smooth rounded garden furrows (8 rows across 256px -> 32px pitch)
  for (let y = 0; y < size; y += 32) {
    const grad = ctx.createLinearGradient(0, y, 0, y + 32);
    grad.addColorStop(0, '#3a210e');
    grad.addColorStop(0.28, '#734826');
    grad.addColorStop(0.55, '#865630');
    grad.addColorStop(0.82, '#5a3519');
    grad.addColorStop(1, '#3a210e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, y, size, 32);

    const bgrad = bctx.createLinearGradient(0, y, 0, y + 32);
    bgrad.addColorStop(0, '#383838');
    bgrad.addColorStop(0.5, '#d8d8d8');
    bgrad.addColorStop(1, '#383838');
    bctx.fillStyle = bgrad;
    bctx.fillRect(0, y, size, 32);
  }

  // Organic soil clods
  for (let i = 0; i < 420; i += 1) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 1.6 + rng() * 3.2;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(32, 16, 6, 0.30)' : 'rgba(156, 108, 62, 0.25)';
    drawSeamless(size, x, y, 6, (ox, oy) => {
      ctx.beginPath();
      ctx.arc(ox, oy, r, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  return {
    map: configureTexture(c, true, maxAniso),
    bump: configureTexture(bc, false, maxAniso),
  };
}

/** Seamless handcrafted storybook timber planks with grain fibers, bevels & iron nails */
function createWoodTextures(maxAniso: number): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const size = 256;
  const rng = mulberry32(5051);
  const [c, ctx] = makeCanvas(size);
  const [bc, bctx] = makeCanvas(size);

  ctx.fillStyle = '#9e652e';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#888888';
  bctx.fillRect(0, 0, size, size);

  const plankH = 32;
  for (let row = 0; row < 8; row += 1) {
    const y = row * plankH;
    const grad = ctx.createLinearGradient(0, y, 0, y + plankH);
    const toneShift = (row % 3) * 8 - 8;
    grad.addColorStop(0, `rgb(${182 + toneShift}, ${122 + toneShift}, ${62 + toneShift})`);
    grad.addColorStop(0.14, `rgb(${164 + toneShift}, ${106 + toneShift}, ${50 + toneShift})`);
    grad.addColorStop(0.84, `rgb(${144 + toneShift}, ${88 + toneShift}, ${40 + toneShift})`);
    grad.addColorStop(1, `rgb(${84}, ${46}, ${18})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, y, size, plankH);

    // Subtle woodgrain fiber waves
    for (let g = 0; g < 6; g += 1) {
      const gy = y + 4 + g * 4.2;
      ctx.strokeStyle = g % 2 === 0 ? 'rgba(255, 224, 174, 0.16)' : 'rgba(54, 26, 8, 0.22)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let x = 0; x <= size; x += 16) {
        const wy = gy + Math.sin((x / size) * Math.PI * 2 + row * 1.4 + g) * 1.4;
        if (x === 0) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();
    }

    // Crisp dark bevel seam between planks
    ctx.fillStyle = 'rgba(30, 14, 5, 0.65)';
    ctx.fillRect(0, y + plankH - 2, size, 2);
    bctx.fillStyle = '#282828';
    bctx.fillRect(0, y + plankH - 2, size, 2);
    bctx.fillStyle = '#b4b4b4';
    bctx.fillRect(0, y, size, 2);

    // Staggered vertical plank end joint & forged iron nails
    const splitX = ((row * 96 + 40) % size);
    ctx.fillStyle = 'rgba(34, 16, 6, 0.55)';
    ctx.fillRect(splitX, y, 2, plankH);
    bctx.fillStyle = '#303030';
    bctx.fillRect(splitX, y, 2, plankH);

    ctx.fillStyle = '#2b1a0e';
    drawSeamless(size, (splitX + 10) % size, y + 15, 6, (ox, oy) => {
      ctx.beginPath();
      ctx.arc(ox, oy, 2.3, 0, Math.PI * 2);
      ctx.fill();
    });
    drawSeamless(size, (splitX - 10 + size) % size, y + 15, 6, (ox, oy) => {
      ctx.beginPath();
      ctx.arc(ox, oy, 2.3, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // Gentle grain dust
  for (let i = 0; i < 160; i += 1) {
    const x = rng() * size;
    const y = rng() * size;
    ctx.fillStyle = 'rgba(48, 24, 8, 0.14)';
    ctx.fillRect(x, y, 6, 1);
  }

  return {
    map: configureTexture(c, true, maxAniso),
    bump: configureTexture(bc, false, maxAniso),
  };
}

/** Seamless natural tropical & oak tree bark (replaces nailed planks on tree trunks!) */
function createBarkTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const rng = mulberry32(6067);
  const [c, ctx] = makeCanvas(size);

  ctx.fillStyle = '#754b28';
  ctx.fillRect(0, 0, size, size);

  // Horizontal organic palm/tree growth rings + vertical fissures
  for (let y = 0; y < size; y += 16) {
    ctx.fillStyle = y % 32 === 0 ? 'rgba(148, 102, 58, 0.34)' : 'rgba(54, 30, 12, 0.32)';
    ctx.fillRect(0, y, size, 6);
  }
  for (let i = 0; i < 180; i += 1) {
    const x = rng() * size;
    const y = rng() * size;
    const h = 14 + rng() * 24;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(42, 22, 8, 0.35)' : 'rgba(168, 120, 72, 0.24)';
    drawSeamless(size, x, y, 26, (ox, oy) => {
      ctx.fillRect(ox, oy, 3, h);
    });
  }

  return configureTexture(c, true, maxAniso, 1, 2);
}

/** Seamless dressed colonial masonry stone blocks + matching chiseled mortar bump map */
function createStoneTextures(maxAniso: number): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const size = 256;
  const rng = mulberry32(7079);
  const [c, ctx] = makeCanvas(size);
  const [bc, bctx] = makeCanvas(size);

  ctx.fillStyle = '#4f544e';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#383838';
  bctx.fillRect(0, 0, size, size);

  const rows = 4;
  const cols = 4;
  const bh = size / rows;
  const bw = size / cols;

  for (let r = 0; r < rows; r += 1) {
    const offset = (r % 2) * (bw * 0.5);
    for (let col = -1; col <= cols; col += 1) {
      const bx = col * bw + offset + 3;
      const by = r * bh + 3;
      const w = bw - 6;
      const h = bh - 6;
      const shade = 122 + ((r * 19 + (col + 4) * 23) % 34);

      const grad = ctx.createLinearGradient(bx, by, bx, by + h);
      grad.addColorStop(0, `rgb(${shade + 18}, ${shade + 20}, ${shade + 14})`);
      grad.addColorStop(0.5, `rgb(${shade}, ${shade + 4}, ${shade + 1})`);
      grad.addColorStop(1, `rgb(${shade - 22}, ${shade - 18}, ${shade - 20})`);
      ctx.fillStyle = grad;
      ctx.fillRect(bx, by, w, h);

      // Chiseled rim highlight
      ctx.fillStyle = 'rgba(240, 246, 236, 0.24)';
      ctx.fillRect(bx + 2, by + 2, w - 4, 4);

      bctx.fillStyle = '#c8c8c8';
      bctx.fillRect(bx, by, w, h);
      bctx.fillStyle = '#e4e4e4';
      bctx.fillRect(bx + 3, by + 3, w - 6, h - 6);
    }
  }

  // Subtle moss specks & stone grain
  for (let i = 0; i < 240; i += 1) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 1.5 + rng() * 3.5;
    ctx.fillStyle = i % 6 === 0 ? 'rgba(90, 152, 58, 0.30)' : 'rgba(38, 42, 40, 0.18)';
    drawSeamless(size, x, y, 6, (ox, oy) => {
      ctx.beginPath();
      ctx.arc(ox, oy, r, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  return {
    map: configureTexture(c, true, maxAniso),
    bump: configureTexture(bc, false, maxAniso),
  };
}

/** Seamless hand-painted scalloped roof shingles (Terracotta Red or Slate Blue!) */
function createRoofShingleTexture(
  maxAniso: number,
  palette: { base: string; light: string; mid: string; shadow: string; groove: string },
  seed: number,
): THREE.CanvasTexture {
  const size = 256;
  const rng = mulberry32(seed);
  const [c, ctx] = makeCanvas(size);

  ctx.fillStyle = palette.base;
  ctx.fillRect(0, 0, size, size);

  const rows = 8;
  const cols = 8;
  const rowH = size / rows;
  const colW = size / cols;

  for (let r = -1; r <= rows; r += 1) {
    const offset = (r % 2 === 0 ? 0 : 0.5) * colW;
    for (let col = -1; col <= cols + 1; col += 1) {
      const cx = col * colW + offset;
      const cy = r * rowH;

      // Subtle per-tile warm/cool hue variation for authentic hand-laid storybook roofs
      const v = rng();
      const fill = v < 0.34 ? palette.light : v < 0.72 ? palette.mid : palette.base;

      // Drop shadow beneath scalloped tile edge
      ctx.fillStyle = palette.groove;
      ctx.beginPath();
      ctx.roundRect(cx + 1, cy + 3, colW - 2, rowH + 3, [2, 2, colW * 0.42, colW * 0.42]);
      ctx.fill();

      // Main scalloped shingle body
      const grad = ctx.createLinearGradient(cx, cy, cx, cy + rowH);
      grad.addColorStop(0, palette.shadow);
      grad.addColorStop(0.35, fill);
      grad.addColorStop(1, palette.light);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(cx + 1.5, cy + 1, colW - 3, rowH + 1, [2, 2, colW * 0.4, colW * 0.4]);
      ctx.fill();

      // Crisp sunlit lip highlight
      ctx.strokeStyle = 'rgba(255, 248, 226, 0.24)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx + colW * 0.5, cy + rowH - 5, colW * 0.34, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    }
  }

  return configureTexture(c, true, maxAniso, 2, 2);
}

/** Seamless warm colonial sun-baked cream stucco plaster */
function createStuccoTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const rng = mulberry32(8089);
  const [c, ctx] = makeCanvas(size);

  ctx.fillStyle = '#f8ecd4';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 380; i += 1) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 6 + rng() * 18;
    ctx.fillStyle =
      i % 3 === 0
        ? 'rgba(255, 252, 240, 0.24)'
        : i % 3 === 1
          ? 'rgba(216, 188, 146, 0.20)'
          : 'rgba(235, 212, 174, 0.18)';
    drawSeamless(size, x, y, r + 2, (ox, oy) => {
      ctx.beginPath();
      ctx.arc(ox, oy, r, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  return configureTexture(c, true, maxAniso, 2, 2);
}

/** Seamless painterly leaf-cluster texture for lush Vizor trees, bushes & palm fronds */
function createFoliageTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const rng = mulberry32(9091);
  const [c, ctx] = makeCanvas(size);

  // Bright neutral-warm base so material color tint controls each foliage shade cleanly
  ctx.fillStyle = '#e6eed8';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 320; i += 1) {
    const x = rng() * size;
    const y = rng() * size;
    const rx = 6 + rng() * 10;
    const ry = 3.5 + rng() * 5.5;
    const rot = rng() * Math.PI;
    ctx.fillStyle =
      i % 3 === 0
        ? 'rgba(255, 255, 224, 0.30)'
        : i % 3 === 1
          ? 'rgba(136, 168, 114, 0.28)'
          : 'rgba(196, 224, 160, 0.24)';
    drawSeamless(size, x, y, rx + 2, (ox, oy) => {
      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }

  return configureTexture(c, true, maxAniso, 1, 1);
}

/** Crisp seamless terracotta & cream striped canvas awning texture (replaces 5 touching meshes!) */
function createAwningTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = makeCanvas(size);

  const stripes = 6;
  const sw = size / stripes;
  for (let i = 0; i < stripes; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? '#faf1de' : '#cc4a28';
    ctx.fillRect(i * sw, 0, sw, size);
    // Subtle woven fabric shading at stripe edge
    ctx.fillStyle = 'rgba(42, 18, 8, 0.14)';
    ctx.fillRect(i * sw, 0, 3, size);
  }
  // Subtle canvas weave cross-hatch
  ctx.fillStyle = 'rgba(255, 250, 236, 0.08)';
  for (let y = 0; y < size; y += 6) {
    ctx.fillRect(0, y, size, 2);
  }

  return configureTexture(c, true, maxAniso, 1, 1);
}

/** Seamless painterly tropical ocean caustics & gentle ripple strokes */
function createWaterTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const rng = mulberry32(1117);
  const [c, ctx] = makeCanvas(size);

  ctx.fillStyle = '#1b82cc';
  ctx.fillRect(0, 0, size, size);

  // Soft seamless glowing sea-caustic ribbons
  for (let i = 0; i < 240; i += 1) {
    const x = rng() * size;
    const y = rng() * size;
    const rx = 12 + rng() * 18;
    const ry = 2.5 + rng() * 3.5;
    ctx.fillStyle =
      i % 3 === 0
        ? 'rgba(130, 224, 255, 0.24)'
        : i % 3 === 1
          ? 'rgba(14, 78, 146, 0.24)'
          : 'rgba(218, 248, 255, 0.16)';
    drawSeamless(size, x, y, rx + 2, (ox, oy) => {
      ctx.beginPath();
      ctx.ellipse(ox, oy, rx, ry, 0.18, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  return configureTexture(c, true, maxAniso, 16, 16);
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128);
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(12, 24, 12, 0.62)');
  grad.addColorStop(0.55, 'rgba(12, 24, 12, 0.28)');
  grad.addColorStop(1, 'rgba(12, 24, 12, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createIslandTextures(maxAniso: number, _grassHex: string, sandHex: string): IslandTextureSet {
  const cappedAniso = Math.min(8, Math.max(1, maxAniso));
  const grass = createGrassTextures(cappedAniso);
  const sandMap = createSandTexture(cappedAniso, sandHex);
  const cliff = createNaturalRockTextures(cappedAniso);
  const soil = createSoilTextures(cappedAniso);
  const wood = createWoodTextures(cappedAniso);
  const barkMap = createBarkTexture(cappedAniso);
  const stone = createStoneTextures(cappedAniso);
  const roofRedMap = createRoofShingleTexture(
    cappedAniso,
    {
      base: '#bf4222',
      light: '#db5c34',
      mid: '#cc4a27',
      shadow: '#8f2c14',
      groove: '#5e1a0b',
    },
    9901,
  );
  const roofBlueMap = createRoofShingleTexture(
    cappedAniso,
    {
      base: '#2b6b92',
      light: '#448ab3',
      mid: '#34789f',
      shadow: '#1d4c6b',
      groove: '#113047',
    },
    9917,
  );
  const stuccoMap = createStuccoTexture(cappedAniso);
  const foliageMap = createFoliageTexture(cappedAniso);
  const awningMap = createAwningTexture(cappedAniso);
  const waterMap = createWaterTexture(cappedAniso);
  const shadowDisc = createContactShadowTexture();

  return {
    grassMap: grass.map,
    grassBump: grass.bump,
    sandMap,
    cliffMap: cliff.map,
    cliffBump: cliff.bump,
    soilMap: soil.map,
    soilBump: soil.bump,
    woodMap: wood.map,
    woodBump: wood.bump,
    barkMap,
    stoneMap: stone.map,
    stoneBump: stone.bump,
    roofRedMap,
    roofBlueMap,
    stuccoMap,
    foliageMap,
    awningMap,
    waterMap,
    shadowDisc,
    dispose: () => {
      grass.map.dispose();
      grass.bump.dispose();
      sandMap.dispose();
      cliff.map.dispose();
      cliff.bump.dispose();
      soil.map.dispose();
      soil.bump.dispose();
      wood.map.dispose();
      wood.bump.dispose();
      barkMap.dispose();
      stone.map.dispose();
      stone.bump.dispose();
      roofRedMap.dispose();
      roofBlueMap.dispose();
      stuccoMap.dispose();
      foliageMap.dispose();
      awningMap.dispose();
      waterMap.dispose();
      shadowDisc.dispose();
    },
  };
}
