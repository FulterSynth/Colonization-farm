import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { getEffectiveFootprint, ISLANDS } from '../catalog';
import { colonyAudio } from '../audio';
import {
  canPlaceAt,
  getCropProgress,
  getStationQueue,
  getWorkerRemainingMs,
  isEntityOnLockedCliff,
  isStationFull,
  isUnderConstruction,
  isWorkerStation,
  WORKER_HARVEST_DURATION_MS,
} from '../engine';
import {
  buildCollisionGrid,
  canWorkerReachEntity,
  findEntityApproachPoint,
  findFootprintApproachPoint,
  findNearestWalkableCell,
  findStrictEntityPath,
  findStrictWalkPath,
  findWalkPath,
  isCellWalkable,
  type WorldPoint,
} from '../pathfinding';
import { getIslandSquircleMetric, getTerrainHeight, GRID_MAX, GRID_MIN, isOnUpperCliff, TILE_SIZE } from '../terrain';
import type {
  ColonyState,
  EntityKind,
  GameFeedbackEvent,
  HeroQueuedTask,
  IslandId,
  IslandMapState,
  MapEntity,
  ResourceSize,
  RotationStep,
} from '../types';
import { cropStageOf, KITCHEN_CHIMNEY, KITCHEN_TABLE, kitchenStatusOf, LOUNGER_LOCAL_X, LOUNGER_LOCAL_Z } from './buildingArt';
import { drawColonist, drawSleepZs, type ColonistCarry, type ColonistPose, type ColonistTool } from './colonistArt';
import {
  bakeCloud,
  cellDiamond,
  drawBadge,
  drawChip,
  drawGull,
  drawResourcePlate,
  drawRing,
  drawSmokePuff,
  drawSparkle,
  type ChipKind,
} from './fxArt';
import { HH, HW, isoX, isoY, pickGroundAt, VH } from './iso';
import { natureTopLift } from './natureArt';
import type { Sprite } from './paint';
import { entitySpec, ghostSpec, isNaturalKind, levelFor, naturalLook, SpriteCache, type SpriteSpec } from './sprites';
import { buildTerrainLayer, drawFoam, drawWater, TERRAIN_BOUNDS, type TerrainLayer } from './terrainArt';

export interface FloatingPopup {
  id: string;
  screenX: number;
  screenY: number;
  text: string;
  tone: GameFeedbackEvent['tone'];
}

export interface QueueBadgeProjection {
  entityId: string;
  role: 'lumberjack' | 'miner';
  order: number;
  /** the helper is working on it right now */
  active: boolean;
  /** the helper cannot walk there (walled in) — it waits in the queue */
  blocked: boolean;
  hp: number;
  maxHp: number;
  size: ResourceSize;
  screenX: number;
  screenY: number;
}

/** Hit-points bar over a tree / rock that is damaged, being chopped or hovered */
export interface ResourceBarProjection {
  entityId: string;
  kind: 'tree' | 'rock';
  hp: number;
  maxHp: number;
  /** hits a helper still has ordered on it (all of its hp while it sits in a worker queue) */
  pending: number;
  /** 0..1 progress of the helper's current hit on it, 0 if none */
  progress: number;
  /** the player's order number for it, if ordered */
  order: number | null;
  /** a helper works on it right now on his own (not ordered) */
  auto: boolean;
  hovered: boolean;
  screenX: number;
  screenY: number;
}

export interface IslandViewportHandle {
  resetCamera: () => void;
  triggerFeedbackBurst: (events: GameFeedbackEvent[]) => void;
  enqueueHeroTask: (task: HeroQueuedTask) => void;
  clearHeroTasks: () => void;
  /** Projects a grid cell to viewport pixel coordinates (for flying reward icons) */
  projectGridToScreen: (gx: number, gz: number, lift?: number) => { x: number; y: number } | null;
}

interface IslandViewportProps {
  gameState: ColonyState;
  phase: 'title' | 'playing' | 'paused';
  buildModeKind: EntityKind | null;
  buildRotation: RotationStep;
  ignoreEntityId?: string | null;
  focusedStationId: string | null;
  suppressHeroWalk?: boolean;
  /** Blocks empty ground & upper-cliff clicks while a building/worker window is open */
  blockGroundClicks?: boolean;
  /** Blocks ALL canvas pointer/wheel interactions while a full modal dialog is open */
  blockAllCanvasClicks?: boolean;
  onRotateBuild: () => void;
  onEntityClick: (entityId: string) => void;
  onWorkerClick: (stationId: string) => void;
  onGroundClick?: () => void;
  onTileBuildClick: (gx: number, gz: number) => void;
  onHeroTaskArrive?: (task: HeroQueuedTask) => void;
  onLockedCliffClick: () => void;
  onPopupsSpawn?: (popups: FloatingPopup[]) => void;
  onQueueBadgesChange?: (badges: QueueBadgeProjection[]) => void;
  onResourceBarsChange?: (bars: ResourceBarProjection[]) => void;
}

const RESOURCE_NAMES: Partial<Record<EntityKind, string>> = {
  tree_palm: 'Пальма',
  tree_oak: 'Дуб',
  tree_pine: 'Сосна',
  rock_boulder: 'Камінь',
  rock_gold: 'Золота брила',
};

const ZOOM_MIN = 0.55;
const ZOOM_MAX = 3;
/** Default zoom while playing: close enough that the farm fills the screen, like the old Flash farms */
const PLAY_ZOOM = 1.5;
/** Where the camera looks by default (design px): the middle of the island */
const HOME_CAM = { x: isoX(0, 0.5), y: isoY(0, 0.5, 0.45) };
const CAM_BOUNDS = { l: -1300, r: 1300, t: -780, b: 700 };

/**
 * Building-local offset to a world offset. Buildings only ever face left or right, like in the old
 * Flash farms: odd rotation steps show the mirror image, so a building never turns its back to you.
 */
function localToWorld(lx: number, lz: number, rot: RotationStep | number): [number, number] {
  return rot % 2 === 1 ? [lz, lx] : [lx, lz];
}

function entityCenter(gx: number, gz: number, kind: EntityKind, rotation: RotationStep = 0, size?: ResourceSize): [number, number] {
  const { w, d } = getEffectiveFootprint(kind, rotation, size);
  return [(gx + (w - 1) * 0.5) * TILE_SIZE, (gz + (d - 1) * 0.5) * TILE_SIZE];
}

function worldToGrid(wx: number, wz: number): [number, number] {
  return [Math.round(wx / TILE_SIZE), Math.round(wz / TILE_SIZE)];
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

interface EntityVisual {
  id: string;
  kind: EntityKind;
  ent: MapEntity;
  spec: SpriteSpec;
  sig: string;
  /** anchor in world units (footprint centre, with the natural nudge) */
  x: number;
  z: number;
  y: number;
  /** footprint centre (no nudge) */
  cx: number;
  cz: number;
  fw: number;
  fd: number;
  depth: number;
  mirror: boolean;
  scale: number;
  natural: boolean;
  tree: boolean;
  flat: boolean;
  wobble: number;
  sway: number;
}

interface DyingVisual {
  v: EntityVisual;
  t: number;
  dir: number;
  kind: 'tree' | 'rock';
}

interface DrawnSprite {
  type: 'entity';
  id: string;
  sprite: Sprite;
  X: number;
  Y: number;
  f: number;
  mirror: boolean;
}

interface DrawnActor {
  type: 'worker';
  id: string;
  X: number;
  Y: number;
  D: number;
}

type WorkerAnimPhase = 'idle' | 'walk_to_target' | 'harvesting' | 'walk_back_carry' | 'deliver_pause' | 'resting_lounger';

interface WorkerVisual {
  id: string;
  role: 'lumberjack' | 'miner';
  x: number;
  z: number;
  homeX: number;
  homeZ: number;
  loungerX: number;
  loungerZ: number;
  /** screen direction of the lounger's backrest (for the lying pose) */
  loungeAngle: number;
  loungeFlip: boolean;
  state: WorkerAnimPhase;
  targetEntityId: string | null;
  targetX: number;
  targetZ: number;
  standX: number;
  standZ: number;
  waypoints: WorldPoint[];
  timer: number;
  hitStep: number;
  walkPhase: number;
  lastSeenWorkAt: number;
  failedTargetId?: string | null;
  retryAt?: number;
  front: boolean;
  flip: boolean;
  moving: boolean;
  swing: number;
  carry: ColonistCarry;
}

interface Particle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  spin: number;
  vspin: number;
  kind: ChipKind;
}

export const IslandViewport = forwardRef<IslandViewportHandle, IslandViewportProps>(function IslandViewport(
  {
    gameState,
    phase,
    buildModeKind,
    buildRotation,
    ignoreEntityId = null,
    focusedStationId,
    suppressHeroWalk = false,
    blockGroundClicks = false,
    blockAllCanvasClicks = false,
    onRotateBuild,
    onEntityClick,
    onWorkerClick,
    onGroundClick,
    onTileBuildClick,
    onHeroTaskArrive,
    onLockedCliffClick,
    onPopupsSpawn,
    onQueueBadgesChange,
    onResourceBarsChange,
  },
  ref,
) {
  const mountRef = useRef<HTMLDivElement | null>(null);

  const stateRef = useRef(gameState);
  stateRef.current = gameState;
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const buildModeRef = useRef(buildModeKind);
  buildModeRef.current = buildModeKind;
  const buildRotRef = useRef(buildRotation);
  buildRotRef.current = buildRotation;
  const ignoreEntityRef = useRef(ignoreEntityId);
  ignoreEntityRef.current = ignoreEntityId;
  const focusedStationRef = useRef(focusedStationId);
  focusedStationRef.current = focusedStationId;
  const suppressHeroRef = useRef(suppressHeroWalk);
  suppressHeroRef.current = suppressHeroWalk;
  const blockGroundRef = useRef(blockGroundClicks);
  blockGroundRef.current = blockGroundClicks;
  const blockAllCanvasRef = useRef(blockAllCanvasClicks);
  blockAllCanvasRef.current = blockAllCanvasClicks;
  const callbacksRef = useRef({
    onRotateBuild,
    onEntityClick,
    onWorkerClick,
    onGroundClick,
    onTileBuildClick,
    onHeroTaskArrive,
    onLockedCliffClick,
    onPopupsSpawn,
    onQueueBadgesChange,
    onResourceBarsChange,
  });
  callbacksRef.current = {
    onRotateBuild,
    onEntityClick,
    onWorkerClick,
    onGroundClick,
    onTileBuildClick,
    onHeroTaskArrive,
    onLockedCliffClick,
    onPopupsSpawn,
    onQueueBadgesChange,
    onResourceBarsChange,
  };

  const apiRef = useRef<{
    resetCamera: () => void;
    triggerBurst: (events: GameFeedbackEvent[]) => void;
    enqueueHeroTask: (task: HeroQueuedTask) => void;
    clearHeroTasks: () => void;
    syncEntities: () => void;
    syncIslandPalette: () => void;
    syncBuildGhost: () => void;
    projectGrid: (gx: number, gz: number, lift?: number) => { x: number; y: number } | null;
  } | null>(null);

  useImperativeHandle(ref, () => ({
    resetCamera: () => apiRef.current?.resetCamera(),
    triggerFeedbackBurst: (events) => apiRef.current?.triggerBurst(events),
    enqueueHeroTask: (task) => apiRef.current?.enqueueHeroTask(task),
    clearHeroTasks: () => apiRef.current?.clearHeroTasks(),
    projectGridToScreen: (gx, gz, lift) => apiRef.current?.projectGrid(gx, gz, lift) ?? null,
  }));

  useEffect(() => {
    apiRef.current?.syncIslandPalette();
    apiRef.current?.syncEntities();
  }, [gameState, focusedStationId]);

  useEffect(() => {
    apiRef.current?.syncBuildGhost();
  }, [buildModeKind, buildRotation, ignoreEntityId]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isMobileDevice =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(pointer: coarse)').matches || /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent));

    const canvas = document.createElement('canvas');
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    container.innerHTML = '';
    container.appendChild(canvas);
    const ctx = canvas.getContext('2d', { alpha: false })!;

    let cssW = 1;
    let cssH = 1;
    let dpr = 1;
    /** CSS px per design px at zoom 1 */
    let fit = 0.5;
    const resize = () => {
      cssW = container.clientWidth || window.innerWidth;
      cssH = container.clientHeight || window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(cssW * dpr));
      canvas.height = Math.max(1, Math.round(cssH * dpr));
      // Same farm-sized tiles on a laptop as in the old Flash window; phones get a little more of the island
      fit = 0.48 * clamp(Math.sqrt(Math.sqrt(cssW * cssH) / 986), 0.62, 1.35);
    };
    resize();

    // --- Camera (design px) ---
    let camX = HOME_CAM.x;
    let camY = HOME_CAM.y;
    let camZoom = phaseRef.current === 'title' ? 0.92 : PLAY_ZOOM;
    let goalX = HOME_CAM.x;
    let goalY = HOME_CAM.y;
    let goalZoom = camZoom;
    let wasTitle = phaseRef.current === 'title';
    let shakeX = 0;
    let shakeY = 0;
    let cameraTrauma = 0;
    let hitstopTimer = 0;
    /** CSS px per design px right now */
    const S = () => fit * camZoom;

    const designToCss = (sx: number, sy: number) => ({
      x: (sx - camX - shakeX) * S() + cssW / 2,
      y: (sy - camY - shakeY) * S() + cssH / 2,
    });
    const clientToDesign = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      const lx = clientX - rect.left;
      const ly = clientY - rect.top;
      return { sx: (lx - cssW / 2) / S() + camX + shakeX, sy: (ly - cssH / 2) / S() + camY + shakeY };
    };
    const projectWorldCss = (x: number, z: number, y: number) => designToCss(isoX(x, z), isoY(x, z, y));

    // --- Island ground (painted lazily, it takes a moment) ---
    const terrains = new Map<IslandId, TerrainLayer>();
    let terrainPending: IslandId | null = null;
    let currentIslandId: IslandId = stateRef.current.activeIsland;
    const terrainK = clamp(fit * dpr * PLAY_ZOOM, 0.6, 1.25);
    const ensureTerrain = (id: IslandId): TerrainLayer | null => {
      const have = terrains.get(id);
      if (have) return have;
      if (terrainPending !== id) {
        terrainPending = id;
        window.setTimeout(() => {
          if (disposed) return;
          terrains.set(id, buildTerrainLayer(ISLANDS[id], terrainK, Math.min(0.5, 0.5 / terrainK)));
          terrainPending = null;
        }, 16);
      }
      return null;
    };

    const sprites = new SpriteCache();

    // --- Entities ---
    const visuals = new Map<string, EntityVisual>();
    let dying: DyingVisual[] = [];
    let syncedOnce = false;
    let hoveredEntityId: string | null = null;
    let focusedQueue = new Set<string>();
    let focusedRole: 'lumberjack' | 'miner' | null = null;

    // --- Hero ---
    let heroX = 1.2;
    let heroZ = 4.2;
    let heroFront = true;
    let heroFlip = false;
    let heroWalkPhase = 0;
    let heroMoving = false;
    let heroSwing = 0;
    let heroTool: ColonistTool = 'none';
    let heroDanceTimer = 0;
    let lastSeenLevel: number | null = null;
    let danceOwed = false;
    let danceClearFor = 0;
    let heroWaypoints: WorldPoint[] = [];
    let heroTaskQueue: HeroQueuedTask[] = [];
    let heroActiveTask: HeroQueuedTask | null = null;
    let heroActionPhase: 'idle' | 'walking' | 'acting' = 'idle';
    let heroActionTimer = 0;
    let walkMarker: { x: number; z: number; t: number } | null = null;
    let actionBeacon: { x: number; z: number } | null = null;

    const faceToward = (dx: number, dz: number): { front: boolean; flip: boolean } => {
      const sdx = dx - dz;
      const sdy = dx + dz;
      return { front: sdy >= -0.15 * Math.abs(sdx), flip: sdx < 0 };
    };

    function startNextHeroTask(): void {
      const island = stateRef.current.islands[stateRef.current.activeIsland];
      while (heroTaskQueue.length > 0) {
        const next = heroTaskQueue.shift()!;
        let goalPt: WorldPoint = { x: next.targetX, z: next.targetZ };
        let strictWaypoints: WorldPoint[] = [];
        let isReachable = true;
        if (next.targetEntityId) {
          const targetEnt = island.entities.find((e) => e.id === next.targetEntityId);
          if (!targetEnt) continue;
          const strict = findStrictEntityPath(island, heroX, heroZ, targetEnt);
          if (!strict.reached || !strict.approach) isReachable = false;
          else {
            goalPt = strict.approach;
            strictWaypoints = strict.waypoints;
          }
        } else {
          if (!next.standOnTarget && next.buildKind && typeof next.gx === 'number' && typeof next.gz === 'number') {
            goalPt = findFootprintApproachPoint(island, next.gx, next.gz, next.buildKind, next.rotation ?? 0, heroX, heroZ);
          }
          const strict = findStrictWalkPath(island, heroX, heroZ, goalPt.x, goalPt.z);
          isReachable = strict.reached;
          strictWaypoints = strict.waypoints;
        }
        if (!isReachable) continue;
        heroActiveTask = next;
        actionBeacon = { x: next.targetX, z: next.targetZ };
        const distNow = Math.hypot(goalPt.x - heroX, goalPt.z - heroZ);
        if (distNow <= 0.42) {
          heroWaypoints = [];
          heroActionPhase = 'acting';
        } else {
          heroWaypoints = strictWaypoints;
          heroActionPhase = heroWaypoints.length > 0 ? 'walking' : 'acting';
        }
        heroActionTimer = 0;
        return;
      }
      heroActiveTask = null;
      heroActionPhase = 'idle';
      actionBeacon = null;
    }

    function enqueueHeroTask(task: HeroQueuedTask): void {
      const already =
        (heroActiveTask &&
          ((task.targetEntityId && heroActiveTask.targetEntityId === task.targetEntityId) ||
            (typeof task.gx === 'number' &&
              heroActiveTask.gx === task.gx &&
              heroActiveTask.gz === task.gz &&
              heroActiveTask.actionKind === task.actionKind))) ||
        heroTaskQueue.some(
          (q) =>
            (task.targetEntityId && q.targetEntityId === task.targetEntityId) ||
            (typeof task.gx === 'number' && q.gx === task.gx && q.gz === task.gz && q.actionKind === task.actionKind),
        );
      if (already) return;
      heroTaskQueue.push(task);
      if (!heroActiveTask) startNextHeroTask();
    }

    function clearHeroTasks(): void {
      heroTaskQueue = [];
      heroActiveTask = null;
      heroActionPhase = 'idle';
      heroActionTimer = 0;
      actionBeacon = null;
    }

    // --- Workers ---
    let workers: WorkerVisual[] = [];

    function assignWorkerFromStation(w: WorkerVisual): void {
      const island = stateRef.current.islands[stateRef.current.activeIsland];
      const station = island.entities.find((e) => e.id === w.id);
      if (station && isStationFull(station)) {
        w.targetEntityId = null;
        w.waypoints = [];
        w.state = 'resting_lounger';
        w.timer = 0;
        w.hitStep = 0;
        return;
      }
      const activeId = station?.activeTargetId ?? null;
      const chosenEnt = activeId ? island.entities.find((e) => e.id === activeId) ?? null : null;
      if (chosenEnt && w.state === 'idle' && w.failedTargetId === chosenEnt.id && performance.now() < (w.retryAt ?? 0)) {
        return;
      }
      if (chosenEnt && !isEntityOnLockedCliff(chosenEnt)) {
        const strict = findStrictEntityPath(island, w.x, w.z, chosenEnt);
        if (strict.reached && strict.approach) {
          const [ex, ez] = entityCenter(chosenEnt.gx, chosenEnt.gz, chosenEnt.kind, chosenEnt.rotation ?? 0, chosenEnt.size);
          w.targetEntityId = chosenEnt.id;
          w.targetX = ex;
          w.targetZ = ez;
          w.standX = strict.approach.x;
          w.standZ = strict.approach.z;
          w.waypoints = strict.waypoints;
          w.state = 'walk_to_target';
          w.timer = 0;
          w.hitStep = 0;
          w.failedTargetId = null;
          return;
        }
        w.failedTargetId = chosenEnt.id;
        w.retryAt = performance.now() + 1000;
      }
      w.targetEntityId = null;
      w.state = 'idle';
      w.waypoints = findWalkPath(island, w.x, w.z, w.homeX, w.homeZ);
      w.timer = 0;
      w.hitStep = 0;
    }

    // --- Particles ---
    const MAX_PARTICLES = 160;
    const particles: Particle[] = Array.from({ length: MAX_PARTICLES }, () => ({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 0.6,
      size: 1,
      color: '#fff',
      spin: 0,
      vspin: 0,
      kind: 'chip' as ChipKind,
    }));
    let particleCursor = 0;
    function spawnParticles(wx: number, wz: number, color: string, count: number, kind: ChipKind = 'chip'): void {
      const baseY = getTerrainHeight(wx, wz);
      for (let i = 0; i < count; i += 1) {
        const p = particles[particleCursor];
        particleCursor = (particleCursor + 1) % MAX_PARTICLES;
        const angle = Math.random() * Math.PI * 2;
        const spd = 1.4 + Math.random() * 2.6;
        p.active = true;
        p.x = wx + (Math.random() - 0.5) * 0.5;
        p.y = baseY + 0.7 + Math.random() * 0.5;
        p.z = wz + (Math.random() - 0.5) * 0.5;
        p.vx = Math.cos(angle) * spd;
        p.vy = 2.6 + Math.random() * 2.5;
        p.vz = Math.sin(angle) * spd;
        p.life = 0;
        p.maxLife = 0.5 + Math.random() * 0.4;
        p.size = 2.4 + Math.random() * 2.4;
        p.color = color;
        p.spin = Math.random() * 6;
        p.vspin = (Math.random() - 0.5) * 14;
        p.kind = kind;
      }
    }

    // --- Build ghost ---
    let ghostLastGx = 3;
    let ghostLastGz = 5;
    let ghostHasHover = false;
    let ghostValid = true;
    let hoverCell: { gx: number; gz: number } | null = null;

    function updateGhostAt(gx: number, gz: number): void {
      const kind = buildModeRef.current;
      if (!kind) return;
      const island = stateRef.current.islands[stateRef.current.activeIsland];
      ghostLastGx = gx;
      ghostLastGz = gz;
      ghostValid = canPlaceAt(island, gx, gz, kind, buildRotRef.current, ignoreEntityRef.current ?? undefined);
      // lets tests (and CSS) tell a free spot from a blocked one
      canvas.dataset.ghost = ghostValid ? 'ok' : 'blocked';
    }

    function syncBuildGhost(): void {
      if (!buildModeRef.current) return;
      hoverCell = null;
      if (!ghostHasHover) {
        ghostLastGx = 3;
        ghostLastGz = 5;
      }
      updateGhostAt(ghostLastGx, ghostLastGz);
    }

    // --- Badges, bars ---
    let blockedCacheState: unknown = null;
    let blockedCache = new Set<string>();
    function blockedOrders(island: IslandMapState): Set<string> {
      if (blockedCacheState === stateRef.current) return blockedCache;
      blockedCacheState = stateRef.current;
      blockedCache = new Set();
      for (const s of island.entities) {
        if (!isWorkerStation(s.kind) || isUnderConstruction(s)) continue;
        for (const id of getStationQueue(s)) {
          const ent = island.entities.find((e) => e.id === id);
          if (ent && !canWorkerReachEntity(island, s, ent)) blockedCache.add(id);
        }
      }
      return blockedCache;
    }

    const topLiftOf = (ent: MapEntity) => natureTopLift(ent.kind, ent.size ?? 'medium');

    /**
     * Plates over trees and rocks: how much is left to gather, whose order it is, and the current hit.
     * They are painted in the canvas every frame, so they sit still on their object while the camera moves.
     */
    interface PlateInfo {
      id: string;
      kind: 'tree' | 'rock';
      name: string;
      hp: number;
      maxHp: number;
      pending: number;
      progress: number;
      order: number | null;
      role: 'lumberjack' | 'miner' | null;
      auto: boolean;
      blocked: boolean;
      hovered: boolean;
      wx: number;
      wy: number;
      wz: number;
    }
    let plates: PlateInfo[] = [];
    let htmlOverlaysCleared = false;

    function collectPlates(): void {
      if (!htmlOverlaysCleared) {
        // the HUD used to draw these as HTML; the canvas draws them now
        callbacksRef.current.onQueueBadgesChange?.([]);
        callbacksRef.current.onResourceBarsChange?.([]);
        htmlOverlaysCleared = true;
      }
      const island = stateRef.current.islands[stateRef.current.activeIsland];
      const queuedIds = new Set<string>();
      const orderNo = new Map<string, number>();
      const roleOf = new Map<string, 'lumberjack' | 'miner'>();
      const autoIds = new Set<string>();
      const hitProgress = new Map<string, number>();
      const nowMs = Date.now();
      for (const st of island.entities) {
        if (!isWorkerStation(st.kind) || isUnderConstruction(st)) continue;
        const role: 'lumberjack' | 'miner' = st.kind === 'lumberjack_hut' ? 'lumberjack' : 'miner';
        getStationQueue(st).forEach((id, i) => {
          queuedIds.add(id);
          orderNo.set(id, i + 1);
          roleOf.set(id, role);
        });
        if (st.activeTargetId) {
          queuedIds.add(st.activeTargetId);
          roleOf.set(st.activeTargetId, role);
          if (st.activeIsAuto) autoIds.add(st.activeTargetId);
        }
        if (st.activeTargetId && st.harvestStartedAt) {
          const left = getWorkerRemainingMs(st, nowMs);
          hitProgress.set(st.activeTargetId, 1 - left / WORKER_HARVEST_DURATION_MS);
        }
      }
      const next: PlateInfo[] = [];
      if (phaseRef.current === 'playing') {
        const blocked = blockedOrders(island);
        for (const ent of island.entities) {
          const isTree = ent.kind.startsWith('tree_');
          if (!isTree && !ent.kind.startsWith('rock_')) continue;
          const hovered = ent.id === hoveredEntityId;
          const pend = queuedIds.has(ent.id) ? ent.hp : 0;
          if (!hovered && pend === 0 && ent.hp >= ent.maxHp) continue;
          const [wx, wz] = entityCenter(ent.gx, ent.gz, ent.kind, ent.rotation ?? 0, ent.size);
          next.push({
            id: ent.id,
            kind: isTree ? 'tree' : 'rock',
            name: RESOURCE_NAMES[ent.kind] ?? '',
            hp: ent.hp,
            maxHp: ent.maxHp,
            pending: pend,
            progress: Math.max(0, Math.min(1, hitProgress.get(ent.id) ?? 0)),
            order: orderNo.get(ent.id) ?? null,
            role: roleOf.get(ent.id) ?? null,
            auto: autoIds.has(ent.id),
            blocked: blocked.has(ent.id),
            hovered,
            wx,
            wy: getTerrainHeight(wx, wz) + topLiftOf(ent),
            wz,
          });
        }
      }
      plates = next;
    }

    // --- Sync with the game state ---
    function syncEntities(): void {
      const st = stateRef.current;
      const island = st.islands[st.activeIsland];
      const now = Date.now();
      const activeIds = new Set<string>();

      const focusedId = focusedStationRef.current;
      const focusedStation = focusedId
        ? island.entities.find((e) => e.id === focusedId && isWorkerStation(e.kind) && !isUnderConstruction(e))
        : null;
      focusedRole = focusedStation ? (focusedStation.kind === 'lumberjack_hut' ? 'lumberjack' : 'miner') : null;
      focusedQueue = new Set(focusedStation ? [focusedStation.id, ...getStationQueue(focusedStation)] : []);

      for (const ent of island.entities) {
        activeIds.add(ent.id);
        const rot = (ent.rotation ?? 0) as RotationStep;
        const spec = entitySpec(ent, now);
        const fp = getEffectiveFootprint(ent.kind, rot, ent.size);
        const [cx, cz] = entityCenter(ent.gx, ent.gz, ent.kind, rot, ent.size);
        const natural = isNaturalKind(ent.kind) && !isUnderConstruction(ent);
        const look = natural ? naturalLook(ent) : null;
        const x = cx + (look?.ox ?? 0);
        const z = cz + (look?.oz ?? 0);
        const sig = `${spec.key}@${ent.gx},${ent.gz}`;
        const existing = visuals.get(ent.id);
        if (existing && existing.sig === sig) {
          existing.ent = ent;
          continue;
        }
        visuals.set(ent.id, {
          id: ent.id,
          kind: ent.kind,
          ent,
          spec,
          sig,
          x,
          z,
          y: getTerrainHeight(cx, cz),
          cx,
          cz,
          fw: fp.w,
          fd: fp.d,
          depth: cx + cz,
          mirror: look ? look.mirror : rot % 2 === 1,
          scale: look?.scale ?? 1,
          natural,
          tree: natural && ent.kind.startsWith('tree_'),
          flat: ent.kind === 'plot' && !isUnderConstruction(ent),
          wobble: syncedOnce ? 1 : 0,
          sway: (look?.variant ?? 0) * 1.7 + cx * 0.3,
        });
      }

      const wasSynced = syncedOnce;
      syncedOnce = true;
      const gone = [...visuals.entries()].filter(([id]) => !activeIds.has(id));
      const animateGone = wasSynced && gone.length <= 4;
      for (const [id, v] of gone) {
        visuals.delete(id);
        if (animateGone && v.natural) {
          const isTree = v.tree;
          dying.push({ v, t: 0, dir: Math.random() < 0.5 ? -1 : 1, kind: isTree ? 'tree' : 'rock' });
          spawnParticles(v.cx, v.cz, isTree ? '#7fbf3a' : '#b4bcc2', isTree ? 16 : 14, isTree ? 'leaf' : 'chip');
          if (isTree) colonyAudio.play('timber');
        }
      }

      // Workers: one per finished worker yard
      const completedHuts = island.entities.filter((e) => isWorkerStation(e.kind) && !isUnderConstruction(e));
      const existingById = new Map(workers.map((w) => [w.id, w]));
      const nextWorkers: WorkerVisual[] = [];
      for (const hut of completedHuts) {
        const rot = (hut.rotation ?? 0) as RotationStep;
        const [hx, hz] = entityCenter(hut.gx, hut.gz, hut.kind, rot);
        const [ox, oz] = localToWorld(LOUNGER_LOCAL_X, LOUNGER_LOCAL_Z + 0.36, rot);
        const loungerX = hx + ox;
        const loungerZ = hz + oz;
        // backrest direction (local -z) on screen
        const [bx, bz] = localToWorld(0, -1, rot);
        const sdx = (bx - bz) * HW;
        const sdy = (bx + bz) * HH - 0.4 * VH;
        const ang = Math.abs(Math.atan2(sdx, -sdy)) * 0.86;
        const homeSpot = findEntityApproachPoint(island, hut, hx, hz + 2.6);
        const prev = existingById.get(hut.id);
        if (prev) {
          prev.homeX = homeSpot.x;
          prev.homeZ = homeSpot.z;
          prev.loungerX = loungerX;
          prev.loungerZ = loungerZ;
          prev.loungeAngle = ang;
          prev.loungeFlip = sdx < 0;
          nextWorkers.push(prev);
          existingById.delete(hut.id);
        } else {
          const startsFull = isStationFull(hut);
          nextWorkers.push({
            id: hut.id,
            role: hut.kind === 'lumberjack_hut' ? 'lumberjack' : 'miner',
            x: homeSpot.x,
            z: homeSpot.z,
            homeX: homeSpot.x,
            homeZ: homeSpot.z,
            loungerX,
            loungerZ,
            loungeAngle: ang,
            loungeFlip: sdx < 0,
            state: startsFull ? 'resting_lounger' : 'idle',
            targetEntityId: null,
            targetX: homeSpot.x,
            targetZ: homeSpot.z,
            standX: homeSpot.x,
            standZ: homeSpot.z,
            waypoints: [],
            timer: 0,
            hitStep: 0,
            walkPhase: 0,
            lastSeenWorkAt: hut.lastWorkAt ?? 0,
            front: true,
            flip: false,
            moving: false,
            swing: 0,
            carry: 'none',
          });
        }
      }
      workers = nextWorkers;

      for (const w of workers) {
        const station = completedHuts.find((h) => h.id === w.id);
        if (!station) continue;
        const full = isStationFull(station);
        const workAt = station.lastWorkAt ?? 0;
        if (workAt > w.lastSeenWorkAt && w.state !== 'walk_back_carry') {
          w.lastSeenWorkAt = workAt;
          w.state = 'walk_back_carry';
          const items = station.storedItems ?? [];
          const last = items[items.length - 1];
          w.carry = w.role === 'miner' ? 'stone' : last?.res === 'tropicalWood' ? 'tropicalWood' : 'wood';
          w.waypoints = findWalkPath(island, w.x, w.z, w.homeX, w.homeZ);
          w.timer = 0;
        } else if (full && w.state !== 'walk_back_carry' && w.state !== 'resting_lounger') {
          w.state = 'resting_lounger';
          w.targetEntityId = null;
          w.waypoints = [];
          w.timer = 0;
        } else if (!full && w.state === 'resting_lounger') {
          w.x = w.homeX;
          w.z = w.homeZ;
          assignWorkerFromStation(w);
        } else if (w.state === 'idle' && station.activeTargetId && !full) {
          assignWorkerFromStation(w);
        } else if ((w.state === 'walk_to_target' || w.state === 'harvesting') && w.targetEntityId !== station.activeTargetId) {
          assignWorkerFromStation(w);
        } else if (w.state === 'walk_to_target' && w.waypoints.length > 0) {
          w.waypoints = findWalkPath(island, w.x, w.z, w.standX, w.standZ);
        } else if (w.state === 'walk_back_carry' && w.waypoints.length > 0) {
          w.waypoints = findWalkPath(island, w.x, w.z, w.homeX, w.homeZ);
        }
      }

      // Never leave the hero or a helper standing inside a building that was just placed
      const heroGx = Math.round(heroX / TILE_SIZE);
      const heroGz = Math.round(heroZ / TILE_SIZE);
      if (!isCellWalkable(island, heroGx, heroGz)) {
        const safe = findNearestWalkableCell(buildCollisionGrid(island), heroGx, heroGz, 0, 5, 8);
        if (safe) {
          heroX = safe[0] * TILE_SIZE;
          heroZ = safe[1] * TILE_SIZE;
        }
      }
      for (const w of workers) {
        if (w.state === 'resting_lounger') continue;
        if (!isCellWalkable(island, Math.round(w.x / TILE_SIZE), Math.round(w.z / TILE_SIZE))) {
          w.x = w.homeX;
          w.z = w.homeZ;
          w.waypoints = [];
        }
      }
      if (heroWaypoints.length > 0) {
        const finalWp = heroWaypoints[heroWaypoints.length - 1];
        const replan = findStrictWalkPath(island, heroX, heroZ, finalWp.x, finalWp.z);
        heroWaypoints = replan.reached ? replan.waypoints : [];
      }
      collectPlates();
    }

    function syncIslandPalette(): void {
      const nextId = stateRef.current.activeIsland;
      if (nextId === currentIslandId) return;
      currentIslandId = nextId;
      visuals.clear();
      dying = [];
      syncedOnce = false;
      clearHeroTasks();
      heroWaypoints = [];
      heroX = 1.2;
      heroZ = 4.2;
      goalX = HOME_CAM.x;
      goalY = HOME_CAM.y;
      ensureTerrain(nextId);
    }

    ensureTerrain(currentIslandId);
    syncEntities();
    syncBuildGhost();

    // --- Sky life ---
    let cloudSprites: Sprite[] = [];
    let cloudLevel = 0;
    const clouds = [
      { x: -1150, y: -560, s: 1.1, v: 9, seed: 1 },
      { x: 780, y: -720, s: 0.95, v: 7, seed: 2 },
      { x: 1250, y: 120, s: 0.85, v: 8, seed: 3 },
      { x: -1320, y: 330, s: 0.9, v: 10, seed: 4 },
      { x: 260, y: 760, s: 0.8, v: 6, seed: 5 },
      { x: -420, y: -930, s: 0.9, v: 8, seed: 6 },
    ];
    const gulls = [
      { rx: 860, ry: 420, cy: -160, speed: 0.13, phase: 0 },
      { rx: 960, ry: 470, cy: -120, speed: 0.11, phase: 2.2 },
      { rx: 760, ry: 380, cy: -200, speed: -0.15, phase: 4.1 },
    ];

    // --- Picking ---
    let drawnList: Array<DrawnSprite | DrawnActor> = [];
    let drawnFlat: DrawnSprite[] = [];

    const hitSprite = (d: DrawnSprite, px: number, py: number): boolean => {
      const s = d.sprite;
      const lx = ((px - d.X) / d.f) * (d.mirror ? -1 : 1) + s.ax;
      const ly = (py - d.Y) / d.f + s.ay;
      const ix = Math.floor(lx);
      const iy = Math.floor(ly);
      if (ix < 0 || iy < 0 || ix >= s.canvas.width || iy >= s.canvas.height) return false;
      return s.mask ? s.mask[iy * s.canvas.width + ix] === 1 : true;
    };
    const hitActor = (a: DrawnActor, px: number, py: number): boolean => {
      const dx = (px - a.X) / a.D;
      const dy = (py - a.Y) / a.D;
      return dx >= -15 && dx <= 15 && dy >= -68 && dy <= 4;
    };

    function pickTargetAtClient(
      clientX: number,
      clientY: number,
      pointerType: string,
    ): { type: 'worker'; stationId: string } | { type: 'entity'; entityId: string } | null {
      const rect = canvas.getBoundingClientRect();
      const px = (clientX - rect.left) * dpr;
      const py = (clientY - rect.top) * dpr;
      const allowWorkers = !suppressHeroRef.current;
      // 1) the picture under the pointer, front-most first
      for (let i = drawnList.length - 1; i >= 0; i -= 1) {
        const d = drawnList[i];
        if (d.type === 'worker') {
          if (allowWorkers && hitActor(d, px, py)) return { type: 'worker', stationId: d.id };
        } else if (hitSprite(d, px, py)) {
          return { type: 'entity', entityId: d.id };
        }
      }
      for (let i = drawnFlat.length - 1; i >= 0; i -= 1) {
        if (hitSprite(drawnFlat[i], px, py)) return { type: 'entity', entityId: drawnFlat[i].id };
      }
      // 2) the grid cell under the pointer
      const dp = clientToDesign(clientX, clientY);
      const g = pickGroundAt(dp.sx, dp.sy);
      if (!isOnUpperCliff(g.x, g.z)) {
        const [gx, gz] = worldToGrid(g.x, g.z);
        const island = stateRef.current.islands[stateRef.current.activeIsland];
        for (const ent of island.entities) {
          const fp = getEffectiveFootprint(ent.kind, ent.rotation ?? 0, ent.size);
          if (gx >= ent.gx && gx < ent.gx + fp.w && gz >= ent.gz && gz < ent.gz + fp.d) {
            return { type: 'entity', entityId: ent.id };
          }
        }
      }
      // 3) touch assist for small things
      if (pointerType === 'touch') {
        const lx = clientX - rect.left;
        const ly = clientY - rect.top;
        let bestDist = Infinity;
        let best: { type: 'worker'; stationId: string } | { type: 'entity'; entityId: string } | null = null;
        if (allowWorkers) {
          for (const w of workers) {
            const p = projectWorldCss(w.x, w.z, getTerrainHeight(w.x, w.z) + 0.9);
            const d = Math.hypot(p.x - lx, p.y - ly);
            if (d <= 22 && d < bestDist) {
              bestDist = d;
              best = { type: 'worker', stationId: w.id };
            }
          }
        }
        const island = stateRef.current.islands[stateRef.current.activeIsland];
        for (const ent of island.entities) {
          if (isEntityOnLockedCliff(ent)) continue;
          const fp = getEffectiveFootprint(ent.kind, ent.rotation ?? 0, ent.size);
          if (fp.w > 1 || fp.d > 1) continue;
          const [wx, wz] = entityCenter(ent.gx, ent.gz, ent.kind, ent.rotation ?? 0, ent.size);
          const p = projectWorldCss(wx, wz, getTerrainHeight(wx, wz) + 0.65);
          const d = Math.hypot(p.x - lx, p.y - ly);
          if (d <= 18 && d < bestDist) {
            bestDist = d;
            best = { type: 'entity', entityId: ent.id };
          }
        }
        if (best) return best;
      }
      return null;
    }

    // --- Input ---
    const keysHeld = new Set<string>();
    let isDragging = false;
    let dragMoved = false;
    let downPtrX = 0;
    let downPtrY = 0;
    let downPointerType = 'mouse';
    let lastPtrX = 0;
    let lastPtrY = 0;
    let lastHoverCheck = 0;
    const activePointers = new Map<number, { x: number; y: number }>();
    let pinchStartDist = 0;
    let pinchStartZoom = 1;
    let wasPinching = false;

    const groundCellAt = (clientX: number, clientY: number): { gx: number; gz: number; x: number; z: number } | null => {
      const dp = clientToDesign(clientX, clientY);
      const g = pickGroundAt(dp.sx, dp.sy);
      const [gx, gz] = worldToGrid(g.x, g.z);
      if (gx < GRID_MIN || gx > GRID_MAX || gz < GRID_MIN || gz > GRID_MAX) return null;
      return { gx, gz, x: g.x, z: g.z };
    };

    const onPointerDown = (e: PointerEvent) => {
      if (phaseRef.current !== 'playing' || blockAllCanvasRef.current) return;
      if (e.button === 2 && buildModeRef.current) {
        callbacksRef.current.onRotateBuild();
        return;
      }
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size >= 2) {
        const pts = Array.from(activePointers.values());
        pinchStartDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        pinchStartZoom = goalZoom;
        wasPinching = true;
        dragMoved = true;
        isDragging = false;
        return;
      }
      isDragging = true;
      dragMoved = false;
      wasPinching = false;
      downPtrX = e.clientX;
      downPtrY = e.clientY;
      downPointerType = e.pointerType || 'mouse';
      lastPtrX = e.clientX;
      lastPtrY = e.clientY;
    };

    const setHovered = (id: string | null) => {
      hoveredEntityId = id;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (phaseRef.current !== 'playing' || blockAllCanvasRef.current) {
        hoverCell = null;
        return;
      }
      if (activePointers.has(e.pointerId)) activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size >= 2) {
        const pts = Array.from(activePointers.values());
        const curDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        if (pinchStartDist > 12) goalZoom = clamp(pinchStartZoom * (curDist / pinchStartDist), ZOOM_MIN, ZOOM_MAX);
        dragMoved = true;
        return;
      }
      if (isDragging) {
        const totalMove = Math.hypot(e.clientX - downPtrX, e.clientY - downPtrY);
        const tapSlop = downPointerType === 'touch' ? 14 : 6;
        if (!dragMoved) {
          if (totalMove < tapSlop) return;
          dragMoved = true;
          lastPtrX = e.clientX;
          lastPtrY = e.clientY;
          return;
        }
        const dx = e.clientX - lastPtrX;
        const dy = e.clientY - lastPtrY;
        lastPtrX = e.clientX;
        lastPtrY = e.clientY;
        goalX = clamp(goalX - dx / S(), CAM_BOUNDS.l, CAM_BOUNDS.r);
        goalY = clamp(goalY - dy / S(), CAM_BOUNDS.t, CAM_BOUNDS.b);
        // drag follows the finger exactly
        camX = clamp(camX - dx / S(), CAM_BOUNDS.l, CAM_BOUNDS.r);
        camY = clamp(camY - dy / S(), CAM_BOUNDS.t, CAM_BOUNDS.b);
        return;
      }
      if (e.pointerType === 'touch') return;
      const nowMs = performance.now();
      if (nowMs - lastHoverCheck < 40) return;
      lastHoverCheck = nowMs;

      if (!buildModeRef.current && (!blockGroundRef.current || focusedStationRef.current)) {
        const target = pickTargetAtClient(e.clientX, e.clientY, e.pointerType);
        let hoverKind = '';
        if (target?.type === 'entity') {
          setHovered(target.entityId);
          const ent = stateRef.current.islands[stateRef.current.activeIsland].entities.find((x) => x.id === target.entityId);
          if (ent) {
            if (ent.kind.startsWith('tree_')) hoverKind = 'tree';
            else if (ent.kind.startsWith('rock_')) hoverKind = 'rock';
            else if (ent.kind === 'plot' && ent.cropId && getCropProgress(ent, Date.now()) >= 1) hoverKind = 'ready';
            else hoverKind = 'hand';
          }
        } else {
          setHovered(null);
          if (target?.type === 'worker') hoverKind = 'hand';
        }
        if (canvas.dataset.hover !== hoverKind) canvas.dataset.hover = hoverKind;
      } else if (hoveredEntityId) {
        setHovered(null);
        canvas.dataset.hover = '';
      }

      const cell = groundCellAt(e.clientX, e.clientY);
      if (!cell) {
        hoverCell = null;
        return;
      }
      if (buildModeRef.current) {
        ghostHasHover = true;
        updateGhostAt(cell.gx, cell.gz);
        hoverCell = null;
      } else if (blockGroundRef.current) {
        hoverCell = null;
      } else {
        hoverCell = { gx: cell.gx, gz: cell.gz };
      }
    };

    const onPointerCancel = (e: PointerEvent) => {
      activePointers.delete(e.pointerId);
      if (activePointers.size === 0) {
        isDragging = false;
        wasPinching = false;
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const wasActive = activePointers.has(e.pointerId);
      activePointers.delete(e.pointerId);
      if (phaseRef.current !== 'playing' || blockAllCanvasRef.current) return;
      const wasDrag = dragMoved || wasPinching;
      if (activePointers.size === 0) {
        isDragging = false;
        wasPinching = false;
      } else if (activePointers.size === 1) {
        const remaining = Array.from(activePointers.values())[0];
        lastPtrX = remaining.x;
        lastPtrY = remaining.y;
        return;
      }
      if (!wasActive || wasDrag || e.button === 2) return;
      const tapX = e.pointerType === 'touch' ? downPtrX : e.clientX;
      const tapY = e.pointerType === 'touch' ? downPtrY : e.clientY;

      if (buildModeRef.current) {
        const cell = groundCellAt(tapX, tapY);
        if (cell) {
          ghostHasHover = true;
          updateGhostAt(cell.gx, cell.gz);
          callbacksRef.current.onTileBuildClick(cell.gx, cell.gz);
        }
        return;
      }

      const picked = pickTargetAtClient(tapX, tapY, e.pointerType || 'mouse');
      if (picked) {
        if (picked.type === 'worker') callbacksRef.current.onWorkerClick(picked.stationId);
        else callbacksRef.current.onEntityClick(picked.entityId);
        return;
      }
      if (blockGroundRef.current) return;

      const dp = clientToDesign(tapX, tapY);
      const pt = pickGroundAt(dp.sx, dp.sy);
      if (isOnUpperCliff(pt.x, pt.z) && getIslandSquircleMetric(pt.x, pt.z) <= 1.0) {
        callbacksRef.current.onLockedCliffClick();
        return;
      }
      callbacksRef.current.onGroundClick?.();
      if (!suppressHeroRef.current && getIslandSquircleMetric(pt.x, pt.z) <= 0.83) {
        clearHeroTasks();
        const island = stateRef.current.islands[stateRef.current.activeIsland];
        const strict = findStrictWalkPath(island, heroX, heroZ, pt.x, pt.z);
        if (strict.reached && strict.waypoints.length > 0) {
          heroWaypoints = strict.waypoints;
          const dest = strict.waypoints[strict.waypoints.length - 1];
          walkMarker = { x: dest.x, z: dest.z, t: 0.7 };
        }
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (phaseRef.current !== 'playing' || blockAllCanvasRef.current) return;
      e.preventDefault();
      // zoom towards the pointer
      const before = clientToDesign(e.clientX, e.clientY);
      goalZoom = clamp(goalZoom * Math.exp(-e.deltaY * 0.0014), ZOOM_MIN, ZOOM_MAX);
      const rect = canvas.getBoundingClientRect();
      const lx = e.clientX - rect.left - cssW / 2;
      const ly = e.clientY - rect.top - cssH / 2;
      goalX = clamp(before.sx - lx / (fit * goalZoom), CAM_BOUNDS.l, CAM_BOUNDS.r);
      goalY = clamp(before.sy - ly / (fit * goalZoom), CAM_BOUNDS.t, CAM_BOUNDS.b);
    };
    const onContextMenu = (e: MouseEvent) => e.preventDefault();
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      keysHeld.add(e.code);
      if (e.code === 'KeyC' && phaseRef.current === 'playing') {
        goalX = HOME_CAM.x;
        goalY = HOME_CAM.y;
        goalZoom = PLAY_ZOOM;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => keysHeld.delete(e.code);
    const clearHeld = () => {
      keysHeld.clear();
      activePointers.clear();
      isDragging = false;
      wasPinching = false;
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearHeld);
    const resizeObserver = new ResizeObserver(() => resize());
    resizeObserver.observe(container);

    apiRef.current = {
      resetCamera: () => {
        goalX = HOME_CAM.x;
        goalY = HOME_CAM.y;
        goalZoom = PLAY_ZOOM;
      },
      triggerBurst: (events: GameFeedbackEvent[]) => {
        const popups: FloatingPopup[] = [];
        for (const ev of events) {
          const wx = ev.gx * TILE_SIZE;
          const wz = ev.gz * TILE_SIZE;
          const color =
            ev.tone === 'wood' ? '#c47f3b' : ev.tone === 'stone' ? '#b4bcc2' : ev.tone === 'ruby' ? '#e84a7a' : '#ffd152';
          spawnParticles(wx, wz, color, ev.heavy ? 20 : 8, ev.tone === 'gold' || ev.tone === 'xp' ? 'star' : 'chip');
          for (const v of visuals.values()) {
            if (v.ent.gx === ev.gx && v.ent.gz === ev.gz) v.wobble = Math.max(v.wobble, ev.heavy ? 1 : 0.6);
          }
          if (ev.heavy) {
            cameraTrauma = Math.min(1, cameraTrauma + 0.38);
            hitstopTimer = 0.04;
          }
          const p = projectWorldCss(wx, wz, getTerrainHeight(wx, wz) + 1.8);
          popups.push({ id: ev.id, screenX: p.x, screenY: p.y, text: ev.text, tone: ev.tone });
        }
        if (popups.length > 0) callbacksRef.current.onPopupsSpawn?.(popups);
      },
      projectGrid: (gx: number, gz: number, lift = 1.2) => {
        const rect = canvas.getBoundingClientRect();
        const wx = gx * TILE_SIZE;
        const wz = gz * TILE_SIZE;
        const p = projectWorldCss(wx, wz, getTerrainHeight(wx, wz) + lift);
        return { x: rect.left + p.x, y: rect.top + p.y };
      },
      enqueueHeroTask,
      clearHeroTasks,
      syncEntities,
      syncIslandPalette,
      syncBuildGhost,
    };

    // --- Frame ---
    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let elapsed = 0;
    let syncAcc = 0;
    let badgeAcc = 0;
    let levelInUse = 0;

    const advance = (pos: { x: number; z: number }, wps: WorldPoint[], speed: number, dt: number): { dx: number; dz: number } => {
      let remaining = speed * dt;
      let mdx = 0;
      let mdz = 0;
      while (remaining > 0 && wps.length > 0) {
        const wp = wps[0];
        const dx = wp.x - pos.x;
        const dz = wp.z - pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= remaining + 0.07) {
          pos.x = wp.x;
          pos.z = wp.z;
          mdx = dx;
          mdz = dz;
          remaining -= dist;
          wps.shift();
        } else {
          pos.x += (dx / dist) * remaining;
          pos.z += (dz / dist) * remaining;
          mdx = dx;
          mdz = dz;
          remaining = 0;
        }
      }
      return { dx: mdx, dz: mdz };
    };

    function updateHero(simDt: number, dt: number): void {
      heroMoving = false;
      if (walkMarker) {
        walkMarker.t -= simDt;
        if (walkMarker.t <= 0) walkMarker = null;
      }
      if (heroActiveTask && heroActionPhase === 'acting') {
        const f = faceToward(heroActiveTask.targetX - heroX, heroActiveTask.targetZ - heroZ);
        heroFront = f.front;
        heroFlip = f.flip;
        const kind = heroActiveTask.actionKind;
        const useShovel = kind === 'dig' || kind === 'plant' || kind === 'harvest';
        heroTool = useShovel ? 'shovel' : kind === 'collect' ? 'none' : 'hammer';
        heroActionTimer += simDt;
        const actDur = 0.34;
        const tAct = Math.min(1, heroActionTimer / actDur);
        heroSwing = -Math.cos(tAct * Math.PI * 2) * 0.9;
        if (heroActionTimer >= actDur) {
          const finished = heroActiveTask;
          spawnParticles(finished.targetX, finished.targetZ, useShovel ? '#7d4c24' : '#d9a14a', 10);
          if (finished.targetEntityId) {
            const v = visuals.get(finished.targetEntityId);
            if (v) v.wobble = 0.72;
          }
          heroActiveTask = null;
          heroActionPhase = 'idle';
          heroActionTimer = 0;
          heroSwing = 0;
          heroTool = 'none';
          actionBeacon = null;
          callbacksRef.current.onHeroTaskArrive?.(finished);
          startNextHeroTask();
        }
      } else if (heroWaypoints.length > 0) {
        heroTool = 'none';
        heroSwing = 0;
        const pos = { x: heroX, z: heroZ };
        const mv = advance(pos, heroWaypoints, 6.2, simDt);
        heroX = pos.x;
        heroZ = pos.z;
        if (Math.hypot(mv.dx, mv.dz) > 0.001) {
          const f = faceToward(mv.dx, mv.dz);
          heroFront = f.front;
          heroFlip = f.flip;
        }
        heroMoving = true;
        heroWalkPhase += simDt * 13.5;
        if (heroWaypoints.length === 0 && heroActiveTask) {
          heroActionPhase = 'acting';
          heroActionTimer = 0;
        }
      } else if (heroDanceTimer > 0) {
        heroDanceTimer = Math.max(0, heroDanceTimer - simDt);
        heroWalkPhase += simDt * 9;
        heroTool = 'none';
        // spin by flipping between facings
        const spin = Math.floor(elapsed * 5) % 4;
        heroFront = spin < 2;
        heroFlip = spin % 2 === 1;
        if (Math.floor((heroDanceTimer + simDt) * 4) !== Math.floor(heroDanceTimer * 4)) {
          spawnParticles(heroX, heroZ, '#ffd152', 6, 'star');
        }
      } else {
        heroTool = 'none';
        heroSwing *= 0.8;
      }
      void dt;
    }

    function updateWorkers(simDt: number): void {
      const island = stateRef.current.islands[stateRef.current.activeIsland];
      for (const w of workers) {
        const station = island.entities.find((e) => e.id === w.id);
        const activeTargetId = station?.activeTargetId ?? null;
        const stationFull = station ? isStationFull(station) : false;
        w.moving = false;
        if (w.state === 'resting_lounger') {
          w.carry = 'none';
          if (!stationFull) {
            w.x = w.homeX;
            w.z = w.homeZ;
            assignWorkerFromStation(w);
          }
          continue;
        }
        const walk = (speed: number, rate: number) => {
          const pos = { x: w.x, z: w.z };
          const mv = advance(pos, w.waypoints, speed, simDt);
          w.x = pos.x;
          w.z = pos.z;
          if (Math.hypot(mv.dx, mv.dz) > 0.001) {
            const f = faceToward(mv.dx, mv.dz);
            w.front = f.front;
            w.flip = f.flip;
            w.moving = true;
          }
          w.walkPhase += simDt * rate;
          return w.waypoints.length === 0;
        };
        if (w.state === 'idle') {
          w.carry = 'none';
          w.swing = 0;
          if (stationFull) {
            w.state = 'resting_lounger';
            continue;
          }
          if (activeTargetId) assignWorkerFromStation(w);
          else {
            const distHome = Math.hypot(w.homeX - w.x, w.homeZ - w.z);
            if (distHome > 0.25) {
              if (w.waypoints.length === 0) w.waypoints = findWalkPath(island, w.x, w.z, w.homeX, w.homeZ);
              walk(2.8, 10);
            } else {
              w.waypoints = [];
            }
          }
        } else if (w.state === 'walk_to_target') {
          w.carry = 'none';
          w.swing = 0;
          if (stationFull || !w.targetEntityId || !visuals.has(w.targetEntityId) || activeTargetId !== w.targetEntityId) {
            assignWorkerFromStation(w);
            continue;
          }
          if (walk(3.45, 11)) {
            w.state = 'harvesting';
            w.timer = 0;
            w.hitStep = 0;
          }
        } else if (w.state === 'harvesting') {
          if (stationFull || !w.targetEntityId || !visuals.has(w.targetEntityId) || activeTargetId !== w.targetEntityId) {
            assignWorkerFromStation(w);
            continue;
          }
          const f = faceToward(w.targetX - w.x, w.targetZ - w.z);
          w.front = f.front;
          w.flip = f.flip;
          w.timer += simDt;
          w.swing = Math.sin(w.timer * 3.4 * 1.6);
          const curHit = Math.floor((w.timer + 0.25) / 1.4);
          if (curHit > w.hitStep) {
            w.hitStep = curHit;
            if (w.targetEntityId) {
              const v = visuals.get(w.targetEntityId);
              if (v) v.wobble = 0.72;
            }
            spawnParticles(w.targetX, w.targetZ, w.role === 'lumberjack' ? '#c47f3b' : '#b8c2c8', 5);
          }
        } else if (w.state === 'walk_back_carry') {
          w.swing = 0;
          if (w.carry === 'none') w.carry = w.role === 'miner' ? 'stone' : 'wood';
          if (w.waypoints.length === 0 && Math.hypot(w.homeX - w.x, w.homeZ - w.z) > 0.25) {
            w.waypoints = findWalkPath(island, w.x, w.z, w.homeX, w.homeZ);
          }
          if (walk(2.65, 9.5)) {
            w.carry = 'none';
            w.state = 'deliver_pause';
            w.timer = 0;
          }
        } else {
          w.timer += simDt;
          if (w.timer >= 0.45) assignWorkerFromStation(w);
        }
      }
    }

    function drawSpriteAt(
      sprite: Sprite,
      X: number,
      Y: number,
      D: number,
      opts: { mirror?: boolean; scale?: number; sway?: number; wobble?: number; wobT?: number; alpha?: number; glow?: number; rot?: number; squash?: number },
    ): number {
      const f = (D / sprite.k) * (opts.scale ?? 1);
      const wob = opts.wobble ?? 0;
      const sx = f * (1 + wob * 0.08) * (opts.mirror ? -1 : 1);
      const sy = f * (1 - wob * 0.08) * (opts.squash ?? 1);
      const shear = (opts.sway ?? 0) + (wob > 0 ? Math.sin(wob * Math.PI * 3) * wob * 0.14 : 0);
      ctx.save();
      ctx.translate(X, Y);
      if (opts.rot) ctx.rotate(opts.rot);
      ctx.transform(sx, 0, -shear * Math.abs(f), sy, 0, 0);
      if (opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;
      if (opts.glow) {
        ctx.shadowColor = 'rgba(255, 244, 150, 0.95)';
        ctx.shadowBlur = opts.glow * D;
      }
      ctx.drawImage(sprite.canvas, -sprite.ax, -sprite.ay);
      ctx.restore();
      return Math.abs(f);
    }

    function frame() {
      if (disposed) return;
      const now = performance.now();
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
      if (hitstopTimer > 0) hitstopTimer = Math.max(0, hitstopTimer - dt);
      const simDt = hitstopTimer > 0 ? 0 : dt;
      elapsed += simDt;

      const lvl = stateRef.current.level;
      if (lastSeenLevel !== null && lvl > lastSeenLevel && phaseRef.current === 'playing') danceOwed = true;
      lastSeenLevel = lvl;
      if (danceOwed) danceClearFor = blockAllCanvasRef.current ? 0 : danceClearFor + dt;
      if (danceOwed && danceClearFor > 0.5) {
        danceOwed = false;
        danceClearFor = 0;
        heroDanceTimer = 2.6;
        colonyAudio.play('levelup');
      }

      syncAcc += dt;
      if (syncAcc >= 1.5) {
        syncAcc = 0;
        syncEntities();
      }
      badgeAcc += dt;
      if (badgeAcc >= 0.08) {
        badgeAcc = 0;
        collectPlates();
      }

      // camera
      if (wasTitle && phaseRef.current !== 'title') {
        // leaving the title screen: glide in to the farm
        goalX = HOME_CAM.x;
        goalY = HOME_CAM.y;
        goalZoom = PLAY_ZOOM;
      }
      wasTitle = phaseRef.current === 'title';
      if (phaseRef.current === 'title') {
        goalZoom = 0.92;
        goalX = HOME_CAM.x + Math.sin(elapsed * 0.07) * 260;
        goalY = HOME_CAM.y - 40 + Math.cos(elapsed * 0.05) * 70;
      } else if (phaseRef.current === 'playing') {
        const panStep = (520 / Math.max(0.5, camZoom)) * simDt;
        let mx = 0;
        let my = 0;
        if (keysHeld.has('KeyW') || keysHeld.has('ArrowUp')) my -= 1;
        if (keysHeld.has('KeyS') || keysHeld.has('ArrowDown')) my += 1;
        if (keysHeld.has('KeyA') || keysHeld.has('ArrowLeft')) mx -= 1;
        if (keysHeld.has('KeyD') || keysHeld.has('ArrowRight')) mx += 1;
        if (mx || my) {
          goalX = clamp(goalX + mx * panStep, CAM_BOUNDS.l, CAM_BOUNDS.r);
          goalY = clamp(goalY + my * panStep, CAM_BOUNDS.t, CAM_BOUNDS.b);
        }
        if (keysHeld.has('Equal') || keysHeld.has('NumpadAdd')) goalZoom = clamp(goalZoom * (1 + simDt * 1.5), ZOOM_MIN, ZOOM_MAX);
        if (keysHeld.has('Minus') || keysHeld.has('NumpadSubtract')) goalZoom = clamp(goalZoom / (1 + simDt * 1.5), ZOOM_MIN, ZOOM_MAX);
      }
      const damp = 1 - Math.exp(-(phaseRef.current === 'title' ? 2 : 9) * dt);
      camX += (goalX - camX) * damp;
      camY += (goalY - camY) * damp;
      camZoom += (goalZoom - camZoom) * damp;
      const shakeAmt = cameraTrauma * cameraTrauma * 14;
      cameraTrauma = Math.max(0, cameraTrauma - dt * 2.2);
      shakeX = shakeAmt > 0.05 ? Math.sin(now * 0.07) * shakeAmt : 0;
      shakeY = shakeAmt > 0.05 ? Math.cos(now * 0.09) * shakeAmt : 0;

      if (phaseRef.current !== 'title') {
        updateHero(simDt, dt);
        updateWorkers(simDt);
      }
      for (const v of visuals.values()) {
        if (v.wobble > 0.005) v.wobble = Math.max(0, v.wobble - dt * 4.5);
        else v.wobble = 0;
      }
      for (const dv of dying) dv.t += simDt;
      dying = dying.filter((dv) => dv.t < (dv.kind === 'tree' ? 1.35 : 0.4));

      // --- draw ---
      const W = canvas.width;
      const H = canvas.height;
      const D = S() * dpr;
      const level = levelFor(D);
      if (level !== levelInUse) {
        levelInUse = level;
        sprites.trim(level);
      }
      sprites.beginFrame(isMobileDevice ? 8 : 12);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      const ox = W / 2 - (camX + shakeX) * D;
      const oy = H / 2 - (camY + shakeY) * D;
      const dX = (sx: number) => sx * D + ox;
      const dY = (sy: number) => sy * D + oy;
      const view = { l: (0 - ox) / D, t: (0 - oy) / D, r: (W - ox) / D, b: (H - oy) / D };
      const islandDef = ISLANDS[stateRef.current.activeIsland];

      // water, ground, surf
      ctx.setTransform(D, 0, 0, D, ox, oy);
      drawWater(ctx, view, elapsed, islandDef.waterHex);
      const terrain = ensureTerrain(stateRef.current.activeIsland);
      if (terrain) {
        const { l, t, r, b } = TERRAIN_BOUNDS;
        ctx.drawImage(terrain.canvas, l, t, r - l, b - t);
        drawFoam(ctx, terrain.waterline, elapsed, terrain.foamVisible);
      }

      const playing = phaseRef.current === 'playing';
      const nowMs = Date.now();
      const nextDrawn: Array<DrawnSprite | DrawnActor> = [];
      const nextFlat: DrawnSprite[] = [];

      if (terrain) {
        // hover cell
        if (playing && hoverCell && !buildModeRef.current) {
          const hx = hoverCell.gx;
          const hz = hoverCell.gz;
          const hy = getTerrainHeight(hx, hz);
          cellDiamond(ctx, isoX(hx, hz), isoY(hx, hz, hy));
          ctx.fillStyle = 'rgba(255,255,255,0.18)';
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = 'rgba(255,255,255,0.85)';
          ctx.stroke();
        }

        // flat layer: farm plots
        const flats = [...visuals.values()].filter((v) => v.flat).sort((a, b) => a.depth - b.depth);
        for (const v of flats) {
          const sx = isoX(v.x, v.z);
          const sy = isoY(v.x, v.z, v.y);
          if (sx < view.l - 140 || sx > view.r + 140 || sy < view.t - 120 || sy > view.b + 80) continue;
          const sp = sprites.get(v.spec, level);
          if (!sp) continue;
          const hovered = playing && v.id === hoveredEntityId;
          const pulse = hovered ? 1.03 + Math.sin(elapsed * 6.5) * 0.012 : 1;
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          const f = drawSpriteAt(sp, dX(sx), dY(sy), D, { wobble: v.wobble, scale: pulse, glow: hovered ? 9 : 0 });
          nextFlat.push({ type: 'entity', id: v.id, sprite: sp, X: dX(sx), Y: dY(sy), f, mirror: false });
          ctx.setTransform(D, 0, 0, D, ox, oy);
        }

        // soft shadows under everything that stands up
        ctx.setTransform(D, 0, 0, D, ox, oy);
        ctx.fillStyle = 'rgba(20, 40, 10, 0.22)';
        for (const v of visuals.values()) {
          if (v.flat || !v.natural) continue;
          const sx = isoX(v.x, v.z) + 6;
          const sy = isoY(v.x, v.z, v.y) + 2;
          if (sx < view.l - 120 || sx > view.r + 120 || sy < view.t - 60 || sy > view.b + 60) continue;
          const r = (v.ent.size === 'small' ? 0.55 : v.ent.size === 'large' ? 1.05 : 0.85) * (v.tree ? 1 : 0.9) * v.scale;
          ctx.beginPath();
          ctx.ellipse(sx, sy, r * HW * 1.45, r * HH * 1.45, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        const actorShadow = (x: number, z: number) => {
          const sx = isoX(x, z) + 3;
          const sy = isoY(x, z, getTerrainHeight(x, z)) + 1;
          ctx.beginPath();
          ctx.ellipse(sx, sy, 15, 7, 0, 0, Math.PI * 2);
          ctx.fill();
        };
        actorShadow(heroX, heroZ);
        for (const w of workers) if (w.state !== 'resting_lounger') actorShadow(w.x, w.z);

        // ground markers
        if (walkMarker) {
          const p = 1 - walkMarker.t / 0.7;
          drawRing(ctx, isoX(walkMarker.x, walkMarker.z), isoY(walkMarker.x, walkMarker.z, getTerrainHeight(walkMarker.x, walkMarker.z)), 0.3 + p * 0.25, '#ffe478', {
            alpha: 1 - p,
            width: 3,
          });
        }
        if (actionBeacon) {
          const pulse = 0.42 + Math.sin(elapsed * 7) * 0.05;
          drawRing(ctx, isoX(actionBeacon.x, actionBeacon.z), isoY(actionBeacon.x, actionBeacon.z, getTerrainHeight(actionBeacon.x, actionBeacon.z)), pulse, '#52ff8b', {
            width: 3,
            fill: 'rgba(82,255,139,0.18)',
          });
        }
        if (playing && focusedRole && focusedQueue.size > 0) {
          const col = focusedRole === 'lumberjack' ? '#ffb02e' : '#6fd0ff';
          for (const id of focusedQueue) {
            const v = visuals.get(id);
            if (!v) continue;
            const isStation = v.kind === 'lumberjack_hut' || v.kind === 'stonecutter_camp';
            const r = isStation ? 2.15 : v.ent.size === 'small' ? 0.62 : v.ent.size === 'large' ? 1.2 : 0.98;
            drawRing(ctx, isoX(v.cx, v.cz), isoY(v.cx, v.cz, v.y), r, col, { dash: 10, t: elapsed, width: 3 });
          }
        }
        if (playing && buildModeRef.current) {
          const kind = buildModeRef.current;
          const rot = buildRotRef.current;
          const { w, d } = getEffectiveFootprint(kind, rot);
          for (let ddx = 0; ddx < w; ddx += 1) {
            for (let ddz = 0; ddz < d; ddz += 1) {
              const cx = ghostLastGx + ddx;
              const cz = ghostLastGz + ddz;
              cellDiamond(ctx, isoX(cx, cz), isoY(cx, cz, getTerrainHeight(cx, cz)), 0.92, 0.92);
              ctx.fillStyle = ghostValid ? 'rgba(80,255,120,0.38)' : 'rgba(255,70,60,0.42)';
              ctx.fill();
              ctx.lineWidth = 1.6;
              ctx.strokeStyle = ghostValid ? 'rgba(220,255,220,0.9)' : 'rgba(255,220,210,0.9)';
              ctx.stroke();
            }
          }
        }

        // upright things, painted back to front
        type Item =
          | { depth: number; type: 'entity'; v: EntityVisual }
          | { depth: number; type: 'dying'; d: DyingVisual }
          | { depth: number; type: 'hero' }
          | { depth: number; type: 'worker'; w: WorkerVisual };
        const items: Item[] = [];
        for (const v of visuals.values()) if (!v.flat) items.push({ depth: v.depth, type: 'entity', v });
        for (const dv of dying) items.push({ depth: dv.v.depth, type: 'dying', d: dv });
        items.push({ depth: heroX + heroZ - 0.05, type: 'hero' });
        for (const w of workers) {
          const lying = w.state === 'resting_lounger';
          items.push({ depth: lying ? w.loungerX + w.loungerZ + 0.4 : w.x + w.z - 0.05, type: 'worker', w });
        }
        items.sort((a, b) => a.depth - b.depth);

        for (const it of items) {
          if (it.type === 'entity' || it.type === 'dying') {
            const v = it.type === 'entity' ? it.v : it.d.v;
            const sx = isoX(v.x, v.z);
            const sy = isoY(v.x, v.z, v.y);
            if (sx < view.l - 200 || sx > view.r + 200 || sy < view.t - 60 || sy > view.b + 260) continue;
            const sp = sprites.get(v.spec, level);
            if (!sp) continue;
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            if (it.type === 'dying') {
              const dv = it.d;
              if (dv.kind === 'tree') {
                const u = Math.min(1, dv.t / 1.1);
                const fall = u * u * (Math.PI / 2) * dv.dir;
                const alpha = dv.t > 1.0 ? Math.max(0, 1 - (dv.t - 1.0) / 0.35) : 1;
                drawSpriteAt(sp, dX(sx), dY(sy), D, { mirror: v.mirror, scale: v.scale, rot: fall, alpha });
              } else {
                const u = Math.min(1, dv.t / 0.35);
                drawSpriteAt(sp, dX(sx), dY(sy), D, { mirror: v.mirror, scale: v.scale * (1 + u * 0.15), squash: 1 - u, alpha: 1 - u * 0.6 });
              }
              continue;
            }
            const hovered = playing && v.id === hoveredEntityId;
            const pulse = hovered ? 1.04 + Math.sin(elapsed * 6.5) * 0.015 : 1;
            const sway = v.tree ? Math.sin(elapsed * 1.7 + v.sway) * 0.035 : 0;
            const f = drawSpriteAt(sp, dX(sx), dY(sy), D, {
              mirror: v.mirror,
              scale: v.scale * pulse,
              sway,
              wobble: v.wobble,
              glow: hovered ? 10 : 0,
            });
            nextDrawn.push({ type: 'entity', id: v.id, sprite: sp, X: dX(sx), Y: dY(sy), f, mirror: v.mirror });
          } else if (it.type === 'hero') {
            const gy = getTerrainHeight(heroX, heroZ);
            const sx = isoX(heroX, heroZ);
            const sy = isoY(heroX, heroZ, gy);
            const dance = heroDanceTimer > 0;
            const pose: ColonistPose = {
              variant: 'hero',
              front: heroFront,
              flip: heroFlip,
              walk: heroWalkPhase,
              moving: heroMoving,
              bob: dance ? Math.abs(Math.sin(elapsed * 9)) * 12 : heroMoving ? Math.abs(Math.sin(heroWalkPhase)) * 3 : Math.sin(elapsed * 2.4) * 0.6,
              swing: heroSwing,
              tool: heroTool,
              carry: 'none',
              cheer: dance ? 1 : 0,
              lounge: 0,
              eyesClosed: Math.sin(elapsed * 0.9) > 0.985,
            };
            ctx.setTransform(D, 0, 0, D, dX(sx), dY(sy));
            drawColonist(ctx, pose);
          } else {
            const w = it.w;
            const lying = w.state === 'resting_lounger';
            const px = lying ? w.loungerX : w.x;
            const pz = lying ? w.loungerZ : w.z;
            const gy = getTerrainHeight(px, pz) + (lying ? 0.26 : 0);
            const sx = isoX(px, pz);
            const sy = isoY(px, pz, gy);
            const pose: ColonistPose = {
              variant: w.role === 'lumberjack' ? 'lumberjack' : 'miner',
              front: lying ? true : w.front,
              flip: lying ? w.loungeFlip : w.flip,
              walk: w.walkPhase,
              moving: w.moving,
              bob: lying ? 0 : w.moving ? Math.abs(Math.sin(w.walkPhase)) * 2.6 : Math.sin(elapsed * 2.2 + w.homeX) * 0.5,
              swing: w.state === 'harvesting' ? w.swing : 0,
              tool: lying || w.carry !== 'none' ? 'none' : w.role === 'lumberjack' ? 'axe' : 'pick',
              carry: lying ? 'none' : w.carry,
              cheer: 0,
              lounge: lying ? w.loungeAngle : 0,
              eyesClosed: lying,
            };
            ctx.setTransform(D, 0, 0, D, dX(sx), dY(sy));
            drawColonist(ctx, pose);
            if (lying) drawSleepZs(ctx, 6, -48, elapsed);
            nextDrawn.push({ type: 'worker', id: w.id, X: dX(sx), Y: dY(sy), D });
          }
        }

        // effects above the objects
        ctx.setTransform(D, 0, 0, D, ox, oy);
        for (const v of visuals.values()) {
          const ent = v.ent;
          if (isUnderConstruction(ent)) {
            drawBadge(ctx, isoX(v.cx, v.cz), isoY(v.cx, v.cz, v.y + 2.9), elapsed + v.cx, '#ffd23a', 1.6);
          } else if (ent.kind === 'kitchen') {
            const status = kitchenStatusOf(ent.cookRecipeId, ent.cookStartedAt, nowMs);
            const rot = (ent.rotation ?? 0) as RotationStep;
            if (status === 'cooking') {
              const [lx, lz, ly] = KITCHEN_CHIMNEY;
              const [ox, oz] = localToWorld(lx, lz, rot);
              const wx = v.cx + ox;
              const wz = v.cz + oz;
              for (let i = 0; i < 3; i += 1) {
                const u = (elapsed * 0.45 + i / 3) % 1;
                drawSmokePuff(ctx, isoX(wx, wz) + u * 10, isoY(wx, wz, v.y + ly) - u * 40, 6 + u * 9, 0.9 * (1 - u), i + 1);
              }
            } else if (status === 'ready') {
              const [lx, lz] = KITCHEN_TABLE;
              const [ox, oz] = localToWorld(lx, lz, rot);
              const wx = v.cx + ox;
              const wz = v.cz + oz;
              drawBadge(ctx, isoX(wx, wz), isoY(wx, wz, v.y + 2.3), elapsed, '#ffd23a', 1.35);
            }
          } else if (ent.kind === 'plot' && cropStageOf(ent.cropId, ent.plantedAt, nowMs) === 3) {
            const t = elapsed * 3 + v.cx * 1.7 + v.cz;
            drawSparkle(ctx, isoX(v.cx, v.cz) + Math.sin(t * 0.5) * 18, isoY(v.cx, v.cz, v.y + 0.9) + Math.cos(t * 0.4) * 6, 7, t);
          }
        }
        // flying chips
        for (const p of particles) {
          if (!p.active) continue;
          p.life += dt;
          if (p.life >= p.maxLife) {
            p.active = false;
            continue;
          }
          p.vy -= 9.5 * dt;
          p.x += p.vx * dt;
          p.y = Math.max(getTerrainHeight(p.x, p.z) + 0.05, p.y + p.vy * dt);
          p.z += p.vz * dt;
          p.spin += p.vspin * dt;
          const life = 1 - p.life / p.maxLife;
          drawChip(ctx, isoX(p.x, p.z), isoY(p.x, p.z, p.y), p.size * (0.5 + life * 0.6), p.color, p.spin, p.kind);
        }

        // the building being placed, see-through and tinted
        if (playing && buildModeRef.current) {
          const kind = buildModeRef.current;
          const rot = buildRotRef.current;
          const [cx, cz] = entityCenter(ghostLastGx, ghostLastGz, kind, rot);
          const spec = ghostSpec(kind, rot);
          const tinted = sprites.tint(spec, level, ghostValid ? '#5dff7a' : '#ff4a3a');
          if (tinted) {
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            drawSpriteAt(tinted, dX(isoX(cx, cz)), dY(isoY(cx, cz, getTerrainHeight(cx, cz))), D, {
              alpha: 0.72 + Math.sin(elapsed * 6) * 0.1,
              mirror: rot % 2 === 1,
            });
          }
        }
      }

      // plates over trees and rocks, in screen pixels so they stay readable at any zoom
      if (terrain && plates.length > 0) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        const ui = dpr * clamp(0.9 + (camZoom - 1) * 0.12, 0.85, 1.1);
        for (const pl of plates) {
          const px = dX(isoX(pl.wx, pl.wz));
          const py = dY(isoY(pl.wx, pl.wz, pl.wy));
          if (px < -80 || px > W + 80 || py < -60 || py > H + 80) continue;
          drawResourcePlate(ctx, px, py, ui, pl);
        }
      }

      // sky life
      ctx.setTransform(D, 0, 0, D, ox, oy);
      for (const g of gulls) {
        const a = elapsed * g.speed + g.phase;
        const gx = Math.cos(a) * g.rx;
        const gy = g.cy + Math.sin(a) * g.ry;
        drawGull(ctx, gx, gy, elapsed * 9 + g.phase, 0.9, Math.sin(a) * Math.sign(g.speed) > 0);
      }
      const cl = levelFor(D * 0.9);
      if (cl !== cloudLevel || cloudSprites.length === 0) {
        cloudLevel = cl;
        cloudSprites = [1, 2, 3].map((s) => bakeCloud(s, cl));
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      for (const c of clouds) {
        c.x += c.v * simDt;
        if (c.x > 1700) c.x = -1700;
        const sp = cloudSprites[(c.seed - 1) % cloudSprites.length];
        drawSpriteAt(sp, dX(c.x), dY(c.y), D, { scale: c.s, alpha: 0.92 });
      }

      drawnList = nextDrawn;
      drawnFlat = nextFlat;
      frameId = requestAnimationFrame(frame);
    }
    frameId = requestAnimationFrame(frame);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearHeld);
      sprites.clear();
      terrains.clear();
      apiRef.current = null;
    };
  }, []);

  return <div ref={mountRef} data-testid="island-viewport" className="fixed inset-0 w-full h-full z-0 cursor-pointer touch-none" />;
});
