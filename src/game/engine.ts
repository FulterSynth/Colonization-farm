import {
  BUILDING_BY_KIND,
  BUILDINGS,
  CROPS,
  getEffectiveFootprint,
  ISLANDS,
  RECIPES,
  RESOURCE_META,
  RESOURCE_ORDER,
  XP_PER_LEVEL,
} from './catalog';
import { isQuestComplete, QUEST_BY_ID, syncQuests } from './quests';
import {
  getTerrainHeight,
  isInsideIslandLand,
  isOnUpperCliff,
  TILE_SIZE,
} from './terrain';
import { canWorkerReachEntity } from './pathfinding';
import { getSizeMaxHp, growNature, isNaturalKind, makeResourceEntity, openTrails, type NaturalKind } from './nature';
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

export { getSizeMaxHp };

/** Central colony meadow on the home island: wild trees and rocks never grow here */
function isInStarterMeadow(gx: number, gz: number): boolean {
  return gx >= -8 && gx <= 6 && gz >= 1 && gz <= 9;
}

/** Hand-placed trees and rocks at the meadow edge so both starter helpers have work right away */
const STARTER_EDGE: Array<[NaturalKind, number, number, ResourceSize]> = [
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

/** Wild trees and rocks for the home island, grown around the given buildings */
/** Colony meadow cell every wild tree / rock on the home island must be walkable from */
const HOME_REACH_FROM: [number, number] = [-1, 5];

export function growHomeNature(fixed: MapEntity[]): MapEntity[] {
  return growNature(fixed, { keepClear: isInStarterMeadow, anchors: STARTER_EDGE, reachFrom: HOME_REACH_FROM });
}

/** Thins boxed-in wild trees / rocks on an existing home island so helpers can walk to every one */
export function openHomeTrails(entities: MapEntity[]): MapEntity[] {
  const fixed = entities.filter((e) => !isNaturalKind(e.kind));
  const nature = entities.filter((e) => isNaturalKind(e.kind));
  openTrails(fixed, nature, HOME_REACH_FROM);
  return [...fixed, ...nature];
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

  return [...entities, ...growHomeNature(entities)];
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
  if (leveled) syncQuests(state);
}

/** Increments a quest counter such as "harvest:wheat" */
function bump(state: ColonyState, key: string, amount = 1): void {
  if (amount <= 0) return;
  state.counters[key] = (state.counters[key] ?? 0) + amount;
}

/* ============================================================================
 * QUESTS & DAILY GIFT
 * ========================================================================== */

export function claimQuest(prevState: ColonyState, questId: string): EngineResult {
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
  events.push(makeEvent(0, 2, `Завдання виконано: ${quest.title}`, 'gold', true));
  if (r.xp) addXp(state, r.xp, events, 0, 2);
  syncQuests(state);
  return { state, changed: true, events, toast: `Нагороду отримано: «${quest.title}»!` };
}

/** Gifts for 5 consecutive days of visiting (cycles after day 5) */
export const DAILY_REWARDS: Array<{ coins: number; rubies: number }> = [
  { coins: 50, rubies: 0 },
  { coins: 80, rubies: 0 },
  { coins: 100, rubies: 0 },
  { coins: 150, rubies: 0 },
  { coins: 200, rubies: 0 },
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

/* ------------------------------------------------------------ helpers -- *
 * A worker station keeps two things apart:
 * - `workQueue`: ONLY the player's orders, in order (#1, #2, ...)
 * - `activeTargetId`: what the helper works on right now — the first reachable order, or,
 *   when there is none, a tree / rock he picked himself (`activeIsAuto`).
 * The hit timer (`harvestStartedAt`) belongs to the helper, not to the tree: switching targets
 * never throws away the minutes he has already worked.
 * ------------------------------------------------------------------------ */

const AUTO_SEARCH_CANDIDATES = 24;
const AUTO_SEARCH_RETRY_MS = 10_000;
const AUTO_SKIP_MAX = 40;

/** Not saved: when a station found nothing to pick, don't search again for a few seconds */
const autoSearchPause = new Map<string, { at: number; until: number }>();

function isAutoSearchPaused(station: MapEntity, now: number): boolean {
  const p = autoSearchPause.get(station.id);
  return Boolean(p && p.at <= now && now < p.until);
}

function stationWantsEntity(station: MapEntity, ent: MapEntity): boolean {
  return station.kind === 'lumberjack_hut' ? isNaturalTree(ent.kind) : isNaturalRock(ent.kind);
}

/** Trees / rocks other stations are working on or have orders for */
function claimedByOthers(island: IslandMapState, station: MapEntity): Set<string> {
  const ids = new Set<string>();
  for (const s of island.entities) {
    if (s === station || !isWorkerStation(s.kind)) continue;
    if (s.activeTargetId) ids.add(s.activeTargetId);
    for (const id of getStationQueue(s)) ids.add(id);
  }
  return ids;
}

/** Nearest reachable, unclaimed tree (lumberjack) or rock (stonecutter) for a helper with no orders */
function pickNearestResourceForStation(station: MapEntity, island: IslandMapState): string | null {
  const cx = station.gx + 1;
  const cz = station.gz + 1;
  const claimed = claimedByOthers(island, station);
  const skip = new Set(station.autoSkip ?? []);
  const candidates = island.entities
    .filter(
      (e) =>
        stationWantsEntity(station, e) &&
        !isEntityOnLockedCliff(e) &&
        !claimed.has(e.id) &&
        !skip.has(e.id),
    )
    .map((e) => ({ e, d: (e.gx - cx) ** 2 + (e.gz - cz) ** 2 }))
    .sort((a, b) => a.d - b.d)
    .slice(0, AUTO_SEARCH_CANDIDATES);
  for (const { e } of candidates) {
    if (canWorkerReachEntity(island, station, e)) return e.id;
  }
  return null;
}

/** Point the helper at a target; the hit already in progress keeps running */
function setStationTarget(station: MapEntity, id: string, auto: boolean, now: number): void {
  station.activeTargetId = id;
  station.activeIsAuto = auto;
  if (!station.harvestStartedAt) station.harvestStartedAt = now;
}

function clearStationTarget(station: MapEntity): void {
  station.activeTargetId = null;
  station.activeIsAuto = false;
  station.harvestStartedAt = null;
}

/**
 * Brings a worker station's target in line with its orders and pile capacity.
 * Full piles (9/9): the helper rests on the lounger, orders are kept for later.
 */
function ensureStationActiveTarget(
  station: MapEntity,
  island: IslandMapState,
  now: number,
): void {
  // Drop felled / foreign / locked / duplicate orders
  const seen = new Set<string>();
  station.workQueue = getStationQueue(station).filter((id) => {
    if (seen.has(id)) return false;
    seen.add(id);
    const ent = island.entities.find((e) => e.id === id);
    return Boolean(ent && !isEntityOnLockedCliff(ent) && stationWantsEntity(station, ent));
  });
  if (station.autoSkip) {
    station.autoSkip = station.autoSkip.filter((id) => island.entities.some((e) => e.id === id));
  }

  if (isStationFull(station)) {
    clearStationTarget(station);
    return;
  }

  // 1. The first order the helper can walk to
  const ordered = station.workQueue.find((id) => {
    const ent = island.entities.find((e) => e.id === id)!;
    return canWorkerReachEntity(island, station, ent);
  });
  if (ordered) {
    setStationTarget(station, ordered, false, now);
    return;
  }

  // 2. Keep working on the tree he picked himself, if it is still fine
  if (station.activeTargetId && station.activeIsAuto) {
    const cur = island.entities.find((e) => e.id === station.activeTargetId);
    const skip = station.autoSkip ?? [];
    if (
      cur &&
      stationWantsEntity(station, cur) &&
      !skip.includes(cur.id) &&
      !claimedByOthers(island, station).has(cur.id) &&
      canWorkerReachEntity(island, station, cur)
    ) {
      return;
    }
  }

  // 3. Pick the nearest free one himself
  if (isAutoSearchPaused(station, now)) {
    if (!station.activeIsAuto || !station.activeTargetId) clearStationTarget(station);
    return;
  }
  const autoId = pickNearestResourceForStation(station, island);
  if (!autoId) {
    clearStationTarget(station);
    autoSearchPause.set(station.id, { at: now, until: now + AUTO_SEARCH_RETRY_MS });
    return;
  }
  autoSearchPause.delete(station.id);
  setStationTarget(station, autoId, true, now);
}

/** Is any worker station on the island ordered to (or working on) this tree / rock? */
export function getResourceWorkStatus(
  island: IslandMapState,
  entityId: string,
): { stationId: string; order: number | null; active: boolean; auto: boolean } | null {
  for (const s of island.entities) {
    if (!isWorkerStation(s.kind)) continue;
    const idx = getStationQueue(s).indexOf(entityId);
    const active = s.activeTargetId === entityId;
    if (idx !== -1 || active) {
      return { stationId: s.id, order: idx === -1 ? null : idx + 1, active, auto: active && Boolean(s.activeIsAuto) };
    }
  }
  return null;
}

/**
 * The player clicks a tree / rock:
 * - already ordered → the order is cancelled (and the helper won't pick it on his own);
 * - a helper is already working on it on his own → it becomes that helper's order #1;
 * - otherwise it is ordered to the best matching station (the open one, then one that isn't
 *   resting, then the shortest queue, then the nearest). A helper busy with a tree he picked
 *   himself switches to the order straight away, without losing his progress.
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

  const isTree = isNaturalTree(target.kind);
  const who = isTree ? 'Лісоруб' : 'Каменяр';
  const tone = isTree ? 'wood' : 'stone';
  const neededStationKind: EntityKind = isTree ? 'lumberjack_hut' : 'stonecutter_camp';
  const allOfKind = island.entities.filter((e) => e.kind === neededStationKind);
  const stations = allOfKind.filter((e) => !isUnderConstruction(e));
  if (stations.length === 0) {
    return {
      state: prevState,
      changed: false,
      events: [],
      toast:
        allOfKind.length > 0
          ? `Станція ${isTree ? 'лісоруба' : 'каменяра'} ще будується — добудуйте її молотком.`
          : isTree
            ? 'Збудуйте Станцію лісоруба (Ринок), щоб рубати дерева!'
            : 'Збудуйте Станцію каменяра (Ринок), щоб добувати камінь!',
    };
  }

  // Already ordered → cancel the order
  for (const st of stations) {
    const q = getStationQueue(st);
    const idx = q.indexOf(entityId);
    if (idx === -1) continue;
    q.splice(idx, 1);
    st.workQueue = q;
    st.autoSkip = [...(st.autoSkip ?? []).filter((id) => id !== entityId), entityId].slice(-AUTO_SKIP_MAX);
    ensureStationActiveTarget(st, island, now);
    return {
      state,
      changed: true,
      events: [makeEvent(target.gx, target.gz, 'Скасовано', 'info')],
      toast: `Замовлення скасовано — ${who.toLowerCase()} не чіпатиме це ${isTree ? 'дерево' : 'каміння'}.`,
    };
  }

  // A helper already works on it on his own → make it his order #1
  const autoOwner = stations.find((st) => st.activeTargetId === entityId);
  if (autoOwner) {
    autoOwner.workQueue = [entityId, ...getStationQueue(autoOwner)];
    autoOwner.activeIsAuto = false;
    ensureStationActiveTarget(autoOwner, island, now);
    return {
      state,
      changed: true,
      events: [makeEvent(target.gx, target.gz, `${who}: #1`, tone)],
      toast: `${who}: #1 у черзі.`,
    };
  }

  // Choose a station that can walk there
  const reachable = stations.filter((s) => canWorkerReachEntity(island, s, target));
  if (reachable.length === 0) {
    return {
      state: prevState,
      changed: false,
      events: [],
      toast: `${who} не дійде сюди: шлях закрито будівлями чи скелею.`,
    };
  }
  const preferred = preferredStationId ? reachable.find((s) => s.id === preferredStationId) : undefined;
  const dist = (s: MapEntity) => (s.gx + 1 - target.gx) ** 2 + (s.gz + 1 - target.gz) ** 2;
  const chosen =
    preferred ??
    [...reachable].sort(
      (a, b) =>
        Number(isStationFull(a)) - Number(isStationFull(b)) ||
        getStationQueue(a).length - getStationQueue(b).length ||
        dist(a) - dist(b),
    )[0];

  const q = getStationQueue(chosen);
  q.push(entityId);
  chosen.workQueue = q;
  chosen.autoSkip = (chosen.autoSkip ?? []).filter((id) => id !== entityId);
  ensureStationActiveTarget(chosen, island, now);

  const label = `${who}: #${q.length} у черзі`;
  const fullHint = isStationFull(chosen)
    ? ' Купки 3/3 повні — зберіть їх, щоб робітник встав із шезлонгу!'
    : '';
  return {
    state,
    changed: true,
    events: [makeEvent(target.gx, target.gz, label, tone)],
    toast: `${label}.${fullHint}`,
  };
}

/** Cancel all of a station's orders; the helper goes on with his current hit */
export function clearStationQueue(prevState: ColonyState, stationId: string, now = Date.now()): EngineResult {
  const state = cloneState(prevState);
  const island = getActiveIsland(state);
  const station = island.entities.find((e) => e.id === stationId && isWorkerStation(e.kind));
  if (!station || getStationQueue(station).length === 0) {
    return { state: prevState, changed: false, events: [] };
  }
  station.workQueue = [];
  ensureStationActiveTarget(station, island, now);
  return {
    state,
    changed: true,
    events: [],
    toast: 'Замовлення робітника скасовано.',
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
      if (s === station || !isWorkerStation(s.kind)) continue;
      const hadIt = getStationQueue(s).includes(target.id) || s.activeTargetId === target.id;
      if (hadIt) ensureStationActiveTarget(s, island, now);
    }
  }

  if (isStationFull(station)) {
    clearStationTarget(station);
    events.push(
      makeEvent(
        station.gx + 1,
        station.gz + 1,
        '3/3 купки повні — відпочинок на шезлонгу!',
        'info',
        true,
      ),
    );
  } else {
    // The next hit starts right away (on this target, the next order, or one he picks himself)
    station.harvestStartedAt = now;
    ensureStationActiveTarget(station, island, now);
  }

  return true;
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
      if (isAutoSearchPaused(ent, now) && getStationQueue(ent).length === 0) continue;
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

  // Iterate over a copy: felling a tree removes it from island.entities mid-loop
  const stations = island.entities.filter((e) => isWorkerStation(e.kind) && !isUnderConstruction(e));
  for (const station of stations) {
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
  return {
    state,
    changed: true,
    events: [makeEvent(0, 4, `+${coins} монет, +${rubies} руб.`, 'ruby', true)],
    toast: `Адмін: видано +${coins} монет, +${rubies} рубінів, +${eachMaterial} кожного ресурсу!`,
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

/* ============================================================================
 * NEIGHBOURS: help between islands
 * A visitor cheers a neighbour's helper or waters a growing bed. The help goes into the
 * neighbour's inbox and the owner's game applies it (nobody edits someone else's save).
 * ========================================================================== */

export const NEIGHBOUR_HELPS_PER_DAY = 5;
/** "Підбадьорити робітника": the current hit is 5 minutes shorter */
export const CHEER_WORKER_MS = 5 * 60_000;
/** "Полити грядку": a fifth of the remaining growing time */
export const WATER_FRACTION = 0.2;
export const HELP_REWARD_COINS = 10;
export const HELP_REWARD_XP = 5;

export type NeighbourHelpKind = 'cheer' | 'water';

export interface NeighbourHelpItem {
  kind: NeighbourHelpKind;
  entityId: string;
  at: number;
  /** Nickname of the helper */
  nick: string;
}

/** What a visitor can do with this object right now, if anything */
export function neighbourHelpKind(ent: MapEntity, now = Date.now()): NeighbourHelpKind | null {
  if (isWorkerStation(ent.kind) && !isUnderConstruction(ent) && getWorkerRemainingMs(ent, now) > 0) return 'cheer';
  if (ent.kind === 'plot' && ent.cropId && ent.plantedAt && !isCropReady(ent, now)) return 'water';
  return null;
}

/** How many more times today this player may help the given neighbour */
export function neighbourHelpsLeft(state: ColonyState, targetUid: string, now = Date.now()): number {
  const given = state.helpGiven;
  if (!given || given.day !== localDayKey(now)) return NEIGHBOUR_HELPS_PER_DAY;
  return Math.max(0, NEIGHBOUR_HELPS_PER_DAY - (given.counts[targetUid] ?? 0));
}

/** The helper's side: counts the help against today's limit and pays the reward */
export function rewardNeighbourHelp(
  prevState: ColonyState,
  targetUid: string,
  kind: NeighbourHelpKind,
  gx: number,
  gz: number,
  now = Date.now(),
): EngineResult {
  if (neighbourHelpsLeft(prevState, targetUid, now) <= 0) {
    return {
      state: prevState,
      changed: false,
      events: [],
      toast: 'Сьогодні ви вже досить допомогли цьому сусідові — приходьте завтра!',
    };
  }
  const state = cloneState(prevState);
  const day = localDayKey(now);
  const counts = state.helpGiven?.day === day ? { ...state.helpGiven.counts } : {};
  counts[targetUid] = (counts[targetUid] ?? 0) + 1;
  state.helpGiven = { day, counts };
  state.coins += HELP_REWARD_COINS;
  const events = [
    makeEvent(gx, gz, kind === 'cheer' ? 'Робітник підбадьорений! −5 хв' : 'Грядку полито! −20% часу', 'info', true),
    makeEvent(gx, gz, `+${HELP_REWARD_COINS} монет`, 'gold'),
    makeEvent(gx, gz, `+${HELP_REWARD_XP} досвіду`, 'xp'),
  ];
  addXp(state, HELP_REWARD_XP, events, gx, gz);
  bump(state, 'help');
  return { state, changed: true, events };
}

function findEntityAnywhere(state: ColonyState, id: string): { ent: MapEntity; islandId: IslandId } | null {
  for (const islandId of Object.keys(state.islands) as IslandId[]) {
    const ent = state.islands[islandId].entities.find((e) => e.id === id);
    if (ent) return { ent, islandId };
  }
  return null;
}

/** The owner's side: applies help that neighbours left in the inbox */
export function applyNeighbourHelp(
  prevState: ColonyState,
  items: NeighbourHelpItem[],
  now = Date.now(),
): EngineResult {
  if (items.length === 0) return { state: prevState, changed: false, events: [] };
  const state = cloneState(prevState);
  const events: GameFeedbackEvent[] = [];
  const helpers = new Set<string>();
  let applied = 0;
  for (const item of items) {
    helpers.add(item.nick);
    const found = findEntityAnywhere(state, item.entityId);
    if (!found) continue;
    const { ent, islandId } = found;
    let text: string | null = null;
    if (item.kind === 'cheer' && isWorkerStation(ent.kind) && ent.harvestStartedAt && getWorkerRemainingMs(ent, now) > 0) {
      // Never past the end of the current hit: the helper finishes it, not several at once
      ent.harvestStartedAt = Math.max(ent.harvestStartedAt - CHEER_WORKER_MS, now - WORKER_HARVEST_DURATION_MS);
      text = `${item.nick}: робітник бадьоріший!`;
    } else if (item.kind === 'water' && ent.kind === 'plot' && ent.cropId && ent.plantedAt && !isCropReady(ent, now)) {
      const remaining = ent.plantedAt + CROPS[ent.cropId].growDurationSec * 1000 - now;
      ent.plantedAt -= Math.max(0, remaining) * WATER_FRACTION;
      text = `${item.nick}: грядку полито`;
    }
    if (!text) continue;
    applied += 1;
    if (islandId === state.activeIsland) events.push(makeEvent(ent.gx, ent.gz, text, 'info'));
  }
  const who = [...helpers].join(', ');
  if (applied === 0) {
    return { state: prevState, changed: false, events: [], toast: `${who} заходили в гості.` };
  }
  bump(state, 'helped', applied);
  return {
    state,
    changed: true,
    events,
    toast: `Сусіди допомогли (${who}): ${applied} ${applied === 1 ? 'раз' : applied < 5 ? 'рази' : 'разів'}!`,
  };
}
