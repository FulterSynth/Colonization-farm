export type IslandId = 'home' | 'treasure' | 'emerald';

export type CropId = 'wheat' | 'potato' | 'corn' | 'pumpkin';

/** Dishes cooked in the Field Kitchen (sold at the market) */
export type FoodId = 'bread' | 'potatoSoup' | 'cornPie' | 'pumpkinPorridge';

export type MaterialKey = 'wood' | 'tropicalWood' | 'tropicalLeaves' | 'stone';

/** Materials + harvested crops + cooked food */
export type ResourceKey = MaterialKey | CropId | FoodId;

export type ResourceSize = 'small' | 'medium' | 'large';

/**
 * Only wild harvestable trees/rocks + Farm Plot + Lumberjack & Stonecutter Stations!
 */
export type EntityKind =
  | 'tree_palm'
  | 'tree_oak'
  | 'tree_pine'
  | 'rock_boulder'
  | 'rock_gold'
  | 'plot'
  | 'lumberjack_hut'
  | 'stonecutter_camp'
  | 'kitchen'
  | 'decor_path'
  | 'decor_hedge'
  | 'decor_flowers'
  | 'decor_fence'
  | 'decor_flag';

export type RotationStep = 0 | 1 | 2 | 3;

export type ActiveToolMode = 'none' | 'dig' | 'move' | 'sell' | 'store';

/** Single resource item stacked onto a worker station's 3x3 dirt yard piles */
export interface StationStoredItem {
  res: 'wood' | 'tropicalWood' | 'stone';
  bonusLeaves?: number;
}

export interface MapEntity {
  id: string;
  kind: EntityKind;
  /** Anchor grid coordinates (lower-left corner of footprint) */
  gx: number;
  gz: number;
  /** 0 = 0deg, 1 = 90deg, 2 = 180deg, 3 = 270deg */
  rotation?: RotationStep;
  /** Natural resource size tier: small (1x1, 1 hit), medium (2x2, 3 hits), large (2x2, 5 hits) */
  size?: ResourceSize;
  hp: number;
  maxHp: number;
  /** Construction stages (0..buildMaxStages); when buildStage < buildMaxStages it renders as scaffolding */
  buildStage?: number;
  buildMaxStages?: number;
  /** Plot-specific fields */
  cropId?: CropId;
  plantedAt?: number;
  /** Worker station-specific fields (per-station harvest queue, 15-min timer & 3x3 stacked piles!) */
  workQueue?: string[];
  activeTargetId?: string | null;
  harvestStartedAt?: number | null;
  /** True when the current target was picked by the helper himself (not ordered by the player) */
  activeIsAuto?: boolean;
  /** Trees / rocks the player cancelled: the helper will not pick them on his own */
  autoSkip?: string[];
  lastWorkAt?: number;
  /** Up to 9 items stacked in 3 piles of 3 on the dirt work yard; at 9/9 worker rests on lounger! */
  storedItems?: StationStoredItem[];
  /** Kitchen-specific: the dish being cooked and when it started */
  cookRecipeId?: FoodId;
  cookStartedAt?: number;
}

export interface IslandMapState {
  id: IslandId;
  unlocked: boolean;
  entities: MapEntity[];
}

export interface PlayerStats {
  treesChopped: number;
  rocksMined: number;
  cropsPlanted: number;
  cropsHarvested: number;
  buildingsBuilt: number;
  stationsCollected: number;
}

/** Quest progress: baselines are counter values captured when a quest became active */
export interface QuestLogState {
  claimed: string[];
  baselines: Record<string, Record<string, number>>;
}

export interface DailyBonusState {
  /** Local date (YYYY-MM-DD) of the last claimed daily gift */
  lastDay: string | null;
  /** Consecutive days claimed (1..5, wraps) */
  streak: number;
}

export interface ColonyState {
  version: number;
  playerName: string;
  level: number;
  xp: number;
  coins: number;
  rubies: number;
  /** Generic action counters used by quests (e.g. "harvest:wheat", "cook:bread", "dig") */
  counters: Record<string, number>;
  quests: QuestLogState;
  daily: DailyBonusState;
  activeIsland: IslandId;
  resources: Record<ResourceKey, number>;
  /** Buildings packed into storage via the "На склад" tool */
  storedBuildings: Partial<Record<EntityKind, number>>;
  islands: Record<IslandId, IslandMapState>;
  stats: PlayerStats;
  lastSavedAt: number;
  /** Help given to neighbours today (uid -> times), for the daily limit */
  helpGiven?: { day: string; counts: Record<string, number> };
}

export interface CropDef {
  id: CropId;
  name: string;
  seedCostCoins: number;
  growDurationSec: number;
  harvestYield: number;
  harvestXp: number;
  sellValue: number;
  colorHex: string;
  accentHex: string;
  /** Player level needed to plant it */
  unlockLevel: number;
}

export interface BuildingDef {
  kind: EntityKind;
  name: string;
  description: string;
  category: 'worker' | 'farm' | 'production' | 'decor';
  sizeW: number;
  sizeD: number;
  costCoins: number;
  costWood: number;
  costStone: number;
  buildStages: number;
  xpReward: number;
  sellCoins: number;
  canStore: boolean;
  canMove: boolean;
  canSell: boolean;
  /** Player level needed to buy it (default 1) */
  unlockLevel?: number;
}

export interface RecipeDef {
  id: FoodId;
  name: string;
  inputs: Partial<Record<ResourceKey, number>>;
  cookSec: number;
  xp: number;
  unlockLevel: number;
}

export type QuestGiverId = 'captain' | 'cook' | 'carpenter';

export interface QuestGoal {
  counter: string;
  target: number;
  label: string;
}

export interface QuestDef {
  id: string;
  giver: QuestGiverId;
  title: string;
  text: string;
  goals: QuestGoal[];
  reward: { coins?: number; xp?: number; rubies?: number };
  requires?: string[];
  minLevel?: number;
  /** Short hint shown in the quest window */
  hint?: string;
}

export interface IslandDef {
  id: IslandId;
  name: string;
  subtitle: string;
  unlockCostCoins: number;
  unlockCostWood: number;
  unlockCostStone: number;
  waterHex: string;
  grassHex: string;
  sandHex: string;
}

export interface GameFeedbackEvent {
  id: string;
  gx: number;
  gz: number;
  text: string;
  tone: 'gold' | 'xp' | 'wood' | 'stone' | 'ruby' | 'info' | 'warn';
  heavy?: boolean;
}

export interface EngineResult {
  state: ColonyState;
  changed: boolean;
  events: GameFeedbackEvent[];
  toast?: string;
}

export type ActiveModal = 'shop' | 'storage' | 'admin' | null;

export interface HeroQueuedTask {
  id: string;
  actionKind: 'dig' | 'plant' | 'harvest' | 'hammer' | 'build' | 'place_stored' | 'collect';
  targetX: number;
  targetZ: number;
  standOnTarget?: boolean;
  targetEntityId?: string;
  gx?: number;
  gz?: number;
  buildKind?: EntityKind;
  rotation?: RotationStep;
  cropId?: CropId;
}

