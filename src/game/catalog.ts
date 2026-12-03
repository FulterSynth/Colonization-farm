import type {
  BuildingDef,
  CropDef,
  CropId,
  EntityKind,
  FoodId,
  RecipeDef,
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
  kitchen: { w: 2, d: 2 },
  decor_path: { w: 1, d: 1 },
  decor_hedge: { w: 1, d: 1 },
  decor_flowers: { w: 1, d: 1 },
  decor_fence: { w: 1, d: 1 },
  decor_flag: { w: 1, d: 1 },
};

/** Decorations: they only make the island pretty (no work, no crops) */
export function isDecorKind(kind: EntityKind): boolean {
  return kind.startsWith('decor_');
}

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
  'potato',
  'corn',
  'pumpkin',
  'bread',
  'potatoSoup',
  'cornPie',
  'pumpkinPorridge',
];

export type ResourceKind = 'material' | 'crop' | 'food';

export const RESOURCE_META: Record<
  ResourceKey,
  { name: string; sellValue: number; color: string; kind: ResourceKind }
> = {
  wood: { name: 'Деревина', sellValue: 6, color: '#9c6230', kind: 'material' },
  tropicalWood: { name: 'Тропічна деревина', sellValue: 9, color: '#c47b38', kind: 'material' },
  tropicalLeaves: { name: 'Тропічне листя', sellValue: 7, color: '#3da832', kind: 'material' },
  stone: { name: 'Камінь', sellValue: 8, color: '#8c969e', kind: 'material' },
  wheat: { name: 'Пшениця', sellValue: 10, color: '#f2c44c', kind: 'crop' },
  potato: { name: 'Картопля', sellValue: 9, color: '#c8955a', kind: 'crop' },
  corn: { name: 'Кукурудза', sellValue: 18, color: '#ffd23a', kind: 'crop' },
  pumpkin: { name: 'Гарбуз', sellValue: 55, color: '#f08a24', kind: 'crop' },
  bread: { name: 'Хліб', sellValue: 45, color: '#c98a3d', kind: 'food' },
  potatoSoup: { name: 'Картопляна юшка', sellValue: 55, color: '#e0b25a', kind: 'food' },
  cornPie: { name: 'Кукурудзяний пиріг', sellValue: 100, color: '#f2b53a', kind: 'food' },
  pumpkinPorridge: { name: 'Гарбузова каша', sellValue: 170, color: '#f28c2a', kind: 'food' },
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
    unlockLevel: 1,
  },
  potato: {
    id: 'potato',
    name: 'Картопля',
    seedCostCoins: 15,
    growDurationSec: 90,
    harvestYield: 3,
    harvestXp: 9,
    sellValue: 9,
    colorHex: '#c8955a',
    accentHex: '#4f9a2c',
    unlockLevel: 2,
  },
  corn: {
    id: 'corn',
    name: 'Кукурудза',
    seedCostCoins: 25,
    growDurationSec: 240,
    harvestYield: 3,
    harvestXp: 16,
    sellValue: 18,
    colorHex: '#ffd23a',
    accentHex: '#5da832',
    unlockLevel: 3,
  },
  pumpkin: {
    id: 'pumpkin',
    name: 'Гарбуз',
    seedCostCoins: 45,
    growDurationSec: 600,
    harvestYield: 2,
    harvestXp: 30,
    sellValue: 55,
    colorHex: '#f08a24',
    accentHex: '#3f8a2a',
    unlockLevel: 5,
  },
};

export const CROP_LIST: CropDef[] = [CROPS.wheat, CROPS.potato, CROPS.corn, CROPS.pumpkin];

/** Field Kitchen recipes: crops -> dishes (sold for profit) */
export const RECIPES: Record<FoodId, RecipeDef> = {
  bread: {
    id: 'bread',
    name: 'Хліб',
    inputs: { wheat: 3 },
    cookSec: 60,
    xp: 8,
    unlockLevel: 2,
  },
  potatoSoup: {
    id: 'potatoSoup',
    name: 'Картопляна юшка',
    inputs: { potato: 3, wheat: 1 },
    cookSec: 120,
    xp: 14,
    unlockLevel: 2,
  },
  cornPie: {
    id: 'cornPie',
    name: 'Кукурудзяний пиріг',
    inputs: { corn: 3, wheat: 2 },
    cookSec: 240,
    xp: 25,
    unlockLevel: 3,
  },
  pumpkinPorridge: {
    id: 'pumpkinPorridge',
    name: 'Гарбузова каша',
    inputs: { pumpkin: 2, potato: 2 },
    cookSec: 480,
    xp: 45,
    unlockLevel: 5,
  },
};

export const RECIPE_LIST: RecipeDef[] = [
  RECIPES.bread,
  RECIPES.potatoSoup,
  RECIPES.cornPie,
  RECIPES.pumpkinPorridge,
];

/** A 1x1 decoration sold in the market's Decor tab */
const decor = (
  kind: EntityKind,
  name: string,
  description: string,
  costCoins: number,
  costWood: number,
  xpReward: number,
  sellCoins: number,
  unlockLevel = 1,
): BuildingDef => ({
  kind,
  name,
  description,
  category: 'decor',
  sizeW: 1,
  sizeD: 1,
  costCoins,
  costWood,
  costStone: 0,
  buildStages: 0,
  xpReward,
  sellCoins,
  canStore: true,
  canMove: true,
  canSell: true,
  unlockLevel,
});

/** Market buildings */
export const BUILDINGS: BuildingDef[] = [
  {
    kind: 'lumberjack_hut',
    name: 'Станція лісоруба',
    description:
      'Земляна ділянка лісоруба (3×3): сам рубає найближчі дерева й раз на 15 хв приносить колоду. Складає 3 купки по 3 шт., а коли заповнено, відпочиває на шезлонгу.',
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
      'Земляна ділянка каменяра (3×3): сам б’є найближчі камені й раз на 15 хв приносить камінь. Складає 3 купки по 3 шт., а після 3/3 відпочиває на шезлонгу.',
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
    description: 'Родюча ділянка 2×2 для вирощування пшениці, картоплі, кукурудзи й гарбузів.',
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
  {
    kind: 'kitchen',
    name: 'Польова кухня',
    description:
      'Кам’яна піч колоністів (2×2): пече хліб, варить юшку й кашу. Страви дорого продаються на ринку.',
    category: 'production',
    sizeW: 2,
    sizeD: 2,
    costCoins: 120,
    costWood: 5,
    costStone: 3,
    buildStages: 3,
    xpReward: 30,
    sellCoins: 70,
    canStore: true,
    canMove: true,
    canSell: true,
    unlockLevel: 2,
  },
  // decorations
  decor('decor_path', 'Піщана доріжка', 'Клаптик утоптаного піску. Став кілька поруч, і вийде стежка, якою ходять колоністи.', 4, 0, 1, 1),
  decor('decor_hedge', 'Живопліт', 'Підстрижений кущ-кубик. Ряд таких кущів робить охайну зелену огорожу.', 12, 0, 2, 5),
  decor('decor_flowers', 'Клумба', 'Квіти в кам’яній облямівці. Кожна клумба цвіте своїм кольором.', 18, 0, 3, 8),
  decor('decor_fence', 'Тин', 'Плетений паркан з лози, як у справжніх поселенців. Повертай, щоб іти в інший бік.', 6, 1, 1, 3),
  decor('decor_flag', 'Прапор колонії', 'Високий стяг з пальмою: видно здалеку, що тут живуть колоністи.', 60, 2, 8, 25, 2),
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
    grassHex: '#72b83a',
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

/** "30 с", "1 хв 30 с", "4 хв" */
export function formatSeconds(totalSec: number): string {
  const sec = Math.max(0, Math.round(totalSec));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m === 0) return `${s} с`;
  return s === 0 ? `${m} хв` : `${m} хв ${s} с`;
}
