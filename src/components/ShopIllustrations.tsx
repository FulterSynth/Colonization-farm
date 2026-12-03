import { useMemo } from 'react';
import {
  getBuildingPreviewUrl,
  getCropPreviewUrl,
  getResourcePreviewUrl,
} from '../game/three/previewRenderer';
import type { CropId, EntityKind, ResourceKey } from '../game/types';

/**
 * Renders the EXACT live 3D isometric model of every building/yard!
 */
export function BuildingIllustration({
  kind,
  className = 'w-20 h-20',
}: {
  kind: EntityKind;
  className?: string;
}) {
  const src = useMemo(() => getBuildingPreviewUrl(kind), [kind]);
  if (src) {
    return (
      <img
        src={src}
        alt=""
        draggable={false}
        className={`${className} object-contain select-none drop-shadow-[0_4px_6px_rgba(24,12,4,0.35)]`}
      />
    );
  }
  return (
    <div
      className={`${className} rounded-xl bg-[#e3d2b0] border border-[#b59461] flex items-center justify-center text-xs font-extrabold text-[#5c3e1b]`}
    >
      3D
    </div>
  );
}

/** Real 3D isometric preview of the Wheat plot */
export function CropIllustration({
  cropId,
  className = 'w-14 h-14',
}: {
  cropId: CropId;
  className?: string;
}) {
  const src = useMemo(() => getCropPreviewUrl(cropId), [cropId]);
  if (src) {
    return (
      <img
        src={src}
        alt=""
        draggable={false}
        className={`${className} object-contain select-none drop-shadow-[0_3px_5px_rgba(24,12,4,0.32)]`}
      />
    );
  }
  return (
    <div
      className={`${className} rounded-lg bg-[#e3d2b0] border border-[#b59461] flex items-center justify-center text-[10px] font-extrabold text-[#5c3e1b]`}
    >
      3D
    </div>
  );
}

/** Real 3D isometric preview of each of the 5 resources (wood, tropicalWood, tropicalLeaves, stone, wheat) */
export function ResourceIllustration({
  resourceKey,
  className = 'w-14 h-14',
}: {
  resourceKey: ResourceKey;
  className?: string;
}) {
  const src = useMemo(() => getResourcePreviewUrl(resourceKey), [resourceKey]);
  if (src) {
    return (
      <img
        src={src}
        alt=""
        draggable={false}
        className={`${className} object-contain select-none drop-shadow-[0_3px_5px_rgba(24,12,4,0.32)]`}
      />
    );
  }
  return (
    <div
      className={`${className} rounded-lg bg-[#e3d2b0] border border-[#b59461] flex items-center justify-center text-[10px] font-extrabold text-[#5c3e1b]`}
    >
      3D
    </div>
  );
}
