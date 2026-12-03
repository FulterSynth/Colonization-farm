import * as THREE from 'three';
import type { CropId, EntityKind, ResourceKey } from '../types';
import {
  buildFarmPlot,
  buildKitchen,
  buildLumberjackHut,
  buildStonecutterCamp,
  createOrganicBlobGeo,
  createSharedMaterials,
  type SharedMaterials,
} from './models';
import { createIslandTextures } from './textures';
import { RESOURCE_ORDER } from '../catalog';

const previewCache = new Map<string, string>();
let allPreviewsGenerated = false;

const ALL_PREVIEW_BUILDINGS: EntityKind[] = ['lumberjack_hut', 'stonecutter_camp', 'plot', 'kitchen'];
const ALL_PREVIEW_CROPS: CropId[] = ['wheat', 'potato', 'corn', 'pumpkin'];
const ALL_PREVIEW_RESOURCES: ResourceKey[] = RESOURCE_ORDER;

function buildBuildingPreviewModel(kind: EntityKind, mats: SharedMaterials): THREE.Group {
  switch (kind) {
    case 'lumberjack_hut':
      return buildLumberjackHut(mats, [
        { res: 'wood' },
        { res: 'wood' },
        { res: 'wood' },
        { res: 'tropicalWood', bonusLeaves: 1 },
        { res: 'tropicalWood', bonusLeaves: 1 },
        { res: 'tropicalWood', bonusLeaves: 1 },
      ]);
    case 'stonecutter_camp':
      return buildStonecutterCamp(mats, [
        { res: 'stone' },
        { res: 'stone' },
        { res: 'stone' },
        { res: 'stone' },
        { res: 'stone' },
        { res: 'stone' },
      ]);
    case 'kitchen':
      return buildKitchen(mats, 'ready', '#c98a3d');
    case 'plot':
    default:
      return buildFarmPlot(mats, 'wheat', 3);
  }
}

function buildCropPreviewModel(cropId: CropId, mats: SharedMaterials): THREE.Group {
  return buildFarmPlot(mats, cropId, 3);
}

/** Authentic 3D isometric object snapshots for all 5 resources! */
function buildResourcePreviewModel(resKey: ResourceKey, mats: SharedMaterials): THREE.Group {
  const g = new THREE.Group();

  if (resKey === 'wood') {
    const logGeo = new THREE.CylinderGeometry(0.24, 0.25, 1.38, 12);
    const capGeo = new THREE.CylinderGeometry(0.19, 0.19, 1.4, 12);
    const coords: Array<[number, number, number]> = [
      [-0.28, 0.25, 0],
      [0.28, 0.25, 0],
      [0, 0.65, 0],
    ];
    for (const [lx, ly, lz] of coords) {
      const m = new THREE.Mesh(logGeo, mats.bark);
      m.rotation.z = Math.PI / 2;
      m.position.set(lx, ly, lz);
      const cap = new THREE.Mesh(capGeo, mats.woodLight);
      cap.rotation.z = Math.PI / 2;
      cap.position.set(lx, ly, lz);
      g.add(m, cap);
    }
    return g;
  }

  if (resKey === 'tropicalWood') {
    const logGeo = new THREE.CylinderGeometry(0.23, 0.24, 1.38, 12);
    const bandGeo = new THREE.TorusGeometry(0.235, 0.032, 6, 12);
    const coords: Array<[number, number, number]> = [
      [-0.27, 0.24, 0],
      [0.27, 0.24, 0],
      [0, 0.63, 0],
    ];
    for (const [lx, ly, lz] of coords) {
      const m = new THREE.Mesh(logGeo, mats.woodLight);
      m.rotation.z = Math.PI / 2;
      m.position.set(lx, ly, lz);
      g.add(m);
      for (const bx of [-0.36, 0, 0.36]) {
        const band = new THREE.Mesh(bandGeo, mats.woodDark);
        band.rotation.y = Math.PI / 2;
        band.position.set(lx + bx, ly, lz);
        g.add(band);
      }
    }
    // Bright tropical frond tucked on top
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.06, 0.34), mats.foliageBright);
    leaf.position.set(0.08, 0.9, 0.04);
    leaf.rotation.y = 0.35;
    g.add(leaf);
    return g;
  }

  if (resKey === 'tropicalLeaves') {
    // Lush fanned bouquet of curved tropical palm fronds!
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2;
      const frondGroup = new THREE.Group();
      frondGroup.rotation.y = a;
      frondGroup.position.set(0, 0.22, 0);
      const blade = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.06, 0.95),
        i % 2 === 0 ? mats.foliageBright : mats.foliagePalm,
      );
      blade.position.set(0, 0.22, 0.48);
      blade.rotation.x = 0.28;
      const tip = new THREE.Mesh(
        new THREE.ConeGeometry(0.16, 0.42, 4),
        mats.foliageYellow,
      );
      tip.rotation.x = Math.PI / 2 + 0.42;
      tip.scale.set(1, 1, 0.22);
      tip.position.set(0, 0.06, 1.06);
      frondGroup.add(blade, tip);
      g.add(frondGroup);
    }
    const tie = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.06, 8, 12), mats.woodLight);
    tie.rotation.x = Math.PI / 2;
    tie.position.y = 0.26;
    g.add(tie);
    return g;
  }

  if (resKey === 'stone') {
    const r1 = new THREE.Mesh(createOrganicBlobGeo(0.55, 2, 0.18, 0.85), mats.cliffRock);
    r1.position.set(-0.22, 0.42, 0.1);
    const r2 = new THREE.Mesh(createOrganicBlobGeo(0.44, 5, 0.16, 0.9), mats.stoneDark);
    r2.position.set(0.36, 0.32, -0.14);
    const r3 = new THREE.Mesh(createOrganicBlobGeo(0.36, 9, 0.15, 0.8), mats.cliffRock);
    r3.position.set(0.08, 0.78, 0.02);
    g.add(r1, r2, r3);
    return g;
  }

  const std = (color: string, roughness = 0.55) =>
    new THREE.MeshStandardMaterial({ color, roughness });

  if (resKey === 'potato') {
    const mat = std('#c8955a', 0.8);
    for (const [x, y, z, r] of [
      [-0.3, 0.3, 0.1, 0.34],
      [0.32, 0.28, -0.05, 0.3],
      [0.02, 0.62, 0.02, 0.3],
    ] as const) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), mat);
      p.scale.set(1.3, 0.85, 1);
      p.position.set(x, y, z);
      g.add(p);
    }
    return g;
  }

  if (resKey === 'corn') {
    const kernel = std('#ffd23a', 0.45);
    const husk = std('#6fba3a', 0.7);
    for (const [x, rot] of [
      [-0.22, 0.25],
      [0.22, -0.2],
    ] as const) {
      const cob = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.75, 6, 12), kernel);
      cob.position.set(x, 0.62, 0);
      cob.rotation.z = rot;
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.6, 8), husk);
      leaf.position.set(x + rot * 0.6, 0.2, 0);
      leaf.rotation.z = Math.PI + rot;
      g.add(cob, leaf);
    }
    return g;
  }

  if (resKey === 'pumpkin') {
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.62, 18, 14), std('#f08a24', 0.5));
    body.scale.set(1.15, 0.8, 1.15);
    body.position.y = 0.5;
    g.add(body);
    const ribMat = std('#c96a12');
    for (let i = 0; i < 5; i += 1) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.045, 6, 22), ribMat);
      rib.scale.set(1.15, 0.8, 1.15);
      rib.rotation.y = (i / 5) * Math.PI;
      rib.position.y = 0.5;
      g.add(rib);
    }
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.32, 8), mats.woodDark);
    stem.position.y = 1.06;
    stem.rotation.z = 0.3;
    g.add(stem);
    return g;
  }

  if (resKey === 'bread') {
    const loaf = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.7, 8, 16), std('#c98a3d', 0.6));
    loaf.rotation.z = Math.PI / 2;
    loaf.scale.set(1, 1, 0.8);
    loaf.position.y = 0.42;
    g.add(loaf);
    const cutMat = std('#f3d39a', 0.7);
    for (const x of [-0.35, 0, 0.35]) {
      const cut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.5), cutMat);
      cut.position.set(x, 0.8, 0);
      cut.rotation.y = 0.5;
      g.add(cut);
    }
    return g;
  }

  if (resKey === 'potatoSoup' || resKey === 'pumpkinPorridge') {
    const isSoup = resKey === 'potatoSoup';
    const bowlMat = isSoup ? mats.woodLight : std('#b5643a', 0.7);
    const bowl = new THREE.Mesh(
      new THREE.SphereGeometry(0.72, 18, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
      bowlMat,
    );
    bowl.position.y = 0.72;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.07, 8, 24), bowlMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.72;
    const food = new THREE.Mesh(
      new THREE.CircleGeometry(0.66, 24),
      std(isSoup ? '#e9c165' : '#f28c2a', 0.4),
    );
    food.rotation.x = -Math.PI / 2;
    food.position.y = 0.66;
    g.add(bowl, rim, food);
    const bits = std(isSoup ? '#c8955a' : '#ffe2a8', 0.5);
    for (const [x, z] of [
      [-0.25, 0.1],
      [0.2, -0.2],
      [0.15, 0.28],
    ] as const) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), bits);
      b.position.set(x, 0.68, z);
      g.add(b);
    }
    if (isSoup) {
      const spoon = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.9, 6), mats.woodDark);
      spoon.position.set(0.3, 0.95, 0);
      spoon.rotation.z = -0.7;
      g.add(spoon);
    }
    return g;
  }

  if (resKey === 'cornPie') {
    const crust = std('#d99a4a', 0.6);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.66, 0.32, 24), crust);
    base.position.y = 0.16;
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.06, 24), std('#f6c64a', 0.45));
    top.position.y = 0.33;
    g.add(base, top);
    const lattice = std('#e8b061', 0.6);
    for (const x of [-0.35, 0, 0.35]) {
      const a = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 1.3), lattice);
      a.position.set(x, 0.38, 0);
      const b = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.06, 0.1), lattice);
      b.position.set(0, 0.39, x);
      g.add(a, b);
    }
    return g;
  }

  // Wheat sheaf bundle
  const wheatMat = new THREE.MeshStandardMaterial({ color: '#f5ca4c', roughness: 0.48 });
  const stalkMat = new THREE.MeshStandardMaterial({ color: '#c99732', roughness: 0.65 });
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.12, 8), stalkMat);
    stalk.position.set(Math.cos(a) * 0.16, 0.56, Math.sin(a) * 0.16);
    stalk.rotation.z = Math.cos(a) * 0.16;
    stalk.rotation.x = -Math.sin(a) * 0.16;
    const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.34, 5, 8), wheatMat);
    ear.position.set(Math.cos(a) * 0.26, 1.06, Math.sin(a) * 0.26);
    g.add(stalk, ear);
  }
  const ribbon = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.055, 8, 14), mats.roofRed);
  ribbon.rotation.x = Math.PI / 2;
  ribbon.position.y = 0.46;
  g.add(ribbon);
  return g;
}

function stripContactShadows(root: THREE.Object3D, shadowMat: THREE.Material): void {
  const toRemove: THREE.Object3D[] = [];
  root.traverse((child) => {
    if ((child as THREE.Mesh).isMesh && (child as THREE.Mesh).material === shadowMat) {
      toRemove.push(child);
    }
  });
  for (const obj of toRemove) {
    obj.parent?.remove(obj);
  }
}

function renderAllPreviewsOnce(): void {
  if (allPreviewsGenerated || typeof document === 'undefined') return;
  allPreviewsGenerated = true;

  let renderer: THREE.WebGLRenderer | null = null;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'low-power',
    });
    renderer.setPixelRatio(1);
    renderer.setSize(184, 184);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0x000000, 0);

    const scene = new THREE.Scene();
    const hemi = new THREE.HemisphereLight(0xfff7e2, 0x5c8044, 1.25);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff2cc, 2.35);
    sun.position.set(14, 24, 16);
    scene.add(sun);

    const rim = new THREE.DirectionalLight(0x9ad8ff, 0.85);
    rim.position.set(-14, 10, -12);
    scene.add(rim);

    const camera = new THREE.OrthographicCamera(-2, 2, 2, -2, 0.1, 80);
    const textures = createIslandTextures(1, '#5bc42f', '#e8d084');
    const mats = createSharedMaterials(textures);

    const holder = new THREE.Group();
    scene.add(holder);

    const snapModel = (cacheKey: string, model: THREE.Group, yawOffset = 0) => {
      while (holder.children.length > 0) {
        holder.remove(holder.children[0]);
      }
      stripContactShadows(model, mats.shadowMat);
      model.rotation.y = yawOffset;
      holder.add(model);
      holder.updateMatrixWorld(true);

      const box = new THREE.Box3().setFromObject(model);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      model.position.sub(center);

      const maxDim = Math.max(size.x, size.y, size.z, 0.8);
      const frustum = maxDim * 0.84;
      camera.left = -frustum;
      camera.right = frustum;
      camera.top = frustum;
      camera.bottom = -frustum;
      camera.position.set(18, 15.2, 18);
      camera.lookAt(0, -size.y * 0.04, 0);
      camera.updateProjectionMatrix();

      renderer!.clear();
      renderer!.render(scene, camera);
      previewCache.set(cacheKey, renderer!.domElement.toDataURL('image/png'));
    };

    for (const kind of ALL_PREVIEW_BUILDINGS) {
      snapModel(`b:${kind}`, buildBuildingPreviewModel(kind, mats));
    }
    for (const cropId of ALL_PREVIEW_CROPS) {
      snapModel(`c:${cropId}`, buildCropPreviewModel(cropId, mats));
    }
    for (const resKey of ALL_PREVIEW_RESOURCES) {
      snapModel(`r:${resKey}`, buildResourcePreviewModel(resKey, mats));
    }

    mats.dispose();
    textures.dispose();
  } catch {
    // Graceful fallback if WebGL context is unavailable
  } finally {
    if (renderer) {
      renderer.dispose();
    }
  }
}

export function getBuildingPreviewUrl(kind: EntityKind): string | null {
  renderAllPreviewsOnce();
  return previewCache.get(`b:${kind}`) ?? null;
}

export function getCropPreviewUrl(cropId: CropId): string | null {
  renderAllPreviewsOnce();
  return previewCache.get(`c:${cropId}`) ?? null;
}

export function getResourcePreviewUrl(resKey: ResourceKey): string | null {
  renderAllPreviewsOnce();
  return previewCache.get(`r:${resKey}`) ?? null;
}
