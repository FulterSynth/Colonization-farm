import { Check, X } from 'lucide-react';
import {
  getActiveQuests,
  getGoalProgress,
  isQuestComplete,
  QUEST_BY_ID,
  QUEST_GIVERS,
} from '../game/quests';
import type { ColonyState, QuestGiverId } from '../game/types';
import { CoinIcon, EnergyIcon, RubyIcon, XpStarIcon } from './HudIcons';

/** Original cartoon portraits of the three quest givers */
export function QuestGiverPortrait({ giver, className = 'w-12 h-12' }: { giver: QuestGiverId; className?: string }) {
  if (giver === 'captain') {
    return (
      <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
        <circle cx="32" cy="32" r="31" fill="#7cc8f0" />
        <path d="M12 64c2-12 10-18 20-18s18 6 20 18z" fill="#2c4f8a" stroke="#1a2c4d" strokeWidth="2" />
        <path d="M27 47l5 7 5-7" fill="#ffd242" />
        <path d="M17 34c-2 9 2 15 6 17l2-14z" fill="#8a4a1c" />
        <path d="M47 34c2 9-2 15-6 17l-2-14z" fill="#8a4a1c" />
        <ellipse cx="32" cy="34" rx="13" ry="14" fill="#ffd2a8" stroke="#6b3a17" strokeWidth="2" />
        <circle cx="27" cy="34" r="2" fill="#2b1608" />
        <circle cx="37" cy="34" r="2" fill="#2b1608" />
        <circle cx="24" cy="39" r="2.4" fill="#ff9a8a" opacity="0.7" />
        <circle cx="40" cy="39" r="2.4" fill="#ff9a8a" opacity="0.7" />
        <path d="M28 41c2 2 6 2 8 0" stroke="#7a3216" strokeWidth="2" fill="none" strokeLinecap="round" />
        <path d="M18 25c0-8 6-12 14-12s14 4 14 12z" fill="#2c4f8a" stroke="#1a2c4d" strokeWidth="2" />
        <rect x="15" y="23" width="34" height="5" rx="2.5" fill="#1a2c4d" />
        <circle cx="32" cy="19" r="3.4" fill="#ffd242" stroke="#9e620c" strokeWidth="1.4" />
      </svg>
    );
  }
  if (giver === 'cook') {
    return (
      <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
        <circle cx="32" cy="32" r="31" fill="#ffc777" />
        <path d="M12 64c2-12 10-18 20-18s18 6 20 18z" fill="#ffffff" stroke="#8a6a3e" strokeWidth="2" />
        <circle cx="32" cy="54" r="1.8" fill="#c94a2a" />
        <circle cx="32" cy="60" r="1.8" fill="#c94a2a" />
        <ellipse cx="32" cy="36" rx="14" ry="13" fill="#f6c193" stroke="#6b3a17" strokeWidth="2" />
        <circle cx="27" cy="34" r="2" fill="#2b1608" />
        <circle cx="37" cy="34" r="2" fill="#2b1608" />
        <path d="M22 41c3-3 7-3 10 0 3-3 7-3 10 0-3 3-7 3-10 1-3 2-7 2-10-1z" fill="#6b3a17" />
        <ellipse cx="32" cy="38" rx="3" ry="2.4" fill="#e89a72" />
        <path d="M20 26c-5-1-7-6-4-10 2-3 6-3 8-1 1-4 5-6 8-6s7 2 8 6c2-2 6-2 8 1 3 4 1 9-4 10z" fill="#ffffff" stroke="#8a6a3e" strokeWidth="2" />
        <rect x="19" y="24" width="26" height="5" rx="2" fill="#f1ebe0" stroke="#8a6a3e" strokeWidth="1.6" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <circle cx="32" cy="32" r="31" fill="#9be07a" />
      <path d="M12 64c2-12 10-18 20-18s18 6 20 18z" fill="#c9672a" stroke="#6b3311" strokeWidth="2" />
      <path d="M22 46v18M42 46v18" stroke="#7a4a1c" strokeWidth="3" />
      <ellipse cx="32" cy="35" rx="13" ry="13.5" fill="#f2bf8c" stroke="#6b3a17" strokeWidth="2" />
      <path d="M19 38c1 10 7 13 13 13s12-3 13-13c-3 3-6 4-13 4s-10-1-13-4z" fill="#a0562a" />
      <circle cx="27" cy="33" r="2" fill="#2b1608" />
      <circle cx="37" cy="33" r="2" fill="#2b1608" />
      <path d="M28 43c2 1.5 6 1.5 8 0" stroke="#4d2410" strokeWidth="2" fill="none" strokeLinecap="round" />
      <path d="M18 27c0-8 6-12 14-12s14 4 14 12z" fill="#e8a23a" stroke="#7a4a10" strokeWidth="2" />
      <path d="M44 26h9c1 0 1 3 0 3H44z" fill="#e8a23a" stroke="#7a4a10" strokeWidth="1.6" />
      <rect x="46" y="31" width="10" height="2.6" rx="1.2" transform="rotate(-30 46 31)" fill="#ffd242" stroke="#7a4a10" strokeWidth="1" />
    </svg>
  );
}

interface QuestBubblesProps {
  state: ColonyState;
  onOpen: (questId: string) => void;
}

/** Round quest-giver buttons stacked on the left edge of the screen */
export function QuestBubbles({ state, onOpen }: QuestBubblesProps) {
  const quests = getActiveQuests(state).slice(0, 4);
  if (quests.length === 0) return null;
  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="pointer-events-auto absolute left-2 sm:left-3 top-[7.6rem] sm:top-[6.4rem] z-10 flex flex-col gap-2.5"
    >
      {quests.map((q, i) => {
        const done = isQuestComplete(state, q);
        return (
          <button
            key={q.id}
            type="button"
            data-testid={`quest-bubble-${q.id}`}
            onClick={() => onOpen(q.id)}
            title={q.title}
            style={{ animationDelay: `${i * 90}ms` }}
            className={`quest-bubble pop-in ${done ? 'quest-bubble-done' : ''}`}
          >
            <QuestGiverPortrait giver={q.giver} className="w-full h-full" />
            <span className={`quest-bubble-badge ${done ? 'quest-bubble-badge-done' : ''}`}>
              {done ? <Check className="w-3.5 h-3.5" strokeWidth={4} /> : '!'}
            </span>
          </button>
        );
      })}
    </div>
  );
}

interface QuestWindowProps {
  state: ColonyState;
  questId: string;
  onClose: () => void;
  onClaim: (questId: string) => void;
}

export function QuestWindow({ state, questId, onClose, onClaim }: QuestWindowProps) {
  const quest = QUEST_BY_ID[questId];
  if (!quest) return null;
  const giver = QUEST_GIVERS[quest.giver];
  const done = isQuestComplete(state, quest);
  const r = quest.reward;

  return (
    <div
      data-testid="quest-window"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={onClose}
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#1a0d03]/55 p-4 select-none fade-in"
    >
      <div onClick={(e) => e.stopPropagation()} className="relative w-full max-w-md mt-6 wood-frame !pt-10 pop-in">
        <div className="absolute -top-7 left-1/2 -translate-x-1/2 z-10 ribbon ribbon-blue">
          <h2 className="toon-text text-xl sm:text-2xl whitespace-nowrap">Завдання</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="close-x absolute -top-4 -right-4 z-10"
          aria-label="Закрити завдання"
        >
          <X className="w-6 h-6" strokeWidth={4} />
        </button>

        <div className="parchment p-4">
          <div className="flex items-start gap-3">
            <div className="shrink-0 flex flex-col items-center w-20">
              <div className="w-20 h-20 rounded-full border-[3px] border-[#5a300b] shadow-[0_3px_0_#5a300b] overflow-hidden bg-white">
                <QuestGiverPortrait giver={quest.giver} className="w-full h-full" />
              </div>
              <div className="mt-1 text-[10px] font-black text-[#5a300b] text-center leading-tight">{giver.name}</div>
            </div>
            <div className="relative flex-1 rounded-2xl bg-white/80 border-2 border-[#d9b47a] p-3">
              <div className="font-black text-base text-[#3d210b] leading-tight">{quest.title}</div>
              <p className="mt-1 text-[13px] font-semibold text-[#5e3c17] leading-snug">{quest.text}</p>
            </div>
          </div>

          <div className="mt-3 space-y-2">
            {quest.goals.map((g) => {
              const have = Math.min(g.target, getGoalProgress(state, quest.id, g.counter));
              const ok = have >= g.target;
              return (
                <div key={g.counter} className="farm-card p-2.5">
                  <div className="flex items-center justify-between gap-2 text-sm font-black text-[#4a2507]">
                    <span className="flex items-center gap-1.5">
                      {ok && <Check className="w-4 h-4 text-[#2e8712]" strokeWidth={4} />}
                      {g.label}
                    </span>
                    <span className="tabular-nums">
                      {have}/{g.target}
                    </span>
                  </div>
                  <div className="mt-1.5 xp-bar !h-3">
                    <div
                      className="xp-bar-fill !bg-[linear-gradient(180deg,rgba(255,255,255,0.55)_0%,rgba(255,255,255,0)_50%),linear-gradient(90deg,#ffd23f,#7bd43a)]"
                      style={{ width: `${Math.max(4, Math.round((have / g.target) * 100))}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {quest.hint && !done && (
            <p className="mt-2 text-[11px] font-bold text-[#8a6a3e]">Порада: {quest.hint}</p>
          )}

          <div className="mt-3 flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-black text-[#6e4a22] mr-0.5">Нагорода:</span>
              {r.coins ? (
                <span className="price-tag">
                  <CoinIcon className="w-5 h-5" />
                  {r.coins}
                </span>
              ) : null}
              {r.xp ? (
                <span className="price-tag">
                  <XpStarIcon className="w-5 h-5" />
                  {r.xp}
                </span>
              ) : null}
              {r.rubies ? (
                <span className="price-tag">
                  <RubyIcon className="w-5 h-5" />
                  {r.rubies}
                </span>
              ) : null}
              {r.energy ? (
                <span className="price-tag">
                  <EnergyIcon className="w-5 h-5" />
                  {r.energy}
                </span>
              ) : null}
            </div>
            {done ? (
              <button
                type="button"
                data-testid="quest-claim"
                onClick={() => onClaim(quest.id)}
                className="jelly jelly-green px-4 py-2 text-sm shrink-0"
              >
                Забрати!
              </button>
            ) : (
              <button type="button" onClick={onClose} className="jelly jelly-wood px-4 py-2 text-sm shrink-0">
                Гаразд
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
