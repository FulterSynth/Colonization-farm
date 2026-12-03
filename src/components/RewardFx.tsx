import { useEffect, useRef, useState, type ReactNode } from 'react';
import { RESOURCE_ORDER, XP_PER_LEVEL } from '../game/catalog';
import { colonyAudio } from '../game/audio';
import type { ColonyState, ResourceKey } from '../game/types';
import { CoinIcon, EnergyIcon, RubyIcon, XpStarIcon } from './HudIcons';
import { getEnergy } from '../game/engine';
import { ResourceIllustration } from './ShopIllustrations';

/**
 * "Juicy" reward feedback: icons pop out of the object you clicked, bounce,
 * then fly into the matching HUD counter, which bumps when they land.
 * HUD elements opt in with `data-fly-target="<kind>"`.
 */
export type FlyKind = 'coins' | 'xp' | 'rubies' | 'energy' | ResourceKey;

interface FlyItem {
  id: string;
  kind: FlyKind;
  x: number;
  y: number;
  index: number;
}

type Listener = (items: FlyItem[]) => void;
const listeners = new Set<Listener>();
let seq = 0;

function iconCountFor(kind: FlyKind, amount: number): number {
  if (kind === 'coins') return Math.min(6, Math.max(1, Math.ceil(amount / 10)));
  if (kind === 'xp') return Math.min(4, Math.max(1, Math.ceil(amount / 6)));
  if (kind === 'rubies') return Math.min(4, Math.max(1, amount));
  return Math.min(4, Math.max(1, amount));
}

export function spawnRewardBurst(x: number, y: number, kind: FlyKind, amount: number): void {
  if (amount <= 0) return;
  const n = iconCountFor(kind, amount);
  const items: FlyItem[] = [];
  for (let i = 0; i < n; i += 1) {
    seq += 1;
    items.push({ id: `fly_${seq}`, kind, x, y, index: i });
  }
  listeners.forEach((l) => l(items));
}

function totalXp(s: ColonyState): number {
  let sum = s.xp;
  for (let l = 1; l < s.level; l += 1) sum += XP_PER_LEVEL(l);
  return sum;
}

/** Compares two states and launches flying icons for every gained currency/resource. */
export function spawnRewardsForDelta(
  prev: ColonyState,
  next: ColonyState,
  origin: { x: number; y: number },
): void {
  const gains: Array<[FlyKind, number]> = [
    ['coins', next.coins - prev.coins],
    ['xp', totalXp(next) - totalXp(prev)],
    ['rubies', next.rubies - prev.rubies],
    ['energy', getEnergy(next) - getEnergy(prev)],
    ...RESOURCE_ORDER.map((k): [FlyKind, number] => [k, (next.resources[k] ?? 0) - (prev.resources[k] ?? 0)]),
  ];
  let offset = 0;
  for (const [kind, amount] of gains) {
    if (amount > 0) {
      // fan out different reward kinds a little so they don't sit on top of each other
      spawnRewardBurst(origin.x + offset, origin.y, kind, amount);
      offset = offset <= 0 ? -offset + 26 : -offset;
    }
  }
}

export function bumpFlyTarget(kind: FlyKind): void {
  const el = document.querySelector<HTMLElement>(`[data-fly-target="${kind}"]`);
  el?.animate(
    [
      { transform: 'scale(1)' },
      { transform: 'scale(1.25)', offset: 0.35 },
      { transform: 'scale(0.94)', offset: 0.7 },
      { transform: 'scale(1)' },
    ],
    { duration: 320, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' },
  );
}

function FlyIcon({ kind }: { kind: FlyKind }): ReactNode {
  if (kind === 'coins') return <CoinIcon className="w-9 h-9" />;
  if (kind === 'rubies') return <RubyIcon className="w-9 h-9" />;
  if (kind === 'xp') return <XpStarIcon className="w-9 h-9" />;
  if (kind === 'energy') return <EnergyIcon className="w-9 h-9" />;
  return <ResourceIllustration resourceKey={kind} className="w-10 h-10" />;
}

function Flyer({ item, onDone }: { item: FlyItem; onDone: (id: string) => void }) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let cancelled = false;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    // Phase 1: pop out in an arc and bounce on the "ground"
    const dx = (Math.random() - 0.5) * 130;
    const peak = -70 - Math.random() * 50;
    const land = 18 + Math.random() * 22;
    const pop = reduced
      ? null
      : el.animate(
          [
            { transform: 'translate(-50%, -50%) translate(0px, 0px) scale(0.2)', easing: 'cubic-bezier(0.2, 0.7, 0.4, 1)' },
            { transform: `translate(-50%, -50%) translate(${dx * 0.55}px, ${peak}px) scale(1.15)`, offset: 0.45, easing: 'cubic-bezier(0.6, 0, 0.9, 0.5)' },
            { transform: `translate(-50%, -50%) translate(${dx}px, ${land}px) scale(1, 0.85)`, offset: 0.8 },
            { transform: `translate(-50%, -50%) translate(${dx}px, ${land - 8}px) scale(1)` },
          ],
          { duration: 560 + item.index * 40, fill: 'forwards' },
        );

    const fly = () => {
      if (cancelled) return;
      const target = document.querySelector<HTMLElement>(`[data-fly-target="${item.kind}"]`);
      const startX = item.x + (reduced ? 0 : dx);
      const startY = item.y + (reduced ? 0 : land - 8);
      let tx = startX;
      let ty = -60;
      if (target) {
        const r = target.getBoundingClientRect();
        tx = r.left + r.width / 2;
        ty = r.top + r.height / 2;
      }
      const ddx = tx - item.x;
      const ddy = ty - item.y;
      const midX = (startX - item.x + ddx) / 2 + (Math.random() - 0.5) * 80;
      const midY = Math.min(startY - item.y, ddy) - 40;
      const anim = el.animate(
        [
          { transform: `translate(-50%, -50%) translate(${startX - item.x}px, ${startY - item.y}px) scale(1)` },
          { transform: `translate(-50%, -50%) translate(${midX}px, ${midY}px) scale(1.1)`, offset: 0.45 },
          { transform: `translate(-50%, -50%) translate(${ddx}px, ${ddy}px) scale(0.55)`, opacity: 0.95 },
        ],
        { duration: 520, easing: 'cubic-bezier(0.55, 0, 0.85, 0.4)', fill: 'forwards' },
      );
      anim.onfinish = () => {
        if (cancelled) return;
        bumpFlyTarget(item.kind);
        if (item.index === 0) colonyAudio.play('coin');
        onDone(item.id);
      };
    };

    const hold = window.setTimeout(fly, (reduced ? 0 : 640) + item.index * 70);
    return () => {
      cancelled = true;
      window.clearTimeout(hold);
      pop?.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      ref={ref}
      style={{ left: item.x, top: item.y, transform: 'translate(-50%, -50%) scale(0.2)' }}
      className="fixed z-50 pointer-events-none drop-shadow-[0_4px_0_rgba(60,30,5,0.45)]"
    >
      <FlyIcon kind={item.kind} />
    </div>
  );
}

export function RewardFxLayer() {
  const [items, setItems] = useState<FlyItem[]>([]);

  useEffect(() => {
    const onSpawn: Listener = (incoming) => setItems((prev) => [...prev.slice(-40), ...incoming]);
    listeners.add(onSpawn);
    return () => {
      listeners.delete(onSpawn);
    };
  }, []);

  return (
    <>
      {items.map((it) => (
        <Flyer key={it.id} item={it} onDone={(id) => setItems((prev) => prev.filter((p) => p.id !== id))} />
      ))}
    </>
  );
}

/**
 * Smoothly counts a HUD number toward its real value. Increases wait for the
 * flying icons to arrive first so the number ticks up as they land.
 */
export function useTweenedNumber(value: number, upDelayMs = 900): number {
  const [shown, setShown] = useState(value);
  const shownRef = useRef(value);

  useEffect(() => {
    const from = shownRef.current;
    if (from === value) return;
    let raf = 0;
    const goingUp = value > from;
    const dur = Math.min(700, 250 + Math.abs(value - from) * 8);
    const startTimer = window.setTimeout(
      () => {
        const t0 = performance.now();
        const step = () => {
          // performance.now() (not the rAF timestamp, which can predate t0 on slow frames)
          const p = Math.min(1, Math.max(0, (performance.now() - t0) / dur));
          const eased = 1 - Math.pow(1 - p, 3);
          const v = Math.round(from + (value - from) * eased);
          shownRef.current = v;
          setShown(v);
          if (p < 1) raf = requestAnimationFrame(step);
        };
        raf = requestAnimationFrame(step);
      },
      goingUp ? upDelayMs : 0,
    );
    return () => {
      window.clearTimeout(startTimer);
      cancelAnimationFrame(raf);
      // snap so an interrupted tween never leaves a stale number behind
      shownRef.current = value;
    };
  }, [value, upDelayMs]);

  return shown;
}
