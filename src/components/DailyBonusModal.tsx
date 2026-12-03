import { Gift } from 'lucide-react';
import { DAILY_REWARDS } from '../game/engine';
import { CoinIcon, EnergyIcon, RubyIcon } from './HudIcons';

interface DailyBonusModalProps {
  day: number;
  onClaim: () => void;
}

/** "Welcome back" gift window: five chests for five days in a row, today's one glows. */
export function DailyBonusModal({ day, onClaim }: DailyBonusModalProps) {
  return (
    <div
      data-testid="daily-bonus"
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#1a0d03]/55 p-4 select-none fade-in"
    >
      <div className="relative w-full max-w-lg mt-6 wood-frame !pt-10 pop-in">
        <div className="absolute -top-7 left-1/2 -translate-x-1/2 z-10 ribbon ribbon-green">
          <h2 className="toon-text text-xl sm:text-2xl whitespace-nowrap">Щоденний подарунок</h2>
        </div>
        <div className="parchment p-4">
          <p className="text-center text-sm font-bold text-[#5e3c17]">
            Заходь щодня — подарунки ростуть! Пропустиш день — почнеш спочатку.
          </p>
          <div className="mt-3 grid grid-cols-5 gap-1.5 sm:gap-2">
            {DAILY_REWARDS.map((r, i) => {
              const d = i + 1;
              const isToday = d === day;
              const past = d < day;
              return (
                <div
                  key={d}
                  className={`relative rounded-2xl border-[3px] p-1 sm:p-1.5 flex flex-col items-center gap-0.5 ${
                    isToday
                      ? 'bg-[#fff2b8] border-[#e8a21b] shadow-[0_0_0_3px_#ffe14d,0_4px_0_#9e620c] scale-105'
                      : past
                        ? 'bg-[#e8f6d8] border-[#7cb455] opacity-75'
                        : 'bg-white/70 border-[#d9b47a]'
                  }`}
                >
                  <span className="text-[10px] sm:text-xs font-black text-[#6e4a22]">День {d}</span>
                  <Gift
                    className={`w-7 h-7 sm:w-9 sm:h-9 ${isToday ? 'text-[#e2452e] star-pulse' : 'text-[#b5813f]'}`}
                    strokeWidth={2.4}
                  />
                  <span className="flex items-center gap-0.5 text-[10px] sm:text-xs font-black text-[#4a2507]">
                    <CoinIcon className="w-3.5 h-3.5" />
                    {r.coins}
                  </span>
                  <span className="flex items-center gap-0.5 text-[10px] sm:text-xs font-black text-[#4a2507]">
                    <EnergyIcon className="w-3.5 h-3.5" />
                    {r.energy}
                  </span>
                  {r.rubies > 0 && (
                    <span className="flex items-center gap-0.5 text-[10px] sm:text-xs font-black text-[#4a2507]">
                      <RubyIcon className="w-3.5 h-3.5" />
                      {r.rubies}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          <div className="mt-4 flex justify-center">
            <button
              type="button"
              data-testid="daily-claim"
              onClick={onClaim}
              className="jelly jelly-green px-8 py-2.5 text-lg"
            >
              Забрати!
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
