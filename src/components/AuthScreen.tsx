import { useState } from 'react';
import { Cloud, CloudOff, Eye, EyeOff, Lock, LogIn, Play, User, UserPlus } from 'lucide-react';
import { hasAnyAccount, NICK_MAX } from '../game/auth';
import { cloudLogin, cloudRegister, getLastNick, type CloudAuthResult, type PlayerAccount } from '../online/cloud';
import { TitleCrestSvg } from './HudIcons';

type AuthSuccess = Extract<CloudAuthResult, { ok: true }>;

interface AuthScreenProps {
  /** Account that stayed logged in on this browser */
  sessionAccount: PlayerAccount | null;
  /** Message to show above the form (e.g. "log in again") */
  notice?: string | null;
  onAuthed: (res: AuthSuccess) => Promise<void>;
  onContinue: () => Promise<void>;
  onSwitchAccount: () => void;
}

/** Title screen with nickname + password registration and login. */
export function AuthScreen({ sessionAccount, notice, onAuthed, onContinue, onSwitchAccount }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>(() =>
    hasAnyAccount() || getLastNick() ? 'login' : 'register',
  );
  const [nick, setNick] = useState(() => getLastNick());
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    if (mode === 'register' && password !== password2) {
      setError('Паролі не збігаються.');
      return;
    }
    setBusy(true);
    try {
      const res = mode === 'register' ? await cloudRegister(nick, password) : await cloudLogin(nick, password);
      if (res.ok) {
        setPassword('');
        setPassword2('');
        await onAuthed(res);
      } else {
        setError(res.error);
      }
    } catch {
      setError('Щось пішло не так. Спробуйте ще раз.');
    } finally {
      setBusy(false);
    }
  };

  const continueGame = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await onContinue();
    } finally {
      setBusy(false);
    }
  };

  const switchMode = (next: 'login' | 'register') => {
    setMode(next);
    setError(null);
    setPassword('');
    setPassword2('');
  };

  const field =
    'w-full flex items-center gap-2 px-3 h-11 rounded-full bg-white border-[3px] border-[#b5813f] shadow-[inset_0_2px_4px_rgba(122,74,26,0.2)] focus-within:border-[#e8a21b]';
  const input =
    'w-full min-w-0 bg-transparent text-base font-extrabold text-[#4a2507] placeholder:text-[#c4a070] focus:outline-none';

  return (
    <div className="fixed inset-0 z-20 overflow-y-auto flex flex-col items-center justify-center gap-2 p-4 sm:p-6 bg-[#0d4a6e]/25">
      <TitleCrestSvg className="w-[min(88vw,480px)] shrink-0 drop-shadow-[0_10px_0_rgba(30,60,90,0.25)] pop-in" />

      <div
        data-testid="auth-screen"
        className="wood-frame wood-frame-sm w-[min(92vw,380px)] pop-in"
        style={{ animationDelay: '120ms' }}
      >
        <div className="parchment px-4 py-4">
          {notice && (
            <div
              data-testid="auth-notice"
              className="mb-3 px-3 py-1.5 rounded-xl bg-[#fff4cf] border-2 border-[#e8a21b] text-xs font-extrabold text-[#7a4a0a] text-center"
            >
              {notice}
            </div>
          )}
          {sessionAccount ? (
            <div className="flex flex-col items-center gap-3">
              <p className="text-center text-sm font-bold text-[#6e4a22]">
                З поверненням,
                <br />
                <span className="text-xl font-black text-[#4a2507]">{sessionAccount.nick}</span>
              </p>
              <button
                type="button"
                data-testid="auth-continue"
                disabled={busy}
                onClick={(e) => {
                  e.currentTarget.blur();
                  void continueGame();
                }}
                className="jelly jelly-green w-full py-3.5 text-2xl"
              >
                <Play className="w-7 h-7 fill-current" strokeWidth={3} />
                <span>{busy ? 'Пливемо…' : 'Грати!'}</span>
              </button>
              {sessionAccount.mode === 'local' && (
                <p
                  data-testid="auth-local-hint"
                  className="flex items-start gap-1.5 text-[10.5px] leading-snug font-semibold text-[#8a6a3e]"
                >
                  <CloudOff className="w-4 h-4 shrink-0 text-[#a0682a]" />
                  <span>
                    Цей острів лише в браузері. Щоб перенести його в хмару, натисніть «Увійти в інший
                    акаунт» і увійдіть з тим самим ніком і паролем.
                  </span>
                </p>
              )}
              <button
                type="button"
                data-testid="auth-switch"
                onClick={onSwitchAccount}
                className="text-xs font-extrabold text-[#8a5a24] underline underline-offset-2 cursor-pointer"
              >
                Увійти в інший акаунт
              </button>
            </div>
          ) : (
            <form onSubmit={submit} className="flex flex-col gap-2.5" noValidate>
              <div className="flex items-center justify-center gap-1.5 mb-1">
                <button
                  type="button"
                  data-testid="auth-tab-login"
                  onClick={() => switchMode('login')}
                  className={`tab-wood ${mode === 'login' ? 'tab-wood-active' : ''}`}
                >
                  Вхід
                </button>
                <button
                  type="button"
                  data-testid="auth-tab-register"
                  onClick={() => switchMode('register')}
                  className={`tab-wood ${mode === 'register' ? 'tab-wood-active' : ''}`}
                >
                  Реєстрація
                </button>
              </div>

              <label className={field}>
                <User className="w-5 h-5 text-[#a0682a] shrink-0" />
                <input
                  type="text"
                  data-testid="auth-nick"
                  aria-label="Нік"
                  autoComplete="username"
                  maxLength={NICK_MAX}
                  value={nick}
                  onChange={(e) => setNick(e.target.value)}
                  placeholder="Нік колоніста"
                  className={input}
                />
              </label>

              <label className={field}>
                <Lock className="w-5 h-5 text-[#a0682a] shrink-0" />
                <input
                  type={showPass ? 'text' : 'password'}
                  data-testid="auth-password"
                  aria-label="Пароль"
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Пароль"
                  className={input}
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  aria-label={showPass ? 'Сховати пароль' : 'Показати пароль'}
                  className="text-[#a0682a] cursor-pointer shrink-0"
                >
                  {showPass ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </label>

              {mode === 'register' && (
                <label className={field}>
                  <Lock className="w-5 h-5 text-[#a0682a] shrink-0" />
                  <input
                    type={showPass ? 'text' : 'password'}
                    data-testid="auth-password2"
                    aria-label="Повторіть пароль"
                    autoComplete="new-password"
                    value={password2}
                    onChange={(e) => setPassword2(e.target.value)}
                    placeholder="Повторіть пароль"
                    className={input}
                  />
                </label>
              )}

              {error && (
                <div
                  data-testid="auth-error"
                  role="alert"
                  className="px-3 py-1.5 rounded-xl bg-[#ffe1d6] border-2 border-[#e2452e] text-xs font-extrabold text-[#9a2410] text-center"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                data-testid="auth-submit"
                disabled={busy}
                className="jelly jelly-green w-full py-3 text-xl mt-1"
              >
                {mode === 'login' ? (
                  <LogIn className="w-6 h-6" strokeWidth={3} />
                ) : (
                  <UserPlus className="w-6 h-6" strokeWidth={3} />
                )}
                <span>{busy ? 'Зачекайте…' : mode === 'login' ? 'Увійти' : 'Створити колоніста'}</span>
              </button>

              <p className="flex items-start gap-1.5 text-[10.5px] leading-snug font-semibold text-[#8a6a3e]">
                <Cloud className="w-4 h-4 shrink-0 text-[#a0682a]" />
                <span>
                  Острів зберігається в хмарі — грайте з будь-якого пристрою. Нік бачать інші гравці.
                  Не використовуйте пароль від інших сайтів.
                </span>
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
