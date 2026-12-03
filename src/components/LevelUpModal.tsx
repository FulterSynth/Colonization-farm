import { useMemo } from 'react';
import { LEVEL_UP_COINS, LEVEL_UP_RUBIES } from '../game/engine';
import { CoinIcon, GoldenLevelStarIcon, RubyIcon } from './HudIcons';

const CONFETTI_COLORS = ['#ffe14d', '#55c41a', '#2cb2f0', '#f2452e', '#f2508f', '#a24ff0', '#ffaa1d'];

interface LevelUpModalProps {
  level: number;
  levelsGained: number;
  onClose: () => void;
}

/** Celebration window: spinning sunburst, bouncing star, confetti and the level rewards. */
export function LevelUpModal({ level, levelsGained, onClose }: LevelUpModalProps) {
  const confetti = useMemo(
    () =>
      Array.from({ length: 46 }, (_, i) => ({
        id: i,
        left: Math.random() * 100,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        delay: Math.random() * 0.9,
        dur: 2.2 + Math.random() * 1.8,
        drift: (Math.random() - 0.5) * 220,
        rot: (Math.random() > 0.5 ? 1 : -1) * (360 + Math.random() * 720),
        w: 7 + Math.random() * 7,
      })),
    [],
  );

  return (
    <div
      data-testid="levelup-modal"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={onClose}
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#1a0d03]/55 p-4 fade-in overflow-hidden select-none"
    >
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {confetti.map((c) => (
          <span
            key={c.id}
            className="confetti"
            style={
              {
                left: `${c.left}%`,
                width: c.w,
                background: c.color,
                '--delay': `${c.delay}s`,
                '--dur': `${c.dur}s`,
                '--drift': `${c.drift}px`,
                '--rot': `${c.rot}deg`,
              } as React.CSSProperties
            }
          />
        ))}
      </div>

      <div onClick={(e) => e.stopPropagation()} className="relative w-full max-w-sm pop-in">
        {/* Sunburst + star poking out above the window */}
        <div className="absolute left-1/2 -top-24 -translate-x-1/2 w-56 h-56 flex items-center justify-center">
          <div className="sunburst" />
          <div className="relative w-40 h-40 flex items-center justify-center star-pulse">
            <GoldenLevelStarIcon className="absolute inset-0 w-full h-full drop-shadow-[0_6px_0_rgba(60,30,5,0.5)]" />
            <span className="relative toon-text text-6xl leading-none mt-2">{level}</span>
          </div>
        </div>

        <div className="wood-frame relative !pt-20">
          <div className="absolute top-[3.2rem] left-1/2 -translate-x-1/2 z-10 ribbon">
            <h2 className="toon-text text-2xl whitespace-nowrap">Новий рівень!</h2>
          </div>
          <div className="parchment px-5 pt-10 pb-5 text-center">
            <p className="font-extrabold text-[15px] text-[#6b3f12]">
              Колонія росте! Ти досяг {level}-го рівня.
            </p>
            <p className="mt-3 text-xs font-black uppercase tracking-wider text-[#a0682a]">Нагорода</p>
            <div className="mt-2 flex items-center justify-center gap-3">
              <div className="farm-card px-4 py-2 flex items-center gap-2">
                <CoinIcon className="w-9 h-9" />
                <span className="font-black text-xl text-[#6a3c0c]">+{LEVEL_UP_COINS * levelsGained}</span>
              </div>
              {LEVEL_UP_RUBIES > 0 && (
                <div className="farm-card px-4 py-2 flex items-center gap-2">
                  <RubyIcon className="w-9 h-9" />
                  <span className="font-black text-xl text-[#6a3c0c]">+{LEVEL_UP_RUBIES * levelsGained}</span>
                </div>
              )}
            </div>
            <button
              type="button"
              data-testid="levelup-ok"
              onClick={onClose}
              className="jelly jelly-green mt-5 px-10 py-3 text-xl"
            >
              Чудово!
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
