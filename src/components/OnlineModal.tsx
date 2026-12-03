import { useCallback, useEffect, useState } from 'react';
import { CloudOff, Loader2, RefreshCw, X } from 'lucide-react';
import type { ColonyState } from '../game/types';
import { cloudSaver, fetchLeaderboard, LEADERBOARD_SIZE, type PlayerAccount } from '../online/cloud';
import { totalXp, type LeaderRow } from '../online/logic';
import { GoldenLevelStarIcon, TrophyIcon, XpStarIcon } from './HudIcons';

interface OnlineModalProps {
  account: PlayerAccount | null;
  state: ColonyState;
  onClose: () => void;
}

const RANK_COLORS = ['#ffc928', '#d9dde3', '#e09a5a'];

function formatScore(n: number): string {
  return Math.floor(n).toLocaleString('uk-UA');
}

/** "Лідери": the best colonists by total experience */
export function OnlineModal({ account, state, onClose }: OnlineModalProps) {
  const online = account?.mode === 'cloud';
  const [rows, setRows] = useState<LeaderRow[] | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      // Send our latest progress first, so our own row is up to date
      await Promise.race([cloudSaver.flush().catch(() => {}), new Promise((r) => window.setTimeout(r, 2500))]);
      setRows(await fetchLeaderboard());
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (online) void load();
  }, [online, load]);

  const stopBg = (e: React.MouseEvent | React.PointerEvent) => e.stopPropagation();
  const myUid = account?.uid;
  const myIndex = rows ? rows.findIndex((r) => r.uid === myUid) : -1;
  const myScore = totalXp(state.level, state.xp);

  return (
    <div
      data-testid="online-modal"
      onPointerDown={stopBg}
      onClick={onClose}
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#1a0d03]/55 p-4 sm:p-6 select-none fade-in"
    >
      <div
        onClick={stopBg}
        className="relative w-full max-w-md max-h-[84vh] mt-8 flex flex-col wood-frame !pt-10 pop-in"
      >
        <div className="absolute -top-7 left-1/2 -translate-x-1/2 z-10 ribbon ribbon-green">
          <TrophyIcon className="w-7 h-7" />
          <h2 className="toon-text text-xl sm:text-2xl whitespace-nowrap">Лідери</h2>
        </div>
        <button
          type="button"
          data-testid="online-close"
          onClick={onClose}
          className="close-x absolute -top-4 -right-4 z-10"
          aria-label="Закрити вікно"
        >
          <X className="w-6 h-6" strokeWidth={4} />
        </button>

        <div className="flex-1 overflow-y-auto colony-scroll parchment p-3 sm:p-4 text-[#3b210d]">
          {!online ? (
            <div data-testid="online-offline" className="flex flex-col items-center gap-2 py-6 text-center">
              <CloudOff className="w-10 h-10 text-[#a0682a]" />
              <p className="text-sm font-extrabold">Таблиця лідерів — для онлайн-акаунтів.</p>
              <p className="text-xs font-semibold text-[#8a6a3e] leading-snug">
                Вийдіть і увійдіть з тим самим ніком і паролем, коли буде інтернет, — острів переїде в хмару.
              </p>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b-2 border-dashed border-[#d9b47a]">
                <p className="text-[11px] font-bold text-[#8a6a3e] leading-snug">
                  Топ-{LEADERBOARD_SIZE} колоністів за всім здобутим досвідом
                </p>
                <button
                  type="button"
                  onClick={() => void load()}
                  disabled={loading}
                  className="jelly jelly-wood px-2.5 py-1 text-xs shrink-0"
                  aria-label="Оновити"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} strokeWidth={3} />
                </button>
              </div>

              {loading && !rows && (
                <div className="flex items-center justify-center gap-2 py-8 text-sm font-extrabold text-[#8a6a3e]">
                  <Loader2 className="w-5 h-5 animate-spin" /> Рахуємо колоністів…
                </div>
              )}
              {error && (
                <div
                  data-testid="online-error"
                  className="my-3 px-3 py-2 rounded-xl bg-[#ffe1d6] border-2 border-[#e2452e] text-xs font-extrabold text-[#9a2410] text-center"
                >
                  Не вдалося завантажити таблицю. Перевірте інтернет і натисніть «Оновити».
                </div>
              )}
              {rows && rows.length === 0 && !error && (
                <p className="py-6 text-center text-sm font-extrabold text-[#8a6a3e]">Поки що тут порожньо.</p>
              )}

              {rows && rows.length > 0 && (
                <ol data-testid="leaderboard-list" className="flex flex-col gap-1.5">
                  {rows.map((r, i) => (
                    <LeaderLine key={r.uid} row={r} rank={i + 1} mine={r.uid === myUid} />
                  ))}
                </ol>
              )}

              {rows && myIndex < 0 && (
                <>
                  <div className="my-2 text-center text-[11px] font-black text-[#b08a55]">• • •</div>
                  <LeaderLine
                    row={{ uid: myUid ?? 'me', nick: state.playerName, level: state.level, score: myScore, updatedAt: 0 }}
                    rank={null}
                    mine
                  />
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function LeaderLine({ row, rank, mine }: { row: LeaderRow; rank: number | null; mine: boolean }) {
  return (
    <li
      data-testid={mine ? 'leader-me' : 'leader-row'}
      className={`flex items-center gap-2 pl-1.5 pr-2.5 py-1.5 rounded-2xl border-2 ${
        mine ? 'bg-[#e3f9c8] border-[#5aa61e]' : 'bg-[#fff8e6] border-[#e0bf86]'
      }`}
    >
      <span
        className="w-8 h-8 shrink-0 rounded-full border-[3px] border-[#4a2508] flex items-center justify-center text-sm font-black text-[#4a2508]"
        style={{ background: rank && rank <= 3 ? RANK_COLORS[rank - 1] : '#f3dfb6' }}
      >
        {rank ?? '—'}
      </span>
      <span className="relative w-8 h-8 shrink-0">
        <GoldenLevelStarIcon className="absolute inset-0 w-8 h-8" />
        <span className="absolute inset-0 flex items-center justify-center pt-0.5 text-[11px] font-black text-[#4a2507]">
          {row.level}
        </span>
      </span>
      <span className="flex-1 min-w-0 truncate text-sm font-black">
        {row.nick}
        {mine && <span className="ml-1 text-[10px] font-extrabold text-[#3d7a10]">(ви)</span>}
      </span>
      <span className="flex items-center gap-1 text-sm font-black text-[#6e4a22]">
        <XpStarIcon className="w-4.5 h-4.5" />
        {formatScore(row.score)}
      </span>
    </li>
  );
}
