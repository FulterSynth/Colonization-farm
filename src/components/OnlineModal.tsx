import { useCallback, useEffect, useState } from 'react';
import { CloudOff, Loader2, RefreshCw, Trash2, UserPlus, X } from 'lucide-react';
import { NEIGHBOUR_HELPS_PER_DAY, neighbourHelpsLeft } from '../game/engine';
import type { ColonyState } from '../game/types';
import {
  addNeighbour,
  cloudSaver,
  fetchLeaderboard,
  fetchNeighbours,
  findPlayerByNick,
  LEADERBOARD_SIZE,
  removeNeighbour,
  type NeighbourInfo,
  type PlayerAccount,
} from '../online/cloud';
import { totalXp, type LeaderRow } from '../online/logic';
import { GoldenLevelStarIcon, NeighboursIcon, TrophyIcon, XpStarIcon } from './HudIcons';

export type OnlineTab = 'leaders' | 'neighbours';

export interface VisitTarget {
  uid: string;
  nick: string;
  level: number;
}

interface OnlineModalProps {
  account: PlayerAccount | null;
  state: ColonyState;
  initialTab: OnlineTab;
  onClose: () => void;
  onVisit: (target: VisitTarget) => void;
}

const RANK_COLORS = ['#ffc928', '#d9dde3', '#e09a5a'];

function formatScore(n: number): string {
  return Math.floor(n).toLocaleString('uk-UA');
}

/** "Лідери" and "Сусіди": the online side of the game */
export function OnlineModal({ account, state, initialTab, onClose, onVisit }: OnlineModalProps) {
  const online = account?.mode === 'cloud' && Boolean(account.uid);
  const myUid = account?.uid ?? '';
  const [tab, setTab] = useState<OnlineTab>(initialTab);

  const [rows, setRows] = useState<LeaderRow[] | null>(null);
  const [rowsError, setRowsError] = useState(false);
  const [rowsLoading, setRowsLoading] = useState(false);

  const [neighbours, setNeighbours] = useState<NeighbourInfo[] | null>(null);
  const [nbError, setNbError] = useState(false);
  const [nbLoading, setNbLoading] = useState(false);
  const [addNick, setAddNick] = useState('');
  const [addMsg, setAddMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);

  const loadLeaders = useCallback(async () => {
    setRowsLoading(true);
    setRowsError(false);
    try {
      // Send our latest progress first, so our own row is up to date
      await Promise.race([cloudSaver.flush().catch(() => {}), new Promise((r) => window.setTimeout(r, 2500))]);
      setRows(await fetchLeaderboard());
    } catch {
      setRowsError(true);
    } finally {
      setRowsLoading(false);
    }
  }, []);

  const loadNeighbours = useCallback(async () => {
    if (!myUid) return;
    setNbLoading(true);
    setNbError(false);
    try {
      setNeighbours(await fetchNeighbours(myUid));
    } catch {
      setNbError(true);
    } finally {
      setNbLoading(false);
    }
  }, [myUid]);

  useEffect(() => {
    if (!online) return;
    void loadLeaders();
    void loadNeighbours();
  }, [online, loadLeaders, loadNeighbours]);

  const neighbourIds = new Set((neighbours ?? []).map((n) => n.uid));

  const add = async (uid: string, nick: string) => {
    if (!myUid || busyUid) return;
    setBusyUid(uid);
    try {
      await addNeighbour(myUid, uid);
      setAddMsg({ ok: true, text: `${nick} тепер ваш сусід!` });
      setAddNick('');
      await loadNeighbours();
    } catch {
      setAddMsg({ ok: false, text: 'Не вдалося додати. Перевірте інтернет.' });
    } finally {
      setBusyUid(null);
    }
  };

  const addByNick = async (e: React.FormEvent) => {
    e.preventDefault();
    const nick = addNick.trim();
    if (!nick || busyUid) return;
    setAddMsg(null);
    setBusyUid('lookup');
    let uid: string | null = null;
    try {
      uid = await findPlayerByNick(nick);
    } catch {
      setAddMsg({ ok: false, text: 'Не вдалося знайти. Перевірте інтернет.' });
      setBusyUid(null);
      return;
    }
    setBusyUid(null);
    if (!uid) setAddMsg({ ok: false, text: 'Колоніста з таким ніком не знайдено.' });
    else if (uid === myUid) setAddMsg({ ok: false, text: 'Це ви самі :)' });
    else if (neighbourIds.has(uid)) setAddMsg({ ok: false, text: 'Ви вже сусіди.' });
    else await add(uid, nick);
  };

  const remove = async (uid: string) => {
    if (!myUid) return;
    setBusyUid(uid);
    try {
      await removeNeighbour(myUid, uid);
      setNeighbours((list) => (list ?? []).filter((n) => n.uid !== uid));
    } catch {
      setAddMsg({ ok: false, text: 'Не вдалося прибрати. Перевірте інтернет.' });
    } finally {
      setBusyUid(null);
      setConfirmRemove(null);
    }
  };

  const stopBg = (e: React.MouseEvent | React.PointerEvent) => e.stopPropagation();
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
        <div
          className={`absolute -top-7 left-1/2 -translate-x-1/2 z-10 ribbon ${
            tab === 'leaders' ? 'ribbon-green' : 'ribbon-blue'
          }`}
        >
          {tab === 'leaders' ? <TrophyIcon className="w-7 h-7" /> : <NeighboursIcon className="w-7 h-7" />}
          <h2 className="toon-text text-xl sm:text-2xl whitespace-nowrap">{tab === 'leaders' ? 'Лідери' : 'Сусіди'}</h2>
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
              <p className="text-sm font-extrabold">Лідери й сусіди — для онлайн-акаунтів.</p>
              <p className="text-xs font-semibold text-[#8a6a3e] leading-snug">
                Вийдіть і увійдіть з тим самим ніком і паролем, коли буде інтернет, — острів переїде в хмару.
              </p>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b-2 border-dashed border-[#d9b47a]">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="online-tab-leaders"
                    onClick={() => setTab('leaders')}
                    className={`tab-wood ${tab === 'leaders' ? 'tab-wood-active' : ''}`}
                  >
                    Лідери
                  </button>
                  <button
                    type="button"
                    data-testid="online-tab-neighbours"
                    onClick={() => setTab('neighbours')}
                    className={`tab-wood ${tab === 'neighbours' ? 'tab-wood-active' : ''}`}
                  >
                    Сусіди{neighbours && neighbours.length > 0 ? ` (${neighbours.length})` : ''}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => void (tab === 'leaders' ? loadLeaders() : loadNeighbours())}
                  disabled={rowsLoading || nbLoading}
                  className="jelly jelly-wood px-2.5 py-1 text-xs shrink-0"
                  aria-label="Оновити"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${rowsLoading || nbLoading ? 'animate-spin' : ''}`}
                    strokeWidth={3}
                  />
                </button>
              </div>

              {tab === 'leaders' && (
                <>
                  <p className="mb-2 text-[11px] font-bold text-[#8a6a3e]">
                    Топ-{LEADERBOARD_SIZE} колоністів за всім здобутим досвідом
                  </p>
                  {rowsLoading && !rows && <Loading text="Рахуємо колоністів…" />}
                  {rowsError && <ErrorBox text="Не вдалося завантажити таблицю. Перевірте інтернет і натисніть «Оновити»." />}
                  {rows && rows.length === 0 && !rowsError && <Empty text="Поки що тут порожньо." />}
                  {rows && rows.length > 0 && (
                    <ol data-testid="leaderboard-list" className="flex flex-col gap-1.5">
                      {rows.map((r, i) => (
                        <LeaderLine
                          key={r.uid}
                          row={r}
                          rank={i + 1}
                          mine={r.uid === myUid}
                          action={
                            r.uid !== myUid && neighbours && !neighbourIds.has(r.uid) ? (
                              <button
                                type="button"
                                data-testid="leader-add"
                                disabled={Boolean(busyUid)}
                                onClick={() => void add(r.uid, r.nick)}
                                className="jelly jelly-green w-8 h-8 !p-0 shrink-0"
                                aria-label={`Додати ${r.nick} в сусіди`}
                                title="Додати в сусіди"
                              >
                                <UserPlus className="w-4 h-4" strokeWidth={3} />
                              </button>
                            ) : null
                          }
                        />
                      ))}
                    </ol>
                  )}
                  {rows && myIndex < 0 && (
                    <>
                      <div className="my-2 text-center text-[11px] font-black text-[#b08a55]">• • •</div>
                      <LeaderLine
                        row={{ uid: myUid, nick: state.playerName, level: state.level, score: myScore, updatedAt: 0 }}
                        rank={null}
                        mine
                      />
                    </>
                  )}
                </>
              )}

              {tab === 'neighbours' && (
                <>
                  <form onSubmit={addByNick} className="flex items-center gap-1.5 mb-2">
                    <input
                      type="text"
                      data-testid="neighbour-nick"
                      value={addNick}
                      maxLength={18}
                      onChange={(e) => setAddNick(e.target.value)}
                      placeholder="Нік сусіда"
                      aria-label="Нік сусіда"
                      className="flex-1 min-w-0 h-9 px-3 rounded-full bg-white border-[3px] border-[#b5813f] text-sm font-extrabold text-[#4a2507] placeholder:text-[#c4a070] focus:outline-none focus:border-[#e8a21b]"
                    />
                    <button
                      type="submit"
                      data-testid="neighbour-add"
                      disabled={Boolean(busyUid) || !addNick.trim()}
                      className="jelly jelly-green px-3 py-1.5 text-xs shrink-0"
                    >
                      <UserPlus className="w-4 h-4" strokeWidth={3} />
                      <span>Додати</span>
                    </button>
                  </form>
                  {addMsg && (
                    <div
                      data-testid="neighbour-msg"
                      className={`mb-2 px-3 py-1 rounded-xl border-2 text-xs font-extrabold text-center ${
                        addMsg.ok
                          ? 'bg-[#e3f9c8] border-[#5aa61e] text-[#2f6a0c]'
                          : 'bg-[#ffe1d6] border-[#e2452e] text-[#9a2410]'
                      }`}
                    >
                      {addMsg.text}
                    </div>
                  )}
                  <p className="mb-2 text-[11px] font-bold text-[#8a6a3e] leading-snug">
                    Пливіть у гості: підбадьорте робітника (−5 хв) чи полийте грядку (−20% часу). За кожну допомогу
                    +10 монет і досвід, до {NEIGHBOUR_HELPS_PER_DAY} разів на день у кожного сусіда.
                  </p>
                  {nbLoading && !neighbours && <Loading text="Шукаємо сусідів…" />}
                  {nbError && <ErrorBox text="Не вдалося завантажити сусідів. Перевірте інтернет і натисніть «Оновити»." />}
                  {neighbours && neighbours.length === 0 && !nbError && (
                    <Empty text="Поки сусідів немає. Додайте за ніком або кнопкою «+» у таблиці лідерів." />
                  )}
                  {neighbours && neighbours.length > 0 && (
                    <ul data-testid="neighbour-list" className="flex flex-col gap-1.5">
                      {neighbours.map((n) => {
                        const left = neighbourHelpsLeft(state, n.uid);
                        return (
                          <li
                            key={n.uid}
                            data-testid="neighbour-row"
                            className="flex items-center gap-2 pl-1.5 pr-2 py-1.5 rounded-2xl border-2 bg-[#fff8e6] border-[#e0bf86]"
                          >
                            <LevelStar level={n.level} />
                            <span className="flex-1 min-w-0">
                              <span className="block truncate text-sm font-black">{n.nick}</span>
                              <span className="block text-[10px] font-bold text-[#8a6a3e]">
                                Допомога сьогодні: {NEIGHBOUR_HELPS_PER_DAY - left}/{NEIGHBOUR_HELPS_PER_DAY}
                              </span>
                            </span>
                            {confirmRemove === n.uid ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void remove(n.uid)}
                                  disabled={busyUid === n.uid}
                                  className="jelly jelly-red px-2 py-1 text-[11px]"
                                >
                                  Прибрати
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmRemove(null)}
                                  className="jelly jelly-wood px-2 py-1 text-[11px]"
                                >
                                  Ні
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  data-testid="neighbour-visit"
                                  onClick={() => onVisit({ uid: n.uid, nick: n.nick, level: n.level })}
                                  className="jelly jelly-green px-3 py-1.5 text-xs"
                                >
                                  В гості
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmRemove(n.uid)}
                                  className="text-[#b08a55] hover:text-[#9a2410] cursor-pointer p-1"
                                  aria-label={`Прибрати ${n.nick} із сусідів`}
                                  title="Прибрати із сусідів"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Loading({ text }: { text: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-8 text-sm font-extrabold text-[#8a6a3e]">
      <Loader2 className="w-5 h-5 animate-spin" /> {text}
    </div>
  );
}

function ErrorBox({ text }: { text: string }) {
  return (
    <div
      data-testid="online-error"
      className="my-3 px-3 py-2 rounded-xl bg-[#ffe1d6] border-2 border-[#e2452e] text-xs font-extrabold text-[#9a2410] text-center"
    >
      {text}
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="py-6 text-center text-sm font-extrabold text-[#8a6a3e] leading-snug">{text}</p>;
}

function LevelStar({ level }: { level: number }) {
  return (
    <span className="relative w-8 h-8 shrink-0">
      <GoldenLevelStarIcon className="absolute inset-0 w-8 h-8" />
      <span className="absolute inset-0 flex items-center justify-center pt-0.5 text-[11px] font-black text-[#4a2507]">
        {level}
      </span>
    </span>
  );
}

function LeaderLine({
  row,
  rank,
  mine,
  action,
}: {
  row: LeaderRow;
  rank: number | null;
  mine: boolean;
  action?: React.ReactNode;
}) {
  return (
    <li
      data-testid={mine ? 'leader-me' : 'leader-row'}
      className={`flex items-center gap-2 pl-1.5 pr-2 py-1.5 rounded-2xl border-2 ${
        mine ? 'bg-[#e3f9c8] border-[#5aa61e]' : 'bg-[#fff8e6] border-[#e0bf86]'
      }`}
    >
      <span
        className="w-8 h-8 shrink-0 rounded-full border-[3px] border-[#4a2508] flex items-center justify-center text-sm font-black text-[#4a2508]"
        style={{ background: rank && rank <= 3 ? RANK_COLORS[rank - 1] : '#f3dfb6' }}
      >
        {rank ?? '—'}
      </span>
      <LevelStar level={row.level} />
      <span className="flex-1 min-w-0 truncate text-sm font-black">
        {row.nick}
        {mine && <span className="ml-1 text-[10px] font-extrabold text-[#3d7a10]">(ви)</span>}
      </span>
      <span className="flex items-center gap-1 text-sm font-black text-[#6e4a22]">
        <XpStarIcon className="w-4.5 h-4.5" />
        {formatScore(row.score)}
      </span>
      {action}
    </li>
  );
}
