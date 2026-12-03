import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { Modals } from './components/Modals';
import { TitleOverlay } from './components/TitleOverlay';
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
  clearStationQueue,
  collectStationStorage,
  createInitialState,
  getActiveIsland,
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
  setPlayerName,
  speedUpCrop,
  speedUpWorker,
  storeBuilding,
  tickWorkers,
} from './game/engine';
import { getEntityFootprintCenter } from './game/pathfinding';
import { clearColonyState, loadColonyState, saveColonyState } from './game/storage';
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
  GameFeedbackEvent,
  HeroQueuedTask,
  ResourceKey,
  RotationStep,
} from './game/types';

export function App() {
  const [savedExists, setSavedExists] = useState(false);
  const [gameState, setGameState] = useState<ColonyState>(() => {
    const loaded = loadColonyState();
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
  const [nameEditOpen, setNameEditOpen] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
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

  useEffect(() => {
    setSavedExists(loadColonyState() !== null);
  }, []);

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
      }
      if (res.events.length > 0) {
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
        if (nameEditOpen) setNameEditOpen(false);
        else if (activeModal) setActiveModal(null);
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
    nameEditOpen,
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

  const handleChangePlayerName = useCallback((nextName: string) => {
    setGameState((prev) => {
      const updated = setPlayerName(prev, nextName);
      saveColonyState(updated);
      return updated;
    });
  }, []);

  const handleStartFromTitle = useCallback(() => {
    const cur = stateRef.current;
    saveColonyState(cur);
    setSavedExists(true);
    setPhase('playing');
    setActiveModal(null);
    const tickRes = tickWorkers(cur, Date.now());
    if (tickRes.changed) applyEngineResult(tickRes);
  }, [applyEngineResult]);

  const handleSelectTool = useCallback(
    (tool: ActiveToolMode) => {
      setFocusedStationId(null);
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
            applyEngineResult(queueResourceForWorker(cur, ent.id, Date.now(), focusedStation.id));
          }
        }
        return;
      }

      // If a worker timer card or growing crop card is open, ignore accidental taps on other entities
      if (selectedWorkerStationId || growingPlotId) {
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
  const anyFullModalOpen = Boolean(activeModal || seedPickerPlotId || nameEditOpen || levelUp);
  const anyBuildingWindowOpen = Boolean(
    focusedStationId || selectedWorkerStationId || growingPlotId,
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
        <TitleOverlay
          hasSavedGame={savedExists}
          playerName={gameState.playerName}
          onChangePlayerName={handleChangePlayerName}
          onStart={handleStartFromTitle}
          onExportZip={() => void handleExportZip()}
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
            onEditName={() => {
              setNameDraft(gameState.playerName);
              setNameEditOpen(true);
            }}
            muted={muted}
            onToggleMute={handleToggleMute}
          />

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

          {/* Quick Nickname Edit Modal */}
          {nameEditOpen && (
            <div
              onClick={() => setNameEditOpen(false)}
              className="fixed inset-0 z-40 flex items-center justify-center bg-[#140a03]/60 p-4 select-none"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-xs rounded-3xl bg-gradient-to-b from-[#7d4d27] to-[#3b200d] p-2.5 border-[3px] border-[#e6b355] shadow-2xl"
              >
                <div className="rounded-2xl bg-[#fcf3dc] border-2 border-[#ba8c49] p-4 text-[#3b210d]">
                  <h3 className="font-black text-base mb-2">Змінити нікнейм</h3>
                  <input
                    type="text"
                    maxLength={18}
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const updated = setPlayerName(stateRef.current, nameDraft);
                        setGameState(updated);
                        saveColonyState(updated);
                        setNameEditOpen(false);
                      }
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-white border-2 border-[#c79f60] font-extrabold text-sm text-[#381d07] focus:outline-none focus:border-[#d48b13]"
                  />
                  <div className="mt-3 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setNameEditOpen(false)}
                      className="px-3 py-1.5 rounded-xl bg-[#e3cfa3] font-extrabold text-xs cursor-pointer"
                    >
                      Скасувати
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const updated = setPlayerName(stateRef.current, nameDraft);
                        setGameState(updated);
                        saveColonyState(updated);
                        setNameEditOpen(false);
                      }}
                      className="px-4 py-1.5 rounded-xl bg-gradient-to-b from-[#6fe342] to-[#2e8712] border border-[#c8ffab] text-white font-black text-xs cursor-pointer"
                    >
                      Зберегти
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
  if ((res.state.resources.wheat ?? 0) > (prev.resources.wheat ?? 0)) {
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
