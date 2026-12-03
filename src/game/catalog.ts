import type {
  BuildingDef,
  CropDef,
  CropId,
  EntityKind,
  IslandDef,
  IslandId,
  ResourceKey,
  ResourceSize,
  RotationStep,
} from './types';

export const XP_PER_LEVEL = (level: number): number => 60 + (level - 1) * 45;

/** Base footprints in 1.3-unit grid tiles (worker stations are spacious 3x3 dirt work yards!) */
export const ENTITY_FOOTPRINTS: Record<EntityKind, { w: number; d: number }> = {
  tree_palm: { w: 2, d: 2 },
  tree_oak: { w: 2, d: 2 },
  tree_pine: { w: 2, d: 2 },
  rock_boulder: { w: 2, d: 2 },
  rock_gold: { w: 2, d: 2 },
  plot: { w: 2, d: 2 },
  lumberjack_hut: { w: 3, d: 3 },
  stonecutter_camp: { w: 3, d: 3 },
};

export function getEffectiveFootprint(
  kind: EntityKind,
  rotation: RotationStep = 0,
  size?: ResourceSize,
): { w: number; d: number } {
  if (
    size === 'small' &&
    (kind === 'tree_palm' ||
      kind === 'tree_oak' ||
      kind === 'tree_pine' ||
      kind === 'rock_boulder' ||
      kind === 'rock_gold')
  ) {
    return { w: 1, d: 1 };
  }
  const base = ENTITY_FOOTPRINTS[kind];
  if (rotation === 1 || rotation === 3) {
    return { w: base.d, d: base.w };
  }
  return base;
}

export const RESOURCE_ORDER: ResourceKey[] = [
  'wood',
  'tropicalWood',
  'tropicalLeaves',
  'stone',
  'wheat',
];

export const RESOURCE_META: Record<
  ResourceKey,
  { name: string; sellValue: number; color: string; kind: 'material' | 'crop' }
> = {
  wood: { name: 'Деревина', sellValue: 6, color: '#9c6230', kind: 'material' },
  tropicalWood: { name: 'Тропічна деревина', sellValue: 9, color: '#c47b38', kind: 'material' },
  tropicalLeaves: { name: 'Тропічне листя', sellValue: 7, color: '#3da832', kind: 'material' },
  stone: { name: 'Камінь', sellValue: 8, color: '#8c969e', kind: 'material' },
  wheat: { name: 'Пшениця', sellValue: 10, color: '#f2c44c', kind: 'crop' },
};

export const CROPS: Record<CropId, CropDef> = {
  wheat: {
    id: 'wheat',
    name: 'Пшениця',
    seedCostCoins: 10,
    growDurationSec: 30,
    harvestYield: 2,
    harvestXp: 6,
    sellValue: 10,
    colorHex: '#f5ca4c',
    accentHex: '#b88a28',
  },
};

export const CROP_LIST: CropDef[] = [CROPS.wheat];

/** Only Lumberjack Station, Stonecutter Station, and Farm Plot remain in the Market! */
export const BUILDINGS: BuildingDef[] = [
  {
    kind: 'lumberjack_hut',
    name: 'Станція лісоруба',
    description:
      'Земляна ділянка лісоруба (3×3): складає деревину та тропічну деревину у 3 купки по 3 шт., а коли заповнено — відпочиває на шезлонгу.',
    category: 'worker',
    sizeW: 3,
    sizeD: 3,
    costCoins: 85,
    costWood: 4,
    costStone: 2,
    buildStages: 3,
    xpReward: 25,
    sellCoins: 55,
    canStore: true,
    canMove: true,
    canSell: true,
  },
  {
    kind: 'stonecutter_camp',
    name: 'Станція каменяра',
    description:
      'Земляна ділянка каменяра (3×3): носить камінь і складає у 3 купки по 3 шт., а після 3/3 відпочиває на шезлонгу.',
    category: 'worker',
    sizeW: 3,
    sizeD: 3,
    costCoins: 95,
    costWood: 4,
    costStone: 2,
    buildStages: 3,
    xpReward: 28,
    sellCoins: 60,
    canStore: true,
    canMove: true,
    canSell: true,
  },
  {
    kind: 'plot',
    name: 'Грядка',
    description: 'Родюча ділянка 2×2 для вирощування пшениці.',
    category: 'farm',
    sizeW: 2,
    sizeD: 2,
    costCoins: 20,
    costWood: 1,
    costStone: 0,
    buildStages: 0,
    xpReward: 4,
    sellCoins: 10,
    canStore: true,
    canMove: true,
    canSell: true,
  },
];

export const BUILDING_BY_KIND: Partial<Record<EntityKind, BuildingDef>> = Object.fromEntries(
  BUILDINGS.map((b) => [b.kind, b]),
);

export const ISLANDS: Record<IslandId, IslandDef> = {
  home: {
    id: 'home',
    name: 'Домашній острів',
    subtitle: 'Тропічний острів колоністів',
    unlockCostCoins: 0,
    unlockCostWood: 0,
    unlockCostStone: 0,
    waterHex: '#1581bf',
    grassHex: '#5bc42f',
    sandHex: '#e8d084',
  },
  treasure: {
    id: 'treasure',
    name: 'Острів Скарбів',
    subtitle: 'Багатий на тропічні пальми та граніт',
    unlockCostCoins: 240,
    unlockCostWood: 18,
    unlockCostStone: 10,
    waterHex: '#136b99',
    grassHex: '#4b9e3e',
    sandHex: '#e6c56e',
  },
  emerald: {
    id: 'emerald',
    name: 'Смарагдовий берег',
    subtitle: 'Густі ліси та кам’яні поклади',
    unlockCostCoins: 520,
    unlockCostWood: 36,
    unlockCostStone: 24,
    waterHex: '#127a82',
    grassHex: '#3fa357',
    sandHex: '#f0df9e',
  },
};

export const ISLAND_LIST: IslandDef[] = [ISLANDS.home, ISLANDS.treasure, ISLANDS.emerald];
