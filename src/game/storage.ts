import { RECIPES, CROPS, RESOURCE_ORDER } from './catalog';
import { createInitialState, growHomeNature, isWorkerStation, openHomeTrails } from './engine';
import { isNaturalKind } from './nature';
import { syncQuests } from './quests';
import type { ColonyState, CropId, EntityKind, FoodId, StationStoredItem } from './types';

/** Pre-accounts save (one per browser). Adopted by the first account registered in this browser. */
export const LEGACY_STORAGE_KEY = 'ostriv_kolonistiv_vizor_v9';
const SAVE_PREFIX = 'ostriv_kolonistiv_save_';
const SAVE_VERSION = 14;

/** Every account keeps its own island; the active slot is chosen after login. */
let activeSaveKey: string | null = null;

export function saveKeyForAccount(accountId: string): string {
  return `${SAVE_PREFIX}${accountId}`;
}

export function setActiveSaveSlot(accountId: string | null): void {
  activeSaveKey = accountId ? saveKeyForAccount(accountId) : null;
}

const VALID_ENTITY_KINDS = new Set<EntityKind>([
  'tree_palm',
  'tree_oak',
  'tree_pine',
  'rock_boulder',
  'rock_gold',
  'plot',
  'lumberjack_hut',
  'stonecutter_camp',
  'kitchen',
  'decor_path',
  'decor_hedge',
  'decor_flowers',
  'decor_fence',
  'decor_flag',
]);

function sanitizeStoredItems(raw: unknown): StationStoredItem[] {
  if (!Array.isArray(raw)) return [];
  const out: StationStoredItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (rec.res === 'wood' || rec.res === 'tropicalWood' || rec.res === 'stone') {
      out.push({
        res: rec.res,
        bonusLeaves: typeof rec.bonusLeaves === 'number' && rec.bonusLeaves > 0 ? Math.floor(rec.bonusLeaves) : undefined,
      });
    }
    if (out.length >= 9) break;
  }
  return out;
}

function num(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

/** Parses and repairs a saved game. Accepts saves from versions 8–14. */
function sanitizeHelpGiven(raw: unknown): ColonyState['helpGiven'] {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as { day?: unknown; counts?: unknown };
  if (typeof r.day !== 'string' || !r.counts || typeof r.counts !== 'object') return undefined;
  const counts: Record<string, number> = {};
  for (const [k, v] of Object.entries(r.counts)) {
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) counts[k] = Math.floor(v);
  }
  return { day: r.day, counts };
}

export function parseColonyState(raw: string | null): ColonyState | null {
  try {
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ColonyState>;
    if (
      !parsed ||
      typeof parsed.version !== 'number' ||
      parsed.version < 8 ||
      parsed.version > SAVE_VERSION ||
      !parsed.islands ||
      !parsed.resources
    ) {
      return null;
    }
    const fallback = createInitialState(parsed.playerName || 'Колоніст');
    const cleanResources = { ...fallback.resources };
    for (const key of RESOURCE_ORDER) {
      const val = (parsed.resources as Record<string, unknown>)[key];
      if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
        cleanResources[key] = Math.floor(val);
      } else if (parsed.version < SAVE_VERSION) {
        // Older saves had no such resource: start at zero instead of the starter bonus
        cleanResources[key] = 0;
      }
    }

    const sanitizeEntities = (list: ColonyState['islands']['home']['entities'] | undefined) => {
      if (!Array.isArray(list)) return null;
      return list
        .filter((e) => e && VALID_ENTITY_KINDS.has(e.kind))
        .map((e) => {
          const cropId = e.cropId && e.cropId in CROPS ? (e.cropId as CropId) : undefined;
          const cookRecipeId =
            e.kind === 'kitchen' && e.cookRecipeId && e.cookRecipeId in RECIPES
              ? (e.cookRecipeId as FoodId)
              : undefined;
          return {
            ...e,
            cropId,
            plantedAt: cropId ? e.plantedAt : undefined,
            cookRecipeId,
            cookStartedAt: cookRecipeId ? num(e.cookStartedAt, Date.now()) : undefined,
            storedItems:
              e.kind === 'lumberjack_hut' || e.kind === 'stonecutter_camp'
                ? sanitizeStoredItems(e.storedItems)
                : undefined,
          };
        });
    };

    const homeEnts = sanitizeEntities(parsed.islands.home?.entities) ?? fallback.islands.home.entities;
    const treasureEnts =
      sanitizeEntities(parsed.islands.treasure?.entities) ?? fallback.islands.treasure.entities;
    const emeraldEnts =
      sanitizeEntities(parsed.islands.emerald?.entities) ?? fallback.islands.emerald.entities;

    const cleanStored: Partial<Record<EntityKind, number>> = {};
    if (parsed.storedBuildings && typeof parsed.storedBuildings === 'object') {
      for (const [k, v] of Object.entries(parsed.storedBuildings)) {
        if (VALID_ENTITY_KINDS.has(k as EntityKind) && typeof v === 'number' && v > 0) {
          cleanStored[k as EntityKind] = Math.floor(v);
        }
      }
    }

    const level = Math.max(1, Math.floor(num(parsed.level, 1)));
    const counters: Record<string, number> = {};
    if (parsed.counters && typeof parsed.counters === 'object') {
      for (const [k, v] of Object.entries(parsed.counters)) {
        if (typeof v === 'number' && Number.isFinite(v)) counters[k] = v;
      }
    }
    const quests = {
      claimed: Array.isArray(parsed.quests?.claimed)
        ? parsed.quests!.claimed.filter((q): q is string => typeof q === 'string')
        : [],
      baselines:
        parsed.quests?.baselines && typeof parsed.quests.baselines === 'object'
          ? parsed.quests.baselines
          : {},
    };

    const state: ColonyState = {
      ...fallback,
      ...parsed,
      version: SAVE_VERSION,
      level,
      // v11: rubies can't be earned yet, so older saves are reset to zero once
      rubies: parsed.version < 11 ? 0 : Math.max(0, Math.floor(num(parsed.rubies, 0))),
      counters,
      quests,
      daily: {
        lastDay: typeof parsed.daily?.lastDay === 'string' ? parsed.daily.lastDay : null,
        streak: Math.max(0, Math.floor(num(parsed.daily?.streak, 0))),
      },
      resources: cleanResources,
      storedBuildings: cleanStored,
      stats: { ...fallback.stats, ...(parsed.stats ?? {}) },
      helpGiven: sanitizeHelpGiven(parsed.helpGiven),
      islands: {
        home: { ...fallback.islands.home, ...(parsed.islands.home ?? {}), entities: homeEnts },
        treasure: {
          ...fallback.islands.treasure,
          ...(parsed.islands.treasure ?? {}),
          entities: treasureEnts,
        },
        emerald: {
          ...fallback.islands.emerald,
          ...(parsed.islands.emerald ?? {}),
          entities: emeraldEnts,
        },
      },
    };
    // v12: wild trees and rocks on the home island grow in natural groves and outcrops.
    // Older saves had them in grid rows, so they are regrown around the player's buildings.
    if (parsed.version < 12) {
      const fixed = state.islands.home.entities
        .filter((e) => !isNaturalKind(e.kind))
        .map((e) =>
          isWorkerStation(e.kind)
            ? { ...e, workQueue: [], activeTargetId: null, harvestStartedAt: null }
            : e,
        );
      state.islands.home = { ...state.islands.home, entities: [...fixed, ...growHomeNature(fixed)] };
    } else if (parsed.version < 13) {
      // v13: only helpers work trees and rocks, so none may be boxed in by its neighbours
      state.islands.home = { ...state.islands.home, entities: openHomeTrails(state.islands.home.entities) };
    }

    // v14: a station's queue holds only the player's orders; a target outside it was picked by the helper
    if (parsed.version < 14) {
      for (const isl of Object.values(state.islands)) {
        for (const e of isl.entities) {
          if (!isWorkerStation(e.kind)) continue;
          const q = Array.isArray(e.workQueue) ? [...new Set(e.workQueue)] : [];
          e.workQueue = q;
          e.activeIsAuto = Boolean(e.activeTargetId) && !q.includes(e.activeTargetId as string);
        }
      }
    }

    // Energy was removed from the game: drop the leftover fields from older saves
    const legacy = state as ColonyState & { energy?: unknown; energyUpdatedAt?: unknown };
    delete legacy.energy;
    delete legacy.energyUpdatedAt;
    syncQuests(state);
    return state;
  } catch {
    return null;
  }
}

function readKey(key: string | null): string | null {
  if (!key) return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function loadColonyState(): ColonyState | null {
  return parseColonyState(readKey(activeSaveKey));
}

/** The old shared save from before accounts existed, if any */
export function loadLegacyColonyState(): ColonyState | null {
  return parseColonyState(readKey(LEGACY_STORAGE_KEY));
}

export function clearLegacyColonyState(): void {
  try {
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

/** The save as stored (local cache and cloud): JSON text with version and save time */
export function serializeColonyState(state: ColonyState, savedAt = Date.now()): string {
  return JSON.stringify({ ...state, version: SAVE_VERSION, lastSavedAt: savedAt });
}

/** Save time of a stored save text, 0 if unreadable */
export function savedAtOf(raw: string | null): number {
  if (!raw) return 0;
  try {
    const v = (JSON.parse(raw) as { lastSavedAt?: unknown }).lastSavedAt;
    return typeof v === 'number' && Number.isFinite(v) ? v : 0;
  } catch {
    return 0;
  }
}

/** Raw save text of any slot (used to move a browser-only save into the cloud) */
export function readSaveSlotRaw(accountId: string): string | null {
  return readKey(saveKeyForAccount(accountId));
}

export function writeSaveSlotRaw(accountId: string, raw: string): void {
  try {
    window.localStorage.setItem(saveKeyForAccount(accountId), raw);
  } catch {
    // Storage full / unavailable: the cloud copy still exists
  }
}

/** Called with every saved text (the cloud sync listens here) */
let saveListener: ((raw: string) => void) | null = null;

export function setSaveListener(fn: ((raw: string) => void) | null): void {
  saveListener = fn;
}

export function saveColonyState(state: ColonyState): void {
  if (!activeSaveKey) return;
  const raw = serializeColonyState(state);
  try {
    window.localStorage.setItem(activeSaveKey, raw);
  } catch {
    // Ignore quota errors in restricted browsing modes
  }
  saveListener?.(raw);
}

export function clearColonyState(): void {
  if (!activeSaveKey) return;
  try {
    window.localStorage.removeItem(activeSaveKey);
  } catch {
    // Ignore
  }
}
