import { getEffectiveFootprint } from './catalog';
import { GRID_MAX, GRID_MIN, isInsideIslandLand, TILE_SIZE } from './terrain';
import type { EntityKind, IslandMapState, MapEntity, ResourceSize, RotationStep } from './types';

export interface WorldPoint {
  x: number;
  z: number;
}

export interface StrictPathResult {
  reached: boolean;
  waypoints: WorldPoint[];
}

export interface StrictEntityPathResult {
  reached: boolean;
  approach: WorldPoint | null;
  waypoints: WorldPoint[];
}

const GRID_SPAN = GRID_MAX - GRID_MIN + 1; // 40 cells (-20..19)

function toIdx(gx: number, gz: number): number {
  return (gz - GRID_MIN) * GRID_SPAN + (gx - GRID_MIN);
}

function inGrid(gx: number, gz: number): boolean {
  return gx >= GRID_MIN && gx <= GRID_MAX && gz >= GRID_MIN && gz <= GRID_MAX;
}

/**
 * Farm plots ('plot') and sand paths are explicitly walkable so the Hero and Workers can walk across
 * them, whereas ALL buildings, stations, trees, rocks and the other decorations have solid collision
 * that characters MUST strictly route around without touching or clipping!
 */
export function isEntitySolidObstacle(entity: MapEntity): boolean {
  return entity.kind !== 'plot' && entity.kind !== 'decor_path';
}

/**
 * Builds a fast 40x40 collision grid for an island:
 * 0 = walkable (accessible lower land, either empty grass/sand or a farm plot)
 * 1 = blocked (ocean, shoreline drop-off, locked upper cliff & boulder buffer, or any solid building/tree/rock)
 */
export function buildCollisionGrid(
  island: IslandMapState,
  ignoreEntityId?: string,
): Uint8Array {
  const grid = new Uint8Array(GRID_SPAN * GRID_SPAN);

  for (let gz = GRID_MIN; gz <= GRID_MAX; gz += 1) {
    for (let gx = GRID_MIN; gx <= GRID_MAX; gx += 1) {
      grid[toIdx(gx, gz)] = isInsideIslandLand(gx, gz) ? 0 : 1;
    }
  }

  for (const ent of island.entities) {
    if (ignoreEntityId && ent.id === ignoreEntityId) continue;
    if (!isEntitySolidObstacle(ent)) continue;
    const fp = getEffectiveFootprint(ent.kind, ent.rotation ?? 0, ent.size);
    for (let dx = 0; dx < fp.w; dx += 1) {
      for (let dz = 0; dz < fp.d; dz += 1) {
        const cx = ent.gx + dx;
        const cz = ent.gz + dz;
        if (inGrid(cx, cz)) {
          grid[toIdx(cx, cz)] = 1;
        }
      }
    }
  }

  return grid;
}

export function isCellWalkable(
  island: IslandMapState,
  gx: number,
  gz: number,
  ignoreEntityId?: string,
): boolean {
  if (!inGrid(gx, gz)) return false;
  const grid = buildCollisionGrid(island, ignoreEntityId);
  return grid[toIdx(gx, gz)] === 0;
}

/**
 * Finds the nearest walkable grid cell to (targetGx, targetGz), tie-breaking toward (fromGx, fromGz).
 */
export function findNearestWalkableCell(
  grid: Uint8Array,
  targetGx: number,
  targetGz: number,
  fromGx: number,
  fromGz: number,
  maxRadius = 10,
): [number, number] | null {
  const clampGx = Math.max(GRID_MIN, Math.min(GRID_MAX, targetGx));
  const clampGz = Math.max(GRID_MIN, Math.min(GRID_MAX, targetGz));
  if (grid[toIdx(clampGx, clampGz)] === 0) {
    return [clampGx, clampGz];
  }

  let best: [number, number] | null = null;
  let bestScore = Infinity;

  for (let r = 1; r <= maxRadius; r += 1) {
    let foundAtRadius = false;
    for (let dx = -r; dx <= r; dx += 1) {
      for (let dz = -r; dz <= r; dz += 1) {
        if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
        const cx = clampGx + dx;
        const cz = clampGz + dz;
        if (!inGrid(cx, cz)) continue;
        if (grid[toIdx(cx, cz)] !== 0) continue;

        const distTarget = Math.hypot(dx, dz);
        const distFrom = Math.hypot(cx - fromGx, cz - fromGz);
        const score = distTarget * 10 + distFrom * 0.25;
        if (score < bestScore) {
          bestScore = score;
          best = [cx, cz];
          foundAtRadius = true;
        }
      }
    }
    if (foundAtRadius && best) return best;
  }

  return best;
}

/**
 * World center of an entity footprint.
 */
export function getEntityFootprintCenter(
  gx: number,
  gz: number,
  kind: EntityKind,
  rotation: RotationStep = 0,
  size?: ResourceSize,
): WorldPoint {
  const fp = getEffectiveFootprint(kind, rotation, size);
  return {
    x: (gx + (fp.w - 1) * 0.5) * TILE_SIZE,
    z: (gz + (fp.d - 1) * 0.5) * TILE_SIZE,
  };
}

/**
 * Returns all walkable cells strictly adjacent to an entity's footprint.
 * Cardinal faces come first, followed by outer diagonal corners ONLY when at least one
 * adjacent cardinal cell is also walkable (so a character never squeezes diagonally between two solid walls!).
 */
export function getEntityPerimeterWalkableCells(
  grid: Uint8Array,
  entity: MapEntity,
): Array<[number, number]> {
  const fp = getEffectiveFootprint(entity.kind, entity.rotation ?? 0, entity.size);
  const cardinal: Array<[number, number]> = [];
  const corners: Array<[number, number]> = [];

  for (let cx = entity.gx - 1; cx <= entity.gx + fp.w; cx += 1) {
    for (let cz = entity.gz - 1; cz <= entity.gz + fp.d; cz += 1) {
      const inside =
        cx >= entity.gx &&
        cx < entity.gx + fp.w &&
        cz >= entity.gz &&
        cz < entity.gz + fp.d;
      if (inside || !inGrid(cx, cz)) continue;
      if (grid[toIdx(cx, cz)] !== 0) continue;

      const isCorner =
        (cx === entity.gx - 1 || cx === entity.gx + fp.w) &&
        (cz === entity.gz - 1 || cz === entity.gz + fp.d);
      if (isCorner) {
        const adjX = cx === entity.gx - 1 ? entity.gx : entity.gx + fp.w - 1;
        const adjZ = cz === entity.gz - 1 ? entity.gz : entity.gz + fp.d - 1;
        // Require BOTH cardinal stepping stones next to the diagonal corner to be clear or at least one open entry
        const openA = inGrid(adjX, cz) && grid[toIdx(adjX, cz)] === 0;
        const openB = inGrid(cx, adjZ) && grid[toIdx(cx, adjZ)] === 0;
        if (openA || openB) {
          corners.push([cx, cz]);
        }
      } else {
        cardinal.push([cx, cz]);
      }
    }
  }

  return [...cardinal, ...corners];
}

/**
 * Checks whether a straight segment between two world points stays strictly clear of all blocked cells
 * using an 8-point character-body clearance envelope (radius 0.40) so characters NEVER graze or
 * intersect building curbs, rock meshes, tree trunks, or cliff boulders!
 */
export function hasClearLineOfSight(
  grid: Uint8Array,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): boolean {
  const dist = Math.hypot(bx - ax, bz - az);
  const steps = Math.max(2, Math.ceil(dist / 0.18));
  const offsets: Array<[number, number]> = [
    [0, 0],
    [0.4, 0],
    [-0.4, 0],
    [0, 0.4],
    [0, -0.4],
    [0.29, 0.29],
    [-0.29, 0.29],
    [0.29, -0.29],
    [-0.29, -0.29],
  ];

  for (let i = 1; i < steps; i += 1) {
    const t = i / steps;
    const wx = ax + (bx - ax) * t;
    const wz = az + (bz - az) * t;
    for (const [ox, oz] of offsets) {
      const gx = Math.round((wx + ox) / TILE_SIZE);
      const gz = Math.round((wz + oz) / TILE_SIZE);
      if (!inGrid(gx, gz) || grid[toIdx(gx, gz)] !== 0) {
        return false;
      }
    }
  }
  return true;
}

const NEIGHBORS: Array<[number, number, number]> = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
];

/**
 * Multi-goal 8-directional A* / Dijkstra search from a set of walkable start cells to a set of walkable goal cells.
 * STRICT: never cuts diagonal corners around solid obstacles and returns null if NO connected path exists!
 */
function runStrictGridSearch(
  grid: Uint8Array,
  startCells: Array<[number, number]>,
  goalCells: Array<[number, number]>,
): Array<[number, number]> | null {
  if (startCells.length === 0 || goalCells.length === 0) return null;

  const goalSet = new Uint8Array(GRID_SPAN * GRID_SPAN);
  let goalSumX = 0;
  let goalSumZ = 0;
  for (const [gx, gz] of goalCells) {
    if (!inGrid(gx, gz) || grid[toIdx(gx, gz)] !== 0) continue;
    goalSet[toIdx(gx, gz)] = 1;
    goalSumX += gx;
    goalSumZ += gz;
  }
  const goalMeanX = goalSumX / goalCells.length;
  const goalMeanZ = goalSumZ / goalCells.length;

  const totalNodes = GRID_SPAN * GRID_SPAN;
  const gScore = new Float32Array(totalNodes).fill(Infinity);
  const fScore = new Float32Array(totalNodes).fill(Infinity);
  const cameFrom = new Int32Array(totalNodes).fill(-1);
  const closed = new Uint8Array(totalNodes);
  const inOpen = new Uint8Array(totalNodes);
  const isStart = new Uint8Array(totalNodes);
  const openList: number[] = [];

  for (const [sx, sz] of startCells) {
    if (!inGrid(sx, sz) || grid[toIdx(sx, sz)] !== 0) continue;
    const sIdx = toIdx(sx, sz);
    if (goalSet[sIdx]) {
      return [[sx, sz]];
    }
    if (isStart[sIdx]) continue;
    isStart[sIdx] = 1;
    gScore[sIdx] = 0;
    fScore[sIdx] = Math.hypot(goalMeanX - sx, goalMeanZ - sz);
    openList.push(sIdx);
    inOpen[sIdx] = 1;
  }

  let reachedIdx = -1;

  while (openList.length > 0) {
    let bestPos = 0;
    let bestF = fScore[openList[0]];
    for (let i = 1; i < openList.length; i += 1) {
      const f = fScore[openList[i]];
      if (f < bestF) {
        bestF = f;
        bestPos = i;
      }
    }
    const current = openList[bestPos];
    openList[bestPos] = openList[openList.length - 1];
    openList.pop();
    inOpen[current] = 0;

    if (goalSet[current]) {
      reachedIdx = current;
      break;
    }

    closed[current] = 1;
    const cx = (current % GRID_SPAN) + GRID_MIN;
    const cz = Math.floor(current / GRID_SPAN) + GRID_MIN;

    for (const [dx, dz, cost] of NEIGHBORS) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (!inGrid(nx, nz)) continue;
      const nIdx = toIdx(nx, nz);
      if (closed[nIdx] || grid[nIdx] !== 0) continue;

      // Strict no-corner-cutting: diagonal step requires BOTH orthogonal neighbors to be walkable!
      if (dx !== 0 && dz !== 0) {
        if (grid[toIdx(cx + dx, cz)] !== 0 || grid[toIdx(cx, cz + dz)] !== 0) {
          continue;
        }
      }

      const tentativeG = gScore[current] + cost;
      if (tentativeG < gScore[nIdx]) {
        cameFrom[nIdx] = current;
        gScore[nIdx] = tentativeG;
        fScore[nIdx] = tentativeG + Math.hypot(goalMeanX - nx, goalMeanZ - nz);
        if (!inOpen[nIdx]) {
          openList.push(nIdx);
          inOpen[nIdx] = 1;
        }
      }
    }
  }

  if (reachedIdx === -1) return null;

  const cells: Array<[number, number]> = [];
  let curr = reachedIdx;
  while (curr !== -1) {
    const gx = (curr % GRID_SPAN) + GRID_MIN;
    const gz = Math.floor(curr / GRID_SPAN) + GRID_MIN;
    cells.push([gx, gz]);
    if (isStart[curr]) break;
    curr = cameFrom[curr];
  }
  cells.reverse();
  return cells;
}

function smoothGridWaypoints(
  grid: Uint8Array,
  startX: number,
  startZ: number,
  rawPoints: WorldPoint[],
): WorldPoint[] {
  if (rawPoints.length <= 1) return rawPoints;

  const smoothed: WorldPoint[] = [];
  let anchorX = startX;
  let anchorZ = startZ;
  let i = 0;

  while (i < rawPoints.length) {
    let furthest = i;
    for (let j = rawPoints.length - 1; j > i; j -= 1) {
      if (hasClearLineOfSight(grid, anchorX, anchorZ, rawPoints[j].x, rawPoints[j].z)) {
        furthest = j;
        break;
      }
    }
    const chosen = rawPoints[furthest];
    smoothed.push(chosen);
    anchorX = chosen.x;
    anchorZ = chosen.z;
    i = furthest + 1;
  }

  return smoothed;
}

/**
 * STRICT check: can a worker stationed at `station` physically walk along unobstructed tiles
 * to stand right beside `target` (tree/rock) without crossing any trees, rocks, buildings, cliff, or ocean?
 */
export function canWorkerReachEntity(
  island: IslandMapState,
  station: MapEntity,
  target: MapEntity,
): boolean {
  const grid = buildCollisionGrid(island);
  const startCells = getEntityPerimeterWalkableCells(grid, station);
  if (startCells.length === 0) return false;

  const goalCells = isEntitySolidObstacle(target)
    ? getEntityPerimeterWalkableCells(grid, target)
    : [[target.gx, target.gz] as [number, number]];
  if (goalCells.length === 0) return false;

  const path = runStrictGridSearch(grid, startCells, goalCells);
  return path !== null;
}

/**
 * Finds a STRICT collision-free path from world point (startX, startZ) to an adjacent walkable
 * tile of `target` (or on top of `target` if it's a walkable farm plot).
 * Returns `{ reached: false, approach: null, waypoints: [] }` if `target` is boxed in / unreachable!
 */
export function findStrictEntityPath(
  island: IslandMapState,
  startX: number,
  startZ: number,
  target: MapEntity,
): StrictEntityPathResult {
  const grid = buildCollisionGrid(island);
  const rawStartGx = Math.max(GRID_MIN, Math.min(GRID_MAX, Math.round(startX / TILE_SIZE)));
  const rawStartGz = Math.max(GRID_MIN, Math.min(GRID_MAX, Math.round(startZ / TILE_SIZE)));
  const startCell = findNearestWalkableCell(grid, rawStartGx, rawStartGz, target.gx, target.gz, 4);
  if (!startCell) {
    return { reached: false, approach: null, waypoints: [] };
  }

  if (!isEntitySolidObstacle(target)) {
    const center = getEntityFootprintCenter(target.gx, target.gz, target.kind, target.rotation ?? 0, target.size);
    const res = findStrictWalkPath(island, startX, startZ, center.x, center.z);
    return {
      reached: res.reached,
      approach: res.reached ? center : null,
      waypoints: res.waypoints,
    };
  }

  const goalCells = getEntityPerimeterWalkableCells(grid, target);
  if (goalCells.length === 0) {
    return { reached: false, approach: null, waypoints: [] };
  }

  const cells = runStrictGridSearch(grid, [startCell], goalCells);
  if (!cells || cells.length === 0) {
    return { reached: false, approach: null, waypoints: [] };
  }

  const last = cells[cells.length - 1];
  const approach: WorldPoint = { x: last[0] * TILE_SIZE, z: last[1] * TILE_SIZE };
  const rawPoints = cells.slice(1).map(([gx, gz]) => ({ x: gx * TILE_SIZE, z: gz * TILE_SIZE }));
  if (rawPoints.length === 0) {
    return { reached: true, approach, waypoints: [approach] };
  }
  const waypoints = smoothGridWaypoints(grid, startX, startZ, rawPoints);
  return { reached: true, approach, waypoints };
}

/**
 * Finds the best walkable approach point adjacent to an entity's footprint (or right on top
 * for walkable farm plots) closest to (fromX, fromZ). Returns null ONLY if completely surrounded.
 */
export function findEntityApproachPoint(
  island: IslandMapState,
  entity: MapEntity,
  fromX: number,
  fromZ: number,
): WorldPoint {
  const center = getEntityFootprintCenter(
    entity.gx,
    entity.gz,
    entity.kind,
    entity.rotation ?? 0,
    entity.size,
  );
  if (!isEntitySolidObstacle(entity)) {
    return center;
  }

  // First try a true reachable perimeter cell from (fromX, fromZ)
  const strict = findStrictEntityPath(island, fromX, fromZ, entity);
  if (strict.reached && strict.approach) {
    return strict.approach;
  }

  // Otherwise pick the closest walkable perimeter cell (still strictly outside the entity!)
  const grid = buildCollisionGrid(island);
  const perimeter = getEntityPerimeterWalkableCells(grid, entity);
  let bestCell: [number, number] | null = null;
  let bestDist = Infinity;
  for (const [cx, cz] of perimeter) {
    const d = Math.hypot(cx * TILE_SIZE - fromX, cz * TILE_SIZE - fromZ);
    if (d < bestDist) {
      bestDist = d;
      bestCell = [cx, cz];
    }
  }
  if (bestCell) {
    return { x: bestCell[0] * TILE_SIZE, z: bestCell[1] * TILE_SIZE };
  }

  const fallback = findNearestWalkableCell(
    grid,
    Math.round(center.x / TILE_SIZE),
    Math.round(center.z / TILE_SIZE),
    Math.round(fromX / TILE_SIZE),
    Math.round(fromZ / TILE_SIZE),
    12,
  );
  if (fallback) {
    return { x: fallback[0] * TILE_SIZE, z: fallback[1] * TILE_SIZE };
  }
  return center;
}

/**
 * Finds the best walkable approach point adjacent to a candidate build footprint (gx, gz, w, d)
 * before the building is even placed!
 */
export function findFootprintApproachPoint(
  island: IslandMapState,
  gx: number,
  gz: number,
  kind: EntityKind,
  rotation: RotationStep,
  fromX: number,
  fromZ: number,
): WorldPoint {
  if (kind === 'plot' || kind === 'decor_path') {
    return getEntityFootprintCenter(gx, gz, kind, rotation);
  }
  const fp = getEffectiveFootprint(kind, rotation);
  const grid = buildCollisionGrid(island);

  let bestCell: [number, number] | null = null;
  let bestDist = Infinity;

  for (let cx = gx - 1; cx <= gx + fp.w; cx += 1) {
    for (let cz = gz - 1; cz <= gz + fp.d; cz += 1) {
      const inside = cx >= gx && cx < gx + fp.w && cz >= gz && cz < gz + fp.d;
      if (inside || !inGrid(cx, cz)) continue;
      if (grid[toIdx(cx, cz)] !== 0) continue;
      const wx = cx * TILE_SIZE;
      const wz = cz * TILE_SIZE;
      const d = Math.hypot(wx - fromX, wz - fromZ);
      if (d < bestDist) {
        bestDist = d;
        bestCell = [cx, cz];
      }
    }
  }

  if (bestCell) {
    return { x: bestCell[0] * TILE_SIZE, z: bestCell[1] * TILE_SIZE };
  }
  return getEntityFootprintCenter(gx, gz, kind, rotation);
}

/**
 * STRICT 8-directional A* pathfinder with zero corner-cutting and 0.40-radius obstacle clearance.
 * Returns `{ reached: false, waypoints: [] }` if the goal cell is enclosed / unreachable!
 */
export function findStrictWalkPath(
  island: IslandMapState,
  startX: number,
  startZ: number,
  goalX: number,
  goalZ: number,
  ignoreEntityId?: string,
): StrictPathResult {
  const grid = buildCollisionGrid(island, ignoreEntityId);
  const rawStartGx = Math.max(GRID_MIN, Math.min(GRID_MAX, Math.round(startX / TILE_SIZE)));
  const rawStartGz = Math.max(GRID_MIN, Math.min(GRID_MAX, Math.round(startZ / TILE_SIZE)));
  const rawGoalGx = Math.max(GRID_MIN, Math.min(GRID_MAX, Math.round(goalX / TILE_SIZE)));
  const rawGoalGz = Math.max(GRID_MIN, Math.min(GRID_MAX, Math.round(goalZ / TILE_SIZE)));

  if (!inGrid(rawGoalGx, rawGoalGz) || grid[toIdx(rawGoalGx, rawGoalGz)] !== 0) {
    return { reached: false, waypoints: [] };
  }

  const startCell = findNearestWalkableCell(grid, rawStartGx, rawStartGz, rawGoalGx, rawGoalGz, 4);
  if (!startCell) {
    return { reached: false, waypoints: [] };
  }

  const [sx, sz] = startCell;
  const finalPoint: WorldPoint = { x: rawGoalGx * TILE_SIZE, z: rawGoalGz * TILE_SIZE };

  if (sx === rawGoalGx && sz === rawGoalGz) {
    return { reached: true, waypoints: [finalPoint] };
  }

  if (hasClearLineOfSight(grid, startX, startZ, finalPoint.x, finalPoint.z)) {
    return { reached: true, waypoints: [finalPoint] };
  }

  const cells = runStrictGridSearch(grid, [startCell], [[rawGoalGx, rawGoalGz]]);
  if (!cells || cells.length === 0) {
    return { reached: false, waypoints: [] };
  }

  const rawPoints = cells.slice(1).map(([gx, gz]) => ({ x: gx * TILE_SIZE, z: gz * TILE_SIZE }));
  if (rawPoints.length === 0) {
    return { reached: true, waypoints: [finalPoint] };
  }
  const waypoints = smoothGridWaypoints(grid, startX, startZ, rawPoints);
  return { reached: true, waypoints };
}

/**
 * Convenience wrapper returning smoothed collision-free waypoints (empty array if unreachable!).
 */
export function findWalkPath(
  island: IslandMapState,
  startX: number,
  startZ: number,
  goalX: number,
  goalZ: number,
  ignoreEntityId?: string,
): WorldPoint[] {
  const strict = findStrictWalkPath(island, startX, startZ, goalX, goalZ, ignoreEntityId);
  if (strict.reached) {
    return strict.waypoints;
  }
  // If raw goal cell was slightly inside a solid edge (e.g., player clicked near a tree edge),
  // try the nearest walkable neighbor within radius 2 ONLY if strictly reachable!
  const grid = buildCollisionGrid(island, ignoreEntityId);
  const rawGoalGx = Math.max(GRID_MIN, Math.min(GRID_MAX, Math.round(goalX / TILE_SIZE)));
  const rawGoalGz = Math.max(GRID_MIN, Math.min(GRID_MAX, Math.round(goalZ / TILE_SIZE)));
  const rawStartGx = Math.max(GRID_MIN, Math.min(GRID_MAX, Math.round(startX / TILE_SIZE)));
  const rawStartGz = Math.max(GRID_MIN, Math.min(GRID_MAX, Math.round(startZ / TILE_SIZE)));
  const near = findNearestWalkableCell(grid, rawGoalGx, rawGoalGz, rawStartGx, rawStartGz, 2);
  if (!near) return [];
  const retry = findStrictWalkPath(island, startX, startZ, near[0] * TILE_SIZE, near[1] * TILE_SIZE, ignoreEntityId);
  return retry.reached ? retry.waypoints : [];
}
