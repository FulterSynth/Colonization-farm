import { createInitialState } from './engine';
import type { ColonyState, EntityKind, ResourceKey, StationStoredItem } from './types';

export const STORAGE_KEY = 'ostriv_kolonistiv_vizor_v9';

const VALID_ENTITY_KINDS = new Set<EntityKind>([
  'tree_palm',
  'tree_oak',
  'tree_pine',
  'rock_boulder',
  'rock_gold',
  'plot',
  'lumberjack_hut',
  'stonecutter_camp',
]);

const VALID_RESOURCES: ResourceKey[] = [
  'wood',
  'tropicalWood',
  'tropicalLeaves',
  'stone',
  'wheat',
];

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

export function loadColonyState(): ColonyState | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ColonyState>;
    if (!parsed || parsed.version !== 9 || !parsed.islands || !parsed.resources) {
      return null;
    }
    const fallback = createInitialState(parsed.playerName || 'Колоніст');
    const cleanResources = { ...fallback.resources };
    for (const key of VALID_RESOURCES) {
      const val = (parsed.resources as Record<string, unknown>)[key];
      if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
        cleanResources[key] = Math.floor(val);
      }
    }

    const sanitizeEntities = (list: ColonyState['islands']['home']['entities'] | undefined) => {
      if (!Array.isArray(list)) return null;
      return list
        .filter((e) => e && VALID_ENTITY_KINDS.has(e.kind))
        .map((e) => ({
          ...e,
          cropId: e.cropId === 'wheat' ? ('wheat' as const) : undefined,
          storedItems:
            e.kind === 'lumberjack_hut' || e.kind === 'stonecutter_camp'
              ? sanitizeStoredItems(e.storedItems)
              : undefined,
        }));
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

    return {
      ...fallback,
      ...parsed,
      version: 8,
      resources: cleanResources,
      storedBuildings: cleanStored,
      stats: { ...fallback.stats, ...(parsed.stats ?? {}) },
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
  } catch {
    return null;
  }
}

export function saveColonyState(state: ColonyState): void {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ...state, version: 8, lastSavedAt: Date.now() }),
    );
  } catch {
    // Ignore quota errors in restricted browsing modes
  }
}

export function clearColonyState(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}
