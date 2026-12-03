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
import { isAdminPlayerName } from '../game/engine';
import type { ActiveModal, ColonyState, EntityKind, ResourceKey } from '../game/types';
import { MarketWindow } from './MarketWindow';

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
  if (!modal) return null;

  if (modal === 'shop' || modal === 'storage') {
    return (
      <MarketWindow
        mode={modal}
        state={state}
        onClose={onClose}
        onStartBuild={onStartBuild}
        onStartPlaceStored={onStartPlaceStored}
        onSellResource={onSellResource}
      />
    );
  }

  const isAdmin = isAdminPlayerName(state.playerName);
  const stopBg = (e: React.MouseEvent | React.PointerEvent) => e.stopPropagation();
  const title = 'Адмін-панель';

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
        <div className="absolute -top-7 left-1/2 -translate-x-1/2 z-10 ribbon ribbon-purple">
          <Crown className="w-6 h-6 text-[#ffe14d] drop-shadow-[0_2px_0_#36095e]" />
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
                        <div>+1 Рівень (+50 монет)</div>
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
