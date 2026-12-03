import { useState } from 'react';
import {
  Check,
  Coins,
  Crown,
  Download,
  Hammer,
  Package,
  Shield,
  Sparkles,
  Sun,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  BUILDING_BY_KIND,
  BUILDINGS,
  ENERGY_REFILL_RUBY_COST,
  MAX_ENERGY,
  RESOURCE_META,
  RESOURCE_ORDER,
} from '../game/catalog';
import {
  formatDurationMmSs,
  getEnergy,
  getEnergyNextInMs,
  isAdminPlayerName,
} from '../game/engine';
import type { ActiveModal, ColonyState, EntityKind, ResourceKey } from '../game/types';
import { CoinIcon, EnergyIcon, RubyIcon, StoneIcon, WoodIcon } from './HudIcons';
import { BuildingIllustration, ResourceIllustration } from './ShopIllustrations';

interface ModalsProps {
  modal: ActiveModal;
  state: ColonyState;
  exportingZip: boolean;
  onClose: () => void;
  onStartBuild: (kind: EntityKind) => void;
  onStartPlaceStored: (kind: EntityKind) => void;
  onSellResource: (key: ResourceKey, qty: number) => void;
  onEatFood: (key: ResourceKey) => void;
  onRefillEnergy: () => void;
  now: number;
  onAdminAction: (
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
  ) => void;
}

export function Modals({
  modal,
  state,
  exportingZip,
  onClose,
  onStartBuild,
  onStartPlaceStored,
  onSellResource,
  onEatFood,
  onRefillEnergy,
  now,
  onAdminAction,
}: ModalsProps) {
  const [shopTab, setShopTab] = useState<'buy' | 'sell'>('buy');
  const [shopCat, setShopCat] = useState<'all' | 'worker' | 'farm' | 'production'>('all');
  const [storageTab, setStorageTab] = useState<'resources' | 'buildings'>('resources');

  if (!modal) return null;

  const isAdmin = isAdminPlayerName(state.playerName);
  const stopBg = (e: React.MouseEvent | React.PointerEvent) => e.stopPropagation();

  const title =
    modal === 'shop'
      ? 'Ринок'
      : modal === 'storage'
        ? 'Склад'
        : modal === 'energy'
          ? 'Енергія'
          : 'Адмін-панель';
  const stockedKeys = RESOURCE_ORDER.filter((k) => (state.resources[k] ?? 0) > 0);
  const foodKeys = RESOURCE_ORDER.filter((k) => RESOURCE_META[k].kind === 'food');
  const energyNow = getEnergy(state, now);
  const energyMax = MAX_ENERGY(state.level);
  const energyNextMs = getEnergyNextInMs(state, now);

  const filteredBuildings = BUILDINGS.filter((b) =>
    shopCat === 'all' ? true : b.category === shopCat,
  );

  const storedBuildingEntries = (Object.entries(state.storedBuildings ?? {}) as Array<
    [EntityKind, number]
  >).filter(([, qty]) => qty > 0);

  return (
    <div
      data-testid={`modal-${modal}`}
      onPointerDown={stopBg}
      onClick={onClose}
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#1a0d03]/55 p-4 sm:p-6 select-none fade-in"
    >
      {/* Wooden window with a ribbon title */}
      <div
        onClick={stopBg}
        className="relative w-full max-w-2xl max-h-[84vh] mt-8 flex flex-col wood-frame !pt-10 pop-in"
      >
        <div
          className={`absolute -top-7 left-1/2 -translate-x-1/2 z-10 ribbon ${
            modal === 'shop' || modal === 'energy'
              ? 'ribbon-green'
              : modal === 'storage'
                ? 'ribbon-blue'
                : 'ribbon-purple'
          }`}
        >
          {modal === 'admin' && <Crown className="w-6 h-6 text-[#ffe14d] drop-shadow-[0_2px_0_#36095e]" />}
          <h2 className="toon-text text-xl sm:text-2xl whitespace-nowrap">{title}</h2>
        </div>

        <button
          type="button"
          data-testid="modal-close-btn"
          onClick={onClose}
          className="close-x absolute -top-4 -right-4 z-10"
          aria-label="Закрити вікно"
        >
          <X className="w-6 h-6" strokeWidth={4} />
        </button>

        <div className="flex-1 overflow-y-auto colony-scroll parchment p-3 sm:p-4">
          {/* ==================== MARKET (РИНОК) ==================== */}
          {modal === 'shop' && (
            <div>
              {/* Top Tabs: Buy / Sell */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b-2 border-dashed border-[#d9b47a]">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShopTab('buy')}
                    className={`tab-wood ${shopTab === 'buy' ? 'tab-wood-active' : ''}`}
                  >
                    Купити
                  </button>
                  <button
                    type="button"
                    onClick={() => setShopTab('sell')}
                    className={`tab-wood ${shopTab === 'sell' ? 'tab-wood-active' : ''}`}
                  >
                    Продаж ресурсів
                  </button>
                </div>

                {shopTab === 'buy' && (
                  <div className="flex items-center gap-1">
                    {(
                      [
                        { id: 'all', label: 'Усі' },
                        { id: 'worker', label: 'Помічники' },
                        { id: 'farm', label: 'Ферма' },
                        { id: 'production', label: 'Кухня' },
                      ] as const
                    ).map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setShopCat(cat.id)}
                        className={`tab-wood !px-3 !py-1 !text-xs ${shopCat === cat.id ? 'tab-wood-active' : ''}`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {shopTab === 'buy' ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-3">
                  {filteredBuildings.map((b) => {
                    const lockedLevel = (b.unlockLevel ?? 1) > state.level ? b.unlockLevel : null;
                    const affordable =
                      !lockedLevel &&
                      state.coins >= b.costCoins &&
                      state.resources.wood >= b.costWood &&
                      state.resources.stone >= b.costStone;
                    return (
                      <div
                        key={b.kind}
                        data-testid={`shop-item-${b.kind}`}
                        className="farm-card flex flex-col justify-between p-2.5"
                      >
                        <div>
                          <div className="farm-card-art h-28 flex items-center justify-center">
                            <BuildingIllustration kind={b.kind} className="w-24 h-24" />
                          </div>
                          <h3 className="mt-2 font-black text-base text-[#4a2507] leading-tight">{b.name}</h3>
                          <p className="mt-0.5 text-[11px] font-semibold text-[#6e4a22] leading-snug">
                            {b.description}
                          </p>
                        </div>

                        <div className="mt-3">
                          <div className="flex flex-wrap items-center gap-1.5 mb-2.5">
                            <span
                              className={`price-tag ${state.coins >= b.costCoins ? '' : 'price-tag-bad'}`}
                            >
                              <CoinIcon className="w-5 h-5" />
                              {b.costCoins}
                            </span>
                            {b.costWood > 0 && (
                              <span
                                className={`price-tag ${state.resources.wood >= b.costWood ? '' : 'price-tag-bad'}`}
                              >
                                <WoodIcon className="w-5 h-5" />
                                {b.costWood}
                              </span>
                            )}
                            {b.costStone > 0 && (
                              <span
                                className={`price-tag ${state.resources.stone >= b.costStone ? '' : 'price-tag-bad'}`}
                              >
                                <StoneIcon className="w-5 h-5" />
                                {b.costStone}
                              </span>
                            )}
                          </div>

                          <button
                            type="button"
                            disabled={!affordable}
                            onClick={() => onStartBuild(b.kind)}
                            className="jelly jelly-green w-full py-2 text-sm"
                          >
                            {lockedLevel ? `Рівень ${lockedLevel}` : 'Купити'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-3">
                  {stockedKeys.length === 0 && (
                    <div className="sm:col-span-2 py-8 text-center text-sm font-bold text-[#754f27]">
                      Склад порожній — зберіть урожай або ресурси!
                    </div>
                  )}
                  {stockedKeys.map((key) => {
                    const meta = RESOURCE_META[key];
                    const have = state.resources[key] ?? 0;
                    return (
                      <div
                        key={key}
                        className="farm-card flex items-center justify-between gap-2.5 p-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="farm-card-art w-16 h-16 flex items-center justify-center shrink-0">
                            <ResourceIllustration resourceKey={key} className="w-13 h-13" />
                          </div>
                          <div className="min-w-0">
                            <div className="font-black text-sm text-[#381d07] leading-tight">
                              {meta.name}
                            </div>
                            <div className="text-xs font-bold text-[#754f27]">
                              На складі: <strong className="text-[#381d07]">{have}</strong>
                            </div>
                            <div className="flex items-center gap-1 text-[11px] font-black text-[#9e620c]">
                              <CoinIcon className="w-3.5 h-3.5" />
                              {meta.sellValue} / шт.
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-col gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={have < 1}
                            onClick={() => onSellResource(key, 1)}
                            className="jelly jelly-orange px-3 py-1 text-xs"
                          >
                            Продати ×1
                          </button>
                          <button
                            type="button"
                            disabled={have < 1}
                            onClick={() => onSellResource(key, have)}
                            className="jelly jelly-wood px-3 py-1 text-[11px]"
                          >
                            Все ({have * meta.sellValue})
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ==================== STORAGE (СКЛАД) ==================== */}
          {modal === 'storage' && (
            <div>
              <div className="flex items-center gap-2 pb-3 border-b-2 border-dashed border-[#d9b47a]">
                <button
                  type="button"
                  onClick={() => setStorageTab('resources')}
                  className={`tab-wood ${storageTab === 'resources' ? 'tab-wood-active' : ''}`}
                >
                  Ресурси ({stockedKeys.length})
                </button>
                <button
                  type="button"
                  onClick={() => setStorageTab('buildings')}
                  className={`tab-wood ${storageTab === 'buildings' ? 'tab-wood-active' : ''}`}
                >
                  Споруди ({storedBuildingEntries.reduce((a, [, q]) => a + q, 0)})
                </button>
              </div>

              {storageTab === 'resources' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-3">
                  {stockedKeys.length === 0 && (
                    <div className="sm:col-span-2 py-8 text-center text-sm font-bold text-[#754f27]">
                      Склад порожній — зберіть урожай або ресурси!
                    </div>
                  )}
                  {stockedKeys.map((key) => {
                    const meta = RESOURCE_META[key];
                    const have = state.resources[key] ?? 0;
                    return (
                      <div
                        key={key}
                        data-testid={`storage-res-${key}`}
                        className="farm-card flex items-center justify-between gap-2.5 p-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="farm-card-art w-16 h-16 flex items-center justify-center shrink-0">
                            <ResourceIllustration resourceKey={key} className="w-13 h-13" />
                          </div>
                          <div className="min-w-0">
                            <div className="font-black text-sm text-[#381d07] leading-tight">
                              {meta.name}
                            </div>
                            <div className="text-xl font-black text-[#4f2c0d] tabular-nums leading-tight whitespace-nowrap">
                              {have} шт.
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-col gap-1 shrink-0">
                          {meta.energy && (
                            <button
                              type="button"
                              onClick={() => onEatFood(key)}
                              className="jelly jelly-green px-3 py-1.5 text-xs"
                            >
                              З’їсти <EnergyIcon className="w-4 h-4" />+{meta.energy}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={have < 1}
                            onClick={() => onSellResource(key, 1)}
                            className="jelly jelly-orange px-3 py-1.5 text-xs"
                          >
                            Продати <CoinIcon className="w-4 h-4" />
                            {meta.sellValue}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : storedBuildingEntries.length === 0 ? (
                <div className="mt-4 py-8 px-4 text-center rounded-2xl bg-white/60 border-[3px] border-dashed border-[#d9b47a] text-sm font-bold text-[#754f27]">
                  На складі поки немає схованих споруд. Використайте іконку «На склад» знизу ліворуч!
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-3">
                  {storedBuildingEntries.map(([kind, qty]) => {
                    const def = BUILDING_BY_KIND[kind];
                    if (!def) return null;
                    return (
                      <div
                        key={kind}
                        className="farm-card flex flex-col justify-between p-2.5"
                      >
                        <div>
                          <div className="farm-card-art h-24 flex items-center justify-center">
                            <BuildingIllustration kind={kind} className="w-20 h-20" />
                          </div>
                          <div className="mt-2 font-black text-sm text-[#381d07]">{def.name}</div>
                          <div className="text-xs font-bold text-[#754f27]">На складі: {qty} шт.</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onStartPlaceStored(kind)}
                          className="jelly jelly-green mt-2.5 w-full py-2 text-sm"
                        >
                          Виставити
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ==================== ENERGY (ЕНЕРГІЯ) ==================== */}
          {modal === 'energy' && (
            <div data-testid="energy-window">
              <div className="flex items-center gap-3 pb-3 border-b-2 border-dashed border-[#d9b47a]">
                <EnergyIcon className="w-14 h-14 shrink-0 drop-shadow-[0_3px_0_rgba(60,30,5,0.45)]" />
                <div className="flex-1 min-w-0">
                  <div className="text-2xl font-black text-[#4a2507] tabular-nums leading-none">
                    {energyNow} <span className="text-base text-[#8a5a24]">/ {energyMax}</span>
                  </div>
                  <div className="mt-1 text-xs font-bold text-[#754f27]">
                    {energyNextMs > 0
                      ? `+1 енергія кожну хвилину · наступна через ${formatDurationMmSs(energyNextMs)}`
                      : 'Енергія повна! Вскопуйте, збирайте врожай і рубайте ліс.'}
                  </div>
                  <div className="mt-0.5 text-[11px] font-semibold text-[#8a6a3e]">
                    Вскопати грядку, зібрати врожай, замовити дерево чи камінь, ударити молотком — 1 енергія.
                  </div>
                </div>
              </div>

              <h3 className="mt-3 font-black text-sm text-[#4a2507]">З’їсти страву з кухні</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-2">
                {foodKeys.map((key) => {
                  const meta = RESOURCE_META[key];
                  const have = state.resources[key] ?? 0;
                  return (
                    <div key={key} className={`farm-card flex items-center justify-between gap-2 p-2 ${have < 1 ? 'opacity-60' : ''}`}>
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="farm-card-art w-12 h-12 flex items-center justify-center shrink-0">
                          <ResourceIllustration resourceKey={key} className="w-10 h-10" />
                        </div>
                        <div className="min-w-0">
                          <div className="font-black text-[13px] text-[#381d07] leading-tight">{meta.name}</div>
                          <div className="text-[11px] font-bold text-[#754f27]">Є: {have} шт.</div>
                        </div>
                      </div>
                      <button
                        type="button"
                        data-testid={`eat-${key}`}
                        disabled={have < 1}
                        onClick={() => onEatFood(key)}
                        className="jelly jelly-green px-3 py-1.5 text-xs shrink-0"
                      >
                        <EnergyIcon className="w-4 h-4" />+{meta.energy}
                      </button>
                    </div>
                  );
                })}
              </div>
              <p className="mt-2 text-[11px] font-semibold text-[#8a6a3e]">
                Страви готує Польова кухня (Ринок, з 2 рівня). Новий рівень і щоденний подарунок теж дають енергію.
              </p>

              <div className="mt-3 flex items-center justify-between gap-2 farm-card p-2.5">
                <div className="text-sm font-black text-[#4a2507]">Повна енергія одразу</div>
                <button
                  type="button"
                  disabled={energyNow >= energyMax || state.rubies < ENERGY_REFILL_RUBY_COST}
                  onClick={onRefillEnergy}
                  className="jelly jelly-pink px-3.5 py-1.5 text-sm"
                >
                  {ENERGY_REFILL_RUBY_COST} <RubyIcon className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* ==================== ADMIN PANEL (EXCLUSIVE TO FULTER) ==================== */}
          {modal === 'admin' && (
            <div>
              {!isAdmin ? (
                <div className="p-6 text-center font-black text-[#a62319]">
                  Доступ заборонено. Адмін-панель доступна виключно для нікнейму Fulter.
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 px-3 py-2 rounded-2xl bg-[#efe0ff] border-2 border-[#b67be6] text-[#4a1675] text-xs font-extrabold">
                    <Shield className="w-4 h-4 shrink-0" />
                    Режим розробника активовано для нікнейму <strong>Fulter</strong>.
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      data-testid="admin-fill-piles"
                      onClick={() => onAdminAction('fill_piles')}
                      className="flex items-center gap-2.5 p-3 rounded-2xl bg-gradient-to-b from-[#fff2b8] to-[#f2cb66] border-2 border-[#b87b14] text-[#3d2105] font-black text-xs sm:text-sm text-left shadow cursor-pointer hover:brightness-105 active:scale-98"
                    >
                      <Sun className="w-5 h-5 text-[#c7640a] shrink-0" />
                      <div>
                        <div>Заповнити купки 3/3 (шезлонг)</div>
                        <div className="text-[10px] font-bold opacity-80">
                          Кладе 9/9 ресурсів на ділянки → робітники лягають на шезлонги!
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      data-testid="admin-collect-all"
                      onClick={() => onAdminAction('collect_all_stations')}
                      className="flex items-center gap-2.5 p-3 rounded-2xl bg-gradient-to-b from-[#d8f7c6] to-[#98db74] border-2 border-[#3a8018] text-[#173b07] font-black text-xs sm:text-sm text-left shadow cursor-pointer hover:brightness-105 active:scale-98"
                    >
                      <Package className="w-5 h-5 text-[#276b0a] shrink-0" />
                      <div>
                        <div>Зібрати всі купки з ділянок</div>
                        <div className="text-[10px] font-bold opacity-80">
                          Переносить ресурси на склад і піднімає робітників із шезлонгів
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      data-testid="admin-grant-resources"
                      onClick={() => onAdminAction('resources')}
                      className="flex items-center gap-2.5 p-3 rounded-2xl bg-[#fffaf0] border-2 border-[#cca568] text-[#381d07] font-black text-xs sm:text-sm text-left cursor-pointer hover:bg-[#fff3d6]"
                    >
                      <Coins className="w-5 h-5 text-[#cc7d0e] shrink-0" />
                      <div>
                        <div>+5000 монет, +200 рубінів, +50 усіх 5 ресурсів</div>
                        <div className="text-[10px] font-bold text-[#754f27]">
                          Деревина, тропічна деревина, листя, камінь, пшениця
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      data-testid="admin-complete-workers"
                      onClick={() => onAdminAction('complete_workers')}
                      className="flex items-center gap-2.5 p-3 rounded-2xl bg-[#fffaf0] border-2 border-[#cca568] text-[#381d07] font-black text-xs sm:text-sm text-left cursor-pointer hover:bg-[#fff3d6]"
                    >
                      <Hammer className="w-5 h-5 text-[#7a4b21] shrink-0" />
                      <div>
                        <div>Завершити 1 цикл робітників</div>
                        <div className="text-[10px] font-bold text-[#754f27]">
                          Миттєво приносить +1 ресурс у купку кожній активній станції
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      data-testid="admin-grow-crops"
                      onClick={() => onAdminAction('grow_crops')}
                      className="flex items-center gap-2.5 p-3 rounded-2xl bg-[#fffaf0] border-2 border-[#cca568] text-[#381d07] font-black text-xs sm:text-sm text-left cursor-pointer hover:bg-[#fff3d6]"
                    >
                      <Sparkles className="w-5 h-5 text-[#3ea324] shrink-0" />
                      <div>
                        <div>Миттєво виростити пшеницю</div>
                        <div className="text-[10px] font-bold text-[#754f27]">
                          Усі засіяні грядки стають стиглими
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      data-testid="admin-all-buildings"
                      onClick={() => onAdminAction('all_buildings')}
                      className="flex items-center gap-2.5 p-3 rounded-2xl bg-[#fffaf0] border-2 border-[#cca568] text-[#381d07] font-black text-xs sm:text-sm text-left cursor-pointer hover:bg-[#fff3d6]"
                    >
                      <Check className="w-5 h-5 text-[#227aa6] shrink-0" />
                      <div>
                        <div>+2 усіх станцій і грядок на склад</div>
                        <div className="text-[10px] font-bold text-[#754f27]">
                          Безкоштовне виставлення зі складу
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      data-testid="admin-level-up"
                      onClick={() => onAdminAction('level_up')}
                      className="flex items-center gap-2.5 p-3 rounded-2xl bg-[#fffaf0] border-2 border-[#cca568] text-[#381d07] font-black text-xs sm:text-sm text-left cursor-pointer hover:bg-[#fff3d6]"
                    >
                      <TrendingUp className="w-5 h-5 text-[#c7265e] shrink-0" />
                      <div>
                        <div>+1 Рівень (+50 монет, +2 рубіни)</div>
                        <div className="text-[10px] font-bold text-[#754f27]">
                          Поточний рівень: {state.level}
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      data-testid="admin-export-zip"
                      disabled={exportingZip}
                      onClick={() => onAdminAction('export_zip')}
                      className="flex items-center gap-2.5 p-3 rounded-2xl bg-gradient-to-b from-[#6e4526] to-[#3b200d] border-2 border-[#e3ad4f] text-[#fff4d4] font-black text-xs sm:text-sm text-left shadow cursor-pointer hover:brightness-115 disabled:opacity-60"
                    >
                      <Download className="w-5 h-5 text-[#ffd94a] shrink-0" />
                      <div>
                        <div>{exportingZip ? 'Формування ZIP...' : 'Завантажити GitHub ZIP'}</div>
                        <div className="text-[10px] font-bold text-[#e0c18d]">
                          Повний архів проєкту (тільки Fulter)
                        </div>
                      </div>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
