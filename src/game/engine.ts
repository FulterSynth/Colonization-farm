import {
  BUILDING_BY_KIND,
  BUILDINGS,
  CROPS,
  ENERGY_REFILL_RUBY_COST,
  ENERGY_REGEN_MS,
  getEffectiveFootprint,
  ISLANDS,
  MAX_ENERGY,
  RECIPES,
  RESOURCE_META,
  RESOURCE_ORDER,
  XP_PER_LEVEL,
} from './catalog';
import { isQuestComplete, QUEST_BY_ID, syncQuests } from './quests';
import {
  getTerrainHeight,
  isInsideIslandLand,
  isOnCliffPlateauTop,
  isOnUpperCliff,
  TILE_SIZE,
} from './terrain';
import { canWorkerReachEntity } from './pathfinding';
import type {
  ColonyState,
  CropId,
  EntityKind,
  FoodId,
  GameFeedbackEvent,
  IslandId,
  IslandMapState,
  MapEntity,
  ResourceKey,
  ResourceSize,
  RotationStep,
  StationStoredItem,
} from './types';

export interface EngineResult {
  state: ColonyState;
  changed: boolean;
  events: GameFeedbackEvent[];
  toast?: string;
}

/**
 * Helpers (lumberjack / stonecutter) bring one log or stone every 15 real minutes,
 * like the hired workers of classic social farms.
 */
export const WORKER_HARVEST_DURATION_MS = 15 * 60 * 1000;

/** Each worker dirt yard holds 3 piles × 3 items = 9 total resources before resting on the beach lounger */
export const STATION_MAX_PILES = 3;
export const STATION_ITEMS_PER_PILE = 3;
export const STATION_MAX_CAPACITY = STATION_MAX_PILES * STATION_ITEMS_PER_PILE;

/** Exclusive administrator & GitHub ZIP export nickname */
export const ADMIN_NICKNAME = 'Fulter';

export function isAdminPlayerName(name: string | null | undefined): boolean {
  return (name ?? '').trim().toLowerCase() === ADMIN_NICKNAME.toLowerCase();
}

export const isAdminPlayer = isAdminPlayerName;

let eventSeq = 1;
function makeEvent(
  gx: number,
  gz: number,
  text: string,
  tone: GameFeedbackEvent['tone'],
  heavy = false,
): GameFeedbackEvent {
  eventSeq += 1;
  return { id: `ev_${Date.now()}_${eventSeq}`, gx, gz, text, tone, heavy };
}

export function createEmptyResources(): Record<ResourceKey, number> {
  const res = Object.fromEntries(RESOURCE_ORDER.map((k) => [k, 0])) as Record<ResourceKey, number>;
  res.wood = 10;
  res.tropicalWood = 4;
  res.tropicalLeaves = 4;
  res.stone = 8;
  res.wheat = 4;
  res.bread = 1;
  return res;
}

export function isNaturalTree(kind: EntityKind): boolean {
  return kind === 'tree_palm' || kind === 'tree_oak' || kind === 'tree_pine';
}

export function isNaturalRock(kind: EntityKind): boolean {
  return kind === 'rock_boulder' || kind === 'rock_gold';
}

export function isNaturalResource(kind: EntityKind): boolean {
  return isNaturalTree(kind) || isNaturalRock(kind);
}

export function isWorkerStation(kind: EntityKind): boolean {
  return kind === 'lumberjack_hut' || kind === 'stonecutter_camp';
}

export function isUnderConstruction(entity: MapEntity): boolean {
  return (
    typeof entity.buildMaxStages === 'number' &&
    entity.buildMaxStages > 0 &&
    (entity.buildStage ?? 0) < entity.buildMaxStages
  );
}

/** Checks whether an entity's center sits on the elevated upper rocky cliff plateau */
export function isEntityOnLockedCliff(entity: MapEntity): boolean {
  const fp = getEffectiveFootprint(entity.kind, entity.rotation ?? 0, entity.size);
  const wx = (entity.gx + (fp.w - 1) * 0.5) * TILE_SIZE;
  const wz = (entity.gz + (fp.d - 1) * 0.5) * TILE_SIZE;
  return isOnUpperCliff(wx, wz);
}

/** Returns valid queued target IDs for a specific worker station */
export function getStationQueue(station: MapEntity): string[] {
  return Array.isArray(station.workQueue) ? station.workQueue : [];
}

/** Returns items currently stacked on a worker yard's 3 pile pads (0..9) */
export function getStationStoredItems(station: MapEntity): StationStoredItem[] {
  return Array.isArray(station.storedItems) ? station.storedItems : [];
}

/** Returns true when all 3 piles of 3 items (9/9) are filled and the worker must lounge on the beach chair */
export function isStationFull(station: MapEntity): boolean {
  return getStationStoredItems(station).length >= STATION_MAX_CAPACITY;
}

/** Returns item counts across the 3 pile pads, e.g. 7 items -> [3, 3, 1], 9 -> [3, 3, 3] */
export function getStationPileCounts(station: MapEntity): [number, number, number] {
  const total = Math.min(STATION_MAX_CAPACITY, getStationStoredItems(station).length);
  const p0 = Math.min(STATION_ITEMS_PER_PILE, total);
  const p1 = Math.min(STATION_ITEMS_PER_PILE, Math.max(0, total - STATION_ITEMS_PER_PILE));
  const p2 = Math.min(STATION_ITEMS_PER_PILE, Math.max(0, total - STATION_ITEMS_PER_PILE * 2));
  return [p0, p1, p2];
}

/** Returns how many complete piles of 3 are currently stacked (0..3) */
export function getCompletedPilesCount(station: MapEntity): number {
  return Math.floor(
    Math.min(STATION_MAX_CAPACITY, getStationStoredItems(station).length) / STATION_ITEMS_PER_PILE,
  );
}

/** Remaining harvest milliseconds for a worker station (0 if idle, resting on lounger, or finished) */
export function getWorkerRemainingMs(
  station: MapEntity,
  now = Date.now(),
  durationMs = WORKER_HARVEST_DURATION_MS,
): number {
  if (isStationFull(station)) return 0;
  if (!station.activeTargetId || !station.harvestStartedAt) return 0;
  return Math.max(0, station.harvestStartedAt + durationMs - now);
}

/** Format milliseconds as MM:SS */
export function formatDurationMmSs(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/** Natural resource hitpoints by size tier: small=1, medium=3, large=5 */
export function getSizeMaxHp(size: ResourceSize): number {
  return size === 'small' ? 1 : size === 'large' ? 5 : 3;
}

function makeResourceEntity(
  id: string,
  kind: 'tree_palm' | 'tree_oak' | 'tree_pine' | 'rock_boulder' | 'rock_gold',
  gx: number,
  gz: number,
  size: ResourceSize,
): MapEntity {
  const hp = getSizeMaxHp(size);
  return { id, kind, gx, gz, size, hp, maxHp: hp };
}

function makeHomeEntities(): MapEntity[] {
  const entities: MapEntity[] = [
    // Starter 3x3 Lumberjack Dirt Work Yard (west of center clearing: x -7..-5, z 2..4)
    {
      id: 'starter_lumberjack',
      kind: 'lumberjack_hut',
      gx: -7,
      gz: 2,
      rotation: 0,
      hp: 100,
      maxHp: 100,
      buildStage: 3,
      buildMaxStages: 3,
      workQueue: [],
      activeTargetId: null,
      harvestStartedAt: null,
      storedItems: [],
    },
    // Starter 3x3 Stonecutter Dirt Work Yard (east of center clearing: x 3..5, z 2..4)
    {
      id: 'starter_stonecutter',
      kind: 'stonecutter_camp',
      gx: 3,
      gz: 2,
      rotation: 0,
      hp: 100,
      maxHp: 100,
      buildStage: 3,
      buildMaxStages: 3,
      workQueue: [],
      activeTargetId: null,
      harvestStartedAt: null,
      storedItems: [],
    },
    // 3 Starter Farm Plots (2x2 each) along sunlit south meadow for Wheat
    {
      id: 'plot_1',
      kind: 'plot',
      gx: -3,
      gz: 7,
      hp: 10,
      maxHp: 10,
      cropId: 'wheat',
      plantedAt: Date.now() - 120_000,
    },
    {
      id: 'plot_2',
      kind: 'plot',
      gx: -1,
      gz: 7,
      hp: 10,
      maxHp: 10,
      cropId: 'wheat',
      plantedAt: Date.now() - 120_000,
    },
    {
      id: 'plot_3',
      kind: 'plot',
      gx: 1,
      gz: 7,
      hp: 10,
      maxHp: 10,
    },
  ];

  // Track occupied cells & keep central colony meadow open around the 2 starter yards + 3 farm plots
  const occupied = new Set<string>();
  const reserveFootprint = (gx: number, gz: number, w: number, d: number) => {
    for (let dx = 0; dx < w; dx += 1) {
      for (let dz = 0; dz < d; dz += 1) {
        occupied.add(`${gx + dx},${gz + dz}`);
      }
    }
  };
  for (const ent of entities) {
    const fp = getEffectiveFootprint(ent.kind, ent.rotation ?? 0, ent.size);
    reserveFootprint(ent.gx, ent.gz, fp.w, fp.d);
  }
  // Keep a clean 1-cell walkable collar around both starter stations & the central courtyard clear
  const inCentralClearing = (gx: number, gz: number, w: number, d: number): boolean => {
    for (let dx = 0; dx < w; dx += 1) {
      for (let dz = 0; dz < d; dz += 1) {
        const cx = gx + dx;
        const cz = gz + dz;
        if (cx >= -8 && cx <= 6 && cz >= 1 && cz <= 9) return true;
      }
    }
    return false;
  };

  let resSeq = 1;
  const tryPlaceLower = (
    kind: 'tree_palm' | 'tree_oak' | 'tree_pine' | 'rock_boulder' | 'rock_gold',
    gx: number,
    gz: number,
    size: ResourceSize,
    idPrefix = 'low',
    allowNearClearing = false,
  ): boolean => {
    const fp = getEffectiveFootprint(kind, 0, size);
    if (!allowNearClearing && inCentralClearing(gx, gz, fp.w, fp.d)) return false;
    for (let dx = 0; dx < fp.w; dx += 1) {
      for (let dz = 0; dz < fp.d; dz += 1) {
        const cx = gx + dx;
        const cz = gz + dz;
        if (occupied.has(`${cx},${cz}`)) return false;
        if (!isInsideIslandLand(cx, cz)) return false;
        if (getTerrainHeight(cx * TILE_SIZE, cz * TILE_SIZE) > 0.35) return false;
      }
    }
    reserveFootprint(gx, gz, fp.w, fp.d);
    entities.push(makeResourceEntity(`${idPrefix}_${resSeq++}`, kind, gx, gz, size));
    return true;
  };

  const tryPlaceCliff = (
    kind: 'tree_palm' | 'tree_oak' | 'tree_pine' | 'rock_boulder' | 'rock_gold',
    gx: number,
    gz: number,
    size: ResourceSize,
  ): boolean => {
    const fp = getEffectiveFootprint(kind, 0, size);
    for (let dx = 0; dx < fp.w; dx += 1) {
      for (let dz = 0; dz < fp.d; dz += 1) {
        const cx = gx + dx;
        const cz = gz + dz;
        if (occupied.has(`${cx},${cz}`)) return false;
        if (!isOnCliffPlateauTop(cx * TILE_SIZE, cz * TILE_SIZE)) return false;
      }
    }
    reserveFootprint(gx, gz, fp.w, fp.d);
    entities.push(makeResourceEntity(`cliff_${resSeq++}`, kind, gx, gz, size));
    return true;
  };

  // --- 1. Nearby accessible starter edge trees & rocks (immediately reachable by both workers!) ---
  const starterEdge: Array<['tree_palm' | 'tree_oak' | 'tree_pine' | 'rock_boulder' | 'rock_gold', number, number, ResourceSize]> = [
    ['tree_oak', -4, -1, 'medium'],
    ['tree_palm', -9, 1, 'medium'],
    ['tree_pine', -9, 5, 'small'],
    ['rock_boulder', -7, 6, 'small'],
    ['tree_oak', -5, 10, 'small'],
    ['rock_boulder', 4, 10, 'small'],
    ['tree_palm', 7, 6, 'small'],
    ['rock_boulder', 7, 2, 'small'],
    ['tree_pine', 6, -1, 'small'],
    ['rock_boulder', 2, -3, 'medium'],
    ['tree_palm', 0, -2, 'small'],
    ['rock_gold', 7, 4, 'medium'],
  ];
  for (const [k, gx, gz, sz] of starterEdge) {
    tryPlaceLower(k, gx, gz, sz, 'edge', true);
  }

  // --- 2. DENSE UPPER-RIGHT & EASTERN WILDWOODS + GRANITE QUARRY (especially thick!) ---
  const eastKinds: Array<'tree_palm' | 'tree_oak' | 'tree_pine' | 'rock_boulder' | 'rock_gold'> = [
    'tree_palm',
    'tree_pine',
    'rock_boulder',
    'tree_oak',
    'tree_palm',
    'rock_gold',
    'tree_pine',
    'rock_boulder',
  ];
  // First pack 2x2 large & medium trees/rocks densely across the right-upper & eastern zone
  for (let gz = -11; gz <= 9; gz += 2) {
    for (let gx = 6; gx <= 17; gx += 2) {
      const hash = Math.abs(gx * 17 + gz * 31 + gx * gz);
      // Leave organic narrow paths near the inner border, pack super dense deeper east & upper-right
      if (gx <= 8 && gz >= 0 && gz <= 6 && hash % 3 === 0) continue;
      if (gz > 5 && hash % 4 === 0) continue;
      const kind = eastKinds[hash % eastKinds.length];
      const size: ResourceSize = hash % 3 === 0 ? 'large' : 'medium';
      tryPlaceLower(kind, gx, gz, size, 'east');
    }
  }
  // Fill small (1x1) saplings & boulders in the gaps of the upper-right thicket
  for (let gz = -10; gz <= 10; gz += 1) {
    for (let gx = 5; gx <= 17; gx += 1) {
      const hash = Math.abs(gx * 23 + gz * 13 + 7);
      if (hash % 4 !== 0) continue;
      const kind =
        hash % 12 === 0
          ? 'rock_boulder'
          : hash % 8 === 0
            ? 'tree_palm'
            : hash % 5 === 0
              ? 'tree_pine'
              : 'tree_oak';
      tryPlaceLower(kind, gx, gz, 'small', 'east_s');
    }
  }

  // --- 3. DENSE WESTERN GROVE & BOULDER RIDGE (gx: -17..-9, gz: -1..13) ---
  const westKinds: Array<'tree_palm' | 'tree_oak' | 'tree_pine' | 'rock_boulder' | 'rock_gold'> = [
    'tree_oak',
    'tree_palm',
    'rock_boulder',
    'tree_pine',
    'tree_oak',
    'rock_gold',
  ];
  for (let gz = -1; gz <= 13; gz += 2) {
    for (let gx = -17; gx <= -9; gx += 2) {
      const hash = Math.abs(gx * 19 + gz * 29 + 5);
      if (gx >= -10 && gz >= 2 && gz <= 5) continue; // Keep Lumberjack yard approach airy!
      if (hash % 5 === 0) continue;
      const kind = westKinds[hash % westKinds.length];
      const size: ResourceSize = hash % 2 === 0 ? 'large' : 'medium';
      tryPlaceLower(kind, gx, gz, size, 'west');
    }
  }
  for (let gz = 0; gz <= 13; gz += 2) {
    for (let gx = -16; gx <= -9; gx += 2) {
      const hash = Math.abs(gx * 11 + gz * 7 + 3);
      if (hash % 3 !== 0) continue;
      tryPlaceLower(hash % 2 === 0 ? 'tree_palm' : 'rock_boulder', gx + 1, gz + 1, 'small', 'west_s');
    }
  }

  // --- 4. SOUTHERN & NORTH-CENTER EDGE ACCENTS (lush palms & scattered rocks, keeping farm sunlit) ---
  const southSpots: Array<['tree_palm' | 'tree_oak' | 'tree_pine' | 'rock_boulder' | 'rock_gold', number, number, ResourceSize]> = [
    ['tree_oak', -8, 11, 'large'],
    ['rock_boulder', -6, 12, 'medium'],
    ['tree_palm', -3, 12, 'medium'],
    ['tree_pine', 0, 13, 'medium'],
    ['rock_boulder', 2, 12, 'medium'],
    ['tree_palm', 5, 12, 'large'],
    ['tree_pine', 8, 11, 'large'],
    ['rock_gold', 11, 10, 'medium'],
    ['tree_palm', -10, 13, 'small'],
    ['rock_boulder', -1, 14, 'small'],
    ['tree_palm', 4, 14, 'small'],
    ['tree_oak', 7, 13, 'small'],
    ['tree_oak', -2, -4, 'medium'],
    ['tree_pine', 4, -6, 'large'],
    ['rock_gold', 1, -6, 'medium'],
    ['tree_palm', 4, -8, 'medium'],
  ];
  for (const [k, gx, gz, sz] of southSpots) {
    tryPlaceLower(k, gx, gz, sz, 'south');
  }

  // --- 5. DENSE UPPER ROCKY CLIFF PLATEAU (locked scenic tropical forest & crags) ---
  const cliffKinds: Array<'tree_palm' | 'tree_oak' | 'tree_pine' | 'rock_boulder' | 'rock_gold'> = [
    'tree_palm',
    'tree_oak',
    'tree_pine',
    'rock_boulder',
    'tree_palm',
    'rock_gold',
    'tree_oak',
  ];
  for (let gz = -17; gz <= -3; gz += 2) {
    for (let gx = -17; gx <= 9; gx += 2) {
      const hash = Math.abs(gx * 13 + gz * 23 + 11);
      if (hash % 4 === 0) continue;
      const kind = cliffKinds[hash % cliffKinds.length];
      const size: ResourceSize = hash % 3 === 0 ? 'large' : 'medium';
      tryPlaceCliff(kind, gx, gz, size);
    }
  }
  for (let gz = -16; gz <= -4; gz += 2) {
    for (let gx = -16; gx <= 8; gx += 2) {
      const hash = Math.abs(gx * 7 + gz * 17 + 19);
      if (hash % 3 !== 0) continue;
      tryPlaceCliff(hash % 2 === 0 ? 'tree_palm' : 'rock_boulder', gx + 1, gz + 1, 'small');
    }
  }

  return entities;
}

function makeTreasureIslandEntities(): MapEntity[] {
  return [
    {
      id: 'tr_lumber',
      kind: 'lumberjack_hut',
      gx: -4,
      gz: 3,
      rotation: 0,
      hp: 100,
      maxHp: 100,
      buildStage: 3,
      buildMaxStages: 3,
      workQueue: [],
      activeTargetId: null,
      harvestStartedAt: null,
      storedItems: [],
    },
    {
      id: 'tr_stone',
      kind: 'stonecutter_camp',
      gx: 1,
      gz: 3,
      rotation: 0,
      hp: 100,
      maxHp: 100,
      buildStage: 3,
      buildMaxStages: 3,
      workQueue: [],
      activeTargetId: null,
      harvestStartedAt: null,
      storedItems: [],
    },
    makeResourceEntity('tr_palm1', 'tree_palm', -8, 2, 'large'),
    makeResourceEntity('tr_palm2', 'tree_palm', 6, 1, 'medium'),
    makeResourceEntity('tr_palm3', 'tree_palm', -7, 7, 'small'),
    makeResourceEntity('tr_oak1', 'tree_oak', 5, 7, 'large'),
    makeResourceEntity('tr_gold1', 'rock_gold', 6, 4, 'large'),
    makeResourceEntity('tr_gold2', 'rock_gold', -5, 8, 'medium'),
    makeResourceEntity('tr_rock1', 'rock_boulder', 2, 8, 'small'),
  ];
}

function makeEmeraldIslandEntities(): MapEntity[] {
  return [
    {
      id: 'em_lumber',
      kind: 'lumberjack_hut',
      gx: -4,
      gz: 3,
      rotation: 0,
      hp: 100,
      maxHp: 100,
      buildStage: 3,
      buildMaxStages: 3,
      workQueue: [],
      activeTargetId: null,
      harvestStartedAt: null,
      storedItems: [],
    },
    {
      id: 'em_stone',
      kind: 'stonecutter_camp',
      gx: 1,
      gz: 3,
      rotation: 0,
      hp: 100,
      maxHp: 100,
      buildStage: 3,
      buildMaxStages: 3,
      workQueue: [],
      activeTargetId: null,
      harvestStartedAt: null,
      storedItems: [],
    },
    makeResourceEntity('em_pine1', 'tree_pine', -8, 2, 'large'),
    makeResourceEntity('em_pine2', 'tree_pine', 6, 2, 'medium'),
    makeResourceEntity('em_palm1', 'tree_palm', -7, 7, 'large'),
    makeResourceEntity('em_oak1', 'tree_oak', 5, 7, 'medium'),
    makeResourceEntity('em_gold1', 'rock_gold', 6, 5, 'large'),
    makeResourceEntity('em_rock1', 'rock_boulder', -4, 8, 'medium'),
  ];
}

export function createInitialState(playerName = 'Колоніст'): ColonyState {
  const cleanName = playerName.trim().slice(0, 18) || 'Колоніст';
  const state: ColonyState = {
    version: 10,
    playerName: cleanName,
    level: 1,
    xp: 0,
    coins: 280,
    // Rubies can't be earned yet, so every colony starts (and stays) at zero
    rubies: 0,
    energy: MAX_ENERGY(1),
    energyUpdatedAt: Date.now(),
    counters: {},
    quests: { claimed: [], baselines: {} },
    daily: { lastDay: null, streak: 0 },
    activeIsland: 'home',
    resources: createEmptyResources(),
    storedBuildings: {},
    islands: {
      home: { id: 'home', unlocked: true, entities: makeHomeEntities() },
      treasure: { id: 'treasure', unlocked: false, entities: makeTreasureIslandEntities() },
      emerald: { id: 'emerald', unlocked: false, entities: makeEmeraldIslandEntities() },
    },
    stats: {
      treesChopped: 0,
      rocksMined: 0,
      cropsPlanted: 0,
      cropsHarvested: 0,
      buildingsBuilt: 0,
      stationsCollected: 0,
    },
    lastSavedAt: Date.now(),
  };
  syncQuests(state);
  return state;
}

function cloneState(state: ColonyState): ColonyState {
  return {
    ...state,
    resources: { ...state.resources },
    storedBuildings: { ...state.storedBuildings },
    stats: { ...state.stats },
    counters: { ...state.counters },
    quests: {
      claimed: [...state.quests.claimed],
      baselines: Object.fromEntries(
        Object.entries(state.quests.baselines).map(([k, v]) => [k, { ...v }]),
      ),
    },
    daily: { ...state.daily },
    islands: {
      home: {
        ...state.islands.home,
        entities: state.islands.home.entities.map((e) => ({
          ...e,
          workQueue: e.workQueue ? [...e.workQueue] : undefined,
          storedItems: e.storedItems ? e.storedItems.map((it) => ({ ...it })) : undefined,
        })),
      },
      treasure: {
        ...state.islands.treasure,
        entities: state.islands.treasure.entities.map((e) => ({
          ...e,
          workQueue: e.workQueue ? [...e.workQueue] : undefined,
          storedItems: e.storedItems ? e.storedItems.map((it) => ({ ...it })) : undefined,
        })),
      },
      emerald: {
        ...state.islands.emerald,
        entities: state.islands.emerald.entities.map((e) => ({
          ...e,
          workQueue: e.workQueue ? [...e.workQueue] : undefined,
          storedItems: e.storedItems ? e.storedItems.map((it) => ({ ...it })) : undefined,
        })),
      },
    },
  };
}

/** Rewards granted for every new level */
export const LEVEL_UP_COINS = 50;
export const LEVEL_UP_RUBIES = 0;

function addXp(state: ColonyState, amount: number, events: GameFeedbackEvent[], gx = 0, gz = 0): void {
  if (amount <= 0) return;
  state.xp += amount;
  let leveled = false;
  while (state.xp >= XP_PER_LEVEL(state.level)) {
    state.xp -= XP_PER_LEVEL(state.level);
    state.level += 1;
    state.coins += LEVEL_UP_COINS;
    state.rubies += LEVEL_UP_RUBIES;
    leveled = true;
    events.push(makeEvent(gx, gz, `РІВЕНЬ ${state.level}! +${LEVEL_UP_COINS} монет`, 'gold', true));
  }
  if (leveled) {
    // A new level refills energy (never takes away bonus energy above the cap)
    syncEnergy(state, Date.now());
    state.energy = Math.max(state.energy, MAX_ENERGY(state.level));
    state.energyUpdatedAt = Date.now();
    syncQuests(state);
  }
}

/** Increments a quest counter such as "harvest:wheat" */
function bump(state: ColonyState, key: string, amount = 1): void {
  if (amount <= 0) return;
  state.counters[key] = (state.counters[key] ?? 0) + amount;
}

/* ============================================================================
 * ENERGY — the daily limiter. Hands-on actions cost energy; it refills over time,
 * on level-up, from daily gifts, by eating food or for rubies.
 * ========================================================================== */

/** Current energy including regeneration since the last update (pure) */
export function getEnergy(state: ColonyState, now = Date.now()): number {
  const max = MAX_ENERGY(state.level);
  if (state.energy >= max) return state.energy;
  const gained = Math.floor(Math.max(0, now - state.energyUpdatedAt) / ENERGY_REGEN_MS);
  return Math.min(max, state.energy + gained);
}

/** Milliseconds until the next +1 energy (0 when full) */
export function getEnergyNextInMs(state: ColonyState, now = Date.now()): number {
  if (getEnergy(state, now) >= MAX_ENERGY(state.level)) return 0;
  const elapsed = Math.max(0, now - state.energyUpdatedAt) % ENERGY_REGEN_MS;
  return ENERGY_REGEN_MS - elapsed;
}

/** Folds regenerated energy into `state.energy` (mutates) */
function syncEnergy(state: ColonyState, now: number): void {
  const max = MAX_ENERGY(state.level);
  if (state.energy >= max) {
    state.energyUpdatedAt = now;
    return;
  }
  const gained = Math.floor(Math.max(0, now - state.energyUpdatedAt) / ENERGY_REGEN_MS);
  if (gained <= 0) return;
  state.energy = Math.min(max, state.energy + gained);
  state.energyUpdatedAt = state.energy >= max ? now : state.energyUpdatedAt + gained * ENERGY_REGEN_MS;
}

export const NO_ENERGY_TOAST =
  'Не вистачає енергії! З’їжте страву (натисніть на блискавку) або зачекайте трохи.';

/** Tries to spend energy (mutates). Returns false if there is not enough. */
function spendEnergy(state: ColonyState, amount: number, now: number): boolean {
  syncEnergy(state, now);
  if (state.energy < amount) return false;
  const wasFull = state.energy >= MAX_ENERGY(state.level);
  state.energy -= amount;
  if (wasFull) state.energyUpdatedAt = now;
  return true;
}

function noEnergy(prevState: ColonyState): EngineResult {
  return { state: prevState, changed: false, events: [], toast: NO_ENERGY_TOAST };
}

/** Eat a cooked dish from the warehouse to restore energy */
export function eatFood(prevState: ColonyState, food: ResourceKey, now = Date.now()): EngineResult {
  const meta = RESOURCE_META[food];
  if (!meta?.energy) return { state: prevState, changed: false, events: [] };
  if ((prevState.resources[food] ?? 0) < 1) {
    return { state: prevState, changed: false, events: [], toast: `На складі немає: ${meta.name}.` };
  }
  const state = cloneState(prevState);
  syncEnergy(state, now);
  state.resources[food] -= 1;
  state.energy += meta.energy;
  bump(state, 'eat');
  return {
    state,
    changed: true,
    events: [makeEvent(0, 2, `+${meta.energy} енергії`, 'xp', true)],
    toast: `Смачно! ${meta.name}: +${meta.energy} енергії.`,
  };
}

/** Instantly refill energy to the level cap for rubies */
export function refillEnergyWithRubies(prevState: ColonyState, now = Date.now()): EngineResult {
  const max = MAX_ENERGY(prevState.level);
  if (getEnergy(prevState, now) >= max) {
    return { state: prevState, changed: false, events: [], toast: 'Енергія вже повна!' };
  }
  if (prevState.rubies < ENERGY_REFILL_RUBY_COST) {
    return {
      state: prevState,
      changed: false,
      events: [],
      toast: `Потрібно ${ENERGY_REFILL_RUBY_COST} рубінів.`,
    };
  }
  const state = cloneState(prevState);
  state.rubies -= ENERGY_REFILL_RUBY_COST;
  state.energy = max;
  state.energyUpdatedAt = now;
  return {
    state,
    changed: true,
    events: [makeEvent(0, 2, 'Енергія повна!', 'xp', true)],
    toast: 'Енергію поповнено!',
  };
}

/* ============================================================================
 * QUESTS & DAILY GIFT
 * ========================================================================== */

export function claimQuest(prevState: ColonyState, questId: string, now = Date.now()): EngineResult {
  const quest = QUEST_BY_ID[questId];
  if (!quest || prevState.quests.claimed.includes(questId) || !prevState.quests.baselines[questId]) {
    return { state: prevState, changed: false, events: [] };
  }
  if (!isQuestComplete(prevState, quest)) {
    return { state: prevState, changed: false, events: [], toast: 'Завдання ще не виконано.' };
  }
  const state = cloneState(prevState);
  state.quests.claimed.push(questId);
  delete state.quests.baselines[questId];
  const events: GameFeedbackEvent[] = [];
  const r = quest.reward;
  if (r.coins) state.coins += r.coins;
  if (r.rubies) state.rubies += r.rubies;
  if (r.energy) {
    syncEnergy(state, now);
    state.energy += r.energy;
  }
  events.push(makeEvent(0, 2, `Завдання виконано: ${quest.title}`, 'gold', true));
  if (r.xp) addXp(state, r.xp, events, 0, 2);
  syncQuests(state);
  return { state, changed: true, events, toast: `Нагороду отримано: «${quest.title}»!` };
}

/** Gifts for 5 consecutive days of visiting (cycles after day 5) */
export const DAILY_REWARDS: Array<{ coins: number; energy: number; rubies: number }> = [
  { coins: 50, energy: 5, rubies: 0 },
  { coins: 80, energy: 8, rubies: 0 },
  { coins: 100, energy: 10, rubies: 0 },
  { coins: 150, energy: 12, rubies: 0 },
  { coins: 200, energy: 15, rubies: 0 },
];

export function localDayKey(now = Date.now()): string {
  const d = new Date(now);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

/** Which day (1..5) of the streak today's gift would be, or null if already claimed today */
export function getDailyBonusDay(state: ColonyState, now = Date.now()): number | null {
  const today = localDayKey(now);
  if (state.daily.lastDay === today) return null;
  const yesterday = localDayKey(now - 24 * 60 * 60 * 1000);
  const continues = state.daily.lastDay === yesterday;
  return continues ? (state.daily.streak % DAILY_REWARDS.length) + 1 : 1;
}

export function claimDailyBonus(prevState: ColonyState, now = Date.now()): EngineResult {
  const day = getDailyBonusDay(prevState, now);
  if (day === null) return { state: prevState, changed: false, events: [] };
  const reward = DAILY_REWARDS[day - 1];
  const state = cloneState(prevState);
  state.daily = { lastDay: localDayKey(now), streak: day };
  state.coins += reward.coins;
  state.rubies += reward.rubies;
  syncEnergy(state, now);
  state.energy += reward.energy;
  return {
    state,
    changed: true,
    events: [makeEvent(0, 2, `Щоденний подарунок: день ${day}`, 'gold', true)],
    toast: `Щоденний подарунок отримано (день ${day})!`,
  };
}

export function getActiveIsland(state: ColonyState): IslandMapState {
  return state.islands[state.activeIsland];
}

export function canPlaceAt(
  island: IslandMapState,
  gx: number,
  gz: number,
  kind: EntityKind,
  rotation: RotationStep = 0,
  ignoreEntityId?: string,
  size?: ResourceSize,
): boolean {
  const { w, d } = getEffectiveFootprint(kind, rotation, size);
  for (let dx = 0; dx < w; dx += 1) {
    for (let dz = 0; dz < d; dz += 1) {
      if (!isInsideIslandLand(gx + dx, gz + dz)) {
        return false;
      }
      const wx = (gx + dx) * TILE_SIZE;
      const wz = (gz + dz) * TILE_SIZE;
      if (getTerrainHeight(wx, wz) > 0.35) {
        return false;
      }
    }
  }
  for (const ent of island.entities) {
    if (ignoreEntityId && ent.id === ignoreEntityId) continue;
    const fp = getEffectiveFootprint(ent.kind, ent.rotation ?? 0, ent.size);
    const overlapX = gx < ent.gx + fp.w && gx + w > ent.gx;
    const overlapZ = gz < ent.gz + fp.d && gz + d > ent.gz;
    if (overlapX && overlapZ) {
      return false;
    }
  }
  return true;
}

export function getCropProgress(entity: MapEntity, now = Date.now()): number {
  if (entity.kind !== 'plot' || !entity.cropId || !entity.plantedAt) return 0;
  const def = CROPS[entity.cropId];
  const elapsedSec = Math.max(0, (now - entity.plantedAt) / 1000);
  return Math.min(1, elapsedSec / def.growDurationSec);
}

export function isCropReady(entity: MapEntity, now = Date.now()): boolean {
  return entity.kind === 'plot' && Boolean(entity.cropId) && getCropProgress(entity, now) >= 1;
}

/**
 * Ensures a worker station's activeTargetId & harvestStartedAt are in sync with its queue and pile capacity.
 * If 3/3 piles (9/9) are full, the worker pauses on the beach lounger (`harvestStartedAt = null`)!
 */
/** Nearest reachable tree (lumberjack) or rock (stonecutter) for a helper with no orders */
function pickNearestResourceForStation(station: MapEntity, island: IslandMapState): string | null {
  const wantsTrees = station.kind === 'lumberjack_hut';
  const cx = station.gx + 1;
  const cz = station.gz + 1;
  const candidates = island.entities
    .filter(
      (e) =>
        (wantsTrees ? isNaturalTree(e.kind) : isNaturalRock(e.kind)) && !isEntityOnLockedCliff(e),
    )
    .map((e) => ({ e, d: (e.gx - cx) ** 2 + (e.gz - cz) ** 2 }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 8);
  for (const { e } of candidates) {
    if (canWorkerReachEntity(island, station, e)) return e.id;
  }
  return null;
}

function ensureStationActiveTarget(
  station: MapEntity,
  island: IslandMapState,
  now: number,
): void {
  const wantsTrees = station.kind === 'lumberjack_hut';
  const validQueue = getStationQueue(station).filter((id) => {
    const ent = island.entities.find((e) => e.id === id);
    if (!ent || isEntityOnLockedCliff(ent)) return false;
    return wantsTrees ? isNaturalTree(ent.kind) : isNaturalRock(ent.kind);
  });
  station.workQueue = validQueue;

  if (isStationFull(station)) {
    station.activeTargetId = null;
    station.harvestStartedAt = null;
    return;
  }

  if (validQueue.length === 0) {
    // No manual orders: the helper picks the nearest reachable tree / rock on his own
    const autoId = pickNearestResourceForStation(station, island);
    if (!autoId) {
      station.activeTargetId = null;
      station.harvestStartedAt = null;
      return;
    }
    validQueue.push(autoId);
    station.workQueue = validQueue;
  }

  // Pick the first REACHABLE target in the queue (workers NEVER harvest trees/rocks they cannot walk to!)
  const reachableId =
    validQueue.find((id) => {
      const ent = island.entities.find((e) => e.id === id);
      return ent ? canWorkerReachEntity(island, station, ent) : false;
    }) ?? null;

  if (!reachableId) {
    station.activeTargetId = null;
    station.harvestStartedAt = null;
    return;
  }

  if (station.activeTargetId !== reachableId || !station.harvestStartedAt) {
    station.activeTargetId = reachableId;
    station.harvestStartedAt = now;
  }
}

/**
 * Assign or toggle a tree/rock into the specialized worker station's harvest queue.
 * - Trees -> Lumberjack Station (`lumberjack_hut`)
 * - Rocks -> Stonecutter Station (`stonecutter_camp`)
 */
export function queueResourceForWorker(
  prevState: ColonyState,
  entityId: string,
  now = Date.now(),
  preferredStationId?: string,
): EngineResult {
  const state = cloneState(prevState);
  const island = getActiveIsland(state);
  const target = island.entities.find((e) => e.id === entityId);
  if (!target || !isNaturalResource(target.kind)) {
    return { state: prevState, changed: false, events: [] };
  }
  if (isEntityOnLockedCliff(target)) {
    return {
      state: prevState,
      changed: false,
      events: [],
      toast: 'Верхня скеля поки що недоступна — сюди ще немає підйому.',
    };
  }

  const neededStationKind: EntityKind = isNaturalTree(target.kind)
    ? 'lumberjack_hut'
    : 'stonecutter_camp';
  const stations = island.entities.filter(
    (e) => e.kind === neededStationKind && !isUnderConstruction(e),
  );
  if (stations.length === 0) {
    return {
      state: prevState,
      changed: false,
      events: [],
      toast:
        neededStationKind === 'lumberjack_hut'
          ? 'Збудуйте Станцію лісоруба (Ринок), щоб рубати дерева!'
          : 'Збудуйте Станцію каменяра (Ринок), щоб добувати камінь!',
    };
  }

  // Toggle off if already queued on any matching station
  for (const st of stations) {
    const q = getStationQueue(st);
    const idx = q.indexOf(entityId);
    if (idx !== -1) {
      q.splice(idx, 1);
      st.workQueue = q;
      if (st.activeTargetId === entityId) {
        st.activeTargetId = null;
        st.harvestStartedAt = null;
      }
      ensureStationActiveTarget(st, island, now);
      return {
        state,
        changed: true,
        events: [makeEvent(target.gx, target.gz, 'Знято з черги', 'info')],
        toast: 'Ціль прибрано з черги робітника.',
      };
    }
  }

  // Pick preferred focused station if valid, otherwise reachable station with shortest queue
  let chosen: MapEntity | null = null;
  if (preferredStationId) {
    const pref = stations.find((s) => s.id === preferredStationId) ?? stations[0];
    if (canWorkerReachEntity(island, pref, target)) {
      chosen = pref;
    }
  } else {
    const reachableStations = stations.filter((s) => canWorkerReachEntity(island, s, target));
    if (reachableStations.length > 0) {
      chosen = reachableStations[0];
      for (const s of reachableStations) {
        if (getStationQueue(s).length < getStationQueue(chosen).length) {
          chosen = s;
        }
      }
    }
  }

  if (!chosen) {
    return {
      state: prevState,
      changed: false,
      events: [],
      toast: 'Робітник не може дійти до цього ресурсу — спочатку розчистіть шлях!',
    };
  }

  if (!spendEnergy(state, 1, now)) return noEnergy(prevState);
  const q = getStationQueue(chosen);
  q.push(entityId);
  chosen.workQueue = q;
  ensureStationActiveTarget(chosen, island, now);

  const label = isNaturalTree(target.kind)
    ? `Лісоруб: #${q.length} у черзі`
    : `Каменяр: #${q.length} у черзі`;
  const fullHint = isStationFull(chosen)
    ? ' Ділянка 3/3 повна — зберіть купки, щоб робітник встав із шезлонгу!'
    : '';
  return {
    state,
    changed: true,
    events: [
      makeEvent(target.gx, target.gz, label, isNaturalTree(target.kind) ? 'wood' : 'stone'),
    ],
    toast: `${label}.${fullHint}`,
  };
}

/** Clear all queued targets for a specific worker station */
export function clearStationQueue(prevState: ColonyState, stationId: string): EngineResult {
  const state = cloneState(prevState);
  const island = getActiveIsland(state);
  const station = island.entities.find((e) => e.id === stationId && isWorkerStation(e.kind));
  if (!station || getStationQueue(station).length === 0) {
    return { state: prevState, changed: false, events: [] };
  }
  station.workQueue = [];
  station.activeTargetId = null;
  station.harvestStartedAt = null;
  return {
    state,
    changed: true,
    events: [],
    toast: 'Чергу робітника очищено.',
  };
}

/**
 * Completes ONE harvest cycle for a worker station:
 * - Deposits 1 harvested item onto the station's 3x3 dirt yard piles (NOT directly to warehouse!)
 * - Palm tree -> Tropical Wood (+1 Tropical Leaves bonus)
 * - Oak / Pine tree -> Wood
 * - Boulder / Gold rock -> Stone (+35 coins on gold depletion)
 * - When piles reach 9/9 (3/3 piles full), worker stops and relaxes on the 3D beach lounger!
 */
function completeStationHarvestCycle(
  state: ColonyState,
  island: IslandMapState,
  station: MapEntity,
  now: number,
  events: GameFeedbackEvent[],
): boolean {
  if (isStationFull(station)) {
    station.activeTargetId = null;
    station.harvestStartedAt = null;
    return false;
  }

  ensureStationActiveTarget(station, island, now);
  if (!station.activeTargetId) return false;
  const target = island.entities.find((e) => e.id === station.activeTargetId);
  if (!target || !canWorkerReachEntity(island, station, target)) {
    ensureStationActiveTarget(station, island, now);
    return false;
  }

  const stored = getStationStoredItems(station);
  const isPalm = target.kind === 'tree_palm';
  const isTree = isNaturalTree(target.kind);
  const isGold = target.kind === 'rock_gold';

  target.hp -= 1;
  station.lastWorkAt = now;

  if (isTree) {
    if (isPalm) {
      stored.push({ res: 'tropicalWood', bonusLeaves: 1 });
      events.push(
        makeEvent(
          station.gx + 1,
          station.gz + 1,
          '+1 Троп. дерево +1 Листя у купку',
          'wood',
          target.hp <= 0,
        ),
      );
    } else {
      stored.push({ res: 'wood' });
      events.push(
        makeEvent(station.gx + 1, station.gz + 1, '+1 Деревина у купку', 'wood', target.hp <= 0),
      );
    }
    if (target.hp <= 0) {
      state.stats.treesChopped += 1;
      bump(state, 'chop');
      addXp(state, target.size === 'large' ? 14 : target.size === 'small' ? 5 : 9, events, target.gx, target.gz);
    }
  } else {
    stored.push({ res: 'stone' });
    events.push(
      makeEvent(station.gx + 1, station.gz + 1, '+1 Камінь у купку', 'stone', target.hp <= 0),
    );
    if (target.hp <= 0) {
      state.stats.rocksMined += 1;
      bump(state, 'mine');
      if (isGold) {
        state.coins += 35;
        events.push(makeEvent(target.gx, target.gz, '+35 монет', 'gold', true));
      }
      addXp(state, target.size === 'large' ? 16 : target.size === 'small' ? 6 : 10, events, target.gx, target.gz);
    }
  }

  station.storedItems = stored;

  if (target.hp <= 0) {
    const idx = island.entities.findIndex((e) => e.id === target.id);
    if (idx !== -1) island.entities.splice(idx, 1);
    for (const s of island.entities) {
      if (isWorkerStation(s.kind) && Array.isArray(s.workQueue)) {
        s.workQueue = s.workQueue.filter((id) => id !== target.id);
        if (s.activeTargetId === target.id) {
          s.activeTargetId = null;
          s.harvestStartedAt = null;
        }
      }
    }
  }

  if (isStationFull(station)) {
    station.activeTargetId = null;
    station.harvestStartedAt = null;
    events.push(
      makeEvent(
        station.gx + 1,
        station.gz + 1,
        '3/3 купки повні — відпочинок на шезлонгу!',
        'info',
        true,
      ),
    );
  } else if (target.hp > 0) {
    station.harvestStartedAt = now;
  } else {
    ensureStationActiveTarget(station, island, now);
  }

  return true;
}

/** What a felled tree / broken rock gives, by size (logs or stones, coins, XP) */
export const RESOURCE_YIELDS: Record<ResourceSize, { items: number; coins: number; xp: number }> = {
  small: { items: 1, coins: 3, xp: 4 },
  medium: { items: 2, coins: 6, xp: 8 },
  large: { items: 4, coins: 10, xp: 14 },
};
/** Energy spent per hit of the axe / pickaxe */
export const CHOP_ENERGY_COST = 1;

/**
 * The player's own axe / pickaxe hit on a wild tree or rock.
 * Each hit costs energy and gives a little XP; the last hit fells it and drops the loot.
 */
export function chopResource(prevState: ColonyState, entityId: string, now = Date.now()): EngineResult {
  const island0 = getActiveIsland(prevState);
  const target0 = island0.entities.find((e) => e.id === entityId);
  if (!target0 || !isNaturalResource(target0.kind)) {
    return { state: prevState, changed: false, events: [] };
  }
  if (isEntityOnLockedCliff(target0)) {
    return {
      state: prevState,
      changed: false,
      events: [],
      toast: 'Верхня скеля поки що недоступна — сюди ще немає підйому.',
    };
  }
  const state = cloneState(prevState);
  if (!spendEnergy(state, CHOP_ENERGY_COST, now)) return noEnergy(prevState);
  const island = getActiveIsland(state);
  const target = island.entities.find((e) => e.id === entityId)!;
  const isTree = isNaturalTree(target.kind);
  const events: GameFeedbackEvent[] = [];

  target.hp = Math.max(0, target.hp - 1);
  addXp(state, 1, events, target.gx, target.gz);

  if (target.hp > 0) {
    events.push(makeEvent(target.gx, target.gz, isTree ? 'Тук!' : 'Дзень!', isTree ? 'wood' : 'stone'));
    return { state, changed: true, events };
  }

  // Felled: loot by size
  const y = RESOURCE_YIELDS[target.size ?? 'medium'];
  const parts: string[] = [];
  if (isTree) {
    if (target.kind === 'tree_palm') {
      state.resources.tropicalWood += y.items;
      state.resources.tropicalLeaves += y.items;
      parts.push(`+${y.items} Троп. деревина`, `+${y.items} Листя`);
    } else {
      state.resources.wood += y.items;
      parts.push(`+${y.items} Деревина`);
    }
    state.stats.treesChopped += 1;
    bump(state, 'chop');
  } else {
    state.resources.stone += y.items;
    parts.push(`+${y.items} Камінь`);
    if (target.kind === 'rock_gold') {
      state.coins += 35;
      parts.push('+35 монет');
    }
    state.stats.rocksMined += 1;
    bump(state, 'mine');
  }
  state.coins += y.coins;
  addXp(state, y.xp, events, target.gx, target.gz);
  events.unshift(makeEvent(target.gx, target.gz, parts.join(' '), isTree ? 'wood' : 'stone', true));

  const idx = island.entities.findIndex((e) => e.id === target.id);
  if (idx !== -1) island.entities.splice(idx, 1);
  for (const s of island.entities) {
    if (isWorkerStation(s.kind) && Array.isArray(s.workQueue)) {
      s.workQueue = s.workQueue.filter((id) => id !== target.id);
      if (s.activeTargetId === target.id) {
        s.activeTargetId = null;
        s.harvestStartedAt = null;
        ensureStationActiveTarget(s, island, now);
      }
    }
  }

  return { state, changed: true, events };
}

/** Collect all stacked resource piles (1..9 items) from a worker dirt yard into player warehouse */
export function collectStationStorage(
  prevState: ColonyState,
  stationId: string,
  now = Date.now(),
): EngineResult {
  const state = cloneState(prevState);
  const island = getActiveIsland(state);
  const station = island.entities.find((e) => e.id === stationId && isWorkerStation(e.kind));
  if (!station) return { state: prevState, changed: false, events: [] };

  const items = getStationStoredItems(station);
  if (items.length === 0) {
    return {
      state: prevState,
      changed: false,
      events: [],
      toast: 'На ділянці поки немає складених ресурсів.',
    };
  }

  let woodGain = 0;
  let tropWoodGain = 0;
  let leavesGain = 0;
  let stoneGain = 0;

  for (const item of items) {
    if (item.res === 'wood') woodGain += 1;
    else if (item.res === 'tropicalWood') tropWoodGain += 1;
    else if (item.res === 'stone') stoneGain += 1;
    if (item.bonusLeaves) leavesGain += item.bonusLeaves;
  }

  state.resources.wood += woodGain;
  state.resources.tropicalWood += tropWoodGain;
  state.resources.tropicalLeaves += leavesGain;
  state.resources.stone += stoneGain;
  state.stats.stationsCollected += 1;
  bump(state, 'collect:wood', woodGain + tropWoodGain);
  bump(state, 'collect:stone', stoneGain);

  station.storedItems = [];
  // Worker wakes up from beach lounger and resumes queue immediately if targets exist!
  ensureStationActiveTarget(station, island, now);

  const events: GameFeedbackEvent[] = [];
  const parts: string[] = [];
  if (woodGain > 0) parts.push(`+${woodGain} Деревина`);
  if (tropWoodGain > 0) parts.push(`+${tropWoodGain} Троп. деревина`);
  if (leavesGain > 0) parts.push(`+${leavesGain} Троп. листя`);
  if (stoneGain > 0) parts.push(`+${stoneGain} Камінь`);

  const summary = parts.join(', ');
  events.push(
    makeEvent(
      station.gx + 1,
      station.gz + 1,
      summary,
      stoneGain > 0 ? 'stone' : 'wood',
      true,
    ),
  );
  addXp(state, items.length * 2, events, station.gx + 1, station.gz + 1);

  return {
    state,
    changed: true,
    events,
    toast: `Зібрано зі станції: ${summary}!`,
  };
}

/**
 * Periodic worker tick — checks every completed worker station's 15-minute timer
 * and automatically completes cycles whose duration has elapsed until 3/3 piles are full.
 */
export function tickWorkers(
  prevState: ColonyState,
  now = Date.now(),
  durationMs = WORKER_HARVEST_DURATION_MS,
): EngineResult {
  const islandPrev = getActiveIsland(prevState);
  let needsWork = false;
  for (const ent of islandPrev.entities) {
    if (!isWorkerStation(ent.kind) || isUnderConstruction(ent)) continue;
    if (isStationFull(ent)) continue;
    if (!ent.activeTargetId || !ent.harvestStartedAt) {
      needsWork = true;
      break;
    }
    if (now - ent.harvestStartedAt >= durationMs) {
      needsWork = true;
      break;
    }
  }
  if (!needsWork) {
    return { state: prevState, changed: false, events: [] };
  }

  const state = cloneState(prevState);
  const island = getActiveIsland(state);
  const events: GameFeedbackEvent[] = [];
  let changed = false;

  for (const station of island.entities) {
    if (!isWorkerStation(station.kind) || isUnderConstruction(station)) continue;
    if (isStationFull(station)) continue;
    const beforeTarget = station.activeTargetId ?? null;
    ensureStationActiveTarget(station, island, now);
    if ((station.activeTargetId ?? null) !== beforeTarget) changed = true;
    if (!station.activeTargetId || !station.harvestStartedAt) continue;

    let safety = 0;
    while (
      safety < STATION_MAX_CAPACITY &&
      !isStationFull(station) &&
      station.activeTargetId &&
      station.harvestStartedAt &&
      now - station.harvestStartedAt >= durationMs
    ) {
      safety += 1;
      const doneAt = station.harvestStartedAt + durationMs;
      if (!completeStationHarvestCycle(state, island, station, doneAt, events)) {
        break;
      }
      changed = true;
    }
  }

  return { state: changed ? state : prevState, changed, events };
}

/** Speed up a worker's current 15-min cycle immediately for 1 Ruby */
export function speedUpWorker(
  prevState: ColonyState,
  stationId: string,
  now = Date.now(),
): EngineResult {
  const state = cloneState(prevState);
  const island = getActiveIsland(state);
  const station = island.entities.find((e) => e.id === stationId && isWorkerStation(e.kind));
  if (!station) return { state: prevState, changed: false, events: [] };
  if (isStationFull(station)) {
    return {
      state: prevState,
      changed: false,
      events: [],
      toast: 'Купки 3/3 повні — спочатку зберіть ресурси з ділянки!',
    };
  }
  ensureStationActiveTarget(station, island, now);
  if (!station.activeTargetId) {
    return { state: prevState, changed: false, events: [], toast: 'Робітник зараз без завдання.' };
  }
  if (state.rubies < 1) {
    return {
      state: prevState,
      changed: false,
      events: [],
      toast: 'Потрібен 1 рубін для прискорення.',
    };
  }
  state.rubies -= 1;
  const events: GameFeedbackEvent[] = [];
  completeStationHarvestCycle(state, island, station, now, events);
  return { state, changed: true, events, toast: 'Ресурс доставлено на ділянку!' };
}

/** Hammer a building under construction to advance one stage */
export function hammerConstruction(prevState: ColonyState, entityId: string): EngineResult {
  const state = cloneState(prevState);
  const island = getActiveIsland(state);
  const ent = island.entities.find((e) => e.id === entityId);
  if (!ent || !isUnderConstruction(ent)) {
    return { state: prevState, changed: false, events: [] };
  }
  if (!spendEnergy(state, 1, Date.now())) return noEnergy(prevState);

  ent.buildStage = (ent.buildStage ?? 0) + 1;
  const maxStages = ent.buildMaxStages ?? 3;
  const events: GameFeedbackEvent[] = [];

  if (ent.buildStage >= maxStages) {
    const def = BUILDING_BY_KIND[ent.kind];
    state.stats.buildingsBuilt += 1;
    bump(state, `build:${ent.kind}`);
    events.push(
      makeEvent(ent.gx, ent.gz, `${def?.name ?? 'Станція'} готова!`, 'gold', true),
    );
    addXp(state, def?.xpReward ?? 15, events, ent.gx, ent.gz);
    return { state, changed: true, events, toast: `${def?.name ?? 'Станція'} збудована!` };
  }

  events.push(makeEvent(ent.gx, ent.gz, `Будівництво ${ent.buildStage}/${maxStages}`, 'info'));
  return { state, changed: true, events };
}

export function plantCrop(
  prevState: ColonyState,
  entityId: string,
  cropId: CropId,
  now = Date.now(),
): EngineResult {
  const state = cloneState(prevState);
  const island = getActiveIsland(state);
  const plot = island.entities.find((e) => e.id === entityId && e.kind === 'plot');
  if (!plot) return { state: prevState, changed: false, events: [] };
  if (plot.cropId) {
    return { state: prevState, changed: false, events: [], toast: 'На цій грядці вже щось росте.' };
  }

  const def = CROPS[cropId];
  if (!def) return { state: prevState, changed: false, events: [] };
  if (state.level < def.unlockLevel) {
    return {
      state: prevState,
      changed: false,
      events: [],
      toast: `${def.name} відкривається на ${def.unlockLevel} рівні.`,
    };
  }
  if (state.coins < def.seedCostCoins) {
    return {
      state: prevState,
      changed: false,
      events: [],
      toast: `Недостатньо монет для посіву (${def.seedCostCoins}).`,
    };
  }

  state.coins -= def.seedCostCoins;
  plot.cropId = cropId;
  plot.plantedAt = now;
  state.stats.cropsPlanted += 1;
  bump(state, 'plant');
  bump(state, `plant:${cropId}`);

  const events: GameFeedbackEvent[] = [
    makeEvent(plot.gx, plot.gz, `Посіяно: ${def.name}`, 'gold'),
  ];
  return { state, changed: true, events };
}

export function harvestPlot(
  prevState: ColonyState,
  entityId: string,
  now = Date.now(),
): EngineResult {
  const state = cloneState(prevState);
  const island = getActiveIsland(state);
  const plot = island.entities.find((e) => e.id === entityId && e.kind === 'plot');
  if (!plot || !plot.cropId) return { state: prevState, changed: false, events: [] };
  if (!isCropReady(plot, now)) {
    const def = CROPS[plot.cropId];
    const remainingSec = Math.max(
      1,
      Math.ceil(def.growDurationSec * (1 - getCropProgress(plot, now))),
    );
    return {
      state: prevState,
      changed: false,
      events: [],
      toast: `${def.name} дозріє через ${remainingSec}с.`,
    };
  }

  if (!spendEnergy(state, 1, now)) return noEnergy(prevState);
  const def = CROPS[plot.cropId];
  state.resources[plot.cropId] = (state.resources[plot.cropId] ?? 0) + def.harvestYield;
  state.stats.cropsHarvested += 1;
  bump(state, 'harvest');
  bump(state, `harvest:${plot.cropId}`);
  plot.cropId = undefined;
  plot.plantedAt = undefined;

  const events: GameFeedbackEvent[] = [
    makeEvent(plot.gx, plot.gz, `+${def.harvestYield} ${def.name}`, 'gold', true),
  ];
  addXp(state, def.harvestXp, events, plot.gx, plot.gz);
  return { state, changed: true, events };
}

export function speedUpCrop(prevState: ColonyState, entityId: string): EngineResult {
  const state = cloneState(prevState);
  const island = getActiveIsland(state);
  const plot = island.entities.find((e) => e.id === entityId && e.kind === 'plot');
  if (!plot || !plot.cropId) return { state: prevState, changed: false, events: [] };
  if (state.rubies < 1) {
    return { state: prevState, changed: false, events: [], toast: 'Потрібен 1 рубін.' };
  }
  state.rubies -= 1;
  plot.plantedAt = Date.now() - CROPS[plot.cropId].growDurationSec * 1000 - 1000;
  return {
    state,
    changed: true,
    events: [makeEvent(plot.gx, plot.gz, `${CROPS[plot.cropId].name}: дозріло!`, 'ruby', true)],
  };
}

export function placeBuilding(
  prevState: ColonyState,
  kind: EntityKind,
  gx: number,
  gz: number,
  rotation: RotationStep = 0,
): EngineResult {
  const def = BUILDING_BY_KIND[kind];
  if (!def) return { state: prevState, changed: false, events: [] };

  const state = cloneState(prevState);
  const island = getActiveIsland(state);

  if (!canPlaceAt(island, gx, gz, kind, rotation)) {
    return {
      state: prevState,
      changed: false,
      events: [],
      toast: 'Тут зайнято або межа острова.',
    };
  }
  if (state.level < (def.unlockLevel ?? 1)) {
    return {
      state: prevState,
      changed: false,
      events: [],
      toast: `${def.name} відкривається на ${def.unlockLevel} рівні.`,
    };
  }

  if (state.coins < def.costCoins) {
    return {
      state: prevState,
      changed: false,
      events: [],
      toast: `Потрібно ${def.costCoins} монет.`,
    };
  }
  if (state.resources.wood < def.costWood) {
    return {
      state: prevState,
      changed: false,
      events: [],
      toast: `Потрібно ${def.costWood} деревини.`,
    };
  }
  if (state.resources.stone < def.costStone) {
    return {
      state: prevState,
      changed: false,
      events: [],
      toast: `Потрібно ${def.costStone} каменю.`,
    };
  }

  // Digging a plot is hands-on work and costs energy
  if (kind === 'plot' && !spendEnergy(state, 1, Date.now())) return noEnergy(prevState);

  state.coins -= def.costCoins;
  state.resources.wood -= def.costWood;
  state.resources.stone -= def.costStone;
  if (kind === 'plot') bump(state, 'dig');

  const newEntity: MapEntity = {
    id: `${kind}_${Date.now()}_${Math.floor(Math.random() * 999)}`,
    kind,
    gx,
    gz,
    rotation,
    hp: 100,
    maxHp: 100,
    buildStage: def.buildStages > 0 ? 0 : undefined,
    buildMaxStages: def.buildStages > 0 ? def.buildStages : undefined,
    workQueue: isWorkerStation(kind) ? [] : undefined,
    activeTargetId: isWorkerStation(kind) ? null : undefined,
    harvestStartedAt: isWorkerStation(kind) ? null : undefined,
    storedItems: isWorkerStation(kind) ? [] : undefined,
  };
  island.entities.push(newEntity);

  const events: GameFeedbackEvent[] = [];
  if (def.buildStages === 0) {
    state.stats.buildingsBuilt += 1;
    bump(state, `build:${kind}`);
    events.push(makeEvent(gx, gz, `Побудовано: ${def.name}`, 'gold', true));
    addXp(state, def.xpReward, events, gx, gz);
  } else {
    events.push(makeEvent(gx, gz, `Закладено: ${def.name}`, 'info', true));
  }

  return {
    state,
    changed: true,
    events,
    toast:
      def.buildStages > 0
        ? `Натискайте на будівельний майданчик (${def.buildStages} рази), щоб завершити!`
        : `${def.name} встановлено!`,
  };
}

/** Place a building back onto the island from the player's warehouse storage (free!) */
export function placeStoredBuilding(
  prevState: ColonyState,
  kind: EntityKind,
  gx: number,
  gz: number,
  rotation: RotationStep = 0,
): EngineResult {
  const def = BUILDING_BY_KIND[kind];
  const have = prevState.storedBuildings[kind] ?? 0;
  if (!def || have <= 0) {
    return { state: prevState, changed: false, events: [], toast: 'Немає такої споруди на складі.' };
  }

  const state = cloneState(prevState);
  const island = getActiveIsland(state);
  if (!canPlaceAt(island, gx, gz, kind, rotation)) {
    return { state: prevState, changed: false, events: [], toast: 'Тут зайнято або край острова.' };
  }

  const remaining = have - 1;
  if (remaining > 0) state.storedBuildings[kind] = remaining;
  else delete state.storedBuildings[kind];

  island.entities.push({
    id: `${kind}_${Date.now()}_${Math.floor(Math.random() * 999)}`,
    kind,
    gx,
    gz,
    rotation,
    hp: 100,
    maxHp: 100,
    buildStage: def.buildStages > 0 ? def.buildStages : undefined,
    buildMaxStages: def.buildStages > 0 ? def.buildStages : undefined,
    workQueue: isWorkerStation(kind) ? [] : undefined,
    activeTargetId: isWorkerStation(kind) ? null : undefined,
    harvestStartedAt: isWorkerStation(kind) ? null : undefined,
    storedItems: isWorkerStation(kind) ? [] : undefined,
  });

  return {
    state,
    changed: true,
    events: [makeEvent(gx, gz, `Виставлено: ${def.name}`, 'gold', true)],
    toast: `${def.name} виставлено зі складу!`,
  };
}

/** Move an existing player building/plot to a new grid coordinate & rotation */
export function moveBuilding(
  prevState: ColonyState,
  entityId: string,
  gx: number,
  gz: number,
  rotation: RotationStep,
): EngineResult {
  const state = cloneState(prevState);
  const island = getActiveIsland(state);
  const ent = island.entities.find((e) => e.id === entityId);
  if (!ent) return { state: prevState, changed: false, events: [] };
  const def = BUILDING_BY_KIND[ent.kind];
  if (!def?.canMove) {
    return {
      state: prevState,
      changed: false,
      events: [],
      toast: 'Цей об’єкт не можна переміщати.',
    };
  }
  if (!canPlaceAt(island, gx, gz, ent.kind, rotation, ent.id)) {
    return {
      state: prevState,
      changed: false,
      events: [],
      toast: 'Тут зайнято або край острова.',
    };
  }
  ent.gx = gx;
  ent.gz = gz;
  ent.rotation = rotation;
  return {
    state,
    changed: true,
    events: [makeEvent(gx, gz, `Переміщено: ${def.name}`, 'info')],
    toast: `${def.name} переміщено!`,
  };
}

/** Sell an existing player building/plot for coins (auto-collects any stored station piles too!) */
export function sellBuilding(prevState: ColonyState, entityId: string): EngineResult {
  const state = cloneState(prevState);
  const island = getActiveIsland(state);
  const idx = island.entities.findIndex((e) => e.id === entityId);
  if (idx === -1) return { state: prevState, changed: false, events: [] };
  const ent = island.entities[idx];
  const def = BUILDING_BY_KIND[ent.kind];
  if (!def?.canSell) {
    return {
      state: prevState,
      changed: false,
      events: [],
      toast: 'Природні ресурси не можна продати — їх добувають робітники.',
    };
  }

  if (ent.kind === 'kitchen' && ent.cookRecipeId) {
    return { state: prevState, changed: false, events: [], toast: 'Спочатку заберіть страву з печі.' };
  }

  // Don't lose resources sitting on a yard when selling it
  for (const item of getStationStoredItems(ent)) {
    state.resources[item.res] += 1;
    if (item.bonusLeaves) state.resources.tropicalLeaves += item.bonusLeaves;
  }

  island.entities.splice(idx, 1);
  state.coins += def.sellCoins;
  return {
    state,
    changed: true,
    events: [makeEvent(ent.gx, ent.gz, `+${def.sellCoins} монет`, 'gold', true)],
    toast: `Продано: ${def.name} (+${def.sellCoins} монет).`,
  };
}

/** Pack a player building/plot into warehouse storage ("На склад") */
export function storeBuilding(prevState: ColonyState, entityId: string): EngineResult {
  const state = cloneState(prevState);
  const island = getActiveIsland(state);
  const idx = island.entities.findIndex((e) => e.id === entityId);
  if (idx === -1) return { state: prevState, changed: false, events: [] };
  const ent = island.entities[idx];
  const def = BUILDING_BY_KIND[ent.kind];
  if (!def?.canStore) {
    return {
      state: prevState,
      changed: false,
      events: [],
      toast: 'Цей об’єкт не можна покласти на склад.',
    };
  }
  if (isUnderConstruction(ent)) {
    return {
      state: prevState,
      changed: false,
      events: [],
      toast: 'Спочатку добудуйте об’єкт, перш ніж ховати на склад.',
    };
  }

  if (ent.kind === 'kitchen' && ent.cookRecipeId) {
    return { state: prevState, changed: false, events: [], toast: 'Спочатку заберіть страву з печі.' };
  }

  // Transfer any stacked items on the yard safely to inventory before packing
  for (const item of getStationStoredItems(ent)) {
    state.resources[item.res] += 1;
    if (item.bonusLeaves) state.resources.tropicalLeaves += item.bonusLeaves;
  }

  island.entities.splice(idx, 1);
  state.storedBuildings[ent.kind] = (state.storedBuildings[ent.kind] ?? 0) + 1;
  return {
    state,
    changed: true,
    events: [makeEvent(ent.gx, ent.gz, 'На склад!', 'info')],
    toast: `${def.name} сховано на склад.`,
  };
}

export function sellResource(
  prevState: ColonyState,
  key: ResourceKey,
  amount = 1,
): EngineResult {
  const state = cloneState(prevState);
  const have = state.resources[key] ?? 0;
  const qty = Math.min(have, Math.max(1, amount));
  if (qty <= 0) return { state: prevState, changed: false, events: [] };

  const meta = RESOURCE_META[key];
  const payout = meta.sellValue * qty;
  state.resources[key] -= qty;
  state.coins += payout;
  bump(state, 'sellCoins', payout);

  return {
    state,
    changed: true,
    events: [makeEvent(0, 2, `+${payout} монет`, 'gold')],
    toast: `Продано ${qty} × ${meta.name} за ${payout} монет.`,
  };
}

export function unlockOrTravelIsland(prevState: ColonyState, targetIsland: IslandId): EngineResult {
  const state = cloneState(prevState);
  const def = ISLANDS[targetIsland];
  const map = state.islands[targetIsland];

  if (!map.unlocked) {
    if (
      state.coins < def.unlockCostCoins ||
      state.resources.wood < def.unlockCostWood ||
      state.resources.stone < def.unlockCostStone
    ) {
      return {
        state: prevState,
        changed: false,
        events: [],
        toast: `Потрібно: ${def.unlockCostCoins} монет, ${def.unlockCostWood} деревини, ${def.unlockCostStone} каменю.`,
      };
    }
    state.coins -= def.unlockCostCoins;
    state.resources.wood -= def.unlockCostWood;
    state.resources.stone -= def.unlockCostStone;
    map.unlocked = true;
  }

  state.activeIsland = targetIsland;
  return {
    state,
    changed: true,
    events: [makeEvent(0, 0, def.name, 'gold', true)],
    toast: `Прибуття на ${def.name}!`,
  };
}

/* ============================================================================
 * FIELD KITCHEN — turns crops into dishes
 * ========================================================================== */

export function getCookRemainingMs(kitchen: MapEntity, now = Date.now()): number {
  if (!kitchen.cookRecipeId || !kitchen.cookStartedAt) return 0;
  const total = RECIPES[kitchen.cookRecipeId].cookSec * 1000;
  return Math.max(0, kitchen.cookStartedAt + total - now);
}

export function isCookReady(kitchen: MapEntity, now = Date.now()): boolean {
  return Boolean(kitchen.cookRecipeId) && getCookRemainingMs(kitchen, now) <= 0;
}

export function startCooking(
  prevState: ColonyState,
  kitchenId: string,
  recipeId: FoodId,
  now = Date.now(),
): EngineResult {
  const recipe = RECIPES[recipeId];
  const island = getActiveIsland(prevState);
  const k = island.entities.find((e) => e.id === kitchenId && e.kind === 'kitchen');
  if (!recipe || !k || isUnderConstruction(k)) return { state: prevState, changed: false, events: [] };
  if (k.cookRecipeId) {
    return { state: prevState, changed: false, events: [], toast: 'Піч уже зайнята — дочекайтеся страви.' };
  }
  if (prevState.level < recipe.unlockLevel) {
    return {
      state: prevState,
      changed: false,
      events: [],
      toast: `${recipe.name} відкривається на ${recipe.unlockLevel} рівні.`,
    };
  }
  const missing = (Object.entries(recipe.inputs) as Array<[ResourceKey, number]>).filter(
    ([key, qty]) => (prevState.resources[key] ?? 0) < qty,
  );
  if (missing.length > 0) {
    const list = missing.map(([key, qty]) => `${RESOURCE_META[key].name} ×${qty}`).join(', ');
    return { state: prevState, changed: false, events: [], toast: `Не вистачає: ${list}.` };
  }
  const state = cloneState(prevState);
  for (const [key, qty] of Object.entries(recipe.inputs) as Array<[ResourceKey, number]>) {
    state.resources[key] -= qty;
  }
  const kitchen = getActiveIsland(state).entities.find((e) => e.id === kitchenId)!;
  kitchen.cookRecipeId = recipeId;
  kitchen.cookStartedAt = now;
  return {
    state,
    changed: true,
    events: [makeEvent(kitchen.gx, kitchen.gz, `Готується: ${recipe.name}`, 'info')],
  };
}

export function collectCooking(prevState: ColonyState, kitchenId: string, now = Date.now()): EngineResult {
  const island = getActiveIsland(prevState);
  const k = island.entities.find((e) => e.id === kitchenId && e.kind === 'kitchen');
  if (!k || !k.cookRecipeId) return { state: prevState, changed: false, events: [] };
  if (!isCookReady(k, now)) {
    return {
      state: prevState,
      changed: false,
      events: [],
      toast: `Ще готується: ${formatDurationMmSs(getCookRemainingMs(k, now))}.`,
    };
  }
  const state = cloneState(prevState);
  const kitchen = getActiveIsland(state).entities.find((e) => e.id === kitchenId)!;
  const recipe = RECIPES[kitchen.cookRecipeId!];
  state.resources[recipe.id] = (state.resources[recipe.id] ?? 0) + 1;
  kitchen.cookRecipeId = undefined;
  kitchen.cookStartedAt = undefined;
  bump(state, 'cook');
  bump(state, `cook:${recipe.id}`);
  const events: GameFeedbackEvent[] = [
    makeEvent(kitchen.gx, kitchen.gz, `+1 ${recipe.name}`, 'gold', true),
  ];
  addXp(state, recipe.xp, events, kitchen.gx, kitchen.gz);
  return { state, changed: true, events };
}

export function speedUpCooking(prevState: ColonyState, kitchenId: string, now = Date.now()): EngineResult {
  const island = getActiveIsland(prevState);
  const k = island.entities.find((e) => e.id === kitchenId && e.kind === 'kitchen');
  if (!k || !k.cookRecipeId || isCookReady(k, now)) return { state: prevState, changed: false, events: [] };
  if (prevState.rubies < 1) {
    return { state: prevState, changed: false, events: [], toast: 'Потрібен 1 рубін.' };
  }
  const state = cloneState(prevState);
  state.rubies -= 1;
  const kitchen = getActiveIsland(state).entities.find((e) => e.id === kitchenId)!;
  kitchen.cookStartedAt = now - RECIPES[kitchen.cookRecipeId!].cookSec * 1000 - 1000;
  return {
    state,
    changed: true,
    events: [makeEvent(kitchen.gx, kitchen.gz, 'Страва готова!', 'ruby', true)],
  };
}

/** Rename the player */
export function setPlayerName(prevState: ColonyState, nextName: string): ColonyState {
  const clean = nextName.trim().slice(0, 18) || prevState.playerName;
  if (clean === prevState.playerName) return prevState;
  return { ...prevState, playerName: clean };
}

/* ============================================================================
 * EXCLUSIVE "Fulter" ADMINISTRATOR ACTIONS
 * ========================================================================== */

function requireAdmin(state: ColonyState): EngineResult | null {
  if (!isAdminPlayerName(state.playerName)) {
    return {
      state,
      changed: false,
      events: [],
      toast: `Доступно лише для адміністратора ${ADMIN_NICKNAME}.`,
    };
  }
  return null;
}

export function adminGrantResources(
  prevState: ColonyState,
  coins = 5000,
  rubies = 200,
  eachMaterial = 50,
): EngineResult {
  const denied = requireAdmin(prevState);
  if (denied) return denied;
  const state = cloneState(prevState);
  state.coins += coins;
  state.rubies += rubies;
  for (const key of RESOURCE_ORDER) {
    state.resources[key] = (state.resources[key] ?? 0) + eachMaterial;
  }
  state.energy = Math.max(getEnergy(state), MAX_ENERGY(state.level));
  state.energyUpdatedAt = Date.now();
  return {
    state,
    changed: true,
    events: [makeEvent(0, 4, `+${coins} монет, +${rubies} руб.`, 'ruby', true)],
    toast: `Адмін: видано +${coins} монет, +${rubies} рубінів, повну енергію і +${eachMaterial} кожного ресурсу!`,
  };
}

export function adminInstantGrowAllCrops(prevState: ColonyState, now = Date.now()): EngineResult {
  const denied = requireAdmin(prevState);
  if (denied) return denied;
  const state = cloneState(prevState);
  const island = getActiveIsland(state);
  let count = 0;
  for (const ent of island.entities) {
    if (ent.kind === 'plot' && ent.cropId) {
      ent.plantedAt = now - CROPS[ent.cropId].growDurationSec * 1000 - 1000;
      count += 1;
    }
  }
  if (count === 0) {
    return { state: prevState, changed: false, events: [], toast: 'Немає засіяних грядок.' };
  }
  return {
    state,
    changed: true,
    events: [makeEvent(0, 6, `Дозріло грядок: ${count}`, 'gold', true)],
    toast: `Адмін: миттєво дозріло ${count} грядок!`,
  };
}

export function adminCompleteAllWorkers(prevState: ColonyState, now = Date.now()): EngineResult {
  const denied = requireAdmin(prevState);
  if (denied) return denied;
  const state = cloneState(prevState);
  const island = getActiveIsland(state);
  const events: GameFeedbackEvent[] = [];
  let count = 0;
  for (const ent of island.entities) {
    if (!isWorkerStation(ent.kind) || isUnderConstruction(ent) || isStationFull(ent)) continue;
    ensureStationActiveTarget(ent, island, now);
    if (ent.activeTargetId) {
      if (completeStationHarvestCycle(state, island, ent, now, events)) {
        count += 1;
      }
    }
  }
  if (count === 0) {
    return {
      state: prevState,
      changed: false,
      events: [],
      toast: 'Немає активних робітників у черзі (або всі купки 3/3 повні).',
    };
  }
  return {
    state,
    changed: true,
    events,
    toast: `Адмін: завершено цикл для ${count} робітників!`,
  };
}

/** Admin action: Fill all completed stations on active island to 3/3 piles (9/9) -> triggers beach lounger rest! */
export function adminFillStationPiles(prevState: ColonyState): EngineResult {
  const denied = requireAdmin(prevState);
  if (denied) return denied;
  const state = cloneState(prevState);
  const island = getActiveIsland(state);
  const events: GameFeedbackEvent[] = [];
  let count = 0;

  for (const ent of island.entities) {
    if (!isWorkerStation(ent.kind) || isUnderConstruction(ent)) continue;
    if (ent.kind === 'lumberjack_hut') {
      ent.storedItems = [
        { res: 'wood' },
        { res: 'wood' },
        { res: 'wood' },
        { res: 'tropicalWood', bonusLeaves: 1 },
        { res: 'tropicalWood', bonusLeaves: 1 },
        { res: 'tropicalWood', bonusLeaves: 1 },
        { res: 'wood' },
        { res: 'tropicalWood', bonusLeaves: 1 },
        { res: 'wood' },
      ];
    } else {
      ent.storedItems = Array.from({ length: STATION_MAX_CAPACITY }, () => ({ res: 'stone' as const }));
    }
    ent.activeTargetId = null;
    ent.harvestStartedAt = null;
    count += 1;
    events.push(makeEvent(ent.gx + 1, ent.gz + 1, 'Купки 3/3 повні — на шезлонг!', 'info', true));
  }

  if (count === 0) {
    return { state: prevState, changed: false, events: [], toast: 'Немає станцій на острові.' };
  }
  return {
    state,
    changed: true,
    events,
    toast: `Адмін: заповнено 3/3 купки на ${count} ділянках — робітники відпочивають на шезлонгах!`,
  };
}

/** Admin action: Collect all stacked piles from all stations on active island */
export function adminCollectAllStations(prevState: ColonyState, now = Date.now()): EngineResult {
  const denied = requireAdmin(prevState);
  if (denied) return denied;
  let current = prevState;
  const allEvents: GameFeedbackEvent[] = [];
  let collectedStations = 0;
  for (const ent of getActiveIsland(prevState).entities) {
    if (isWorkerStation(ent.kind) && getStationStoredItems(ent).length > 0) {
      const res = collectStationStorage(current, ent.id, now);
      if (res.changed) {
        current = res.state;
        allEvents.push(...res.events);
        collectedStations += 1;
      }
    }
  }
  if (collectedStations === 0) {
    return { state: prevState, changed: false, events: [], toast: 'Усі ділянки порожні.' };
  }
  return {
    state: current,
    changed: true,
    events: allEvents,
    toast: `Адмін: зібрано ресурси з ${collectedStations} станцій!`,
  };
}

export function adminUnlockAllIslands(prevState: ColonyState): EngineResult {
  const denied = requireAdmin(prevState);
  if (denied) return denied;
  const state = cloneState(prevState);
  state.islands.home.unlocked = true;
  state.islands.treasure.unlocked = true;
  state.islands.emerald.unlocked = true;
  return {
    state,
    changed: true,
    events: [makeEvent(0, 2, 'Усі острови відкрито!', 'gold', true)],
    toast: 'Адмін: усі острови розблоковано!',
  };
}

export function adminGrantAllBuildingsToStorage(prevState: ColonyState): EngineResult {
  const denied = requireAdmin(prevState);
  if (denied) return denied;
  const state = cloneState(prevState);
  for (const def of BUILDINGS) {
    if (def.canStore) {
      state.storedBuildings[def.kind] = (state.storedBuildings[def.kind] ?? 0) + 2;
    }
  }
  return {
    state,
    changed: true,
    events: [makeEvent(0, 3, '+2 кожної станції та грядки', 'ruby', true)],
    toast: 'Адмін: по 2 Станції лісоруба, Станції каменяра та Грядки додано на склад!',
  };
}

export function adminLevelUp(prevState: ColonyState): EngineResult {
  const denied = requireAdmin(prevState);
  if (denied) return denied;
  const state = cloneState(prevState);
  const events: GameFeedbackEvent[] = [];
  addXp(state, XP_PER_LEVEL(state.level), events, 0, 3);
  return {
    state,
    changed: true,
    events,
    toast: `Адмін: рівень підвищено до ${state.level}!`,
  };
}
