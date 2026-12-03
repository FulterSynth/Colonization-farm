import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { Modals } from './components/Modals';
import { AuthScreen } from './components/AuthScreen';
import { OnlineModal, type OnlineTab, type VisitTarget } from './components/OnlineModal';
import { VisitHud } from './components/VisitHud';
import { DailyBonusModal } from './components/DailyBonusModal';
import { LevelUpModal } from './components/LevelUpModal';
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
  applyNeighbourHelp,
  claimDailyBonus,
  neighbourHelpKind,
  neighbourHelpsLeft,
  rewardNeighbourHelp,
  clearStationQueue,
  collectCooking,
  collectStationStorage,
  createInitialState,
  getActiveIsland,
  getDailyBonusDay,
  isCookReady,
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
  parseColonyState,
  saveColonyState,
  savedAtOf,
  setActiveSaveSlot,
  setSaveListener,
} from './game/storage';
import {
  clearInboxEntries,
  cloudLogout,
  cloudSaver,
  fetchIslandSnapshot,
  getStoredSession,
  sendNeighbourHelp,
  watchHelpInbox,
  loadAccountSave,
  rememberLastNick,
  resumeCloudSession,
  type PlayerAccount,
} from './online/cloud';
import { trackEvent } from './online/firebase';
import { isDecorKind, RESOURCE_META } from './game/catalog';
import {
  IslandViewport,
  type FloatingPopup,
  type IslandViewportHandle,
} from './game/iso/IsoViewport';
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
  // The account that stayed logged in on this browser (online account, or browser-only fallback)
  const [account, setAccount] = useState<PlayerAccount | null>(() => {
    const acc = getStoredSession();
    setActiveSaveSlot(acc?.slot ?? null);
    return acc;
  });
  // Title-screen backdrop: this browser's copy of the island
  const [gameState, setGameState] = useState<ColonyState>(() => {
    const loaded = getStoredSession() ? loadColonyState() : null;
    return loaded ?? createInitialState('Колоніст');
  });
  const [authNotice, setAuthNotice] = useState<string | null>(null);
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
  const [onlineTab, setOnlineTab] = useState<OnlineTab | null>(null);
  // Visiting a neighbour: their island is shown instead of ours (ours keeps working meanwhile)
  const [visit, setVisit] = useState<{
    uid: string;
    nick: string;
    level: number;
    state: ColonyState;
    helped: string[];
  } | null>(null);
  const visitRef = useRef(visit);
  visitRef.current = visit;
  const [focusedKitchenId, setFocusedKitchenId] = useState<string | null>(null);
  const [dailyDay, setDailyDay] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [popups, setPopups] = useState<FloatingPopup[]>([]);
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
    (
      res: {
        state: ColonyState;
        changed: boolean;
        events: GameFeedbackEvent[];
        toast?: string;
      },
      opts: { visitFx?: boolean } = {},
    ) => {
      const prev = stateRef.current;
      // While visiting, effects of our own island must not pop up on the neighbour's
      const showFx = !visitRef.current || Boolean(opts.visitFx);
      if (res.changed) {
        setGameState(res.state);
        // keep the ref fresh at once, so quick clicks (laying a row of decorations) build on each other
        stateRef.current = res.state;
        saveColonyState(res.state);

        // Flying reward icons: from the button just clicked, or from the object on the island
        const recentClick = performance.now() - lastPointerRef.current.t < 400;
        const ev = res.events[0];
        const projected = ev ? viewportRef.current?.projectGridToScreen(ev.gx, ev.gz) : null;
        const origin = recentClick
          ? lastPointerRef.current
          : (projected ?? { x: window.innerWidth / 2, y: window.innerHeight / 2 });
        if (showFx) spawnRewardsForDelta(prev, res.state, origin);

        if (res.state.level > prev.level) {
          const gained = res.state.level - prev.level;
          trackEvent('level_up', { level: res.state.level });
          window.setTimeout(() => {
            setLevelUp({ level: res.state.level, gained });
            colonyAudio.play('levelup');
          }, 900);
        }
        playEventSound(res, prev);
      } else if (res.toast) {
        colonyAudio.play('error');
      }
      if (res.events.length > 0 && showFx) {
        viewportRef.current?.triggerFeedbackBurst(res.events);
      }
      if (res.toast) {
        showToast(res.toast);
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
        if (onlineTab) setOnlineTab(null);
        else if (profileOpen) setProfileOpen(false);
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
        // buildings only face left or right, never their back to the player
        setBuildRotation((r) => (r % 2 === 0 ? 1 : 0) as RotationStep);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    onlineTab,
    profileOpen,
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
    setProfileOpen(false);
    setOnlineTab(null);
    setLevelUp(null);
  }, []);

  // Every local save is also queued for the cloud (ignored for browser-only accounts)
  useEffect(() => {
    setSaveListener((raw) => cloudSaver.schedule(raw));
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') void cloudSaver.flush();
    };
    const onPageHide = () => void cloudSaver.flush();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      setSaveListener(null);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, []);

  /** Another device saved a newer island while we were offline: switch to it */
  const handleCloudConflict = useCallback(
    (raw: string) => {
      const loaded = parseColonyState(raw);
      if (!loaded) return;
      const st = { ...loaded, playerName: stateRef.current.playerName };
      saveColonyState(st);
      stateRef.current = st;
      setGameState(st);
      resetUi();
      showToast('Підвантажено новіший прогрес з іншого пристрою.');
    },
    [resetUi, showToast],
  );

  /** Loads the account's own island (the newer of browser and cloud copies) and enters the game */
  const enterGame = useCallback(
    async (acc: PlayerAccount, opts: { verify?: boolean; notice?: string } = {}) => {
      if (opts.verify && acc.mode === 'cloud') {
        const status = await resumeCloudSession(acc);
        if (status === 'signed-out') {
          setAccount(null);
          setAuthNotice('Сесія завершилась — увійдіть знову.');
          return;
        }
      }
      setActiveSaveSlot(acc.slot);
      const loaded = await loadAccountSave(acc);
      let st = parseColonyState(loaded.raw);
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
      if (acc.mode === 'cloud' && acc.uid) {
        cloudSaver.start(acc.uid, savedAtOf(loaded.raw), loaded.cloudChecked, handleCloudConflict);
      } else {
        cloudSaver.stop();
      }
      rememberLastNick(acc.nick);
      saveColonyState(st);
      stateRef.current = st;
      setGameState(st);
      setAccount(acc);
      setAuthNotice(null);
      setVisit(null);
      resetUi();
      setPhase('playing');
      const tickRes = tickWorkers(st, Date.now());
      if (tickRes.changed) applyEngineResult(tickRes);
      setDailyDay(getDailyBonusDay(stateRef.current));
      if (opts.notice) showToast(opts.notice);
    },
    [applyEngineResult, handleCloudConflict, resetUi, showToast],
  );

  const handleLogout = useCallback(async () => {
    // On the title screen the island is only a backdrop: saving it would mark a stale copy as new
    if (account && phase !== 'title') saveColonyState(stateRef.current);
    await Promise.race([cloudSaver.flush().catch(() => {}), new Promise((r) => window.setTimeout(r, 3000))]);
    cloudSaver.stop();
    void cloudLogout();
    setActiveSaveSlot(null);
    setAccount(null);
    setAuthNotice(null);
    setVisit(null);
    resetUi();
    setDailyDay(null);
    const fresh = createInitialState('Колоніст');
    stateRef.current = fresh;
    setGameState(fresh);
    setPhase('title');
  }, [account, phase, resetUi]);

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
    // buildings only face left or right, never their back to the player
    setBuildRotation((r) => (r % 2 === 0 ? 1 : 0) as RotationStep);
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

      // Decorations go down at once, like in the old Flash farms: no walk and no building site
      if (isDecorKind(buildModeKind)) {
        applyEngineResult(
          buildModeSource === 'stored'
            ? placeStoredBuilding(stateRef.current, buildModeKind, gx, gz, buildRotation)
            : placeBuilding(stateRef.current, buildModeKind, gx, gz, buildRotation),
        );
        if (buildModeSource !== 'buy') {
          setBuildModeKind(null);
          setBuildModeSource(null);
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

      // plots and decorations are usually laid in rows, so buying keeps the build mode on
      if (buildModeSource !== 'buy' || !(buildModeKind === 'plot' || isDecorKind(buildModeKind))) {
        setBuildModeKind(null);
        setBuildModeSource(null);
      }
    },
    [buildModeKind, buildModeSource, movingEntityId, buildRotation, applyEngineResult],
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
            const res = queueResourceForWorker(cur, ent.id, Date.now(), focusedStation.id);
            applyEngineResult(res);
            colonyAudio.play(res.changed ? 'order' : 'error');
          } else {
            showToast(
              isNaturalTree(ent.kind)
                ? 'Це робота для лісоруба — закрийте вікно каменяра або клацніть дерево без нього.'
                : 'Це робота для каменяра — закрийте вікно лісоруба або клацніть камінь без нього.',
            );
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

      // Wild trees & rocks: the hero never chops himself — the order goes to the
      // matching helper (lumberjack / stonecutter). Clicking a queued one again cancels it.
      if (isNaturalResource(ent.kind)) {
        const res = queueResourceForWorker(cur, ent.id, Date.now());
        applyEngineResult(res);
        colonyAudio.play(res.changed ? 'order' : 'error');
        return;
      }

      // Farm Plots -> Harvest ripe wheat, open Seed Shop on empty plot, or show countdown
      if (ent.kind === 'plot') {
        if (!ent.cropId) {
          setSeedPickerPlotId(ent.id);
        } else if (isCropReady(ent, Date.now())) {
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
    activeModal || seedPickerPlotId || profileOpen || onlineTab || levelUp || dailyDay !== null,
  );
  const anyBuildingWindowOpen = Boolean(
    focusedStationId || selectedWorkerStationId || growingPlotId || focusedKitchenId,
  );

  // Dev-only hook for browser tests: where an object of the island on screen is
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    (window as unknown as Record<string, unknown>).__projectEntity = (id: string) => {
      const st = visitRef.current?.state ?? stateRef.current;
      const ent = st.islands[st.activeIsland].entities.find((e) => e.id === id);
      if (!ent) return null;
      const c = getEntityFootprintCenter(ent.gx, ent.gz, ent.kind, ent.rotation ?? 0, ent.size);
      return viewportRef.current?.projectGridToScreen(c.x, c.z, 0.15) ?? null;
    };
  }, []);

  /* ------------------------------------------------------------ neighbours -- */

  // Help that neighbours left for us: applied as it arrives, then cleared from the inbox
  const appliedHelpRef = useRef(new Set<string>());
  useEffect(() => {
    if (phase !== 'playing' || account?.mode !== 'cloud' || !account.uid) return;
    return watchHelpInbox(account.uid, (entries) => {
      const fresh = entries.filter((e) => !appliedHelpRef.current.has(e.path));
      if (fresh.length === 0) return;
      for (const e of fresh) appliedHelpRef.current.add(e.path);
      const items = fresh.map((e) => e.item).filter((it) => it.entityId);
      const res = applyNeighbourHelp(stateRef.current, items, Date.now());
      if (res.changed) {
        applyEngineResult(res);
        colonyAudio.play('order');
      } else {
        showToast(res.toast);
      }
      void clearInboxEntries(fresh.map((e) => e.path)).catch(() => {});
    });
  }, [phase, account, applyEngineResult, showToast]);

  const startVisit = useCallback(
    async (target: VisitTarget) => {
      if (account?.mode !== 'cloud' || !account.uid) return;
      setOnlineTab(null);
      resetUi();
      showToast(`Пливемо до ${target.nick}…`);
      let snap: Awaited<ReturnType<typeof fetchIslandSnapshot>> = null;
      try {
        snap = await fetchIslandSnapshot(target.uid);
      } catch {
        showToast('Не вдалося доплисти — перевірте інтернет.');
        colonyAudio.play('error');
        return;
      }
      const parsed = snap ? parseColonyState(snap.data) : null;
      if (!snap || !parsed) {
        showToast(`${target.nick} ще не має острова в хмарі — загляньте пізніше.`);
        colonyAudio.play('error');
        return;
      }
      setVisit({
        uid: target.uid,
        nick: snap.nick || target.nick,
        level: snap.level,
        state: { ...parsed, activeIsland: 'home' },
        helped: [],
      });
      colonyAudio.play('build');
      showToast(`Ви в гостях у ${snap.nick || target.nick}! Допоможіть робітникам і грядкам.`);
      trackEvent('neighbour_visit');
    },
    [account, resetUi, showToast],
  );

  const endVisit = useCallback(() => {
    setVisit(null);
    resetUi();
  }, [resetUi]);

  const pendingHelpRef = useRef(0);
  const handleVisitClick = useCallback(
    (entityId: string) => {
      const v = visitRef.current;
      if (!v || !account?.uid) return;
      const ent = v.state.islands.home.entities.find((e) => e.id === entityId);
      if (!ent) return;
      const now = Date.now();
      const kind = neighbourHelpKind(ent, now);
      const refuse = (msg: string) => {
        colonyAudio.play('error');
        showToast(msg);
      };
      if (!kind) {
        refuse(
          isWorkerStation(ent.kind)
            ? 'Цей робітник зараз не працює — підбадьорювати нікого.'
            : ent.kind === 'plot'
              ? ent.cropId
                ? 'Ця грядка вже дозріла.'
                : 'Порожня грядка — поливати нічого.'
              : 'Тут нічим допомогти. Шукайте робітників за роботою і грядки, що ростуть.',
        );
        return;
      }
      if (v.helped.includes(entityId)) {
        refuse(kind === 'cheer' ? 'Цього робітника ви вже підбадьорили.' : 'Цю грядку ви вже полили.');
        return;
      }
      if (neighbourHelpsLeft(stateRef.current, v.uid, now) - pendingHelpRef.current <= 0) {
        refuse('Сьогодні ви вже досить допомогли цьому сусідові — приходьте завтра!');
        return;
      }
      const item = { kind, entityId, at: now, nick: stateRef.current.playerName.slice(0, 18) };
      pendingHelpRef.current += 1;
      setVisit((cur) =>
        cur && cur.uid === v.uid
          ? { ...cur, helped: [...cur.helped, entityId], state: applyNeighbourHelp(cur.state, [item], now).state }
          : cur,
      );
      sendNeighbourHelp(v.uid, account.uid, item)
        .then(() => {
          const res = rewardNeighbourHelp(stateRef.current, v.uid, kind, ent.gx, ent.gz, Date.now());
          if (res.changed) applyEngineResult(res, { visitFx: visitRef.current?.uid === v.uid });
          colonyAudio.play(kind === 'cheer' ? 'order' : 'plant');
        })
        .catch(() => {
          setVisit((cur) =>
            cur && cur.uid === v.uid ? { ...cur, helped: cur.helped.filter((id) => id !== entityId) } : cur,
          );
          refuse('Не вдалося передати допомогу — перевірте інтернет.');
        })
        .finally(() => {
          pendingHelpRef.current -= 1;
        });
    },
    [account, applyEngineResult, showToast],
  );

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#1581bf]">
      <IslandViewport
        ref={viewportRef}
        gameState={visit ? visit.state : gameState}
        phase={phase}
        buildModeKind={visit ? null : buildModeKind}
        buildRotation={buildRotation}
        ignoreEntityId={movingEntityId}
        focusedStationId={visit ? null : focusedStationId}
        suppressHeroWalk={!visit && (activeTool !== 'none' || Boolean(buildModeKind))}
        blockGroundClicks={!visit && anyBuildingWindowOpen}
        blockAllCanvasClicks={anyFullModalOpen}
        onRotateBuild={handleRotateBuild}
        onEntityClick={visit ? handleVisitClick : handleEntityClick}
        onWorkerClick={visit ? handleVisitClick : handleWorkerClick}
        onTileBuildClick={visit ? () => {} : handleTileBuildClick}
        onHeroTaskArrive={visit ? undefined : handleHeroTaskArrive}
        onLockedCliffClick={() =>
          showToast('Верхня скеля поки що недоступна — сюди ще немає підйому.')
        }
        onPopupsSpawn={handlePopupsSpawn}
      />

      {phase === 'title' && (
        <AuthScreen
          key={account?.slot ?? 'none'}
          sessionAccount={account}
          notice={authNotice}
          onAuthed={(res) => enterGame(res.account, { notice: res.notice })}
          onContinue={async () => {
            if (account) await enterGame(account, { verify: true });
          }}
          onSwitchAccount={() => void handleLogout()}
        />
      )}

      {phase === 'playing' && visit && (
        <VisitHud
          hostNick={visit.nick}
          hostLevel={visit.level}
          me={gameState}
          helpsLeft={neighbourHelpsLeft(gameState, visit.uid, now)}
          toast={toast}
          popups={popups}
          onHome={endVisit}
        />
      )}

      {phase === 'playing' && (
        <>
          {!visit && <GameHud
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
            onOpenOnline={(tab) => {
              setActiveModal(null);
              setFocusedStationId(null);
              setFocusedKitchenId(null);
              setSelectedWorkerStationId(null);
              setOnlineTab(tab);
            }}
          />}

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
            onAdminAction={handleAdminAction}
          />

          {onlineTab && (
            <OnlineModal
              account={account}
              state={gameState}
              initialTab={onlineTab}
              onClose={() => setOnlineTab(null)}
              onVisit={(target) => void startVisit(target)}
            />
          )}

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
                    <span>Страв: {gameState.counters.cook ?? 0}</span>
                  </div>
                  <p
                    data-testid="profile-save-mode"
                    className="mt-2 text-[10.5px] font-semibold text-[#8a6a3e] leading-snug"
                  >
                    {account?.mode === 'cloud'
                      ? 'Прогрес зберігається в хмарі — грайте з будь-якого пристрою.'
                      : 'Офлайн-акаунт: прогрес лише в цьому браузері. Вийдіть і увійдіть знову з тим самим паролем, коли буде інтернет, — острів переїде в хмару.'}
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
                      onClick={() => void handleLogout()}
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
