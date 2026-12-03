export type IslandId = 'home' | 'treasure' | 'emerald';

/** Exact 5 game resources */
export type ResourceKey = 'wood' | 'tropicalWood' | 'tropicalLeaves' | 'stone' | 'wheat';

export type CropId = 'wheat';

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
  | 'stonecutter_camp';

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
  lastWorkAt?: number;
  /** Up to 9 items stacked in 3 piles of 3 on the dirt work yard; at 9/9 worker rests on lounger! */
  storedItems?: StationStoredItem[];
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

export interface ColonyState {
  version: number;
  playerName: string;
  level: number;
  xp: number;
  coins: number;
  rubies: number;
  activeIsland: IslandId;
  resources: Record<ResourceKey, number>;
  /** Buildings packed into storage via the "На склад" tool */
  storedBuildings: Partial<Record<EntityKind, number>>;
  islands: Record<IslandId, IslandMapState>;
  stats: PlayerStats;
  lastSavedAt: number;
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
}

export interface BuildingDef {
  kind: EntityKind;
  name: string;
  description: string;
  category: 'worker' | 'farm';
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
