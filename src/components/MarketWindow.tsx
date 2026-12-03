import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Axe,
  ChevronLeft,
  ChevronRight,
  CookingPot,
  Flower2,
  HardHat,
  Home,
  LayoutGrid,
  Lock,
  Package,
  ShoppingCart,
  Sprout,
  Wheat,
  X,
  type LucideIcon,
} from 'lucide-react';
import { BUILDING_BY_KIND, BUILDINGS, RESOURCE_META, RESOURCE_ORDER, type ResourceKind } from '../game/catalog';
import type { BuildingDef, ColonyState, EntityKind, ResourceKey } from '../game/types';
import { CoinIcon, StoneIcon, WoodIcon } from './HudIcons';
import { BuildingIllustration, ResourceIllustration } from './ShopIllustrations';

interface MarketWindowProps {
  mode: 'shop' | 'storage';
  state: ColonyState;
  onClose: () => void;
  onStartBuild: (kind: EntityKind) => void;
  onStartPlaceStored: (kind: EntityKind) => void;
  onSellResource: (key: ResourceKey, qty: number) => void;
}

type ShopCat = 'all' | BuildingDef['category'];
type SellCat = 'all' | ResourceKind;

interface TabDef<T extends string> {
  id: T;
  label: string;
  Icon: LucideIcon;
}

const SHOP_TABS: Array<TabDef<ShopCat>> = [
  { id: 'all', label: 'Усі', Icon: LayoutGrid },
  { id: 'worker', label: 'Помічники', Icon: HardHat },
  { id: 'farm', label: 'Ферма', Icon: Sprout },
  { id: 'production', label: 'Кухня', Icon: CookingPot },
  { id: 'decor', label: 'Декор', Icon: Flower2 },
];

const SELL_TABS: Array<TabDef<SellCat>> = [
  { id: 'all', label: 'Усе', Icon: LayoutGrid },
  { id: 'material', label: 'Матеріали', Icon: Axe },
  { id: 'crop', label: 'Урожай', Icon: Wheat },
  { id: 'food', label: 'Страви', Icon: CookingPot },
];

const STORAGE_TABS: Array<TabDef<'resources' | 'buildings'>> = [
  { id: 'resources', label: 'Ресурси', Icon: Package },
  { id: 'buildings', label: 'Споруди', Icon: Home },
];

function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  counts,
  aside,
}: {
  tabs: Array<TabDef<T>>;
  value: T;
  onChange: (v: T) => void;
  counts?: Partial<Record<T, number>>;
  /** Shown at the right end of the tab row (the purse in the storage window) */
  aside?: ReactNode;
}) {
  return (
    <div className="mk-tabs" role="tablist">
      {tabs.map(({ id, label, Icon }) => {
        const n = counts?.[id];
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={value === id}
            title={label}
            data-testid={`market-tab-${id}`}
            onClick={() => onChange(id)}
            className={`mk-tab ${value === id ? 'mk-tab-active' : ''}`}
          >
            <Icon className="w-4 h-4 shrink-0" strokeWidth={2.6} />
            <span className="mk-tab-label">
              {label}
              {n !== undefined ? ` (${n})` : ''}
            </span>
          </button>
        );
      })}
      {aside ? <div className="ml-auto mb-1.5 pl-2">{aside}</div> : null}
    </div>
  );
}

/** A dark shelf with a sideways row of cards; arrows page through it, the mouse wheel scrolls it */
function CardShelf({ children, empty }: { children: ReactNode; empty?: ReactNode }) {
  const row = useRef<HTMLDivElement>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);

  const update = useCallback(() => {
    const el = row.current;
    if (!el) return;
    setCanLeft(el.scrollLeft > 4);
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    const el = row.current;
    if (!el) return;
    el.scrollLeft = 0;
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    // a vertical wheel scrolls the row sideways on desktop
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || el.scrollWidth <= el.clientWidth) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      ro.disconnect();
      el.removeEventListener('wheel', onWheel);
    };
  }, [update, children]);

  const page = (dir: number) => {
    const el = row.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: 'smooth' });
  };

  return (
    <div className="mk-shelf">
      <button type="button" className="mk-arrow mk-arrow-left" disabled={!canLeft} onClick={() => page(-1)} aria-label="Гортати назад">
        <ChevronLeft className="w-5 h-5" strokeWidth={3.5} />
      </button>
      <div ref={row} onScroll={update} className="mk-row">
        {empty ?? children}
      </div>
      <button type="button" className="mk-arrow mk-arrow-right" disabled={!canRight} onClick={() => page(1)} aria-label="Гортати далі">
        <ChevronRight className="w-5 h-5" strokeWidth={3.5} />
      </button>
    </div>
  );
}

function Card({
  title,
  art,
  info,
  infoOpen,
  onToggleInfo,
  testId,
  children,
}: {
  title: string;
  art: ReactNode;
  info?: string;
  infoOpen?: boolean;
  onToggleInfo?: () => void;
  testId?: string;
  children: ReactNode;
}) {
  return (
    <div className="mk-card" data-testid={testId}>
      {info && (
        <button type="button" className="mk-info" onClick={onToggleInfo} aria-label={`Що таке «${title}»`} aria-expanded={infoOpen}>
          i
        </button>
      )}
      <div className="mk-card-title">{title}</div>
      <div className="mk-art">{art}</div>
      {children}
      {info && infoOpen && (
        <div className="mk-card-info" onClick={onToggleInfo}>
          {info}
        </div>
      )}
    </div>
  );
}

export function MarketWindow({ mode, state, onClose, onStartBuild, onStartPlaceStored, onSellResource }: MarketWindowProps) {
  const [shopTab, setShopTab] = useState<'buy' | 'sell'>('buy');
  const [shopCat, setShopCat] = useState<ShopCat>('all');
  const [sellCat, setSellCat] = useState<SellCat>('all');
  const [storageTab, setStorageTab] = useState<'resources' | 'buildings'>('resources');
  const [infoFor, setInfoFor] = useState<string | null>(null);

  const stop = (e: React.MouseEvent | React.PointerEvent) => e.stopPropagation();
  const toggleInfo = (key: string) => setInfoFor((cur) => (cur === key ? null : key));

  const stockedKeys = RESOURCE_ORDER.filter((k) => (state.resources[k] ?? 0) > 0);
  const storedBuildings = (Object.entries(state.storedBuildings ?? {}) as Array<[EntityKind, number]>).filter(([, q]) => q > 0);

  const resourceCard = (key: ResourceKey, withSellAll: boolean) => {
    const meta = RESOURCE_META[key];
    const have = state.resources[key] ?? 0;
    return (
      <Card
        key={key}
        title={meta.name}
        testId={mode === 'storage' ? `storage-res-${key}` : `sell-res-${key}`}
        art={<ResourceIllustration resourceKey={key} className="w-24 h-24" />}
      >
        <div className="mk-note">
          <span className="mk-chip">
            <Package className="w-3.5 h-3.5 ml-1" strokeWidth={2.6} />
            {have} шт.
          </span>
        </div>
        <button type="button" className="mk-buy" disabled={have < 1} onClick={() => onSellResource(key, 1)} aria-label={`Продати 1 за ${meta.sellValue}`}>
          <CoinIcon className="w-6 h-6 shrink-0" />+{meta.sellValue}
        </button>
        {withSellAll && (
          <button type="button" className="mk-buy mk-buy-small" disabled={have < 1} onClick={() => onSellResource(key, have)}>
            Усе за {have * meta.sellValue}
          </button>
        )}
      </Card>
    );
  };

  const purse = (
    <div className="mk-purse" title="Твої монети">
      <CoinIcon className="w-6 h-6" />
      {state.coins}
    </div>
  );

  let body: ReactNode;
  if (mode === 'shop' && shopTab === 'buy') {
    const items = BUILDINGS.filter((b) => shopCat === 'all' || b.category === shopCat);
    body = (
      <>
        <Tabs tabs={SHOP_TABS} value={shopCat} onChange={(v) => { setShopCat(v); setInfoFor(null); }} />
        <CardShelf empty={items.length === 0 ? <div className="mk-empty">Тут поки порожньо. Зазирни згодом!</div> : undefined}>
          {items.map((b) => {
            const lockedLevel = (b.unlockLevel ?? 1) > state.level ? (b.unlockLevel ?? 1) : null;
            const hasCoins = state.coins >= b.costCoins;
            const hasWood = state.resources.wood >= b.costWood;
            const hasStone = state.resources.stone >= b.costStone;
            const affordable = !lockedLevel && hasCoins && hasWood && hasStone;
            return (
              <Card
                key={b.kind}
                title={b.name}
                testId={`shop-item-${b.kind}`}
                info={b.description}
                infoOpen={infoFor === b.kind}
                onToggleInfo={() => toggleInfo(b.kind)}
                art={<BuildingIllustration kind={b.kind} className="w-28 h-28 sm:w-30 sm:h-30" />}
              >
                <div className="mk-note">
                  {b.costWood > 0 && (
                    <span className={`mk-chip ${hasWood ? '' : 'mk-chip-bad'}`}>
                      <WoodIcon className="w-4.5 h-4.5" />
                      {b.costWood}
                    </span>
                  )}
                  {b.costStone > 0 && (
                    <span className={`mk-chip ${hasStone ? '' : 'mk-chip-bad'}`}>
                      <StoneIcon className="w-4.5 h-4.5" />
                      {b.costStone}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  className="mk-buy"
                  data-testid={`shop-buy-${b.kind}`}
                  disabled={!affordable}
                  onClick={() => onStartBuild(b.kind)}
                  aria-label={lockedLevel ? `Відкриється на рівні ${lockedLevel}` : `Купити за ${b.costCoins}`}
                >
                  {lockedLevel ? (
                    <>
                      <Lock className="w-4.5 h-4.5 shrink-0" strokeWidth={3} />
                      Рівень {lockedLevel}
                    </>
                  ) : (
                    <>
                      <CoinIcon className="w-6 h-6 shrink-0" />
                      <span className={hasCoins ? '' : 'text-[#ffd0c4]'}>{b.costCoins}</span>
                    </>
                  )}
                </button>
              </Card>
            );
          })}
        </CardShelf>
      </>
    );
  } else if (mode === 'shop') {
    const keys = stockedKeys.filter((k) => sellCat === 'all' || RESOURCE_META[k].kind === sellCat);
    body = (
      <>
        <Tabs tabs={SELL_TABS} value={sellCat} onChange={setSellCat} />
        <CardShelf empty={keys.length === 0 ? <div className="mk-empty">Нема чого продати. Збери урожай або ресурси!</div> : undefined}>
          {keys.map((k) => resourceCard(k, true))}
        </CardShelf>
      </>
    );
  } else {
    const counts = {
      resources: stockedKeys.length,
      buildings: storedBuildings.reduce((a, [, q]) => a + q, 0),
    };
    body = (
      <>
        <Tabs tabs={STORAGE_TABS} value={storageTab} onChange={setStorageTab} counts={counts} aside={purse} />
        {storageTab === 'resources' ? (
          <CardShelf empty={stockedKeys.length === 0 ? <div className="mk-empty">Склад порожній. Збери урожай або ресурси!</div> : undefined}>
            {stockedKeys.map((k) => resourceCard(k, false))}
          </CardShelf>
        ) : (
          <CardShelf
            empty={
              storedBuildings.length === 0 ? (
                <div className="mk-empty">Тут поки немає схованих споруд. Сховай будь-яку інструментом «На склад» знизу ліворуч.</div>
              ) : undefined
            }
          >
            {storedBuildings.map(([kind, qty]) => {
              const def = BUILDING_BY_KIND[kind];
              if (!def) return null;
              return (
                <Card key={kind} title={def.name} art={<BuildingIllustration kind={kind} className="w-28 h-28" />}>
                  <div className="mk-note">
                    <span className="mk-chip">
                      <Package className="w-3.5 h-3.5 ml-1" strokeWidth={2.6} />
                      {qty} шт.
                    </span>
                  </div>
                  <button type="button" className="mk-buy" onClick={() => onStartPlaceStored(kind)}>
                    Виставити
                  </button>
                </Card>
              );
            })}
          </CardShelf>
        )}
      </>
    );
  }

  return (
    <div
      data-testid={`modal-${mode}`}
      onPointerDown={stop}
      onClick={onClose}
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#1a0d03]/55 p-3 sm:p-6 select-none fade-in"
    >
      <div onClick={stop} className="mk-board relative w-full max-w-3xl mt-8 pop-in">
        <div className="absolute -top-6 left-1/2 -translate-x-1/2 z-10">
          <div className="mk-scroll">
            <h2 className="mk-scroll-title">{mode === 'shop' ? 'Ринок' : 'Склад'}</h2>
            <span className="mk-scroll-tag" />
          </div>
        </div>
        <button type="button" data-testid="modal-close-btn" onClick={onClose} className="close-x absolute -top-4 -right-4 z-10" aria-label="Закрити вікно">
          <X className="w-6 h-6" strokeWidth={4} />
        </button>

        {mode === 'shop' ? (
          <div className="flex items-end justify-between gap-3 mb-2 min-h-[3.4rem]">
            <div className="flex items-end gap-3 pl-1">
              <button type="button" data-testid="market-mode-buy" onClick={() => setShopTab('buy')} className={`mk-medal ${shopTab === 'buy' ? 'mk-medal-active' : ''}`}>
                <span className="mk-medal-disc">
                  <ShoppingCart className="w-5 h-5" strokeWidth={2.8} />
                </span>
                Купити
              </button>
              <button type="button" data-testid="market-mode-sell" onClick={() => setShopTab('sell')} className={`mk-medal ${shopTab === 'sell' ? 'mk-medal-active' : ''}`}>
                <span className="mk-medal-disc">
                  <CoinIcon className="w-6 h-6" />
                </span>
                Продати
              </button>
            </div>
            {purse}
          </div>
        ) : (
          // room under the scroll title; the purse sits at the end of the tab row instead
          <div className="h-6" />
        )}

        {body}
      </div>
    </div>
  );
}
