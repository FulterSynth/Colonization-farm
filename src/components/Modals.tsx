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
  RESOURCE_META,
  RESOURCE_ORDER,
} from '../game/catalog';
import { isAdminPlayerName } from '../game/engine';
import type { ActiveModal, ColonyState, EntityKind, ResourceKey } from '../game/types';
import { CoinIcon, RubyIcon, StoneIcon, WoodIcon } from './HudIcons';
import { BuildingIllustration, ResourceIllustration } from './ShopIllustrations';

interface ModalsProps {
  modal: ActiveModal;
  state: ColonyState;
  exportingZip: boolean;
  onClose: () => void;
  onStartBuild: (kind: EntityKind) => void;
  onStartPlaceStored: (kind: EntityKind) => void;
  onSellResource: (key: ResourceKey, qty: number) => void;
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
  onAdminAction,
}: ModalsProps) {
  const [shopTab, setShopTab] = useState<'buy' | 'sell'>('buy');
  const [shopCat, setShopCat] = useState<'all' | 'worker' | 'farm'>('all');
  const [storageTab, setStorageTab] = useState<'resources' | 'buildings'>('resources');

  if (!modal) return null;

  const isAdmin = isAdminPlayerName(state.playerName);
  const stopBg = (e: React.MouseEvent | React.PointerEvent) => e.stopPropagation();

  const title =
    modal === 'shop'
      ? 'РИНОК ОСТРОВА'
      : modal === 'storage'
        ? 'СКЛАД КОЛОНІЇ'
        : 'АДМІН-ПАНЕЛЬ FULTER';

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
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#140a03]/60 p-3 sm:p-5 select-none"
    >
      {/* Authentic Vizor Carved Wooden Board Frame */}
      <div
        onClick={stopBg}
        className="relative w-full max-w-2xl max-h-[86vh] flex flex-col rounded-[28px] bg-gradient-to-b from-[#825128] via-[#5e3718] to-[#3d210d] p-2.5 sm:p-3 border-[3.5px] border-[#e6b355] shadow-[0_20px_54px_rgba(0,0,0,0.85),inset_0_2px_0_rgba(255,229,168,0.4)]"
      >
        {/* Golden Corner Rivets */}
        <span className="pointer-events-none absolute top-2 left-2 w-2.5 h-2.5 rounded-full bg-gradient-to-b from-[#fff2a8] to-[#b57314] border border-[#3d2007]" />
        <span className="pointer-events-none absolute top-2 right-2 w-2.5 h-2.5 rounded-full bg-gradient-to-b from-[#fff2a8] to-[#b57314] border border-[#3d2007]" />
        <span className="pointer-events-none absolute bottom-2 left-2 w-2.5 h-2.5 rounded-full bg-gradient-to-b from-[#fff2a8] to-[#b57314] border border-[#3d2007]" />
        <span className="pointer-events-none absolute bottom-2 right-2 w-2.5 h-2.5 rounded-full bg-gradient-to-b from-[#fff2a8] to-[#b57314] border border-[#3d2007]" />

        {/* Rolled Parchment Header Ribbon */}
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-t-2xl bg-gradient-to-b from-[#593317] to-[#3a1f0c] border-b-2 border-[#d49f48]">
          <div className="flex items-center gap-2">
            {modal === 'admin' && <Crown className="w-5 h-5 text-[#ffd94a]" />}
            <h2 className="font-black text-base sm:text-lg tracking-wider text-[#fff4d4] drop-shadow-[0_2px_2px_rgba(0,0,0,0.85)]">
              {title}
            </h2>
          </div>

          <button
            type="button"
            data-testid="modal-close-btn"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-gradient-to-b from-[#eb564b] to-[#a62319] border-2 border-[#ffc9c2] text-white flex items-center justify-center shadow cursor-pointer hover:brightness-110 active:scale-95"
            aria-label="Закрити вікно"
          >
            <X className="w-4 h-4 stroke-[3]" />
          </button>
        </div>

        {/* Inner Warm Vizor Parchment Scroll Body */}
        <div className="flex-1 overflow-y-auto rounded-b-2xl bg-gradient-to-b from-[#fcf3dc] via-[#f5e7c4] to-[#ead6ab] border-x-2 border-b-2 border-[#b58746] p-3 sm:p-4 text-[#3b210d]">
          {/* ==================== MARKET (РИНОК) ==================== */}
          {modal === 'shop' && (
            <div>
              {/* Top Tabs: Buy / Sell */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#d4b681]">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShopTab('buy')}
                    className={`px-4 py-1.5 rounded-full font-black text-xs sm:text-sm border-2 transition-all cursor-pointer ${
                      shopTab === 'buy'
                        ? 'bg-gradient-to-b from-[#6fe342] to-[#369916] border-[#cfffb5] text-white shadow'
                        : 'bg-[#e8d4ab] border-[#bf9a5c] text-[#5c3916] hover:bg-[#dec594]'
                    }`}
                  >
                    Купити
                  </button>
                  <button
                    type="button"
                    onClick={() => setShopTab('sell')}
                    className={`px-4 py-1.5 rounded-full font-black text-xs sm:text-sm border-2 transition-all cursor-pointer ${
                      shopTab === 'sell'
                        ? 'bg-gradient-to-b from-[#ffca38] to-[#cc7d0e] border-[#fff0b3] text-[#381b03] shadow'
                        : 'bg-[#e8d4ab] border-[#bf9a5c] text-[#5c3916] hover:bg-[#dec594]'
                    }`}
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
                      ] as const
                    ).map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setShopCat(cat.id)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold border transition-all cursor-pointer ${
                          shopCat === cat.id
                            ? 'bg-[#5c3618] border-[#d6a04a] text-[#fff4d4]'
                            : 'bg-[#efe0be] border-[#c4a168] text-[#66411d]'
                        }`}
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
                    const affordable =
                      state.coins >= b.costCoins &&
                      state.resources.wood >= b.costWood &&
                      state.resources.stone >= b.costStone;
                    return (
                      <div
                        key={b.kind}
                        data-testid={`shop-item-${b.kind}`}
                        className="flex flex-col justify-between rounded-2xl bg-[#fffaf0] border-2 border-[#cca568] p-3 shadow-[0_3px_10px_rgba(74,45,14,0.14)]"
                      >
                        <div>
                          <div className="h-28 rounded-xl bg-gradient-to-b from-[#efe0be] to-[#e0c896] border border-[#c79f60] flex items-center justify-center overflow-hidden">
                            <BuildingIllustration kind={b.kind} className="w-24 h-24" />
                          </div>
                          <h3 className="mt-2 font-black text-sm text-[#381d07]">{b.name}</h3>
                          <p className="mt-0.5 text-[11px] font-semibold text-[#6e4a22] leading-snug">
                            {b.description}
                          </p>
                        </div>

                        <div className="mt-3 pt-2 border-t border-[#e5d2aa]">
                          <div className="flex flex-wrap items-center gap-2 text-xs font-black mb-2">
                            <span
                              className={`flex items-center gap-0.5 ${
                                state.coins >= b.costCoins ? 'text-[#8c540a]' : 'text-[#c22b23]'
                              }`}
                            >
                              <CoinIcon className="w-4 h-4" />
                              {b.costCoins}
                            </span>
                            {b.costWood > 0 && (
                              <span
                                className={`flex items-center gap-0.5 ${
                                  state.resources.wood >= b.costWood
                                    ? 'text-[#6e3f16]'
                                    : 'text-[#c22b23]'
                                }`}
                              >
                                <WoodIcon className="w-4 h-4" />
                                {b.costWood}
                              </span>
                            )}
                            {b.costStone > 0 && (
                              <span
                                className={`flex items-center gap-0.5 ${
                                  state.resources.stone >= b.costStone
                                    ? 'text-[#4c5963]'
                                    : 'text-[#c22b23]'
                                }`}
                              >
                                <StoneIcon className="w-4 h-4" />
                                {b.costStone}
                              </span>
                            )}
                          </div>

                          <button
                            type="button"
                            disabled={!affordable}
                            onClick={() => onStartBuild(b.kind)}
                            className={`w-full py-2 rounded-xl font-black text-xs border-2 transition-all ${
                              affordable
                                ? 'bg-gradient-to-b from-[#55ccf7] via-[#279cd1] to-[#1772a3] border-[#b5edff] text-white shadow cursor-pointer hover:brightness-110 active:scale-95'
                                : 'bg-[#d4c4a8] border-[#b5a488] text-[#756650] cursor-not-allowed'
                            }`}
                          >
                            Купити ({b.sizeW}×{b.sizeD})
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-3">
                  {RESOURCE_ORDER.map((key) => {
                    const meta = RESOURCE_META[key];
                    const have = state.resources[key] ?? 0;
                    return (
                      <div
                        key={key}
                        className="flex items-center justify-between gap-2.5 rounded-2xl bg-[#fffaf0] border-2 border-[#cca568] p-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-14 h-14 rounded-xl bg-[#efe0be] border border-[#c79f60] flex items-center justify-center shrink-0">
                            <ResourceIllustration resourceKey={key} className="w-13 h-13" />
                          </div>
                          <div className="min-w-0">
                            <div className="font-black text-sm text-[#381d07] truncate">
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
                            className={`px-3 py-1 rounded-lg font-black text-xs border ${
                              have >= 1
                                ? 'bg-gradient-to-b from-[#ffca38] to-[#cc7d0e] border-[#fff0b3] text-[#381b03] cursor-pointer hover:brightness-110'
                                : 'bg-[#d4c4a8] border-[#b5a488] text-[#756650] cursor-not-allowed'
                            }`}
                          >
                            Продати ×1
                          </button>
                          <button
                            type="button"
                            disabled={have < 1}
                            onClick={() => onSellResource(key, have)}
                            className={`px-3 py-1 rounded-lg font-black text-[11px] border ${
                              have >= 1
                                ? 'bg-[#5c3618] border-[#d6a04a] text-[#fff4d4] cursor-pointer hover:brightness-115'
                                : 'bg-[#d4c4a8] border-[#b5a488] text-[#756650] cursor-not-allowed'
                            }`}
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
              <div className="flex items-center gap-2 pb-3 border-b border-[#d4b681]">
                <button
                  type="button"
                  onClick={() => setStorageTab('resources')}
                  className={`px-4 py-1.5 rounded-full font-black text-xs sm:text-sm border-2 transition-all cursor-pointer ${
                    storageTab === 'resources'
                      ? 'bg-gradient-to-b from-[#6fe342] to-[#369916] border-[#cfffb5] text-white shadow'
                      : 'bg-[#e8d4ab] border-[#bf9a5c] text-[#5c3916]'
                  }`}
                >
                  Ресурси (5)
                </button>
                <button
                  type="button"
                  onClick={() => setStorageTab('buildings')}
                  className={`px-4 py-1.5 rounded-full font-black text-xs sm:text-sm border-2 transition-all cursor-pointer ${
                    storageTab === 'buildings'
                      ? 'bg-gradient-to-b from-[#55ccf7] to-[#1772a3] border-[#b5edff] text-white shadow'
                      : 'bg-[#e8d4ab] border-[#bf9a5c] text-[#5c3916]'
                  }`}
                >
                  Споруди ({storedBuildingEntries.reduce((a, [, q]) => a + q, 0)})
                </button>
              </div>

              {storageTab === 'resources' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-3">
                  {RESOURCE_ORDER.map((key) => {
                    const meta = RESOURCE_META[key];
                    const have = state.resources[key] ?? 0;
                    return (
                      <div
                        key={key}
                        data-testid={`storage-res-${key}`}
                        className="flex items-center justify-between gap-2.5 rounded-2xl bg-[#fffaf0] border-2 border-[#cca568] p-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-14 h-14 rounded-xl bg-[#efe0be] border border-[#c79f60] flex items-center justify-center shrink-0">
                            <ResourceIllustration resourceKey={key} className="w-13 h-13" />
                          </div>
                          <div className="min-w-0">
                            <div className="font-black text-sm text-[#381d07] truncate">
                              {meta.name}
                            </div>
                            <div className="text-lg font-black text-[#4f2c0d] tabular-nums leading-tight">
                              {have} шт.
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={have < 1}
                          onClick={() => onSellResource(key, 1)}
                          className={`px-3 py-1.5 rounded-xl font-black text-xs border-2 shrink-0 ${
                            have >= 1
                              ? 'bg-gradient-to-b from-[#ffca38] to-[#cc7d0e] border-[#fff0b3] text-[#381b03] cursor-pointer hover:brightness-110'
                              : 'bg-[#d4c4a8] border-[#b5a488] text-[#756650] cursor-not-allowed'
                          }`}
                        >
                          +{meta.sellValue} монет
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : storedBuildingEntries.length === 0 ? (
                <div className="mt-4 py-8 text-center rounded-2xl bg-[#fffaf0] border-2 border-dashed border-[#cca568] text-sm font-bold text-[#754f27]">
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
                        className="flex flex-col justify-between rounded-2xl bg-[#fffaf0] border-2 border-[#cca568] p-3"
                      >
                        <div>
                          <div className="h-24 rounded-xl bg-[#efe0be] border border-[#c79f60] flex items-center justify-center">
                            <BuildingIllustration kind={kind} className="w-20 h-20" />
                          </div>
                          <div className="mt-2 font-black text-sm text-[#381d07]">{def.name}</div>
                          <div className="text-xs font-bold text-[#754f27]">На складі: {qty} шт.</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onStartPlaceStored(kind)}
                          className="mt-2.5 w-full py-2 rounded-xl bg-gradient-to-b from-[#6fe342] to-[#2e8712] border-2 border-[#c8ffab] text-white font-black text-xs cursor-pointer hover:brightness-110"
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
