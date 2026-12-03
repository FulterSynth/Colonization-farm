/**
 * Turns game entities into baked Flash-style pictures and keeps them cached per zoom level.
 * Sprites are re-drawn as vectors at the screen's real scale, so outlines stay crisp when zooming;
 * while a new zoom level is being baked, the old bitmap is shown stretched for a moment.
 */
import { getEffectiveFootprint, isDecorKind } from '../catalog';
import { getStationStoredItems, isUnderConstruction } from '../engine';
import type { EntityKind, MapEntity, ResourceSize, RotationStep } from '../types';
import {
  buildingBounds,
  cropStageOf,
  drawKitchen,
  drawLumberYard,
  drawPlot,
  drawScaffold,
  drawStoneYard,
  kitchenStatusOf,
} from './buildingArt';
import { DECOR_VARIANTS, decorBounds, drawDecor } from './decorArt';
import { hashString } from './iso';
import type { LightOpts } from './lighting';
import { drawGoldGlints, drawNature, NATURE_VARIANTS, natureBounds } from './natureArt';
import { bakeSprite, tintSprite, type Ctx, type Sprite, type SpriteBounds } from './paint';

export interface SpriteSpec {
  key: string;
  bounds: SpriteBounds;
  draw: (ctx: Ctx) => void;
  after?: (ctx: Ctx) => void;
  /** how the baker lights the picture (false: flat, e.g. a path tile that must join its neighbours) */
  light?: LightOpts | false;
}

export function isNaturalKind(kind: EntityKind): boolean {
  return kind.startsWith('tree_') || kind.startsWith('rock_');
}

/** Per-entity look of wild trees and rocks: variant, mirror, size and a nudge off the grid */
export interface NaturalLook {
  variant: number;
  mirror: boolean;
  scale: number;
  ox: number;
  oz: number;
}

export function naturalLook(ent: Pick<MapEntity, 'id' | 'size'>): NaturalLook {
  const h = hashString(ent.id);
  const r2 = ((h >>> 11) % 1000) / 1000;
  const r3 = ((h >>> 17) % 1000) / 1000;
  const r4 = ((h >>> 23) % 1000) / 1000;
  const reach = ent.size === 'small' ? 0.16 : 0.24;
  return {
    variant: h % NATURE_VARIANTS,
    mirror: ((h >>> 3) & 1) === 1,
    scale: 0.9 + r2 * 0.2,
    ox: (r3 - 0.5) * 2 * reach,
    oz: (r4 - 0.5) * 2 * reach,
  };
}

function storedSig(ent: MapEntity): string {
  return getStationStoredItems(ent)
    .map((it) => it.res[0] + (it.bonusLeaves ? 'l' : ''))
    .join('');
}

export function natureSpec(kind: EntityKind, size: ResourceSize, variant: number): SpriteSpec {
  return {
    key: `n:${kind}:${size}:${variant}`,
    bounds: natureBounds(kind, size),
    draw: (ctx) => drawNature(ctx, kind, size, variant),
    after: kind === 'rock_gold' ? (ctx) => drawGoldGlints(ctx, variant + 1, size) : undefined,
  };
}

export function decorSpec(kind: EntityKind, variant: number): SpriteSpec {
  return {
    key: `d:${kind}:${variant}`,
    bounds: decorBounds(kind),
    draw: (ctx) => drawDecor(ctx, kind, variant),
    light: kind === 'decor_path' ? false : undefined,
  };
}

/** Which look of a decoration an entity shows (flower colour, hedge shape), fixed by its id */
export function decorVariant(ent: Pick<MapEntity, 'id' | 'kind'>): number {
  const n = DECOR_VARIANTS[ent.kind] ?? 1;
  return hashString(ent.id) % n;
}

export function buildingSpec(
  kind: EntityKind,
  rot: RotationStep,
  opts: { stored?: MapEntity['storedItems']; storedKey?: string; crop?: MapEntity['cropId']; stage?: 0 | 1 | 2 | 3; kitchen?: 'idle' | 'cooking' | 'ready'; dish?: MapEntity['cookRecipeId'] } = {},
): SpriteSpec {
  if (isDecorKind(kind)) return decorSpec(kind, 0);
  switch (kind) {
    // Buildings are always drawn facing left; facing right is the same picture mirrored when drawn
    case 'plot':
      return {
        key: `p:${opts.crop ?? '-'}:${opts.stage ?? 0}`,
        bounds: buildingBounds(kind, false),
        draw: (ctx) => drawPlot(ctx, opts.crop, opts.stage ?? 0, 0),
      };
    case 'lumberjack_hut':
      return {
        key: `lj:${opts.storedKey ?? ''}`,
        bounds: buildingBounds(kind, true),
        draw: (ctx) => drawLumberYard(ctx, 0, opts.stored ?? []),
      };
    case 'stonecutter_camp':
      return {
        key: `sc:${opts.storedKey ?? ''}`,
        bounds: buildingBounds(kind, true),
        draw: (ctx) => drawStoneYard(ctx, 0, opts.stored ?? []),
      };
    case 'kitchen':
    default:
      return {
        key: `k:${opts.kitchen ?? 'idle'}:${opts.dish ?? ''}`,
        bounds: buildingBounds('kitchen', true),
        draw: (ctx) => drawKitchen(ctx, 0, opts.kitchen ?? 'idle', opts.dish),
      };
  }
}

export function scaffoldSpec(kind: EntityKind, rot: RotationStep, stage: number, max: number): SpriteSpec {
  const fp = getEffectiveFootprint(kind, rot);
  return {
    key: `s:${fp.w}x${fp.d}:${stage}:${max}`,
    bounds: buildingBounds(kind, true),
    draw: (ctx) => drawScaffold(ctx, fp.w, fp.d, stage, max),
  };
}

/** The picture an entity shows right now */
export function entitySpec(ent: MapEntity, now: number): SpriteSpec {
  const rot = (ent.rotation ?? 0) as RotationStep;
  if (isUnderConstruction(ent)) {
    return scaffoldSpec(ent.kind, rot, ent.buildStage ?? 0, ent.buildMaxStages ?? 3);
  }
  if (isNaturalKind(ent.kind)) {
    return natureSpec(ent.kind, ent.size ?? 'medium', naturalLook(ent).variant);
  }
  if (isDecorKind(ent.kind)) return decorSpec(ent.kind, decorVariant(ent));
  switch (ent.kind) {
    case 'plot':
      return buildingSpec('plot', rot, { crop: ent.cropId, stage: cropStageOf(ent.cropId, ent.plantedAt, now) });
    case 'lumberjack_hut':
    case 'stonecutter_camp': {
      const stored = getStationStoredItems(ent);
      return buildingSpec(ent.kind, rot, { stored, storedKey: storedSig(ent) });
    }
    case 'kitchen':
      return buildingSpec('kitchen', rot, {
        kitchen: kitchenStatusOf(ent.cookRecipeId, ent.cookStartedAt, now),
        dish: ent.cookRecipeId,
      });
    default:
      return buildingSpec(ent.kind, rot);
  }
}

/** The picture a building shows while it is being placed */
export function ghostSpec(kind: EntityKind, rot: RotationStep): SpriteSpec {
  if (kind === 'plot') return buildingSpec('plot', rot, {});
  return buildingSpec(kind, rot, {});
}

/** Scale levels sprites are baked at (canvas px per design px) */
const LEVELS = [0.25, 0.354, 0.5, 0.707, 1, 1.414, 2, 2.83, 4];

export function levelFor(k: number): number {
  for (const l of LEVELS) if (l >= k * 0.92) return l;
  return LEVELS[LEVELS.length - 1];
}

export class SpriteCache {
  private byLevel = new Map<number, Map<string, Sprite>>();
  private tinted = new Map<string, Sprite>();
  private budget = 0;
  private budgetStart = 0;

  /** Call once per frame: how long baking may take this frame */
  beginFrame(maxMs = 10): void {
    this.budget = maxMs;
    this.budgetStart = performance.now();
  }

  private level(l: number): Map<string, Sprite> {
    let m = this.byLevel.get(l);
    if (!m) {
      m = new Map();
      this.byLevel.set(l, m);
    }
    return m;
  }

  /**
   * Sprite for spec at level l. If it is not baked yet and this frame's baking time is used up,
   * returns the nearest other level so something is always shown.
   */
  get(spec: SpriteSpec, l: number, force = false): Sprite | null {
    const m = this.level(l);
    const have = m.get(spec.key);
    if (have) return have;
    const outOfTime = performance.now() - this.budgetStart > this.budget;
    if (!force && outOfTime) {
      let best: Sprite | null = null;
      let bestD = Infinity;
      for (const [lv, mm] of this.byLevel) {
        const s = mm.get(spec.key);
        if (!s) continue;
        const d = Math.abs(Math.log(lv / l));
        if (d < bestD) {
          bestD = d;
          best = s;
        }
      }
      if (best) return best;
    }
    const s = bakeSprite(spec.draw, spec.bounds, l, { after: spec.after, light: spec.light });
    m.set(spec.key, s);
    return s;
  }

  tint(spec: SpriteSpec, l: number, color: string): Sprite | null {
    const key = `${spec.key}@${l}#${color}`;
    const have = this.tinted.get(key);
    if (have) return have;
    const base = this.get(spec, l, true);
    if (!base) return null;
    const t = tintSprite(base, color, 0.42);
    if (this.tinted.size > 24) this.tinted.clear();
    this.tinted.set(key, t);
    return t;
  }

  /** Drops levels that are far from the one in use */
  trim(current: number): void {
    for (const lv of [...this.byLevel.keys()]) {
      if (lv !== current && Math.abs(Math.log2(lv / current)) > 0.6) this.byLevel.delete(lv);
    }
    // keep memory in check if a level collected lots of one-off pictures (piles, crops)
    const m = this.byLevel.get(current);
    if (m && m.size > 260) m.clear();
  }

  clear(): void {
    this.byLevel.clear();
    this.tinted.clear();
  }
}
