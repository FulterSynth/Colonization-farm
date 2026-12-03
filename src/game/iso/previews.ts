/**
 * Shop and HUD pictures, drawn with the same Flash-style art as the island and cached as PNG data URLs.
 */
import type { CropId, EntityKind, ResourceKey, StationStoredItem } from '../types';
import { isDecorKind } from '../catalog';
import { decorPreviewBounds, drawDecorPreview } from './decorArt';
import { bakeSprite, makeCanvas, type Sprite, type SpriteBounds } from './paint';
import { drawResourceIcon, RESOURCE_ICON_BOUNDS } from './resourceArt';
import { buildingSpec } from './sprites';
import type { Ctx } from './paint';

const SIZE = 184;
const cache = new Map<string, string | null>();

const LUMBER_PREVIEW: StationStoredItem[] = [
  { res: 'wood' },
  { res: 'wood' },
  { res: 'wood' },
  { res: 'tropicalWood', bonusLeaves: 1 },
  { res: 'tropicalWood', bonusLeaves: 1 },
  { res: 'tropicalWood', bonusLeaves: 1 },
];
const STONE_PREVIEW: StationStoredItem[] = Array.from({ length: 6 }, () => ({ res: 'stone' as const }));

/** Bakes once to measure, then again at the scale that fills the square */
function fitBake(draw: (ctx: Ctx) => void, bounds: SpriteBounds, fill: number, outline: number): Sprite {
  const probe = bakeSprite(draw, bounds, 1, { outline, keepMask: false });
  const w = probe.canvas.width;
  const h = probe.canvas.height;
  const k = Math.min((SIZE * fill) / Math.max(1, w), (SIZE * fill) / Math.max(1, h));
  return bakeSprite(draw, bounds, k, { outline, keepMask: false });
}

function toUrl(s: Sprite): string {
  const c = makeCanvas(SIZE, SIZE);
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(s.canvas, Math.round((SIZE - s.canvas.width) / 2), Math.round((SIZE - s.canvas.height) / 2));
  return c.toDataURL('image/png');
}

function memo(key: string, make: () => string): string | null {
  if (cache.has(key)) return cache.get(key) ?? null;
  let url: string | null = null;
  try {
    if (typeof document !== 'undefined') url = make();
  } catch {
    url = null;
  }
  cache.set(key, url);
  return url;
}

export function getBuildingPreviewUrl(kind: EntityKind): string | null {
  return memo(`b:${kind}`, () => {
    if (isDecorKind(kind)) {
      return toUrl(fitBake((ctx) => drawDecorPreview(ctx, kind), decorPreviewBounds(kind), kind === 'decor_flag' ? 0.92 : 0.96, 0));
    }
    let spec;
    if (kind === 'plot') spec = buildingSpec('plot', 0, { crop: 'wheat', stage: 3 });
    else if (kind === 'lumberjack_hut') spec = buildingSpec(kind, 0, { stored: LUMBER_PREVIEW, storedKey: 'preview' });
    else if (kind === 'stonecutter_camp') spec = buildingSpec(kind, 0, { stored: STONE_PREVIEW, storedKey: 'preview' });
    else spec = buildingSpec('kitchen', 0, { kitchen: 'ready', dish: 'bread' });
    return toUrl(fitBake(spec.draw, spec.bounds, 0.96, 0));
  });
}

export function getCropPreviewUrl(cropId: CropId): string | null {
  return memo(`c:${cropId}`, () => {
    const spec = buildingSpec('plot', 0, { crop: cropId, stage: 3 });
    return toUrl(fitBake(spec.draw, spec.bounds, 0.96, 0));
  });
}

export function getResourcePreviewUrl(key: ResourceKey): string | null {
  return memo(`r:${key}`, () => toUrl(fitBake((ctx) => drawResourceIcon(ctx, key), RESOURCE_ICON_BOUNDS, 0.9, 2.2)));
}
