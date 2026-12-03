import { getEffectiveFootprint } from './catalog';
import {
  getIslandSquircleMetric,
  getSandFactor,
  getTerrainHeight,
  GRID_MAX,
  GRID_MIN,
  isInsideIslandLand,
  isOnCliffPlateauTop,
  TILE_SIZE,
} from './terrain';
import type { MapEntity, ResourceSize } from './types';

/**
 * Natural scatter of wild trees and rocks for the home island.
 *
 * Instead of filling a grid row by row, the island is painted with soft noise fields:
 * - groves where one species dominates (pine stands, oak woods, palms along the sand)
 * - open meadows around the colony and thin forest edges with young saplings
 * - rocks gathered in small outcrops (one big stone with a few smaller ones), gold is rare
 * Everything is seeded, so a new colony always gets the same layout.
 */

export type NaturalKind = 'tree_palm' | 'tree_oak' | 'tree_pine' | 'rock_boulder' | 'rock_gold';

const NATURAL_KINDS = new Set<string>(['tree_palm', 'tree_oak', 'tree_pine', 'rock_boulder', 'rock_gold']);

export function isNaturalKind(kind: string): kind is NaturalKind {
  return NATURAL_KINDS.has(kind);
}

/** Natural resource hitpoints by size tier: small=1, medium=3, large=5 */
export function getSizeMaxHp(size: ResourceSize): number {
  return size === 'small' ? 1 : size === 'large' ? 5 : 3;
}

export function makeResourceEntity(
  id: string,
  kind: NaturalKind,
  gx: number,
  gz: number,
  size: ResourceSize,
): MapEntity {
  const hp = getSizeMaxHp(size);
  return { id, kind, gx, gz, size, hp, maxHp: hp };
}

/* ---------------------------------------------------------------- noise -- */

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(ix: number, iz: number, seed: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(seed, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

function valueNoise(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = smooth(x - ix);
  const fz = smooth(z - iz);
  const a = hash2(ix, iz, seed);
  const b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed);
  const d = hash2(ix + 1, iz + 1, seed);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}

/** Two-octave noise in 0..1 */
function fbm(x: number, z: number, seed: number): number {
  return valueNoise(x, z, seed) * 0.68 + valueNoise(x * 2.1 + 17.3, z * 2.1 - 9.1, seed + 101) * 0.32;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/* ------------------------------------------------------------- scatter -- */

export interface NatureOptions {
  seed?: number;
  /** Cells that must stay free (the starter colony meadow) */
  keepClear?: (gx: number, gz: number) => boolean;
  /** Hand-placed resources that should sit at the meadow edge, placed first */
  anchors?: Array<[NaturalKind, number, number, ResourceSize]>;
  /**
   * A walkable cell inside the colony. When given, wild trees and rocks on the lower land are thinned
   * so that every one of them can be walked up to from here (helpers never get boxed-in targets).
   */
  reachFrom?: [number, number];
}

/**
 * Grows wild trees and rocks around the given fixed entities (buildings, plots).
 * Returns only the new natural resources.
 */
export function growNature(fixed: MapEntity[], opts: NatureOptions = {}): MapEntity[] {
  const seed = opts.seed ?? 7331;
  const rng = mulberry32(seed);
  const out: MapEntity[] = [];
  const occupied = new Set<string>();
  const key = (gx: number, gz: number) => `${gx},${gz}`;

  // Buildings get a one-cell walkable collar so paths around them stay open
  for (const ent of fixed) {
    const fp = getEffectiveFootprint(ent.kind, ent.rotation ?? 0, ent.size);
    const collar = isNaturalKind(ent.kind) ? 0 : 1;
    for (let dx = -collar; dx < fp.w + collar; dx += 1) {
      for (let dz = -collar; dz < fp.d + collar; dz += 1) {
        occupied.add(key(ent.gx + dx, ent.gz + dz));
      }
    }
  }

  let seq = 1;
  const cellOk = (cx: number, cz: number, cliff: boolean): boolean => {
    if (occupied.has(key(cx, cz))) return false;
    if (cliff) return isOnCliffPlateauTop(cx * TILE_SIZE, cz * TILE_SIZE);
    if (!isInsideIslandLand(cx, cz)) return false;
    if (getTerrainHeight(cx * TILE_SIZE, cz * TILE_SIZE) > 0.35) return false;
    return true;
  };

  const tryPlace = (
    kind: NaturalKind,
    gx: number,
    gz: number,
    size: ResourceSize,
    cliff: boolean,
    ignoreClearing = false,
  ): boolean => {
    const fp = getEffectiveFootprint(kind, 0, size);
    for (let dx = 0; dx < fp.w; dx += 1) {
      for (let dz = 0; dz < fp.d; dz += 1) {
        const cx = gx + dx;
        const cz = gz + dz;
        if (!cellOk(cx, cz, cliff)) return false;
        if (!ignoreClearing && opts.keepClear?.(cx, cz)) return false;
      }
    }
    for (let dx = 0; dx < fp.w; dx += 1) {
      for (let dz = 0; dz < fp.d; dz += 1) occupied.add(key(gx + dx, gz + dz));
    }
    out.push(makeResourceEntity(`${cliff ? 'cliff' : 'nat'}_${seq++}`, kind, gx, gz, size));
    return true;
  };

  // 1. Hand-placed resources at the meadow edge (reachable right away by the starter helpers)
  for (const [kind, gx, gz, size] of opts.anchors ?? []) {
    tryPlace(kind, gx, gz, size, false, true);
  }

  // Every land cell, split by level, in a seeded random order
  const lowerCells: Array<[number, number]> = [];
  const cliffCells: Array<[number, number]> = [];
  for (let gz = GRID_MIN; gz <= GRID_MAX; gz += 1) {
    for (let gx = GRID_MIN; gx <= GRID_MAX; gx += 1) {
      if (isOnCliffPlateauTop(gx * TILE_SIZE, gz * TILE_SIZE)) cliffCells.push([gx, gz]);
      else if (isInsideIslandLand(gx, gz)) lowerCells.push([gx, gz]);
    }
  }
  const shuffle = <T,>(arr: T[]): T[] => {
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };
  shuffle(lowerCells);
  shuffle(cliffCells);

  // 2. Rock outcrops: one big stone with a few smaller ones huddled around it
  const growOutcrops = (cells: Array<[number, number]>, count: number, goldCount: number, cliff: boolean) => {
    let made = 0;
    let gold = 0;
    for (const [cx, cz] of cells) {
      if (made >= count) break;
      if (!cliff && opts.keepClear?.(cx, cz)) continue;
      // Spread outcrops apart from each other
      const far = out.every(
        (e) => !e.kind.startsWith('rock_') || Math.hypot(e.gx - cx, e.gz - cz) > 6.5,
      );
      if (!far) continue;
      const anchorSize: ResourceSize = rng() < 0.45 ? 'large' : 'medium';
      const anchorGold = gold < goldCount && rng() < 0.5;
      if (!tryPlace(anchorGold ? 'rock_gold' : 'rock_boulder', cx, cz, anchorSize, cliff)) continue;
      if (anchorGold) gold += 1;
      made += 1;
      const satellites = 2 + Math.floor(rng() * 3);
      for (let s = 0; s < satellites * 3 && satellites > 0; s += 1) {
        const a = rng() * Math.PI * 2;
        const r = 1.8 + rng() * 1.6;
        const sx = Math.round(cx + 0.5 + Math.cos(a) * r);
        const sz = Math.round(cz + 0.5 + Math.sin(a) * r);
        const size: ResourceSize = rng() < 0.7 ? 'small' : 'medium';
        const isGold = gold < goldCount && !anchorGold && rng() < 0.18;
        if (tryPlace(isGold ? 'rock_gold' : 'rock_boulder', sx, sz, size, cliff)) {
          if (isGold) gold += 1;
          if (out.filter((e) => Math.hypot(e.gx - cx, e.gz - cz) < 4 && e.kind.startsWith('rock_')).length > satellites) break;
        }
      }
    }
  };
  growOutcrops(lowerCells, 7, 2, false);
  growOutcrops(cliffCells, 4, 1, true);

  // 3. Forest: density and species come from soft noise fields
  const colonyX = -1;
  const colonyZ = 5;
  const pickTree = (x: number, z: number, cliff: boolean): NaturalKind => {
    const r = rng();
    if (cliff) return r < 0.5 ? 'tree_palm' : r < 0.82 ? 'tree_oak' : 'tree_pine';
    const sand = getSandFactor(x, z);
    if (sand > 0.3) return r < 0.88 ? 'tree_palm' : 'tree_oak';
    const zone = fbm(x / 9 + 40, z / 9 - 13, seed + 7);
    if (zone > 0.56) return r < 0.82 ? 'tree_pine' : 'tree_oak';
    if (zone < 0.4) return r < 0.74 ? 'tree_oak' : r < 0.9 ? 'tree_palm' : 'tree_pine';
    return r < 0.45 ? 'tree_oak' : r < 0.72 ? 'tree_pine' : 'tree_palm';
  };
  const plantForest = (cells: Array<[number, number]>, cliff: boolean) => {
    for (const [gx, gz] of cells) {
      if (!cliff && opts.keepClear?.(gx, gz)) continue;
      const x = gx * TILE_SIZE;
      const z = gz * TILE_SIZE;
      const forest = fbm(x / 6.5, z / 6.5, seed + 3);
      let density = smoothstep(0.3, 0.68, forest);
      if (!cliff) {
        // Open meadow around the colony, thicker woods towards the coast
        const d = Math.hypot(x - colonyX, z - colonyZ);
        density *= smoothstep(6.5, 12, d);
        density += smoothstep(0.32, 0.62, getIslandSquircleMetric(x, z)) * 0.18;
        // Wet sand right at the waterline stays bare
        if (getSandFactor(x, z) > 0.8) density *= 0.35;
      } else {
        density = density * 0.8 + 0.28;
      }
      if (rng() > density * 0.5) continue;
      const kind = pickTree(x, z, cliff);
      const roll = rng();
      const core = density > 0.62;
      const size: ResourceSize = core
        ? roll < 0.32
          ? 'large'
          : roll < 0.8
            ? 'medium'
            : 'small'
        : roll < 0.08
          ? 'large'
          : roll < 0.5
            ? 'medium'
            : 'small';
      if (!tryPlace(kind, gx, gz, size, cliff) && size !== 'small' && rng() < 0.25) {
        // A big tree didn't fit: sometimes a sapling still grows in the gap
        tryPlace(kind, gx, gz, 'small', cliff);
      }
    }
  };
  plantForest(lowerCells, false);
  plantForest(cliffCells, true);

  // 4. A few lone stones lying around in the grass
  let lone = 0;
  for (const [gx, gz] of lowerCells) {
    if (lone >= 6) break;
    if (opts.keepClear?.(gx, gz) || rng() > 0.08) continue;
    if (tryPlace('rock_boulder', gx, gz, 'small', false)) lone += 1;
  }

  if (opts.reachFrom) openTrails(fixed, out, opts.reachFrom);
  return out;
}

/* -------------------------------------------------------------- trails -- */

const CARDINAL: Array<[number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/**
 * Removes as few lower-land trees / rocks as needed so that each remaining one has a free side
 * cell that can be walked to (4-way) from `from`. Mutates `nature` in place.
 * Mirrors the collision rules of the pathfinder: ocean and every non-plot entity are solid.
 */
export function openTrails(fixed: MapEntity[], nature: MapEntity[], from: [number, number]): void {
  const span = GRID_MAX - GRID_MIN + 1;
  const inGrid = (gx: number, gz: number) => gx >= GRID_MIN && gx <= GRID_MAX && gz >= GRID_MIN && gz <= GRID_MAX;
  const idx = (gx: number, gz: number) => (gz - GRID_MIN) * span + (gx - GRID_MIN);
  const cellsOf = (e: MapEntity): Array<[number, number]> => {
    const fp = getEffectiveFootprint(e.kind, e.rotation ?? 0, e.size);
    const cells: Array<[number, number]> = [];
    for (let dx = 0; dx < fp.w; dx += 1) for (let dz = 0; dz < fp.d; dz += 1) cells.push([e.gx + dx, e.gz + dz]);
    return cells;
  };
  const sideCells = (e: MapEntity): Array<[number, number]> => {
    const fp = getEffectiveFootprint(e.kind, e.rotation ?? 0, e.size);
    const out: Array<[number, number]> = [];
    for (let dx = 0; dx < fp.w; dx += 1) out.push([e.gx + dx, e.gz - 1], [e.gx + dx, e.gz + fp.d]);
    for (let dz = 0; dz < fp.d; dz += 1) out.push([e.gx - 1, e.gz + dz], [e.gx + fp.w, e.gz + dz]);
    return out.filter(([x, z]) => inGrid(x, z));
  };
  const isLower = (e: MapEntity) => !isOnCliffPlateauTop(e.gx * TILE_SIZE, e.gz * TILE_SIZE);

  // Solid cells that can never be cleared: ocean, buildings, cliff-top nature
  const hard = new Uint8Array(span * span);
  for (let gz = GRID_MIN; gz <= GRID_MAX; gz += 1) {
    for (let gx = GRID_MIN; gx <= GRID_MAX; gx += 1) hard[idx(gx, gz)] = isInsideIslandLand(gx, gz) ? 0 : 1;
  }
  for (const e of fixed) {
    if (e.kind === 'plot') continue;
    for (const [x, z] of cellsOf(e)) if (inGrid(x, z)) hard[idx(x, z)] = 1;
  }
  for (const e of nature) {
    if (isLower(e)) continue;
    for (const [x, z] of cellsOf(e)) if (inGrid(x, z)) hard[idx(x, z)] = 1;
  }

  for (let guard = 0; guard < 400; guard += 1) {
    // Which cell belongs to which removable (lower-land) tree / rock
    const owner = new Int32Array(span * span).fill(-1);
    nature.forEach((e, i) => {
      if (!isLower(e)) return;
      for (const [x, z] of cellsOf(e)) if (inGrid(x, z)) owner[idx(x, z)] = i;
    });

    // 0-1 BFS: free cells cost 0, cells under a removable tree / rock cost 1
    const dist = new Int32Array(span * span).fill(1 << 29);
    const prev = new Int32Array(span * span).fill(-1);
    if (!inGrid(from[0], from[1])) return;
    const startIdx = idx(from[0], from[1]);
    if (hard[startIdx]) return;
    // bucketed Dijkstra (costs are only 0 or 1)
    dist[startIdx] = owner[startIdx] >= 0 ? 1 : 0;
    const buckets: number[][] = [];
    buckets[dist[startIdx]] = [startIdx];
    for (let d = 0; d < buckets.length; d += 1) {
      const bucket = buckets[d];
      if (!bucket) continue;
      for (let k = 0; k < bucket.length; k += 1) {
        const cur = bucket[k];
        if (dist[cur] !== d) continue;
        const cx = (cur % span) + GRID_MIN;
        const cz = Math.floor(cur / span) + GRID_MIN;
        for (const [ox, oz] of CARDINAL) {
          const nx = cx + ox;
          const nz = cz + oz;
          if (!inGrid(nx, nz)) continue;
          const ni = idx(nx, nz);
          if (hard[ni]) continue;
          const nd = d + (owner[ni] >= 0 ? 1 : 0);
          if (nd < dist[ni]) {
            dist[ni] = nd;
            prev[ni] = cur;
            (buckets[nd] ??= []).push(ni);
          }
        }
      }
    }

    // First boxed-in tree / rock: none of its side cells is reachable over free ground
    let boxed = -1;
    for (let i = 0; i < nature.length; i += 1) {
      const e = nature[i];
      if (!isLower(e)) continue;
      const ok = sideCells(e).some(([x, z]) => owner[idx(x, z)] < 0 && dist[idx(x, z)] === 0);
      if (!ok) {
        boxed = i;
        break;
      }
    }
    if (boxed < 0) return;

    // Cheapest side cell to open up; clear every tree / rock along the way to it
    const target = nature[boxed];
    let best = -1;
    for (const [x, z] of sideCells(target)) {
      const i = idx(x, z);
      if (hard[i] || owner[i] === boxed) continue;
      if (best < 0 || dist[i] < dist[best]) best = i;
    }
    if (best < 0 || dist[best] >= 1 << 29) {
      nature.splice(boxed, 1); // walled in by buildings / water: it simply does not grow
      continue;
    }
    const clear = new Set<number>();
    for (let c = best; c >= 0; c = prev[c]) if (owner[c] >= 0 && owner[c] !== boxed) clear.add(owner[c]);
    const order = [...clear].sort((a, b) => b - a);
    for (const i of order) nature.splice(i, 1);
  }
}
