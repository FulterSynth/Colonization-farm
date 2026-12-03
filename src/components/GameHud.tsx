import {
  Axe,
  Clock,
  Crown,
  Package,
  Pickaxe,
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
  formatSeconds,
  RECIPE_LIST,
  RECIPES,
  RESOURCE_META,
  RESOURCE_ORDER,
  XP_PER_LEVEL,
} from '../game/catalog';
import {
  formatDurationMmSs,
  getCookRemainingMs,
  isCookReady,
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
  WORKER_HARVEST_DURATION_MS,
} from '../game/engine';
import type {
  FloatingPopup,
  QueueBadgeProjection,
  ResourceBarProjection,
} from '../game/three/IslandViewport';
import type {
  ActiveModal,
  ActiveToolMode,
  ColonyState,
  CropId,
  EntityKind,
  FoodId,
  ResourceKey,
} from '../game/types';
import {
  CoinIcon,
  GoldenLevelStarIcon,
  RubyIcon,
  BarnIcon,
  MarketStallIcon,
  NeighboursIcon,
  TrophyIcon,
  SpeakerIcon,
  StoneIcon,
  ToolDigShovelIcon,
  ToolMoveArrowsIcon,
  ToolSellCoinsIcon,
  ToolStoreCrateIcon,
  TropicalWoodIcon,
  WoodIcon,
  ZipArchiveIcon,
} from './HudIcons';
import { BuildingIllustration, CropIllustration, ResourceIllustration } from './ShopIllustrations';
import { useTweenedNumber } from './RewardFx';

export const POPUP_TONE_COLOR: Record<string, string> = {
  gold: '#ffe14d',
  xp: '#86e1ff',
  wood: '#ffc58a',
  stone: '#eef3f6',
  ruby: '#ff9cc2',
  info: '#ffffff',
  warn: '#ff9a7a',
};

const RESOURCE_NAMES: Partial<Record<EntityKind, string>> = {
  tree_palm: 'Пальма',
  tree_oak: 'Дуб',
  tree_pine: 'Сосна',
  rock_boulder: 'Камінь',
  rock_gold: 'Золота брила',
};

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
  resourceBars: ResourceBarProjection[];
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
  focusedKitchenId: string | null;
  onCloseKitchen: () => void;
  onStartCooking: (kitchenId: string, recipeId: FoodId) => void;
  onCollectCooking: (kitchenId: string) => void;
  onSpeedUpCooking: (kitchenId: string) => void;
  muted: boolean;
  onToggleMute: () => void;
  onOpenOnline: (tab: 'leaders' | 'neighbours') => void;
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
  resourceBars,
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
  focusedKitchenId,
  onCloseKitchen,
  onStartCooking,
  onCollectCooking,
  onSpeedUpCooking,
  muted,
  onToggleMute,
  onOpenOnline,
}: GameHudProps) {
  const shownCoins = useTweenedNumber(state.coins);
  const shownRubies = useTweenedNumber(state.rubies);
  const shownXp = useTweenedNumber(state.xp);
  const isAdmin = isAdminPlayerName(state.playerName);
  const xpNeed = XP_PER_LEVEL(state.level);
  const xpPct = Math.min(100, Math.round((shownXp / xpNeed) * 100));
  const island = state.islands[state.activeIsland];
  // Rubies can't be earned yet, so ruby rush buttons stay hidden until the player has some
  const canRush = state.rubies > 0;
  const workerMinutes = Math.round(WORKER_HARVEST_DURATION_MS / 60000);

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

  const kitchen = focusedKitchenId
    ? island.entities.find((e) => e.id === focusedKitchenId && e.kind === 'kitchen') ?? null
    : null;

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
          style={{
            left: p.screenX,
            top: p.screenY,
            color: POPUP_TONE_COLOR[p.tone] ?? '#ffffff',
          }}
          className="fixed float-text toon-text-sm text-base sm:text-lg whitespace-nowrap"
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
            title={b.blocked ? 'Робітник не може сюди дійти' : undefined}
            className={`px-2 py-0.5 rounded-full text-[12px] font-black leading-none border-2 shadow-[0_3px_8px_rgba(0,0,0,0.65)] ${
              b.blocked
                ? 'bg-gradient-to-b from-[#d9d4cc] to-[#9b948a] border-[#3a3530] text-[#2a2622]'
                : b.role === 'lumberjack'
                  ? 'bg-gradient-to-b from-[#ffdf59] to-[#d48b13] border-[#3d2105] text-[#291403]'
                  : 'bg-gradient-to-b from-[#78ecff] to-[#1e8bb5] border-[#0a2f42] text-[#05202e]'
            } ${b.active ? 'scale-110' : ''}`}
          >
            {b.blocked ? '⛔ ' : ''}#{b.order}
          </div>
        </div>
      ))}

      {/* Hit-point pips over trees and rocks: one pip per remaining hit, queued hits blink */}
      {resourceBars.map((b) => {
        const ent = island.entities.find((e) => e.id === b.entityId);
        const name = ent ? RESOURCE_NAMES[ent.kind] : undefined;
        const firstQueued = Math.max(0, b.hp - b.pending);
        const wide = b.maxHp <= 2;
        const ToolIcon = b.kind === 'tree' ? Axe : Pickaxe;
        return (
          <div
            key={b.entityId}
            style={{ left: b.screenX, top: b.screenY }}
            className="fixed -translate-x-1/2 -translate-y-full flex flex-col items-center gap-1 pointer-events-none"
          >
            {b.hovered && name && (
              <span className="toon-text-xs text-[11px] sm:text-xs leading-none whitespace-nowrap text-center">
                {name}
                <span className="block text-[10px] sm:text-[11px] opacity-90 mt-0.5">
                  {b.order !== null
                    ? `#${b.order} у черзі · клік: скасувати`
                    : b.auto
                      ? `${b.kind === 'tree' ? 'Рубає лісоруб' : 'Б\'є каменяр'} · клік: зробити першим`
                      : b.kind === 'tree'
                        ? 'Доручити лісорубу'
                        : 'Доручити каменяру'}
                </span>
              </span>
            )}
            <div className={`res-hp ${b.pending > 0 ? 'res-hp-busy' : ''}`}>
              <span className="res-hp-icon">
                <ToolIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4" strokeWidth={3} />
              </span>
              {Array.from({ length: b.maxHp }, (_, i) => {
                const alive = i < b.hp;
                const queued = alive && i >= firstQueued;
                const active = queued && i === b.hp - 1 && b.progress > 0;
                const fill = !alive ? 0 : active ? Math.max(0, 1 - b.progress) : 1;
                return (
                  <span
                    key={i}
                    className={`res-hp-pip ${wide ? 'res-hp-pip-wide' : ''} ${queued ? 'res-hp-pip-queued' : ''}`}
                  >
                    <span className="res-hp-pip-fill" style={{ width: `${fill * 100}%` }} />
                  </span>
                );
              })}
            </div>
          </div>
        );
      })}

      {/* ========================================================================
          TOP BAR — big level star + nameplate, chunky currency counters
         ======================================================================== */}
      <div className="absolute top-3 left-3 right-3 flex items-start justify-between gap-2">
        {/* Top-left: level star overlapping a wooden nameplate with XP bar */}
        <div onPointerDown={stopCanvasBleed} className="pointer-events-auto flex items-center">
          <button
            type="button"
            onClick={onEditName}
            title="Профіль колоніста"
            className="relative flex items-center wood-frame wood-frame-sm !rounded-2xl !py-0.5 !pr-1.5 sm:!pr-2 !pl-10 sm:!pl-14 cursor-pointer transition-transform hover:scale-[1.03] active:scale-95"
          >
            <div
              data-fly-target="xp"
              className="absolute -left-4 -top-3 w-14 h-14 sm:w-[4.6rem] sm:h-[4.6rem] flex items-center justify-center star-pulse"
            >
              <GoldenLevelStarIcon className="absolute inset-0 w-full h-full drop-shadow-[0_4px_0_rgba(60,30,5,0.55)]" />
              <span className="relative toon-text text-xl sm:text-2xl leading-none mt-1">
                {state.level}
              </span>
            </div>

            <div className="flex flex-col items-stretch gap-1 min-w-[84px] sm:min-w-[160px] pl-2 pr-1 py-1 sm:py-1.5">
              <div className="flex items-center gap-1.5 justify-between">
                <span className="toon-text-sm text-sm sm:text-base leading-tight truncate max-w-[84px] sm:max-w-[150px]">
                  {state.playerName}
                </span>
                {isAdmin && <Crown className="w-4 h-4 text-[#ffe14d] shrink-0 drop-shadow-[0_1px_0_#3b1d06]" />}
              </div>
              <div className="xp-bar">
                <div className="xp-bar-fill" style={{ width: `${Math.max(8, xpPct)}%` }} />
                <span className="absolute inset-0 flex items-center justify-center toon-text-xs text-[10px] sm:text-[11px] leading-none tabular-nums">
                  {shownXp} / {xpNeed}
                </span>
              </div>
            </div>
          </button>
        </div>

        {/* Phones: sound toggle sits under the nameplate to keep the top row narrow */}
        <button
          type="button"
          onPointerDown={stopCanvasBleed}
          onClick={onToggleMute}
          aria-label={muted ? 'Увімкнути звук' : 'Вимкнути звук'}
          className="sm:!hidden pointer-events-auto absolute left-0 top-[4.2rem] hud-tool !w-9 !h-9"
        >
          <SpeakerIcon muted={muted} className="w-5 h-5" />
        </button>

        {/* Top-right: currency counters + resource strip */}
        <div
          onPointerDown={stopCanvasBleed}
          className="pointer-events-auto flex flex-col items-end gap-4 max-w-[60vw] sm:max-w-none"
        >
          <div className="flex flex-wrap justify-end items-center gap-x-4 gap-y-2.5 sm:gap-5">
            <div className="hud-counter min-w-[86px] sm:min-w-[116px]">
              <span data-fly-target="coins" className="hud-counter-icon">
                <CoinIcon className="w-full h-full" />
              </span>
              <span data-testid="hud-coins" className="flex-1 text-right text-sm sm:text-lg">
                {shownCoins}
              </span>
              <button
                type="button"
                className="hud-plus"
                title="Заробити монети на ринку"
                onClick={() => onOpenModal('shop')}
              >
                +
              </button>
            </div>

            <div className="hud-counter min-w-[66px] sm:min-w-[96px]">
              <span data-fly-target="rubies" className="hud-counter-icon">
                <RubyIcon className="w-full h-full" />
              </span>
              <span data-testid="hud-rubies" className="flex-1 text-right text-sm sm:text-lg">
                {shownRubies}
              </span>
            </div>

            <button
              type="button"
              onClick={onToggleMute}
              title={muted ? 'Увімкнути звук' : 'Вимкнути звук'}
              aria-label={muted ? 'Увімкнути звук' : 'Вимкнути звук'}
              className="hud-tool !hidden sm:!flex !w-11 !h-11"
            >
              <SpeakerIcon muted={muted} className="w-6 h-6 sm:w-7 sm:h-7" />
            </button>
          </div>

          {/* Stocked resources strip (each chip is also a landing spot for flying resource icons) */}
          {(() => {
            const stockedResources = RESOURCE_ORDER.filter((key) => (state.resources[key] ?? 0) > 0);
            if (stockedResources.length === 0) return null;
            const testIdMap: Partial<Record<ResourceKey, string>> = {
              wood: 'hud-wood',
              tropicalWood: 'hud-tropical-wood',
              tropicalLeaves: 'hud-tropical-leaves',
              stone: 'hud-stone',
              wheat: 'hud-wheat',
            };
            return (
              <div data-testid="hud-resources-bar" className="flex flex-wrap justify-end items-center gap-1.5">
                {stockedResources.map((key) => {
                  const meta = RESOURCE_META[key];
                  const count = state.resources[key] ?? 0;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => onOpenModal('storage')}
                      title={`${meta.name}: ${count} шт. (Склад)`}
                      className="flex items-center gap-0.5 pl-0.5 pr-2 h-8 rounded-full bg-gradient-to-b from-[#fffdf5] to-[#f1dfb8] border-[2.5px] border-[#5a300b] shadow-[0_2px_0_#5a300b] cursor-pointer transition-transform hover:-translate-y-0.5"
                    >
                      <span data-fly-target={key} className="w-7 h-7 flex items-center justify-center shrink-0">
                        <ResourceIllustration resourceKey={key} className="w-7 h-7" />
                      </span>
                      <span
                        data-testid={testIdMap[key] ?? `hud-${key}`}
                        className="text-[#4a2507] font-black text-xs sm:text-sm tabular-nums leading-none"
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
        <div key={toast} className="absolute top-[5.5rem] left-1/2 z-20 max-w-[90vw] toast-drop">
          <div className="px-5 py-2 rounded-2xl bg-gradient-to-b from-[#fffdf5] to-[#f4e2bb] border-[3px] border-[#5a300b] shadow-[0_4px_0_#5a300b,0_10px_18px_rgba(0,0,0,0.35)] text-[#4a2507] font-extrabold text-xs sm:text-sm text-center">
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
          className="pointer-events-auto absolute bottom-28 left-1/2 z-20 flex items-center gap-2.5 pl-4 pr-2 py-2 rounded-full bg-gradient-to-b from-[#fffdf5] to-[#f4e2bb] border-[3px] border-[#5a300b] shadow-[0_4px_0_#5a300b,0_12px_22px_rgba(0,0,0,0.35)] slide-up-in"
        >
          <span className="text-[#4a2507] font-black text-xs sm:text-sm whitespace-nowrap">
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
            className="jelly jelly-blue px-3.5 py-1.5 text-xs sm:text-sm"
          >
            <RotateCw className="w-4 h-4" strokeWidth={3} />
            Повернути
          </button>
          <button
            type="button"
            onClick={onCancelBuild}
            className="jelly jelly-red px-3.5 py-1.5 text-xs sm:text-sm"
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
          className="pointer-events-auto absolute bottom-28 left-1/2 z-20 flex items-center gap-2.5 pl-4 pr-2 py-2 max-w-[92vw] rounded-full bg-gradient-to-b from-[#fffdf5] to-[#f4e2bb] border-[3px] border-[#5a300b] shadow-[0_4px_0_#5a300b,0_12px_22px_rgba(0,0,0,0.35)] slide-up-in"
        >
          <span className="text-[#4a2507] font-black text-xs sm:text-sm">
            {activeTool === 'dig' && 'Вскопка: натисніть на вільну землю, щоб створити грядку (20 монет, 1 дерево)'}
            {activeTool === 'move' && 'Переміщення: оберіть станцію або грядку на острові'}
            {activeTool === 'sell' && 'Продаж: оберіть станцію або грядку, щоб продати'}
            {activeTool === 'store' && 'На склад: оберіть станцію або грядку, щоб сховати'}
          </span>
          <button
            type="button"
            onClick={() => onSelectTool('none')}
            className="close-x !w-8 !h-8 shrink-0"
            aria-label="Вимкнути інструмент"
          >
            <X className="w-4 h-4" strokeWidth={4} />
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
          className="pointer-events-auto absolute bottom-28 left-1/2 z-20 w-[min(94vw,440px)] wood-frame wood-frame-sm slide-up-in"
        >
          {/* Inner Warm Vizor Parchment Panel */}
          <div className="parchment p-3">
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
                className="close-x !w-9 !h-9 shrink-0"
                aria-label="Закрити вікно ділянки"
              >
                <X className="w-5 h-5" strokeWidth={4} />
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
                  className="jelly jelly-green flex-1 min-w-[160px] px-4 py-2 text-sm"
                >
                  <Package className="w-4 h-4" />
                  Зібрати ({focusedStored.length}/{STATION_MAX_CAPACITY})
                </button>
              ) : (
                <div className="flex-1 text-[11px] font-bold text-[#6e4a22] leading-snug">
                  {focusedStation.kind === 'lumberjack_hut' ? 'Лісоруб' : 'Каменяр'} сам іде до
                  найближчих{' '}
                  <span className="font-black text-[#3a1f09]">
                    {focusedStation.kind === 'lumberjack_hut' ? 'дерев' : 'каменів'}
                  </span>
                  , коли немає замовлень. Клацніть дерево чи камінь — і воно стане наступним у
                  черзі (#1, #2…); ще клік — скасувати.
                </div>
              )}

              {!focusedFull && focusedRemainingMs > 0 &&
                (canRush ? (
                  <button
                    type="button"
                    onClick={() => onSpeedUpWorker(focusedStation.id)}
                    className="jelly jelly-pink px-3.5 py-2 text-xs sm:text-sm"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span className="tabular-nums">{formatDurationMmSs(focusedRemainingMs)}</span>
                    <span className="flex items-center gap-0.5 pl-1 border-l border-white/40">
                      <RubyIcon className="w-3.5 h-3.5" />1
                    </span>
                  </button>
                ) : (
                  <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#f3e2bd] border-2 border-[#c9a66b] text-xs sm:text-sm font-black text-[#4a2a0c]">
                    <Clock className="w-3.5 h-3.5 text-[#c26d13]" />
                    <span className="tabular-nums">{formatDurationMmSs(focusedRemainingMs)}</span>
                  </span>
                ))}
            </div>

            {/* Queue Footer Row */}
            <div className="mt-2 pt-2 border-t border-[#d4b681] flex items-center justify-between gap-2 text-[11px] font-bold text-[#6e4a22]">
              <span>
                Замовлень: <strong className="text-[#3b210d]">{focusedQueue.length}</strong> · 1{' '}
                {focusedStation.kind === 'lumberjack_hut' ? 'колода' : 'камінь'} = {workerMinutes} хв
              </span>
              {focusedQueue.length > 0 && (
                <button
                  type="button"
                  onClick={() => onClearStationQueue(focusedStation.id)}
                  className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#e6cea0] hover:bg-[#dbb97f] border border-[#b89254] text-[#5c3210] font-extrabold cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  Скасувати всі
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
          className="pointer-events-auto absolute bottom-28 left-1/2 z-20 w-[min(92vw,350px)] wood-frame wood-frame-sm slide-up-in"
        >
          <div className="parchment p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="font-black text-sm">
                {selectedWorkerStation.kind === 'lumberjack_hut' ? 'Лісоруб' : 'Каменяр'}
              </div>
              <button
                type="button"
                onClick={onCloseWorkerTimer}
                className="close-x !w-9 !h-9 shrink-0"
              >
                <X className="w-5 h-5" strokeWidth={4} />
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
                  className="jelly jelly-green w-full py-2 text-sm"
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
                {canRush && (
                  <button
                    type="button"
                    onClick={() => onSpeedUpWorker(selectedWorkerStation.id)}
                    className="jelly jelly-pink px-3.5 py-1.5 text-sm"
                  >
                    <RubyIcon className="w-3.5 h-3.5" />1
                  </button>
                )}
              </div>
            ) : (
              <p className="mt-1.5 text-xs font-bold text-[#6e4a22]">
                {getStationQueue(selectedWorkerStation).length > 0
                  ? 'Не може дійти до жодного замовлення — шлях закрито. Перемістіть будівлі.'
                  : selectedWorkerStation.kind === 'lumberjack_hut'
                    ? 'Немає дерев, до яких можна дійти — лісоруб чекає.'
                    : 'Немає каменів, до яких можна дійти — каменяр чекає.'}
              </p>
            )}
            {!workerFull && workerStoredCount > 0 && (
              <button
                type="button"
                onClick={() => onCollectStation(selectedWorkerStation.id)}
                className="jelly jelly-green w-full mt-2 py-1.5 text-sm"
              >
                Зібрати ({workerStoredCount}/{STATION_MAX_CAPACITY})
              </button>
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
          className="pointer-events-auto absolute bottom-28 left-1/2 z-20 w-[min(92vw,330px)] wood-frame wood-frame-sm slide-up-in"
        >
          <div className="parchment p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ResourceIllustration resourceKey={growingPlot.cropId} className="w-6 h-6 shrink-0" />
                <span className="font-black text-sm">{CROPS[growingPlot.cropId].name}</span>
              </div>
              <button
                type="button"
                onClick={onCloseGrowingPlot}
                className="close-x !w-9 !h-9 shrink-0"
              >
                <X className="w-5 h-5" strokeWidth={4} />
              </button>
            </div>
            <div className="mt-2 xp-bar !h-4">
              <div
                className="xp-bar-fill !bg-[linear-gradient(180deg,rgba(255,255,255,0.55)_0%,rgba(255,255,255,0)_50%),linear-gradient(90deg,#ffd23f,#7bd43a)]"
                style={{ width: `${Math.round(getCropProgress(growingPlot, now) * 100)}%` }}
              />
            </div>
            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-[#6b4620] tabular-nums">
                Дозріває:{' '}
                {formatDurationMmSs(
                  Math.max(
                    1000,
                    CROPS[growingPlot.cropId].growDurationSec *
                      1000 *
                      (1 - getCropProgress(growingPlot, now)),
                  ),
                )}
              </span>
              {canRush && (
                <button
                  type="button"
                  onClick={() => onSpeedUpCrop(growingPlot.id)}
                  className="jelly jelly-pink px-3.5 py-1.5 text-xs sm:text-sm"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Прискорити (1 <RubyIcon className="w-3.5 h-3.5 inline" />)
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================
          FIELD KITCHEN WINDOW (pick a recipe, watch it cook, collect the dish)
         ======================================================================== */}
      {kitchen && !focusedStation && !selectedWorkerStation && (
        <div
          data-testid="kitchen-window"
          onPointerDown={stopCanvasBleed}
          onClick={stopCanvasBleed}
          className="pointer-events-auto absolute bottom-28 left-1/2 z-20 w-[min(94vw,460px)] wood-frame wood-frame-sm slide-up-in"
        >
          <div className="parchment p-3">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#d4b681]">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-12 h-12 rounded-xl bg-[#e3cea0] border-2 border-[#b88d4b] flex items-center justify-center shrink-0 overflow-hidden shadow-inner">
                  <BuildingIllustration kind="kitchen" className="w-12 h-12" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-black text-sm sm:text-base leading-tight text-[#3d210b]">Польова кухня</h3>
                  <p className="text-[11px] font-bold text-[#754f27]">
                    Страви дорого продаються на ринку
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onCloseKitchen}
                className="close-x !w-9 !h-9 shrink-0"
                aria-label="Закрити кухню"
              >
                <X className="w-5 h-5" strokeWidth={4} />
              </button>
            </div>

            {kitchen.cookRecipeId ? (
              (() => {
                const recipe = RECIPES[kitchen.cookRecipeId];
                const ready = isCookReady(kitchen, now);
                const remaining = getCookRemainingMs(kitchen, now);
                const pct = Math.round((1 - remaining / (recipe.cookSec * 1000)) * 100);
                return (
                  <div className="mt-2.5 flex items-center gap-3">
                    <div className="farm-card-art w-16 h-16 flex items-center justify-center shrink-0">
                      <ResourceIllustration resourceKey={recipe.id} className="w-13 h-13" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="font-black text-sm text-[#381d07]">{recipe.name}</div>
                      <div className="mt-1 xp-bar !h-4">
                        <div
                          className="xp-bar-fill !bg-[linear-gradient(180deg,rgba(255,255,255,0.55)_0%,rgba(255,255,255,0)_50%),linear-gradient(90deg,#ffb23f,#f2652e)]"
                          style={{ width: `${Math.max(6, pct)}%` }}
                        />
                      </div>
                      <div className="mt-1 text-[11px] font-extrabold text-[#6b4620] tabular-nums">
                        {ready ? 'Готово! Заберіть страву.' : `Готується: ${formatDurationMmSs(remaining)}`}
                      </div>
                    </div>
                    {ready ? (
                      <button
                        type="button"
                        data-testid="kitchen-collect"
                        onClick={() => onCollectCooking(kitchen.id)}
                        className="jelly jelly-green px-4 py-2 text-sm shrink-0"
                      >
                        Забрати
                      </button>
                    ) : canRush ? (
                      <button
                        type="button"
                        onClick={() => onSpeedUpCooking(kitchen.id)}
                        className="jelly jelly-pink px-3 py-1.5 text-xs shrink-0"
                      >
                        <Sparkles className="w-3.5 h-3.5" />1 <RubyIcon className="w-3.5 h-3.5 inline" />
                      </button>
                    ) : null}
                  </div>
                );
              })()
            ) : (
              <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[38vh] overflow-y-auto colony-scroll pr-0.5">
                {RECIPE_LIST.map((recipe) => {
                  const locked = state.level < recipe.unlockLevel;
                  const inputs = Object.entries(recipe.inputs) as Array<[ResourceKey, number]>;
                  const canCook = !locked && inputs.every(([k, q]) => (state.resources[k] ?? 0) >= q);
                  const meta = RESOURCE_META[recipe.id];
                  return (
                    <div
                      key={recipe.id}
                      data-testid={`recipe-${recipe.id}`}
                      className={`farm-card p-2 flex flex-col gap-1.5 ${locked ? 'opacity-60 grayscale-[0.6]' : ''}`}
                    >
                      <div className="flex items-center gap-2">
                        <div className="farm-card-art w-12 h-12 flex items-center justify-center shrink-0">
                          <ResourceIllustration resourceKey={recipe.id} className="w-10 h-10" />
                        </div>
                        <div className="min-w-0">
                          <div className="font-black text-[13px] text-[#381d07] leading-tight">{recipe.name}</div>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] font-bold text-[#754f27]">
                            <span className="inline-flex items-center gap-0.5 whitespace-nowrap">
                              <Clock className="w-3 h-3" />
                              {formatSeconds(recipe.cookSec)}
                            </span>
                            <span className="inline-flex items-center gap-0.5 whitespace-nowrap">
                              <CoinIcon className="w-3.5 h-3.5" />
                              {meta.sellValue}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex flex-wrap gap-1">
                          {inputs.map(([k, q]) => {
                            const have = state.resources[k] ?? 0;
                            return (
                              <span
                                key={k}
                                title={RESOURCE_META[k].name}
                                className={`price-tag !text-[11px] !py-0 !pl-0.5 ${have >= q ? '' : 'price-tag-bad'}`}
                              >
                                <ResourceIllustration resourceKey={k} className="w-5 h-5" />
                                {have}/{q}
                              </span>
                            );
                          })}
                        </div>
                        {locked ? (
                          <span className="text-[10px] font-black text-[#6e4a22] whitespace-nowrap">
                            Рівень {recipe.unlockLevel}
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={!canCook}
                            onClick={() => onStartCooking(kitchen.id, recipe.id)}
                            className="jelly jelly-orange px-3 py-1 text-xs shrink-0"
                          >
                            Готувати
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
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
          className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-[#1a0d03]/45 p-4 fade-in"
        >
          <div className="relative w-full max-w-sm wood-frame !pt-9 pop-in">
            <div className="absolute -top-6 left-1/2 -translate-x-1/2 ribbon ribbon-green">
              <h3 className="toon-text text-lg sm:text-xl whitespace-nowrap">Посів культури</h3>
            </div>
            <div className="parchment p-4">
              <div className="absolute -top-4 -right-4 z-10">
                <button
                  type="button"
                  onClick={onCloseSeedPicker}
                  className="close-x !w-9 !h-9 shrink-0"
                >
                  <X className="w-5 h-5" strokeWidth={4} />
                </button>
              </div>

              <div className="mt-3 space-y-2.5">
                {CROP_LIST.map((crop) => {
                  const canAfford = state.coins >= crop.seedCostCoins;
                  const locked = state.level < crop.unlockLevel;
                  return (
                    <div
                      key={crop.id}
                      className={`farm-card flex items-center justify-between gap-3 p-2.5 ${locked ? 'opacity-60 grayscale-[0.6]' : ''}`}
                    >
                      <div className="flex items-center gap-3">
                        <div className="farm-card-art w-16 h-16 flex items-center justify-center shrink-0">
                          <CropIllustration cropId={crop.id} className="w-13 h-13" />
                        </div>
                        <div>
                          <div className="font-black text-sm text-[#381d07]">{crop.name}</div>
                          <div className="text-[11px] font-bold text-[#754f27]">
                            Ріст: {formatSeconds(crop.growDurationSec)} · Врожай: +{crop.harvestYield}
                          </div>
                          <div className="flex items-center gap-1 mt-0.5 text-xs font-black text-[#9e620c]">
                            <CoinIcon className="w-4 h-4" />
                            {crop.seedCostCoins}
                          </div>
                        </div>
                      </div>
                      {locked ? (
                        <span className="px-3 py-2 rounded-xl bg-[#e3cfa3] border-2 border-[#b88d4b] text-[11px] font-black text-[#6e4a22] text-center leading-tight">
                          Рівень
                          <br />
                          {crop.unlockLevel}
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={!canAfford}
                          onClick={() => onPlantSeedFromShop(seedPickerPlotId, crop.id)}
                          className="jelly jelly-green px-4 py-2 text-sm"
                        >
                          Посіяти
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================
          BOTTOM-LEFT: round tool buttons (dig / move / sell / store) + admin
         ======================================================================== */}
      <div
        onPointerDown={stopCanvasBleed}
        className="pointer-events-auto absolute bottom-3 left-3 flex flex-col-reverse sm:flex-row items-start sm:items-end gap-2 sm:gap-3"
      >
        <div className="tool-dock flex flex-col sm:flex-row items-center sm:items-end gap-2.5 sm:gap-3 px-2 py-2.5 sm:px-3 sm:py-2.5">
          {(
            [
              { id: 'dig', label: 'Вскопати грядку', Icon: ToolDigShovelIcon },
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
                className={`hud-tool !w-12 !h-12 sm:!w-[3.7rem] sm:!h-[3.7rem] ${active ? 'hud-tool-active' : ''}`}
              >
                <Icon className="w-8 h-8 sm:w-10 sm:h-10 drop-shadow-[0_2px_0_rgba(60,30,5,0.5)]" />
              </button>
            );
          })}
        </div>

        {isAdmin && (
          <div className="flex items-end gap-2">
            <button
              type="button"
              data-testid="hud-admin-btn"
              title="Адмін-панель (Fulter)"
              onClick={() => onOpenModal('admin')}
              className="jelly jelly-purple !w-11 !h-11 sm:!w-12 sm:!h-12 flex-col !gap-0 text-[8px]"
            >
              <Shield className="w-5 h-5" strokeWidth={3} />
              <span className="leading-none">АДМІН</span>
            </button>

            <button
              type="button"
              data-testid="hud-zip-btn"
              disabled={exportingZip}
              title="Завантажити GitHub ZIP архів (тільки Fulter)"
              onClick={onExportZip}
              className="hud-tool !w-11 !h-11 sm:!w-12 sm:!h-12"
            >
              <ZipArchiveIcon className="w-7 h-7 sm:w-8 sm:h-8" />
            </button>
          </div>
        )}
      </div>

      {/* ========================================================================
          BOTTOM-RIGHT: big round "Ринок" & "Склад" buttons
         ======================================================================== */}
      {/* Online: leaderboard (and neighbours) on the right edge, above the market */}
      <div
        onPointerDown={stopCanvasBleed}
        className="pointer-events-auto absolute right-4 sm:right-6 bottom-[8.2rem] sm:bottom-[9.4rem] flex flex-col items-center gap-6"
      >
        <button
          type="button"
          data-testid="hud-neighbours-btn"
          onClick={() => onOpenOnline('neighbours')}
          className="hud-round group !w-14 !h-14 sm:!w-16 sm:!h-16"
          aria-label="Сусіди"
        >
          <NeighboursIcon className="w-10 h-10 sm:w-11 sm:h-11 -mt-0.5 group-hover:rotate-[6deg] transition-transform" />
          <span className="hud-round-label toon-text-sm text-[11px] sm:text-xs">Сусіди</span>
        </button>
        <button
          type="button"
          data-testid="hud-leaders-btn"
          onClick={() => onOpenOnline('leaders')}
          className="hud-round group !w-14 !h-14 sm:!w-16 sm:!h-16"
          aria-label="Лідери"
        >
          <TrophyIcon className="w-9 h-9 sm:w-10 sm:h-10 -mt-0.5 group-hover:rotate-[-8deg] transition-transform" />
          <span className="hud-round-label toon-text-sm text-[11px] sm:text-xs">Лідери</span>
        </button>
      </div>

      <div
        onPointerDown={stopCanvasBleed}
        className="pointer-events-auto absolute bottom-6 right-4 sm:right-6 flex items-end gap-5 sm:gap-7"
      >
        <button
          type="button"
          data-testid="hud-market-btn"
          onClick={() => onOpenModal('shop')}
          className="hud-round group !w-16 !h-16 sm:!w-[4.6rem] sm:!h-[4.6rem]"
          aria-label="Ринок"
        >
          <MarketStallIcon className="w-11 h-11 sm:w-[3.3rem] sm:h-[3.3rem] -mt-1 group-hover:rotate-[-6deg] transition-transform" />
          <span className="hud-round-label toon-text-sm text-xs sm:text-sm">Ринок</span>
        </button>

        <button
          type="button"
          data-testid="hud-storage-btn"
          onClick={() => onOpenModal('storage')}
          className="hud-round group !w-16 !h-16 sm:!w-[4.6rem] sm:!h-[4.6rem]"
          aria-label="Склад"
        >
          <BarnIcon className="w-11 h-11 sm:w-[3.3rem] sm:h-[3.3rem] -mt-1 group-hover:rotate-[6deg] transition-transform" />
          <span className="hud-round-label toon-text-sm text-xs sm:text-sm">Склад</span>
          {storedBuildingsTotal > 0 && <span className="badge-bubble">{storedBuildingsTotal}</span>}
        </button>
      </div>
    </div>
  );
}
