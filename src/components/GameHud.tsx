import {
  Clock,
  Crown,
  Package,
  RotateCw,
  Shield,
  Sparkles,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import {
  BUILDING_BY_KIND,
  CROP_LIST,
  CROPS,
  RESOURCE_META,
  RESOURCE_ORDER,
  XP_PER_LEVEL,
} from '../game/catalog';
import {
  formatDurationMmSs,
  getCompletedPilesCount,
  getCropProgress,
  getStationPileCounts,
  getStationQueue,
  getStationStoredItems,
  getWorkerRemainingMs,
  isAdminPlayerName,
  isStationFull,
  STATION_MAX_CAPACITY,
  STATION_MAX_PILES,
} from '../game/engine';
import type { FloatingPopup, QueueBadgeProjection } from '../game/three/IslandViewport';
import type {
  ActiveModal,
  ActiveToolMode,
  ColonyState,
  CropId,
  EntityKind,
} from '../game/types';
import {
  CoinIcon,
  GoldenLevelStarIcon,
  RubyIcon,
  ShovelMarketIcon,
  StoneIcon,
  StorageArrowIcon,
  ToolDigShovelIcon,
  ToolMoveArrowsIcon,
  ToolSellCoinsIcon,
  ToolStoreCrateIcon,
  TropicalWoodIcon,
  WoodIcon,
  ZipArchiveIcon,
} from './HudIcons';
import { BuildingIllustration, CropIllustration, ResourceIllustration } from './ShopIllustrations';

interface GameHudProps {
  state: ColonyState;
  now: number;
  activeTool: ActiveToolMode;
  buildModeKind: EntityKind | null;
  buildModeSource: 'buy' | 'stored' | 'move' | null;
  focusedStationId: string | null;
  selectedWorkerStationId: string | null;
  seedPickerPlotId: string | null;
  growingPlotId: string | null;
  toast: string | null;
  popups: FloatingPopup[];
  queueBadges: QueueBadgeProjection[];
  exportingZip: boolean;
  onSelectTool: (tool: ActiveToolMode) => void;
  onOpenModal: (modal: ActiveModal) => void;
  onExportZip: () => void;
  onCancelBuild: () => void;
  onRotateBuild: () => void;
  onCloseStationFocus: () => void;
  onClearStationQueue: (stationId: string) => void;
  onCollectStation: (stationId: string) => void;
  onCloseWorkerTimer: () => void;
  onSpeedUpWorker: (stationId: string) => void;
  onCloseSeedPicker: () => void;
  onPlantSeedFromShop: (plotId: string, cropId: CropId) => void;
  onCloseGrowingPlot: () => void;
  onSpeedUpCrop: (plotId: string) => void;
  onEditName: () => void;
}

export function GameHud({
  state,
  now,
  activeTool,
  buildModeKind,
  buildModeSource,
  focusedStationId,
  selectedWorkerStationId,
  seedPickerPlotId,
  growingPlotId,
  toast,
  popups,
  queueBadges,
  exportingZip,
  onSelectTool,
  onOpenModal,
  onExportZip,
  onCancelBuild,
  onRotateBuild,
  onCloseStationFocus,
  onClearStationQueue,
  onCollectStation,
  onCloseWorkerTimer,
  onSpeedUpWorker,
  onCloseSeedPicker,
  onPlantSeedFromShop,
  onCloseGrowingPlot,
  onSpeedUpCrop,
  onEditName,
}: GameHudProps) {
  const isAdmin = isAdminPlayerName(state.playerName);
  const xpNeed = XP_PER_LEVEL(state.level);
  const xpPct = Math.min(100, Math.round((state.xp / xpNeed) * 100));
  const island = state.islands[state.activeIsland];

  const focusedStation = focusedStationId
    ? island.entities.find((e) => e.id === focusedStationId) ?? null
    : null;
  const focusedQueue = focusedStation ? getStationQueue(focusedStation) : [];
  const focusedStored = focusedStation ? getStationStoredItems(focusedStation) : [];
  const focusedPiles = focusedStation ? getStationPileCounts(focusedStation) : ([0, 0, 0] as const);
  const focusedFull = focusedStation ? isStationFull(focusedStation) : false;
  const focusedRemainingMs = focusedStation ? getWorkerRemainingMs(focusedStation, now) : 0;

  const selectedWorkerStation = selectedWorkerStationId
    ? island.entities.find((e) => e.id === selectedWorkerStationId) ?? null
    : null;
  const workerRemainingMs = selectedWorkerStation
    ? getWorkerRemainingMs(selectedWorkerStation, now)
    : 0;
  const workerFull = selectedWorkerStation ? isStationFull(selectedWorkerStation) : false;
  const workerStoredCount = selectedWorkerStation
    ? getStationStoredItems(selectedWorkerStation).length
    : 0;

  const growingPlot = growingPlotId
    ? island.entities.find((e) => e.id === growingPlotId && e.kind === 'plot' && e.cropId) ?? null
    : null;

  const storedBuildingsTotal = Object.values(state.storedBuildings ?? {}).reduce(
    (acc, v) => acc + (v ?? 0),
    0,
  );

  const stopCanvasBleed = (e: React.PointerEvent | React.MouseEvent) => {
    e.stopPropagation();
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-10 select-none overflow-hidden">
      {/* Floating feedback popups in world-projected screen space */}
      {popups.map((p) => (
        <div
          key={p.id}
          style={{ left: p.screenX, top: p.screenY }}
          className={`fixed -translate-x-1/2 -translate-y-1/2 font-extrabold text-sm tracking-wide drop-shadow-[0_2px_3px_rgba(0,0,0,0.92)] animate-bounce ${
            p.tone === 'gold'
              ? 'text-[#ffe678]'
              : p.tone === 'wood'
                ? 'text-[#f2bc7c]'
                : p.tone === 'stone'
                  ? 'text-[#d9e5ee]'
                  : p.tone === 'ruby'
                    ? 'text-[#ff7aa8]'
                    : 'text-[#b5f2ff]'
          }`}
        >
          {p.text}
        </div>
      ))}

      {/* World-projected Queue Order Badges (visible ONLY when a specific worker station window is open!) */}
      {queueBadges.map((b) => (
        <div
          key={b.entityId}
          style={{ left: b.screenX, top: b.screenY }}
          className="fixed -translate-x-1/2 -translate-y-1/2 flex flex-col items-center pointer-events-none"
        >
          <div
            className={`px-2 py-0.5 rounded-full text-[11px] font-black leading-none border-2 shadow-[0_3px_8px_rgba(0,0,0,0.65)] ${
              b.role === 'lumberjack'
                ? 'bg-gradient-to-b from-[#ffdf59] to-[#d48b13] border-[#3d2105] text-[#291403]'
                : 'bg-gradient-to-b from-[#78ecff] to-[#1e8bb5] border-[#0a2f42] text-[#05202e]'
            }`}
          >
            #{b.order} · {b.hp}/{b.maxHp}
          </div>
        </div>
      ))}

      {/* ========================================================================
          TOP BAR — Authentic Vizor "Зомбі Ферма" Warm Chocolate HUD Capsules
         ======================================================================== */}
      <div className="absolute top-2.5 left-2.5 right-2.5 flex items-start justify-between gap-2">
        {/* Top-Left: Oversized Golden Level Star + Chocolate Nameplate & XP Bar */}
        <div
          onPointerDown={stopCanvasBleed}
          className="pointer-events-auto flex items-center"
        >
          <button
            type="button"
            onClick={onEditName}
            title="Змінити нікнейм колоніста"
            className="relative flex items-center pl-8 sm:pl-9 pr-3.5 py-1.5 rounded-full bg-gradient-to-b from-[#6e4526] via-[#4a2b14] to-[#2e1808] border-[2.5px] border-[#d6a04a] shadow-[0_5px_14px_rgba(18,8,2,0.7),inset_0_2px_0_rgba(255,228,163,0.35)] hover:brightness-110 transition-all cursor-pointer active:scale-95"
          >
            {/* Tilted oversized Golden Star Badge */}
            <div className="absolute -left-2 -top-1.5 w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center -rotate-6 drop-shadow-[0_4px_5px_rgba(0,0,0,0.65)]">
              <GoldenLevelStarIcon className="w-11 h-11 sm:w-12 sm:h-12" />
              <span className="absolute text-[#4a2204] font-black text-sm sm:text-base leading-none mt-0.5 drop-shadow-[0_1px_0_rgba(255,244,185,0.85)]">
                {state.level}
              </span>
            </div>

            <div className="flex flex-col items-start min-w-[92px] sm:min-w-[126px]">
              <div className="flex items-center gap-1.5 w-full justify-between">
                <span className="text-[#fff6dd] font-extrabold text-xs sm:text-sm leading-tight truncate max-w-[100px] sm:max-w-[130px] drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                  {state.playerName}
                </span>
                {isAdmin && (
                  <Crown className="w-3.5 h-3.5 text-[#ffd94a] shrink-0" />
                )}
              </div>
              {/* Sculpted Vizor Golden XP Bar */}
              <div className="mt-1 w-full h-2.5 rounded-full bg-[#241207] border border-[#96662c] overflow-hidden p-[1px]">
                <div
                  className="h-full rounded-full bg-gradient-to-b from-[#ffe978] via-[#f2b324] to-[#c4760a] transition-all duration-300"
                  style={{ width: `${Math.max(6, xpPct)}%` }}
                />
              </div>
              <span className="text-[9px] font-bold text-[#e5c896] leading-none mt-0.5 tabular-nums">
                XP {state.xp}/{xpNeed}
              </span>
            </div>
          </button>
        </div>

        {/* Top-Right: Vizor Chocolate Currency Bar + Exact 5 Resources Strip */}
        <div
          onPointerDown={stopCanvasBleed}
          className="pointer-events-auto flex flex-col items-end gap-1.5 max-w-[60vw] sm:max-w-none"
        >
          {/* Row 1: Coins & Rubies */}
          <div className="flex items-center gap-1.5">
            <div className="flex items-center gap-1.5 pl-1.5 pr-3 py-1 rounded-full bg-gradient-to-b from-[#663f22] via-[#452712] to-[#2c1708] border-2 border-[#d49d46] shadow-[0_4px_10px_rgba(18,8,2,0.65),inset_0_1px_0_rgba(255,226,158,0.35)]">
              <CoinIcon className="w-5 h-5 sm:w-6 sm:h-6 shrink-0 drop-shadow" />
              <span
                data-testid="hud-coins"
                className="text-[#fff3c2] font-black text-xs sm:text-sm tabular-nums drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"
              >
                {state.coins}
              </span>
            </div>

            <div className="flex items-center gap-1.5 pl-1.5 pr-3 py-1 rounded-full bg-gradient-to-b from-[#663f22] via-[#452712] to-[#2c1708] border-2 border-[#d49d46] shadow-[0_4px_10px_rgba(18,8,2,0.65),inset_0_1px_0_rgba(255,226,158,0.35)]">
              <RubyIcon className="w-5 h-5 sm:w-6 sm:h-6 shrink-0 drop-shadow" />
              <span
                data-testid="hud-rubies"
                className="text-[#ffd6e6] font-black text-xs sm:text-sm tabular-nums drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"
              >
                {state.rubies}
              </span>
            </div>
          </div>

          {/* Row 2: Stocked Resources Strip (shows ONLY resources currently in Storage > 0 with matching Storage 3D icons) */}
          {(() => {
            const stockedResources = RESOURCE_ORDER.filter((key) => (state.resources[key] ?? 0) > 0);
            if (stockedResources.length === 0) return null;
            const testIdMap = {
              wood: 'hud-wood',
              tropicalWood: 'hud-tropical-wood',
              tropicalLeaves: 'hud-tropical-leaves',
              stone: 'hud-stone',
              wheat: 'hud-wheat',
            } as const;
            return (
              <div
                data-testid="hud-resources-bar"
                className="flex flex-wrap justify-end items-center gap-1.5 px-2 py-1 rounded-2xl bg-gradient-to-b from-[#54331a]/95 to-[#2c1708]/95 border-2 border-[#c79142] shadow-[0_4px_12px_rgba(15,7,2,0.65),inset_0_1px_0_rgba(255,224,156,0.28)]"
              >
                {stockedResources.map((key) => {
                  const meta = RESOURCE_META[key];
                  const count = state.resources[key] ?? 0;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => onOpenModal('storage')}
                      title={`${meta.name}: ${count} шт. (Склад)`}
                      className="flex items-center gap-1 pr-1.5 pl-0.5 py-0.5 rounded-full bg-[#241206]/85 border border-[#8f632b] hover:border-[#f0bf63] transition-colors cursor-pointer"
                    >
                      <span className="w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-[#efe0be] border border-[#c79f60] flex items-center justify-center overflow-hidden shrink-0">
                        <ResourceIllustration resourceKey={key} className="w-5 h-5 sm:w-6 sm:h-6" />
                      </span>
                      <span
                        data-testid={testIdMap[key]}
                        className="text-[#fff3d1] font-extrabold text-[11px] sm:text-xs tabular-nums leading-none drop-shadow-[0_1px_1px_rgba(0,0,0,0.9)]"
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            );
          })()}
        </div>
      </div>

      {/* ========================================================================
          CENTER TOAST BANNER
         ======================================================================== */}
      {toast && (
        <div className="absolute top-24 left-1/2 -translate-x-1/2 z-20 max-w-[90vw]">
          <div className="px-4 py-1.5 rounded-full bg-gradient-to-b from-[#4f2f17] to-[#2e190a] border-2 border-[#e3ad4f] text-[#fff6dc] font-extrabold text-xs sm:text-sm text-center shadow-[0_6px_18px_rgba(0,0,0,0.65)]">
            {toast}
          </div>
        </div>
      )}

      {/* ========================================================================
          BUILD / MOVE PLACEMENT BANNER
         ======================================================================== */}
      {buildModeKind && (
        <div
          onPointerDown={stopCanvasBleed}
          className="pointer-events-auto absolute bottom-24 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-gradient-to-b from-[#663f22] to-[#3b210e] border-2 border-[#e0ab52] shadow-[0_8px_22px_rgba(0,0,0,0.72)]"
        >
          <span className="text-[#fff6dc] font-extrabold text-xs sm:text-sm whitespace-nowrap">
            {buildModeSource === 'move'
              ? 'Переміщення:'
              : buildModeSource === 'stored'
                ? 'Зі складу:'
                : 'Встановлення:'}{' '}
            {BUILDING_BY_KIND[buildModeKind]?.name ?? buildModeKind}
          </span>
          <button
            type="button"
            onClick={onRotateBuild}
            className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-gradient-to-b from-[#54ccf5] to-[#1e88b8] border border-[#b2ecff] text-white font-extrabold text-xs cursor-pointer hover:brightness-110 active:scale-95"
          >
            <RotateCw className="w-3.5 h-3.5" />
            Повернути
          </button>
          <button
            type="button"
            onClick={onCancelBuild}
            className="px-2.5 py-1 rounded-xl bg-gradient-to-b from-[#d9483b] to-[#94241b] border border-[#ffb1a8] text-white font-extrabold text-xs cursor-pointer hover:brightness-110 active:scale-95"
          >
            Скасувати
          </button>
        </div>
      )}

      {/* ========================================================================
          ACTIVE TOOL BANNER (Dig / Move / Sell / Store)
         ======================================================================== */}
      {!buildModeKind && activeTool !== 'none' && (
        <div
          onPointerDown={stopCanvasBleed}
          className="pointer-events-auto absolute bottom-24 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2.5 px-4 py-2 rounded-2xl bg-gradient-to-b from-[#663f22] to-[#3a200d] border-2 border-[#e3b057] shadow-[0_8px_22px_rgba(0,0,0,0.7)]"
        >
          <span className="text-[#fff5d8] font-extrabold text-xs sm:text-sm">
            {activeTool === 'dig' && 'Вскопка: натисніть на вільну землю, щоб створити грядку (20 монет, 1 дерево)'}
            {activeTool === 'move' && 'Переміщення: оберіть станцію або грядку на острові'}
            {activeTool === 'sell' && 'Продаж: оберіть станцію або грядку, щоб продати'}
            {activeTool === 'store' && 'На склад: оберіть станцію або грядку, щоб сховати'}
          </span>
          <button
            type="button"
            onClick={() => onSelectTool('none')}
            className="p-1 rounded-full bg-[#241307] border border-[#c99240] text-[#ffe8b5] hover:brightness-125 cursor-pointer"
            aria-label="Вимкнути інструмент"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ========================================================================
          VIZOR WORKER YARD BUILDING WINDOW (3x3 Stacked Piles + Lounger Status + Queue)
          While open, ground clicks on the 3D island are strictly blocked!
         ======================================================================== */}
      {focusedStation && (
        <div
          data-testid="station-queue-card"
          onPointerDown={stopCanvasBleed}
          onClick={stopCanvasBleed}
          className="pointer-events-auto absolute bottom-22 sm:bottom-24 left-1/2 -translate-x-1/2 z-20 w-[min(94vw,430px)] rounded-3xl bg-gradient-to-b from-[#7a4b26] via-[#593317] to-[#3b200d] p-2 border-[3px] border-[#e3ad4f] shadow-[0_14px_34px_rgba(12,5,1,0.82)]"
        >
          {/* Inner Warm Vizor Parchment Panel */}
          <div className="rounded-2xl bg-gradient-to-b from-[#fbf1d9] to-[#ecdab2] border-2 border-[#b58746] p-3 text-[#3b210d]">
            {/* Header Row */}
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#d4b681]">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-12 h-12 rounded-xl bg-[#e3cea0] border-2 border-[#b88d4b] flex items-center justify-center shrink-0 overflow-hidden shadow-inner">
                  <BuildingIllustration kind={focusedStation.kind} className="w-12 h-12" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-black text-sm sm:text-base leading-tight text-[#3d210b] truncate">
                    {focusedStation.kind === 'lumberjack_hut'
                      ? 'Станція лісоруба'
                      : 'Станція каменяра'}
                  </h3>
                  <p className="text-[11px] font-bold text-[#754f27]">
                    Купки: {getCompletedPilesCount(focusedStation)}/{STATION_MAX_PILES} ({focusedStored.length}/
                    {STATION_MAX_CAPACITY} шт.)
                  </p>
                </div>
              </div>
              <button
                type="button"
                data-testid="station-window-close"
                onClick={onCloseStationFocus}
                className="w-8 h-8 rounded-full bg-gradient-to-b from-[#e05246] to-[#a1251b] border-2 border-[#ffc9c2] text-white flex items-center justify-center shadow cursor-pointer hover:brightness-110 active:scale-95 shrink-0"
                aria-label="Закрити вікно ділянки"
              >
                <X className="w-4 h-4 stroke-[3]" />
              </button>
            </div>

            {/* 3 Visual Pile Slots (3 piles × 3 items each) */}
            <div className="grid grid-cols-3 gap-2 mt-2.5">
              {focusedPiles.map((count, idx) => {
                const pileItems = focusedStored.slice(idx * 3, idx * 3 + 3);
                const complete = count >= 3;
                return (
                  <div
                    key={idx}
                    data-testid={`station-pile-${idx + 1}`}
                    className={`rounded-xl p-2 border-2 flex flex-col items-center justify-between transition-all ${
                      complete
                        ? 'bg-[#fff7d6] border-[#d9971e] shadow-[inset_0_1px_0_rgba(255,255,255,0.9)]'
                        : 'bg-[#f2e2be] border-[#c7a56d]'
                    }`}
                  >
                    <span className="text-[10px] font-black uppercase tracking-wide text-[#6b4620]">
                      Купка {idx + 1}
                    </span>
                    {/* 3 stacked slot pips */}
                    <div className="flex items-center gap-1 my-1.5">
                      {[0, 1, 2].map((slot) => {
                        const item = pileItems[slot];
                        return (
                          <span
                            key={slot}
                            className={`w-5 h-5 rounded-md border flex items-center justify-center ${
                              item
                                ? item.res === 'tropicalWood'
                                  ? 'bg-[#d98e40] border-[#6e3e12]'
                                  : item.res === 'stone'
                                    ? 'bg-[#8f9aa3] border-[#39424a]'
                                    : 'bg-[#995d2b] border-[#4a280d]'
                                : 'bg-[#e3cfa3] border-[#bf9d65] border-dashed'
                            }`}
                          >
                            {item ? (
                              item.res === 'tropicalWood' ? (
                                <TropicalWoodIcon className="w-3.5 h-3.5" />
                              ) : item.res === 'stone' ? (
                                <StoneIcon className="w-3.5 h-3.5" />
                              ) : (
                                <WoodIcon className="w-3.5 h-3.5" />
                              )
                            ) : null}
                          </span>
                        );
                      })}
                    </div>
                    <span
                      className={`text-[11px] font-black tabular-nums ${
                        complete ? 'text-[#2b7a16]' : 'text-[#7a5832]'
                      }`}
                    >
                      {count}/3
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Lounger Resting Banner when 3/3 Piles Full */}
            {focusedFull && (
              <div
                data-testid="station-lounger-status"
                className="mt-2.5 flex items-center gap-2 px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#fff0b3] to-[#ffe184] border-2 border-[#d99418] text-[#4f2b06] text-xs font-extrabold"
              >
                <Sun className="w-4 h-4 text-[#d9740b] shrink-0" />
                <span>3/3 купки заповнено — робітник відпочиває на шезлонгу!</span>
              </div>
            )}

            {/* Collect Resources CTA + Live Harvest Timer / Queue Controls */}
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
              {focusedStored.length > 0 ? (
                <button
                  type="button"
                  data-testid="station-collect-btn"
                  onClick={() => onCollectStation(focusedStation.id)}
                  className="flex-1 min-w-[160px] flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-b from-[#6fe342] via-[#47b821] to-[#2e8712] border-2 border-[#c8ffab] text-white font-black text-xs sm:text-sm shadow-[0_4px_10px_rgba(25,74,10,0.45)] cursor-pointer hover:brightness-110 active:scale-95"
                >
                  <Package className="w-4 h-4" />
                  Зібрати ({focusedStored.length}/{STATION_MAX_CAPACITY})
                </button>
              ) : (
                <div className="flex-1 text-[11px] font-bold text-[#6e4a22] leading-snug">
                  Натискайте на{' '}
                  <span className="font-black text-[#3a1f09]">
                    {focusedStation.kind === 'lumberjack_hut' ? 'дерева' : 'каміння'}
                  </span>
                  , щоб додати в чергу.
                </div>
              )}

              {!focusedFull && focusedRemainingMs > 0 && (
                <button
                  type="button"
                  onClick={() => onSpeedUpWorker(focusedStation.id)}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gradient-to-b from-[#ff6ca2] to-[#c7265e] border-2 border-[#ffc2d8] text-white font-black text-xs shadow cursor-pointer hover:brightness-110 active:scale-95"
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span className="tabular-nums">{formatDurationMmSs(focusedRemainingMs)}</span>
                  <span className="flex items-center gap-0.5 pl-1 border-l border-white/40">
                    <RubyIcon className="w-3.5 h-3.5" />1
                  </span>
                </button>
              )}
            </div>

            {/* Queue Footer Row */}
            <div className="mt-2 pt-2 border-t border-[#d4b681] flex items-center justify-between gap-2 text-[11px] font-bold text-[#6e4a22]">
              <span>
                У черзі: <strong className="text-[#3b210d]">{focusedQueue.length}</strong> · 1 ресурс = 15 хв
              </span>
              {focusedQueue.length > 0 && (
                <button
                  type="button"
                  onClick={() => onClearStationQueue(focusedStation.id)}
                  className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#e6cea0] hover:bg-[#dbb97f] border border-[#b89254] text-[#5c3210] font-extrabold cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  Очистити
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================
          WORKER TIMER CARD (when clicking directly on the 3D Worker character)
         ======================================================================== */}
      {!focusedStation && selectedWorkerStation && (
        <div
          data-testid="worker-timer-card"
          onPointerDown={stopCanvasBleed}
          onClick={stopCanvasBleed}
          className="pointer-events-auto absolute bottom-24 left-1/2 -translate-x-1/2 z-20 w-[min(92vw,340px)] rounded-3xl bg-gradient-to-b from-[#784925] to-[#3c210d] p-2 border-[3px] border-[#e3ad4f] shadow-[0_12px_28px_rgba(0,0,0,0.78)]"
        >
          <div className="rounded-2xl bg-gradient-to-b from-[#fbf1d9] to-[#ecdab2] border-2 border-[#b58746] p-3 text-[#3b210d]">
            <div className="flex items-center justify-between gap-2">
              <div className="font-black text-sm">
                {selectedWorkerStation.kind === 'lumberjack_hut' ? 'Лісоруб' : 'Каменяр'}
              </div>
              <button
                type="button"
                onClick={onCloseWorkerTimer}
                className="w-7 h-7 rounded-full bg-gradient-to-b from-[#e05246] to-[#a1251b] border border-[#ffc9c2] text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {workerFull ? (
              <div className="mt-2 space-y-2">
                <div className="flex items-center gap-2 text-xs font-extrabold text-[#5c3309] bg-[#ffeb9e] border border-[#d6961e] rounded-xl px-2.5 py-1.5">
                  <Sun className="w-4 h-4 text-[#d4730b] shrink-0" />
                  Відпочиває на шезлонгу (3/3 купки повні)!
                </div>
                <button
                  type="button"
                  onClick={() => onCollectStation(selectedWorkerStation.id)}
                  className="w-full py-2 rounded-xl bg-gradient-to-b from-[#6fe342] to-[#2e8712] border-2 border-[#c8ffab] text-white font-black text-xs cursor-pointer"
                >
                  Зібрати ресурси ({workerStoredCount}/{STATION_MAX_CAPACITY})
                </button>
              </div>
            ) : workerRemainingMs > 0 ? (
              <div className="mt-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#5e3916]">
                  <Clock className="w-4 h-4 text-[#c26d13]" />
                  <span>До видобутку:</span>
                  <span className="tabular-nums text-sm font-black text-[#381d07]">
                    {formatDurationMmSs(workerRemainingMs)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onSpeedUpWorker(selectedWorkerStation.id)}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-gradient-to-b from-[#ff6ca2] to-[#c7265e] border border-[#ffc2d8] text-white font-black text-xs cursor-pointer hover:brightness-110"
                >
                  <RubyIcon className="w-3.5 h-3.5" />1
                </button>
              </div>
            ) : (
              <p className="mt-1.5 text-xs font-bold text-[#6e4a22]">
                Вільний. Натисніть на ділянку, щоб призначити чергу видобутку!
              </p>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================
          GROWING CROP CARD (Wheat countdown + 1-Ruby rush)
         ======================================================================== */}
      {!focusedStation && !selectedWorkerStation && growingPlot && growingPlot.cropId && (
        <div
          onPointerDown={stopCanvasBleed}
          onClick={stopCanvasBleed}
          className="pointer-events-auto absolute bottom-24 left-1/2 -translate-x-1/2 z-20 w-[min(92vw,320px)] rounded-3xl bg-gradient-to-b from-[#784925] to-[#3c210d] p-2 border-[3px] border-[#e3ad4f] shadow-[0_12px_28px_rgba(0,0,0,0.78)]"
        >
          <div className="rounded-2xl bg-gradient-to-b from-[#fbf1d9] to-[#ecdab2] border-2 border-[#b58746] p-3 text-[#3b210d]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ResourceIllustration resourceKey="wheat" className="w-6 h-6 shrink-0" />
                <span className="font-black text-sm">{CROPS[growingPlot.cropId].name}</span>
              </div>
              <button
                type="button"
                onClick={onCloseGrowingPlot}
                className="w-7 h-7 rounded-full bg-gradient-to-b from-[#e05246] to-[#a1251b] border border-[#ffc9c2] text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="mt-2 h-2.5 rounded-full bg-[#d9c193] border border-[#ad864c] overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#f7ca3e] to-[#68c732]"
                style={{ width: `${Math.round(getCropProgress(growingPlot, now) * 100)}%` }}
              />
            </div>
            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-[#6b4620] tabular-nums">
                Дозріває:{' '}
                {Math.max(
                  1,
                  Math.ceil(
                    CROPS[growingPlot.cropId].growDurationSec *
                      (1 - getCropProgress(growingPlot, now)),
                  ),
                )}
                с
              </span>
              <button
                type="button"
                onClick={() => onSpeedUpCrop(growingPlot.id)}
                className="flex items-center gap-1 px-3 py-1 rounded-xl bg-gradient-to-b from-[#ff6ca2] to-[#c7265e] border border-[#ffc2d8] text-white font-black text-xs cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Прискорити (1 <RubyIcon className="w-3.5 h-3.5 inline" />)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================
          SEED SHOP POPUP (When tapping an empty Farm Plot — Wheat)
         ======================================================================== */}
      {seedPickerPlotId && (
        <div
          onPointerDown={stopCanvasBleed}
          onClick={stopCanvasBleed}
          className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-[#140a03]/45 p-4"
        >
          <div className="w-full max-w-sm rounded-3xl bg-gradient-to-b from-[#7d4d27] via-[#5c3518] to-[#3b200d] p-2.5 border-[3px] border-[#e6b355] shadow-[0_18px_48px_rgba(0,0,0,0.85)]">
            <div className="rounded-2xl bg-gradient-to-b from-[#fcf3dc] to-[#eedbb4] border-2 border-[#ba8c49] p-4 text-[#3b210d]">
              <div className="flex items-center justify-between pb-2.5 border-b border-[#d4b681]">
                <h3 className="font-black text-base tracking-wide text-[#3b210d]">
                  Посів культури
                </h3>
                <button
                  type="button"
                  onClick={onCloseSeedPicker}
                  className="w-8 h-8 rounded-full bg-gradient-to-b from-[#e05246] to-[#a1251b] border-2 border-[#ffc9c2] text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4 stroke-[3]" />
                </button>
              </div>

              <div className="mt-3 space-y-2.5">
                {CROP_LIST.map((crop) => {
                  const canAfford = state.coins >= crop.seedCostCoins;
                  return (
                    <div
                      key={crop.id}
                      className="flex items-center justify-between gap-3 p-2.5 rounded-2xl bg-[#fff8e8] border-2 border-[#cfa96e] shadow-sm"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-14 h-14 rounded-xl bg-[#ebd7ad] border border-[#c29758] flex items-center justify-center shrink-0">
                          <CropIllustration cropId={crop.id} className="w-13 h-13" />
                        </div>
                        <div>
                          <div className="font-black text-sm text-[#381d07]">{crop.name}</div>
                          <div className="text-[11px] font-bold text-[#754f27]">
                            Ріст: {crop.growDurationSec}с · Врожай: +{crop.harvestYield}
                          </div>
                          <div className="flex items-center gap-1 mt-0.5 text-xs font-black text-[#9e620c]">
                            <CoinIcon className="w-4 h-4" />
                            {crop.seedCostCoins}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!canAfford}
                        onClick={() => onPlantSeedFromShop(seedPickerPlotId, crop.id)}
                        className={`px-3.5 py-2 rounded-xl font-black text-xs border-2 shadow transition-all ${
                          canAfford
                            ? 'bg-gradient-to-b from-[#6fe342] via-[#47b821] to-[#2e8712] border-[#c8ffab] text-white cursor-pointer hover:brightness-110 active:scale-95'
                            : 'bg-[#cbbba0] border-[#a8987d] text-[#6e604b] cursor-not-allowed'
                        }`}
                      >
                        Посіяти
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================
          BOTTOM-LEFT: VIZOR ICON-ONLY DARK TOOL MEDALLIONS + FULTER ADMIN/ZIP
         ======================================================================== */}
      <div
        onPointerDown={stopCanvasBleed}
        className="pointer-events-auto absolute bottom-2.5 left-2.5 flex flex-col-reverse sm:flex-row items-start sm:items-end gap-1.5 sm:gap-2"
      >
        <div className="flex items-end gap-1.5 sm:gap-2">
          {(
            [
              { id: 'dig', label: 'Вскопка землі (грядка)', Icon: ToolDigShovelIcon },
              { id: 'move', label: 'Перемістити', Icon: ToolMoveArrowsIcon },
              { id: 'sell', label: 'Продати', Icon: ToolSellCoinsIcon },
              { id: 'store', label: 'На склад', Icon: ToolStoreCrateIcon },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = activeTool === id;
            return (
              <button
                key={id}
                type="button"
                data-testid={`tool-${id}`}
                aria-label={label}
                title={label}
                onClick={() => onSelectTool(active ? 'none' : id)}
                className={`w-10 h-10 sm:w-12 sm:h-12 rounded-full flex items-center justify-center transition-all cursor-pointer active:scale-90 ${
                  active
                    ? 'bg-gradient-to-b from-[#ffe266] to-[#d98714] border-[2.5px] border-[#fff8cc] shadow-[0_0_16px_rgba(255,216,74,0.85),0_4px_10px_rgba(0,0,0,0.7)] -translate-y-1'
                    : 'bg-gradient-to-b from-[#543219] via-[#381f0d] to-[#211105] border-2 border-[#c79142] shadow-[0_4px_10px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,220,158,0.28)] hover:brightness-115'
                }`}
              >
                <Icon className="w-6 h-6 sm:w-8 sm:h-8 drop-shadow-[0_2px_2px_rgba(0,0,0,0.65)]" />
              </button>
            );
          })}
        </div>

        {/* Exclusive Fulter Admin & GitHub ZIP Buttons (stacked above tools on mobile so zero overlap with РИНОК/СКЛАД!) */}
        {isAdmin && (
          <div className="flex items-end gap-1.5 sm:ml-0.5 sm:pl-1.5 sm:border-l sm:border-[#d49d46]/50">
            <button
              type="button"
              data-testid="hud-admin-btn"
              title="Адмін-панель (Fulter)"
              onClick={() => onOpenModal('admin')}
              className="flex flex-col items-center justify-center w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-gradient-to-b from-[#9c32d9] to-[#561582] border-2 border-[#f2c4ff] text-white shadow-[0_4px_12px_rgba(40,6,64,0.75)] hover:brightness-115 active:scale-95 cursor-pointer"
            >
              <Shield className="w-4 h-4 sm:w-5 sm:h-5" />
              <span className="text-[7px] sm:text-[8px] font-black leading-none tracking-tight mt-0.5">АДМІН</span>
            </button>

            <button
              type="button"
              data-testid="hud-zip-btn"
              disabled={exportingZip}
              title="Завантажити GitHub ZIP архів (тільки Fulter)"
              onClick={onExportZip}
              className="flex flex-col items-center justify-center w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-gradient-to-b from-[#543219] to-[#261407] border-2 border-[#e3ad4f] text-[#ffe9b5] shadow-[0_4px_12px_rgba(0,0,0,0.7)] hover:brightness-115 active:scale-95 cursor-pointer disabled:opacity-60"
            >
              <ZipArchiveIcon className="w-6 h-6 sm:w-7 sm:h-7" />
            </button>
          </div>
        )}
      </div>

      {/* ========================================================================
          BOTTOM-RIGHT: AUTHENTIC VIZOR SCULPTED ARCHED "РИНОК" & "СКЛАД" BUTTONS
         ======================================================================== */}
      <div
        onPointerDown={stopCanvasBleed}
        className="pointer-events-auto absolute bottom-2.5 right-2.5 flex items-end gap-2 sm:gap-2.5"
      >
        <button
          type="button"
          data-testid="hud-market-btn"
          onClick={() => onOpenModal('shop')}
          className="relative group flex flex-col items-center justify-end min-w-[78px] sm:min-w-[92px] h-14 sm:h-16 px-3 pb-2 rounded-t-[26px] rounded-b-2xl bg-gradient-to-b from-[#c7ccd1] via-[#8c949c] to-[#565d63] border-[2.5px] border-[#292d30] shadow-[0_6px_14px_rgba(0,0,0,0.72),inset_0_2px_0_rgba(255,255,255,0.6)] hover:brightness-110 active:translate-y-0.5 transition-all cursor-pointer"
        >
          <ShovelMarketIcon className="w-8 h-8 sm:w-9 sm:h-9 -mt-5 drop-shadow-[0_3px_4px_rgba(0,0,0,0.65)] group-hover:scale-105 transition-transform" />
          <span className="font-black text-[11px] sm:text-xs tracking-wider text-white drop-shadow-[0_2px_1px_rgba(0,0,0,0.95)]">
            РИНОК
          </span>
        </button>

        <button
          type="button"
          data-testid="hud-storage-btn"
          onClick={() => onOpenModal('storage')}
          className="relative group flex flex-col items-center justify-end min-w-[78px] sm:min-w-[92px] h-14 sm:h-16 px-3 pb-2 rounded-t-[26px] rounded-b-2xl bg-gradient-to-b from-[#c7ccd1] via-[#8c949c] to-[#565d63] border-[2.5px] border-[#292d30] shadow-[0_6px_14px_rgba(0,0,0,0.72),inset_0_2px_0_rgba(255,255,255,0.6)] hover:brightness-110 active:translate-y-0.5 transition-all cursor-pointer"
        >
          <StorageArrowIcon className="w-8 h-8 sm:w-9 sm:h-9 -mt-5 drop-shadow-[0_3px_4px_rgba(0,0,0,0.65)] group-hover:scale-105 transition-transform" />
          <span className="font-black text-[11px] sm:text-xs tracking-wider text-white drop-shadow-[0_2px_1px_rgba(0,0,0,0.95)]">
            СКЛАД
          </span>
          {storedBuildingsTotal > 0 && (
            <span className="absolute -top-2 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-gradient-to-b from-[#ff7a2b] to-[#c93a0e] border-2 border-[#fff0c7] text-white font-black text-[10px] flex items-center justify-center shadow">
              {storedBuildingsTotal}
            </span>
          )}
        </button>
      </div>
    </div>
  );
}
