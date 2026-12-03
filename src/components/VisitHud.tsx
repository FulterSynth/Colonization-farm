import { Home } from 'lucide-react';
import { NEIGHBOUR_HELPS_PER_DAY } from '../game/engine';
import type { ColonyState } from '../game/types';
import type { FloatingPopup } from '../game/three/IslandViewport';
import { POPUP_TONE_COLOR } from './GameHud';
import { CoinIcon, GoldenLevelStarIcon, NeighboursIcon } from './HudIcons';

interface VisitHudProps {
  hostNick: string;
  hostLevel: number;
  me: ColonyState;
  helpsLeft: number;
  toast: string | null;
  popups: FloatingPopup[];
  onHome: () => void;
}

/** HUD while visiting a neighbour: whose island it is, how much help is left, and the way home */
export function VisitHud({ hostNick, hostLevel, me, helpsLeft, toast, popups, onHome }: VisitHudProps) {
  const stop = (e: React.PointerEvent | React.MouseEvent) => e.stopPropagation();
  const used = NEIGHBOUR_HELPS_PER_DAY - helpsLeft;
  return (
    <div data-testid="visit-hud" className="pointer-events-none fixed inset-0 z-10 select-none overflow-hidden">
      {popups.map((p) => (
        <div
          key={p.id}
          style={{ left: p.screenX, top: p.screenY, color: POPUP_TONE_COLOR[p.tone] ?? '#ffffff' }}
          className="fixed float-text toon-text-sm text-base sm:text-lg whitespace-nowrap"
        >
          {p.text}
        </div>
      ))}

      <div className="absolute top-3 left-3 right-3 flex items-start justify-between gap-2">
        {/* Whose island this is */}
        <div
          onPointerDown={stop}
          className="pointer-events-auto relative flex items-center wood-frame wood-frame-sm !rounded-2xl !py-1 !pr-3 !pl-12 sm:!pl-14"
        >
          <div className="absolute -left-3 -top-2.5 w-14 h-14 sm:w-16 sm:h-16 flex items-center justify-center">
            <GoldenLevelStarIcon className="absolute inset-0 w-full h-full drop-shadow-[0_4px_0_rgba(60,30,5,0.55)]" />
            <span className="relative toon-text text-lg sm:text-xl leading-none mt-1">{hostLevel}</span>
          </div>
          <div className="flex flex-col pl-2">
            <span className="toon-text-xs text-[10px] sm:text-[11px] leading-tight opacity-90">В гостях у</span>
            <span
              data-testid="visit-host"
              className="toon-text-sm text-sm sm:text-base leading-tight truncate max-w-[120px] sm:max-w-[200px]"
            >
              {hostNick}
            </span>
          </div>
        </div>

        {/* Own coins and level, so rewards have somewhere to fly */}
        <div onPointerDown={stop} className="pointer-events-auto flex items-center gap-3">
          <div className="hud-counter min-w-[86px] sm:min-w-[116px]">
            <span data-fly-target="coins" className="hud-counter-icon">
              <CoinIcon className="w-full h-full" />
            </span>
            <span data-testid="visit-coins" className="flex-1 text-right text-sm sm:text-lg pr-2">
              {me.coins}
            </span>
          </div>
          <div data-fly-target="xp" className="relative w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center">
            <GoldenLevelStarIcon className="absolute inset-0 w-full h-full" />
            <span className="relative toon-text text-base leading-none mt-0.5">{me.level}</span>
          </div>
        </div>
      </div>

      {toast && (
        <div key={toast} className="absolute top-[5.5rem] left-1/2 z-20 max-w-[90vw] toast-drop">
          <div className="px-5 py-2 rounded-2xl bg-gradient-to-b from-[#fffdf5] to-[#f4e2bb] border-[3px] border-[#5a300b] shadow-[0_4px_0_#5a300b,0_10px_18px_rgba(0,0,0,0.35)] text-[#4a2507] font-extrabold text-xs sm:text-sm text-center">
            {toast}
          </div>
        </div>
      )}

      {/* Help left today + the way home */}
      <div
        onPointerDown={stop}
        className="pointer-events-auto absolute bottom-5 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 w-[min(92vw,420px)]"
      >
        <div className="wood-frame wood-frame-sm !rounded-2xl !px-3 !py-1.5 flex items-center gap-2">
          <NeighboursIcon className="w-8 h-8 shrink-0" />
          <div className="flex flex-col">
            <span data-testid="visit-helps" className="toon-text-sm text-xs sm:text-sm leading-tight">
              Допомога: {used}/{NEIGHBOUR_HELPS_PER_DAY}
            </span>
            <span className="toon-text-xs text-[10px] sm:text-[11px] leading-tight opacity-90">
              {helpsLeft > 0
                ? 'Клікайте робітників за роботою і грядки, що ростуть'
                : 'На сьогодні досить — приходьте завтра!'}
            </span>
          </div>
        </div>
        <button
          type="button"
          data-testid="visit-home"
          onClick={onHome}
          className="jelly jelly-green px-6 py-2.5 text-lg"
        >
          <Home className="w-5 h-5" strokeWidth={3} />
          <span>Додому</span>
        </button>
      </div>
    </div>
  );
}
