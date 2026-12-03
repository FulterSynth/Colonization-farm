import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { Modals } from './components/Modals';
import { AuthScreen } from './components/AuthScreen';
import { DailyBonusModal } from './components/DailyBonusModal';
import { LevelUpModal } from './components/LevelUpModal';
import { QuestBubbles, QuestWindow } from './components/QuestPanel';
import { RewardFxLayer, spawnRewardsForDelta } from './components/RewardFx';
import { colonyAudio } from './game/audio';
import {
  adminCollectAllStations,
  adminCompleteAllWorkers,
  adminFillStationPiles,
  adminGrantAllBuildingsToStorage,
  adminGrantResources,
  adminInstantGrowAllCrops,
  adminLevelUp,
  adminUnlockAllIslands,
  claimDailyBonus,
  claimQuest,
  clearStationQueue,
  collectCooking,
  collectStationStorage,
  createInitialState,
  eatFood,
  getActiveIsland,
  getDailyBonusDay,
  getEnergy,
  isCookReady,
  NO_ENERGY_TOAST,
  refillEnergyWithRubies,
  speedUpCooking,
  startCooking,
  hammerConstruction,
  harvestPlot,
  isAdminPlayerName,
  isCropReady,
  isEntityOnLockedCliff,
  isNaturalResource,
  isNaturalRock,
  isNaturalTree,
  isUnderConstruction,
  isWorkerStation,
  moveBuilding,
  placeBuilding,
  placeStoredBuilding,
  plantCrop,
  queueResourceForWorker,
  sellBuilding,
  sellResource,
  speedUpCrop,
  speedUpWorker,
  storeBuilding,
  tickWorkers,
} from './game/engine';
import { getEntityFootprintCenter } from './game/pathfinding';
import {
  clearLegacyColonyState,
  loadColonyState,
  loadLegacyColonyState,
  saveColonyState,
  setActiveSaveSlot,
} from './game/storage';
import { getSessionAccount, logout, type StoredAccount } from './game/auth';
import { getActiveQuests, isQuestComplete } from './game/quests';
import { RESOURCE_META } from './game/catalog';
import {
  IslandViewport,
  type FloatingPopup,
  type IslandViewportHandle,
  type QueueBadgeProjection,
} from './game/three/IslandViewport';
import type {
  ActiveModal,
  ActiveToolMode,
  ColonyState,
  CropId,
  EntityKind,
  FoodId,
  GameFeedbackEvent,
  HeroQueuedTask,
  ResourceKey,
  RotationStep,
} from './game/types';

export function App() {
  // The account that stayed logged in on this browser (accounts are browser-local, see game/auth.ts)
  const [account, setAccount] = useState<StoredAccount | null>(() => {
    const acc = getSessionAccount();
    setActiveSaveSlot(acc?.id ?? null);
    return acc;
  });
  const [gameState, setGameState] = useState<ColonyState>(() => {
    const acc = getSessionAccount();
    const loaded = acc ? loadColonyState() : null;
    return loaded ?? createInitialState('Колоніст');
  });
  const [phase, setPhase] = useState<'title' | 'playing' | 'paused'>('title');
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [activeTool, setActiveTool] = useState<ActiveToolMode>('none');
  const [buildModeKind, setBuildModeKind] = useState<EntityKind | null>(null);
  const [buildModeSource, setBuildModeSource] = useState<'buy' | 'stored' | 'move' | null>(null);
  const [movingEntityId, setMovingEntityId] = useState<string | null>(null);
  const [buildRotation, setBuildRotation] = useState<RotationStep>(0);
  const [focusedStationId, setFocusedStationId] = useState<string | null>(null);
  const [selectedWorkerStationId, setSelectedWorkerStationId] = useState<string | null>(null);
  const [seedPickerPlotId, setSeedPickerPlotId] = useState<string | null>(null);
  const [growingPlotId, setGrowingPlotId] = useState<string | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [focusedKitchenId, setFocusedKitchenId] = useState<string | null>(null);
  const [openQuestId, setOpenQuestId] = useState<string | null>(null);
  const [dailyDay, setDailyDay] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [popups, setPopups] = useState<FloatingPopup[]>([]);
  const [queueBadges, setQueueBadges] = useState<QueueBadgeProjection[]>([]);
  const [now, setNow] = useState<number>(() => Date.now());
  const [exportingZip, setExportingZip] = useState(false);
  const [levelUp, setLevelUp] = useState<{ level: number; gained: number } | null>(null);
  const [muted, setMuted] = useState(() => colonyAudio.isMuted());
  const lastPointerRef = useRef<{ x: number; y: number; t: number }>({ x: 0, y: 0, t: 0 });

  // Remember the last click so rewards from UI actions (selling, collecting) fly out of the button
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      lastPointerRef.current = { x: e.clientX, y: e.clientY, t: performance.now() };
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, []);

  const viewportRef = useRef<IslandViewportHandle | null>(null);
  const stateRef = useRef(gameState);
  stateRef.current = gameState;
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg?: string) => {
    if (!msg) return;
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  const applyEngineResult = useCallback(
    (res: {
      state: ColonyState;
      changed: boolean;
      events: GameFeedbackEvent[];
      toast?: string;
    }) => {
      const prev = stateRef.current;
      if (res.changed) {
        setGameState(res.state);
        saveColonyState(res.state);

        // Flying reward icons: from the button just clicked, or from the object on the island
        const recentClick = performance.now() - lastPointerRef.current.t < 400;
        const ev = res.events[0];
        const projected = ev ? viewportRef.current?.projectGridToScreen(ev.gx, ev.gz) : null;
        const origin = recentClick
          ? lastPointerRef.current
          : (projected ?? { x: window.innerWidth / 2, y: window.innerHeight / 2 });
        spawnRewardsForDelta(prev, res.state, origin);

        if (res.state.level > prev.level) {
          const gained = res.state.level - prev.level;
          window.setTimeout(() => {
            setLevelUp({ level: res.state.level, gained });
            colonyAudio.play('levelup');
          }, 900);
        }
        playEventSound(res, prev);
      } else if (res.toast) {
        colonyAudio.play('error');
        if (res.toast === NO_ENERGY_TOAST) setActiveModal('energy');
      }
      if (res.events.length > 0) {
        viewportRef.current?.triggerFeedbackBurst(res.events);
      }
      if (res.toast) {
        showToast(res.toast);
      }
      if (res.changed) {
        const justDone = getActiveQuests(res.state).find(
          (q) => isQuestComplete(res.state, q) && prev.quests.baselines[q.id] && !isQuestComplete(prev, q),
        );
        if (justDone) {
          window.setTimeout(() => colonyAudio.play('chest'), 350);
          showToast(`Завдання «${justDone.title}» виконано! Забери нагороду ліворуч.`);
        }
      }
    },
    [showToast],
  );

  // 1-second UI clock + real-time 15-minute worker harvest ticker
  useEffect(() => {
    if (phase !== 'playing') return;
    const timer = window.setInterval(() => {
      const t = Date.now();
      setNow(t);
      const res = tickWorkers(stateRef.current, t);
      if (res.changed) {
        applyEngineResult(res);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [phase, applyEngineResult]);

  // Keyboard shortcuts (Esc to cancel/close, R to rotate building)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.code === 'Escape') {
        if (profileOpen) setProfileOpen(false);
        else if (openQuestId) setOpenQuestId(null);
        else if (activeModal) setActiveModal(null);
        else if (focusedKitchenId) setFocusedKitchenId(null);
        else if (seedPickerPlotId) setSeedPickerPlotId(null);
        else if (growingPlotId) setGrowingPlotId(null);
        else if (buildModeKind) {
          setBuildModeKind(null);
          setBuildModeSource(null);
          setMovingEntityId(null);
        } else if (activeTool !== 'none') setActiveTool('none');
        else if (focusedStationId) setFocusedStationId(null);
        else if (selectedWorkerStationId) setSelectedWorkerStationId(null);
      } else if (e.code === 'KeyR' && buildModeKind) {
        setBuildRotation((r) => ((r + 1) % 4) as RotationStep);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    profileOpen,
    openQuestId,
    focusedKitchenId,
    activeModal,
    seedPickerPlotId,
    growingPlotId,
    buildModeKind,
    activeTool,
    focusedStationId,
    selectedWorkerStationId,
  ]);

  const handlePopupsSpawn = useCallback((incoming: FloatingPopup[]) => {
    setPopups((prev) => [...prev.slice(-10), ...incoming]);
    window.setTimeout(() => {
      const ids = new Set(incoming.map((i) => i.id));
      setPopups((prev) => prev.filter((p) => !ids.has(p.id)));
    }, 1400);
  }, []);

  // Tells the CSS which tool cursor to show over the island
  useEffect(() => {
    document.body.dataset.tool = buildModeKind ? 'build' : activeTool;
  }, [activeTool, buildModeKind]);

  const handleToggleMute = useCallback(() => {
    setMuted(colonyAudio.toggleMute());
  }, []);

  const resetUi = useCallback(() => {
    setActiveModal(null);
    setActiveTool('none');
    setBuildModeKind(null);
    setBuildModeSource(null);
    setMovingEntityId(null);
    setFocusedStationId(null);
    setSelectedWorkerStationId(null);
    setSeedPickerPlotId(null);
    setGrowingPlotId(null);
    setFocusedKitchenId(null);
    setOpenQuestId(null);
    setProfileOpen(false);
    setLevelUp(null);
  }, []);

  /** Loads the account's own island (or starts a new one) and enters the game */
  const enterGame = useCallback(
    (acc: StoredAccount) => {
      setActiveSaveSlot(acc.id);
      let st = loadColonyState();
      if (!st) {
        // The pre-accounts save of this browser goes to the first account that logs in
        const legacy = loadLegacyColonyState();
        if (legacy) {
          st = legacy;
          clearLegacyColonyState();
        } else {
          st = createInitialState(acc.nick);
        }
      }
      st = { ...st, playerName: acc.nick };
      saveColonyState(st);
      stateRef.current = st;
      setGameState(st);
      setAccount(acc);
      resetUi();
      setPhase('playing');
      const tickRes = tickWorkers(st, Date.now());
      if (tickRes.changed) applyEngineResult(tickRes);
      setDailyDay(getDailyBonusDay(stateRef.current));
    },
    [applyEngineResult, resetUi],
  );

  const handleLogout = useCallback(() => {
    if (account) saveColonyState(stateRef.current);
    logout();
    setActiveSaveSlot(null);
    setAccount(null);
    resetUi();
    setDailyDay(null);
    const fresh = createInitialState('Колоніст');
    stateRef.current = fresh;
    setGameState(fresh);
    setPhase('title');
  }, [account, resetUi]);

  /** Out of energy: say so and show the energy window instead of sending the hero */
  const ensureEnergy = useCallback((): boolean => {
    if (getEnergy(stateRef.current) >= 1) return true;
    colonyAudio.play('error');
    showToast(NO_ENERGY_TOAST);
    setActiveModal('energy');
    return false;
  }, [showToast]);

  const handleSelectTool = useCallback(
    (tool: ActiveToolMode) => {
      setFocusedStationId(null);
      setFocusedKitchenId(null);
      setSelectedWorkerStationId(null);
      setSeedPickerPlotId(null);
      setGrowingPlotId(null);
      setMovingEntityId(null);

      if (tool === 'dig') {
        setActiveTool('dig');
        setBuildModeKind('plot');
        setBuildModeSource('buy');
        setBuildRotation(0);
        showToast('Оберіть вільну ділянку землі, щоб вскопати грядку (2×2)!');
        return;
      }

      setBuildModeKind(null);
      setBuildModeSource(null);
      setActiveTool(tool);
    },
    [showToast],
  );

  const handleStartBuild = useCallback((kind: EntityKind) => {
    setActiveModal(null);
    setFocusedKitchenId(null);
    setActiveTool('none');
    setFocusedStationId(null);
    setSelectedWorkerStationId(null);
    setSeedPickerPlotId(null);
    setGrowingPlotId(null);
    setMovingEntityId(null);
    setBuildModeKind(kind);
    setBuildModeSource('buy');
    setBuildRotation(0);
  }, []);

  const handleStartPlaceStored = useCallback((kind: EntityKind) => {
    setActiveModal(null);
    setActiveTool('none');
    setFocusedStationId(null);
    setSelectedWorkerStationId(null);
    setSeedPickerPlotId(null);
    setGrowingPlotId(null);
    setMovingEntityId(null);
    setBuildModeKind(kind);
    setBuildModeSource('stored');
    setBuildRotation(0);
  }, []);

  const handleCancelBuild = useCallback(() => {
    setBuildModeKind(null);
    setBuildModeSource(null);
    setMovingEntityId(null);
    if (activeTool === 'dig') setActiveTool('none');
  }, [activeTool]);

  const handleRotateBuild = useCallback(() => {
    setBuildRotation((r) => ((r + 1) % 4) as RotationStep);
  }, []);

  const handleTileBuildClick = useCallback(
    (gx: number, gz: number) => {
      if (!buildModeKind || !buildModeSource) return;

      if (buildModeSource === 'move' && movingEntityId) {
        const res = moveBuilding(stateRef.current, movingEntityId, gx, gz, buildRotation);
        applyEngineResult(res);
        if (res.changed) {
          setBuildModeKind(null);
          setBuildModeSource(null);
          setMovingEntityId(null);
          setActiveTool('none');
        }
        return;
      }

      // Walk-Before-Action for digging plots or placing new/stored stations!
      const actionKind =
        buildModeKind === 'plot' && buildModeSource === 'buy'
          ? 'dig'
          : buildModeSource === 'stored'
            ? 'place_stored'
            : 'build';
      if (actionKind === 'dig' && !ensureEnergy()) return;
      const center = getEntityFootprintCenter(gx, gz, buildModeKind, buildRotation);

      viewportRef.current?.enqueueHeroTask({
        id: `hero_${Date.now()}_${Math.random()}`,
        actionKind,
        targetX: center.x,
        targetZ: center.z,
        standOnTarget: buildModeKind === 'plot',
        gx,
        gz,
        buildKind: buildModeKind,
        rotation: buildRotation,
      });

      if (buildModeSource !== 'buy' || buildModeKind !== 'plot') {
        setBuildModeKind(null);
        setBuildModeSource(null);
      }
    },
    [buildModeKind, buildModeSource, movingEntityId, buildRotation, applyEngineResult, ensureEnergy],
  );

  const handleHeroTaskArrive = useCallback(
    (task: HeroQueuedTask) => {
      const cur = stateRef.current;
      const t = Date.now();

      if (task.actionKind === 'dig' && typeof task.gx === 'number' && typeof task.gz === 'number') {
        applyEngineResult(placeBuilding(cur, 'plot', task.gx, task.gz, task.rotation ?? 0));
      } else if (
        task.actionKind === 'build' &&
        task.buildKind &&
        typeof task.gx === 'number' &&
        typeof task.gz === 'number'
      ) {
        applyEngineResult(
          placeBuilding(cur, task.buildKind, task.gx, task.gz, task.rotation ?? 0),
        );
      } else if (
        task.actionKind === 'place_stored' &&
        task.buildKind &&
        typeof task.gx === 'number' &&
        typeof task.gz === 'number'
      ) {
        applyEngineResult(
          placeStoredBuilding(cur, task.buildKind, task.gx, task.gz, task.rotation ?? 0),
        );
      } else if (task.actionKind === 'hammer' && task.targetEntityId) {
        applyEngineResult(hammerConstruction(cur, task.targetEntityId));
      } else if (task.actionKind === 'harvest' && task.targetEntityId) {
        applyEngineResult(harvestPlot(cur, task.targetEntityId, t));
      } else if (task.actionKind === 'plant' && task.targetEntityId && task.cropId) {
        applyEngineResult(plantCrop(cur, task.targetEntityId, task.cropId, t));
      } else if (task.actionKind === 'collect' && task.targetEntityId) {
        applyEngineResult(collectStationStorage(cur, task.targetEntityId, t));
      }
    },
    [applyEngineResult],
  );

  const handleEntityClick = useCallback(
    (entityId: string) => {
      const cur = stateRef.current;
      const island = getActiveIsland(cur);
      const ent = island.entities.find((e) => e.id === entityId);
      if (!ent) return;

      // If a Worker Yard Building Window is open:
      // ONLY allow clicking matching wild trees (for Lumberjack) or rocks (for Stonecutter) to queue them!
      // Clicking any other unrelated building/plot is ignored so nothing extra is accidentally triggered!
      if (focusedStationId) {
        const focusedStation = island.entities.find((e) => e.id === focusedStationId);
        if (focusedStation && isNaturalResource(ent.kind)) {
          const matches =
            (focusedStation.kind === 'lumberjack_hut' && isNaturalTree(ent.kind)) ||
            (focusedStation.kind === 'stonecutter_camp' && isNaturalRock(ent.kind));
          if (matches) {
            applyEngineResult(queueResourceForWorker(cur, ent.id, Date.now(), focusedStation.id));
          }
        }
        return;
      }

      // If a worker timer card, growing crop card or kitchen is open, ignore accidental taps on other entities
      if (selectedWorkerStationId || growingPlotId || focusedKitchenId) {
        return;
      }

      // Tool modes: Move / Sell / Store
      if (activeTool === 'move') {
        if (isNaturalResource(ent.kind)) {
          showToast('Природні дерева та каміння не можна переміщати.');
          return;
        }
        setMovingEntityId(ent.id);
        setBuildModeKind(ent.kind);
        setBuildModeSource('move');
        setBuildRotation(ent.rotation ?? 0);
        return;
      }

      if (activeTool === 'sell') {
        applyEngineResult(sellBuilding(cur, ent.id));
        return;
      }

      if (activeTool === 'store') {
        applyEngineResult(storeBuilding(cur, ent.id));
        return;
      }

      // Locked upper cliff objects
      if (isEntityOnLockedCliff(ent)) {
        showToast('Верхня скеля поки що недоступна — сюди ще немає підйому.');
        return;
      }

      // Under construction scaffolding -> Hero walks over and hammers!
      if (isUnderConstruction(ent)) {
        if (!ensureEnergy()) return;
        const center = getEntityFootprintCenter(ent.gx, ent.gz, ent.kind, ent.rotation ?? 0, ent.size);
        viewportRef.current?.enqueueHeroTask({
          id: `hammer_${Date.now()}_${Math.random()}`,
          actionKind: 'hammer',
          targetX: center.x,
          targetZ: center.z,
          targetEntityId: ent.id,
        });
        return;
      }

      // Worker Dirt Work Yards -> Open Building Window (piles 3/3 + lounger status + queue)!
      if (isWorkerStation(ent.kind)) {
        setSelectedWorkerStationId(null);
        setGrowingPlotId(null);
        setFocusedStationId(ent.id);
        return;
      }

      // Field Kitchen -> collect a ready dish right away, otherwise open the kitchen window
      if (ent.kind === 'kitchen') {
        if (isCookReady(ent, Date.now())) {
          applyEngineResult(collectCooking(cur, ent.id, Date.now()));
        } else {
          setFocusedKitchenId(ent.id);
        }
        return;
      }

      // Natural Trees & Rocks -> Queue directly for Lumberjack / Stonecutter
      if (isNaturalResource(ent.kind)) {
        applyEngineResult(queueResourceForWorker(cur, ent.id, Date.now()));
        return;
      }

      // Farm Plots -> Harvest ripe wheat, open Seed Shop on empty plot, or show countdown
      if (ent.kind === 'plot') {
        if (!ent.cropId) {
          setSeedPickerPlotId(ent.id);
        } else if (isCropReady(ent, Date.now())) {
          if (!ensureEnergy()) return;
          const center = getEntityFootprintCenter(ent.gx, ent.gz, ent.kind, ent.rotation ?? 0);
          viewportRef.current?.enqueueHeroTask({
            id: `harvest_${Date.now()}_${Math.random()}`,
            actionKind: 'harvest',
            targetX: center.x,
            targetZ: center.z,
            standOnTarget: true,
            targetEntityId: ent.id,
          });
        } else {
          setGrowingPlotId(ent.id);
        }
      }
    },
    [
      activeTool,
      focusedStationId,
      selectedWorkerStationId,
      growingPlotId,
      focusedKitchenId,
      applyEngineResult,
      showToast,
      ensureEnergy,
    ],
  );

  const handleWorkerClick = useCallback(
    (stationId: string) => {
      if (activeTool !== 'none' || buildModeKind) return;
      if (focusedStationId) return;
      setGrowingPlotId(null);
      setSelectedWorkerStationId(stationId);
    },
    [activeTool, buildModeKind, focusedStationId],
  );

  const handlePlantSeedFromShop = useCallback((plotId: string, cropId: CropId) => {
    setSeedPickerPlotId(null);
    const island = getActiveIsland(stateRef.current);
    const plot = island.entities.find((e) => e.id === plotId);
    if (!plot) return;
    const center = getEntityFootprintCenter(plot.gx, plot.gz, plot.kind, plot.rotation ?? 0);
    viewportRef.current?.enqueueHeroTask({
      id: `plant_${Date.now()}_${Math.random()}`,
      actionKind: 'plant',
      targetX: center.x,
      targetZ: center.z,
      standOnTarget: true,
      targetEntityId: plotId,
      cropId,
    });
  }, []);

  const handleCollectStation = useCallback(
    (stationId: string) => {
      applyEngineResult(collectStationStorage(stateRef.current, stationId, Date.now()));
    },
    [applyEngineResult],
  );

  const handleExportZip = useCallback(async () => {
    if (!isAdminPlayerName(stateRef.current.playerName)) {
      showToast('Завантаження GitHub ZIP доступне лише для нікнейму Fulter.');
      return;
    }
    if (exportingZip) return;
    setExportingZip(true);
    try {
      const nick = encodeURIComponent(stateRef.current.playerName);
      const res = await fetch(`/api/export-github-zip?nick=${nick}`);
      if (!res.ok) {
        showToast('Помилка формування ZIP-архіву (доступ тільки для Fulter).');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'ostriv-kolonistiv-github.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('GitHub ZIP-архів успішно завантажено!');
    } catch {
      showToast('Не вдалося завантажити ZIP-архів.');
    } finally {
      setExportingZip(false);
    }
  }, [exportingZip, showToast]);

  const handleAdminAction = useCallback(
    (
      action:
        | 'resources'
        | 'grow_crops'
        | 'complete_workers'
        | 'fill_piles'
        | 'collect_all_stations'
        | 'unlock_islands'
        | 'all_buildings'
        | 'level_up'
        | 'export_zip',
    ) => {
      const cur = stateRef.current;
      switch (action) {
        case 'resources':
          applyEngineResult(adminGrantResources(cur));
          break;
        case 'grow_crops':
          applyEngineResult(adminInstantGrowAllCrops(cur));
          break;
        case 'complete_workers':
          applyEngineResult(adminCompleteAllWorkers(cur));
          break;
        case 'fill_piles':
          applyEngineResult(adminFillStationPiles(cur));
          setActiveModal(null);
          break;
        case 'collect_all_stations':
          applyEngineResult(adminCollectAllStations(cur));
          break;
        case 'unlock_islands':
          applyEngineResult(adminUnlockAllIslands(cur));
          break;
        case 'all_buildings':
          applyEngineResult(adminGrantAllBuildingsToStorage(cur));
          break;
        case 'level_up':
          applyEngineResult(adminLevelUp(cur));
          break;
        case 'export_zip':
          void handleExportZip();
          break;
      }
    },
    [applyEngineResult, handleExportZip],
  );

  // Requirement #1: When ANY building/worker/crop window is open, ground clicks are blocked!
  const anyFullModalOpen = Boolean(
    activeModal || seedPickerPlotId || profileOpen || levelUp || openQuestId || dailyDay !== null,
  );
  const anyBuildingWindowOpen = Boolean(
    focusedStationId || selectedWorkerStationId || growingPlotId || focusedKitchenId,
  );

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#1581bf]">
      <IslandViewport
        ref={viewportRef}
        gameState={gameState}
        phase={phase}
        buildModeKind={buildModeKind}
        buildRotation={buildRotation}
        ignoreEntityId={movingEntityId}
        focusedStationId={focusedStationId}
        suppressHeroWalk={activeTool !== 'none' || Boolean(buildModeKind)}
        blockGroundClicks={anyBuildingWindowOpen}
        blockAllCanvasClicks={anyFullModalOpen}
        onRotateBuild={handleRotateBuild}
        onEntityClick={handleEntityClick}
        onWorkerClick={handleWorkerClick}
        onTileBuildClick={handleTileBuildClick}
        onHeroTaskArrive={handleHeroTaskArrive}
        onLockedCliffClick={() =>
          showToast('Верхня скеля поки що недоступна — сюди ще немає підйому.')
        }
        onPopupsSpawn={handlePopupsSpawn}
        onQueueBadgesChange={setQueueBadges}
      />

      {phase === 'title' && (
        <AuthScreen
          sessionAccount={account}
          onAuthed={(acc) => enterGame(acc)}
          onContinue={() => account && enterGame(account)}
          onSwitchAccount={handleLogout}
        />
      )}

      {phase === 'playing' && (
        <>
          <GameHud
            state={gameState}
            now={now}
            activeTool={activeTool}
            buildModeKind={buildModeKind}
            buildModeSource={buildModeSource}
            focusedStationId={focusedStationId}
            selectedWorkerStationId={selectedWorkerStationId}
            seedPickerPlotId={seedPickerPlotId}
            growingPlotId={growingPlotId}
            toast={toast}
            popups={popups}
            queueBadges={queueBadges}
            exportingZip={exportingZip}
            onSelectTool={handleSelectTool}
            onOpenModal={(m) => {
              setFocusedStationId(null);
              setFocusedKitchenId(null);
              setSelectedWorkerStationId(null);
              setGrowingPlotId(null);
              setSeedPickerPlotId(null);
              setBuildModeKind(null);
              setBuildModeSource(null);
              setActiveTool('none');
              setActiveModal(m);
            }}
            onExportZip={() => void handleExportZip()}
            onCancelBuild={handleCancelBuild}
            onRotateBuild={handleRotateBuild}
            onCloseStationFocus={() => setFocusedStationId(null)}
            onClearStationQueue={(id) => applyEngineResult(clearStationQueue(stateRef.current, id))}
            onCollectStation={handleCollectStation}
            onCloseWorkerTimer={() => setSelectedWorkerStationId(null)}
            onSpeedUpWorker={(id) => applyEngineResult(speedUpWorker(stateRef.current, id))}
            onCloseSeedPicker={() => setSeedPickerPlotId(null)}
            onPlantSeedFromShop={handlePlantSeedFromShop}
            onCloseGrowingPlot={() => setGrowingPlotId(null)}
            onSpeedUpCrop={(id) => {
              applyEngineResult(speedUpCrop(stateRef.current, id));
              setGrowingPlotId(null);
            }}
            onEditName={() => setProfileOpen(true)}
            focusedKitchenId={focusedKitchenId}
            onCloseKitchen={() => setFocusedKitchenId(null)}
            onStartCooking={(id: string, recipeId: FoodId) => {
              const res = startCooking(stateRef.current, id, recipeId, Date.now());
              applyEngineResult(res);
              if (res.changed) setFocusedKitchenId(null);
            }}
            onCollectCooking={(id) => {
              applyEngineResult(collectCooking(stateRef.current, id, Date.now()));
              setFocusedKitchenId(null);
            }}
            onSpeedUpCooking={(id) => applyEngineResult(speedUpCooking(stateRef.current, id, Date.now()))}
            muted={muted}
            onToggleMute={handleToggleMute}
          />

          <QuestBubbles state={gameState} onOpen={setOpenQuestId} />

          {openQuestId && (
            <QuestWindow
              state={gameState}
              questId={openQuestId}
              onClose={() => setOpenQuestId(null)}
              onClaim={(id) => {
                applyEngineResult(claimQuest(stateRef.current, id));
                setOpenQuestId(null);
              }}
            />
          )}

          {dailyDay !== null && !levelUp && (
            <DailyBonusModal
              day={dailyDay}
              onClaim={() => {
                applyEngineResult(claimDailyBonus(stateRef.current));
                colonyAudio.play('chest');
                setDailyDay(null);
              }}
            />
          )}

          <RewardFxLayer />

          {levelUp && (
            <LevelUpModal
              level={levelUp.level}
              levelsGained={levelUp.gained}
              onClose={() => setLevelUp(null)}
            />
          )}

          <Modals
            modal={activeModal}
            state={gameState}
            exportingZip={exportingZip}
            onClose={() => setActiveModal(null)}
            onStartBuild={handleStartBuild}
            onStartPlaceStored={handleStartPlaceStored}
            onSellResource={(key: ResourceKey, qty: number) =>
              applyEngineResult(sellResource(stateRef.current, key, qty))
            }
            onEatFood={(key: ResourceKey) => applyEngineResult(eatFood(stateRef.current, key))}
            onRefillEnergy={() => applyEngineResult(refillEnergyWithRubies(stateRef.current))}
            now={now}
            onAdminAction={handleAdminAction}
          />

          {/* Profile: who is playing + log out */}
          {profileOpen && (
            <div
              data-testid="profile-modal"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => setProfileOpen(false)}
              className="fixed inset-0 z-40 flex items-center justify-center bg-[#140a03]/60 p-4 select-none fade-in"
            >
              <div onClick={(e) => e.stopPropagation()} className="w-full max-w-xs wood-frame wood-frame-sm pop-in">
                <div className="parchment p-4 text-[#3b210d]">
                  <div className="text-xs font-bold text-[#8a6a3e]">Колоніст</div>
                  <div className="text-xl font-black leading-tight">{gameState.playerName}</div>
                  <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px] font-bold text-[#6e4a22]">
                    <span>Рівень: {gameState.level}</span>
                    <span>Врожаїв: {gameState.stats.cropsHarvested}</span>
                    <span>Дерев: {gameState.stats.treesChopped}</span>
                    <span>Каменів: {gameState.stats.rocksMined}</span>
                    <span>Завдань: {gameState.quests.claimed.length}</span>
                    <span>Страв: {gameState.counters.cook ?? 0}</span>
                  </div>
                  <p className="mt-2 text-[10.5px] font-semibold text-[#8a6a3e] leading-snug">
                    Прогрес зберігається автоматично в цьому браузері.
                  </p>
                  <div className="mt-3 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setProfileOpen(false)}
                      className="jelly jelly-wood px-3.5 py-1.5 text-xs"
                    >
                      Закрити
                    </button>
                    <button
                      type="button"
                      data-testid="profile-logout"
                      onClick={handleLogout}
                      className="jelly jelly-red px-3.5 py-1.5 text-xs"
                    >
                      Вийти
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </main>
  );
}

export default App;

/** Picks a short sound effect for an engine result (best-effort heuristics on its events). */
function playEventSound(
  res: { state: ColonyState; events: GameFeedbackEvent[] },
  prev: ColonyState,
): void {
  const texts = res.events.map((e) => e.text).join(' ');
  const gotCrop = (Object.keys(RESOURCE_META) as ResourceKey[]).some(
    (k) => RESOURCE_META[k].kind !== 'material' && (res.state.resources[k] ?? 0) > (prev.resources[k] ?? 0),
  );
  if (gotCrop) {
    colonyAudio.play('harvest');
  } else if (/Посіяно/.test(texts)) {
    colonyAudio.play('plant');
  } else if (/Побудовано|готова|Закладено|Виставлено|Будівництво/.test(texts)) {
    colonyAudio.play('build');
  } else if (res.events.some((e) => e.tone === 'wood')) {
    colonyAudio.play('chop');
  } else if (res.events.some((e) => e.tone === 'stone')) {
    colonyAudio.play('mine');
  } else if (res.events.length > 0) {
    colonyAudio.play('pop');
  }
}
