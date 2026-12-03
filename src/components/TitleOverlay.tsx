import { useEffect, useState } from 'react';
import { Crown, Download, Play, User } from 'lucide-react';
import { isAdminPlayer } from '../game/engine';
import { TitleCrestSvg } from './HudIcons';

interface TitleOverlayProps {
  hasSavedGame: boolean;
  playerName: string;
  onChangePlayerName: (name: string) => void;
  onStart: () => void;
  onExportZip: () => void;
}

export function TitleOverlay({
  hasSavedGame,
  playerName,
  onChangePlayerName,
  onStart,
  onExportZip,
}: TitleOverlayProps) {
  const [nickInput, setNickInput] = useState(playerName);

  useEffect(() => {
    if (playerName && playerName !== nickInput && nickInput.trim() !== '') {
      setNickInput(playerName);
    }
  }, [playerName, nickInput]);

  const isAdmin = isAdminPlayer(nickInput);

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col items-center justify-between p-4 sm:p-6">
      <div className="flex-1 w-full flex flex-col items-center justify-center gap-2 pointer-events-auto">
        <TitleCrestSvg className="w-[min(92vw,520px)] drop-shadow-[0_10px_0_rgba(30,60,90,0.25)] pop-in" />

        <div className="wood-frame wood-frame-sm w-[min(92vw,360px)] pop-in" style={{ animationDelay: '120ms' }}>
          <div className="parchment px-4 py-4 flex flex-col items-center gap-3">
            {/* Player nickname */}
            <label className="w-full flex items-center gap-2 px-3 h-11 rounded-full bg-white border-[3px] border-[#b5813f] shadow-[inset_0_2px_4px_rgba(122,74,26,0.2)]">
              {isAdmin ? (
                <Crown className="w-5 h-5 text-[#f08a0c] shrink-0" />
              ) : (
                <User className="w-5 h-5 text-[#a0682a] shrink-0" />
              )}
              <input
                type="text"
                data-testid="title-nickname-input"
                aria-label="Ваш нікнейм"
                maxLength={24}
                value={nickInput}
                onChange={(e) => {
                  const next = e.target.value;
                  setNickInput(next);
                  onChangePlayerName(next);
                }}
                onBlur={() => {
                  if (!nickInput.trim()) {
                    setNickInput('Колоніст');
                    onChangePlayerName('Колоніст');
                  }
                }}
                placeholder="Твоє ім'я..."
                className="w-full bg-transparent text-base font-extrabold text-[#4a2507] placeholder:text-[#c4a070] focus:outline-none"
              />
              {isAdmin && (
                <span
                  data-testid="title-admin-badge"
                  className="px-2 py-0.5 rounded-md bg-[#a24ff0] text-white text-[10px] font-black tracking-wide uppercase shrink-0"
                >
                  АДМІН
                </span>
              )}
            </label>

            <button
              type="button"
              data-start="true"
              onClick={(e) => {
                e.currentTarget.blur();
                onStart();
              }}
              className="jelly jelly-green w-full py-3.5 text-2xl"
            >
              <Play className="w-7 h-7 fill-current" strokeWidth={3} />
              <span>{hasSavedGame ? 'Продовжити' : 'Грати!'}</span>
            </button>

            {isAdmin && (
              <button
                type="button"
                data-testid="title-zip-btn"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onExportZip();
                }}
                className="jelly jelly-wood px-4 py-1.5 text-sm"
              >
                <Download className="w-4 h-4" strokeWidth={3} />
                <span>GitHub ZIP</span>
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="w-full text-center pb-1">
        <p className="text-xs md:text-sm toon-text-xs tracking-wide">
          Enter / Пробіл — старт · Клік — дія · Перетягування — камера · Колесо — зум · Esc — пауза
        </p>
      </div>
    </div>
  );
}
