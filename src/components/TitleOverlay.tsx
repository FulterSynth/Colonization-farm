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
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-4 sm:p-6 md:p-10">
      {/* Asymmetric upper-left placement over calm sky negative space so the live 3D island shines */}
      <div className="max-w-md pointer-events-auto flex flex-col items-start gap-4 mt-1 md:mt-6">
        <TitleCrestSvg className="w-full max-w-[360px] sm:max-w-[400px] drop-shadow-[0_10px_24px_rgba(8,18,28,0.65)]" />

        {/* Player Nickname Input */}
        <div className="w-full max-w-[320px] pl-1 sm:pl-2">
          <div className="vizor-capsule rounded-xl px-3 py-2 flex items-center gap-2">
            {isAdmin ? (
              <Crown className="w-4 h-4 text-[#ffd952] shrink-0" />
            ) : (
              <User className="w-4 h-4 text-[#f0cfa0] shrink-0" />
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
              placeholder="Ваш нік..."
              className="w-full bg-transparent text-sm font-extrabold text-[#fff8e7] placeholder:text-[#bfa37a] focus:outline-none"
            />
            {isAdmin && (
              <span
                data-testid="title-admin-badge"
                className="px-2 py-0.5 rounded-md bg-[#f5c242] text-[#2b1704] text-[10px] font-black tracking-wide uppercase shrink-0"
              >
                АДМІН
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pl-1 sm:pl-2">
          <button
            type="button"
            data-start="true"
            onClick={(e) => {
              e.currentTarget.blur();
              onStart();
            }}
            className="btn-brass px-7 py-3.5 rounded-lg font-extrabold text-base tracking-wide flex items-center gap-2.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Play className="w-5 h-5 fill-current" />
            <span>{hasSavedGame ? 'Продовжити гру' : 'Почати колонію'}</span>
          </button>

          {isAdmin && (
            <button
              type="button"
              data-testid="title-zip-btn"
              onClick={(e) => {
                e.currentTarget.blur();
                onExportZip();
              }}
              className="panel-wood px-4 py-3.5 rounded-lg font-semibold text-sm text-[#f7e7c8] hover:text-white flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 transition-transform hover:-translate-y-0.5"
            >
              <Download className="w-4 h-4 text-[#f5c977]" />
              <span>GitHub ZIP</span>
            </button>
          )}
        </div>
      </div>

      {/* Single flat borderless control-hint line in bottom safe margin */}
      <div className="w-full text-center pb-1">
        <p className="text-xs md:text-sm font-semibold text-[#fdf7e7] hud-text-stroke tracking-wide">
          Enter / Пробіл Старт · ЛКМ / Тап Дія · Перетягування Камера · Щипок / Колесо Зум · Esc Пауза
        </p>
      </div>
    </div>
  );
}
