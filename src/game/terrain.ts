/**
 * Shared pure terrain geometry & island bounds math.
 *
 * Grid subdivision:
 *   Each classic tile is subdivided into 4 smaller cells (2x2) at TILE_SIZE = 1.0,
 *   spanning GRID_MIN = -20 to GRID_MAX = 19 (40x40 fine cells — expanded spacious island!).
 *   One farm plot occupies 2x2 = 4 cells; 3x3 stations occupy 9 cells; small trees/rocks 1x1, medium/large 2x2.
 *
 * Island Geography (Vizor "Зомбі Ферма" Starter Island style):
 *   - Lower / main island: spacious sunlit meadow & golden sandy shore, fully accessible.
 *   - Upper cliff plateau: elevated rocky cliff mesa ("ділянка землі на скелі")
 *     rising sharply ~3.05 units above the main island with sculpted stone cliff walls — LOCKED for now!
 *   - Strict cliff-front clearance prevents buildings, Hero, and Workers from clipping cliff boulders.
 */

export const TILE_SIZE = 1.0;
export const GRID_MIN = -20;
export const GRID_MAX = 19;

export const ISLAND_HALF_SPAN = 19.8;

export const CLIFF_WALL_START = 7.4;
export const CLIFF_PLATEAU_START = 9.2;
export const CLIFF_PLATEAU_HEIGHT = 3.05;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Natural rounded-square (squircle) island mask in world coordinates (wx, wz).
 * Returns <= 1.0 inside the island, > 1.0 on the coastal beach / ocean.
 */
export function getIslandSquircleMetric(wx: number, wz: number): number {
  const nx = wx / ISLAND_HALF_SPAN;
  const nz = wz / ISLAND_HALF_SPAN;
  const base = Math.pow(Math.abs(nx), 4) + Math.pow(Math.abs(nz), 4);
  const coastWave =
    Math.sin(wx * 0.25 + 0.6) * 0.032 +
    Math.cos(wz * 0.28 - 0.4) * 0.032 +
    Math.sin((wx - wz) * 0.16) * 0.02;
  return base - coastWave;
}

/**
 * Organic cliff edge line coordinate (positive = toward top-back of screen).
 * Adds gentle rocky crags along the cliff face so it looks like a natural Zombie Farm mesa.
 */
export function getCliffLineCoord(wx: number, wz: number): number {
  const diag = -(wx + wz);
  const perp = wx - wz;
  const rockCrags =
    Math.sin(perp * 0.34 + 0.5) * 0.68 +
    Math.cos(perp * 0.7 - 0.3) * 0.26;
  return diag + rockCrags;
}

/**
 * True if world point (wx, wz) sits on or within the collision buffer of the elevated rocky cliff face
 * or top plateau (currently locked). Includes a 1.15-unit clearance margin so buildings, trees, Hero,
 * and Workers NEVER intersect the front cliff wall boulders!
 */
export function isOnUpperCliff(wx: number, wz: number): boolean {
  return getCliffLineCoord(wx, wz) >= CLIFF_WALL_START - 1.15;
}

/**
 * True if world point (wx, wz) sits squarely on the flat grassy top of the upper cliff plateau
 * cleanly inside the outer rocky cliff rim boulders.
 */
export function isOnCliffPlateauTop(wx: number, wz: number): boolean {
  const m = getIslandSquircleMetric(wx, wz);
  return m <= 0.78 && getCliffLineCoord(wx, wz) >= CLIFF_PLATEAU_START + 0.85;
}

/**
 * Whether fine grid cell (gx, gz) is inside the flat dry island shoreline (excludes sloped wet beach & water).
 */
export function isInsideIslandBounds(gx: number, gz: number): boolean {
  if (gx < GRID_MIN || gx > GRID_MAX || gz < GRID_MIN || gz > GRID_MAX) return false;
  const wx = gx * TILE_SIZE;
  const wz = gz * TILE_SIZE;
  return getIslandSquircleMetric(wx, wz) <= 0.83;
}

/**
 * Whether fine grid cell (gx, gz) is ACCESSIBLE playable land on the lower island
 * (excludes ocean, wet coastal drop-off, locked upper cliff plateau, AND cliff-boulder buffer).
 */
export function isInsideIslandLand(gx: number, gz: number): boolean {
  if (!isInsideIslandBounds(gx, gz)) return false;
  const wx = gx * TILE_SIZE;
  const wz = gz * TILE_SIZE;
  return !isOnUpperCliff(wx, wz);
}

/**
 * Continuous terrain elevation Y at world coordinates (wx, wz).
 * - Lower main island: flat sunlit ground (y ~ 0.0).
 * - Steep craggy rocky cliff wall rising into a flat elevated mesa (y ~ 3.05).
 * - Coastal drop around the outer squircle rim into the cobalt ocean.
 */
export function getTerrainHeight(wx: number, wz: number): number {
  const m = getIslandSquircleMetric(wx, wz);
  const cliffCoord = getCliffLineCoord(wx, wz);

  const cliffFactor = smoothstep(CLIFF_WALL_START, CLIFF_PLATEAU_START, cliffCoord);
  const plateauRipple =
    cliffFactor > 0.85
      ? Math.sin(wx * 0.38) * Math.cos(wz * 0.38) * 0.055
      : 0;
  const landHeight = cliffFactor * CLIFF_PLATEAU_HEIGHT + plateauRipple;

  if (m <= 0.86) {
    return Math.max(0, landHeight);
  }
  const coastDrop = smoothstep(0.86, 1.24, m);
  return landHeight * (1 - coastDrop) - coastDrop * 1.15;
}

/**
 * How much rocky cliff stone shows at (wx, wz) — 1.0 on the steep cliff wall & rocky back rim.
 */
export function getCliffRockFactor(wx: number, wz: number): number {
  const m = getIslandSquircleMetric(wx, wz);
  const cliffCoord = getCliffLineCoord(wx, wz);
  const inFrontWall =
    smoothstep(CLIFF_WALL_START - 0.35, CLIFF_WALL_START + 0.35, cliffCoord) *
    (1 - smoothstep(CLIFF_PLATEAU_START - 0.15, CLIFF_PLATEAU_START + 0.45, cliffCoord));
  const inBackCliff =
    smoothstep(CLIFF_WALL_START, CLIFF_PLATEAU_START, cliffCoord) *
    smoothstep(0.76, 0.96, m);
  return Math.min(1, Math.max(inFrontWall, inBackCliff));
}

/**
 * Sand blend factor (0 = lush grass, 1 = warm golden beach sand).
 * Only applies on the lower island shoreline — the upper cliff drops via slate stone.
 */
export function getSandFactor(wx: number, wz: number): number {
  const m = getIslandSquircleMetric(wx, wz);
  const cliffCoord = getCliffLineCoord(wx, wz);
  const lowMask = 1 - smoothstep(CLIFF_WALL_START - 0.8, CLIFF_WALL_START + 0.4, cliffCoord);
  const rimSand = smoothstep(0.74, 1.02, m) * lowMask;
  const lowerShore = smoothstep(13.5, 23.5, wx + wz) * 0.85 * lowMask;
  return Math.max(rimSand, lowerShore);
}
