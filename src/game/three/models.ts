import * as THREE from 'three';
import { CROPS, getEffectiveFootprint, RECIPES, RESOURCE_META } from '../catalog';
import { isUnderConstruction } from '../engine';
import { TILE_SIZE } from '../terrain';
import type { CropId, EntityKind, MapEntity, ResourceSize, StationStoredItem } from '../types';
import type { IslandTextureSet } from './textures';

/** Exact local seat transform of the 3D beach lounger ("шезлонг") strictly inside both 3x3 worker yards */
export const LOUNGER_LOCAL_X = 0.62;
export const LOUNGER_LOCAL_Z = -0.58;
export const LOUNGER_LOCAL_YAW = 0.42;

export interface SharedMaterials {
  wood: THREE.MeshStandardMaterial;
  woodDark: THREE.MeshStandardMaterial;
  woodLight: THREE.MeshStandardMaterial;
  bark: THREE.MeshStandardMaterial;
  stone: THREE.MeshStandardMaterial;
  stoneDark: THREE.MeshStandardMaterial;
  cliffRock: THREE.MeshStandardMaterial;
  gold: THREE.MeshStandardMaterial;
  roofRed: THREE.MeshStandardMaterial;
  roofBlue: THREE.MeshStandardMaterial;
  stucco: THREE.MeshStandardMaterial;
  awning: THREE.MeshStandardMaterial;
  foliagePalm: THREE.MeshStandardMaterial;
  foliagePine: THREE.MeshStandardMaterial;
  foliageBright: THREE.MeshStandardMaterial;
  foliageYellow: THREE.MeshStandardMaterial;
  soil: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  lanternGlow: THREE.MeshStandardMaterial;
  sleepBlue: THREE.MeshStandardMaterial;
  berryRed: THREE.MeshStandardMaterial;
  clothWhite: THREE.MeshStandardMaterial;
  clothStripe: THREE.MeshStandardMaterial;
  queueWoodRing: THREE.MeshBasicMaterial;
  queueStoneRing: THREE.MeshBasicMaterial;
  shadowMat: THREE.MeshBasicMaterial;
  dispose: () => void;
}

/**
 * Lightweight mobile-first foliage shader extension:
 * Adds organic wind-breeze vertex sway (2 trig ops) + warm sunlit subsurface rim glow
 * directly inside MeshStandardMaterial so full PBR lighting & shadows stay intact at 60fps on phones!
 */
function attachFoliageShader(
  mat: THREE.MeshStandardMaterial,
  uTime: { value: number },
  swayAmp: number,
  rimTintHex: number,
): void {
  const rimCol = new THREE.Color(rimTintHex);
  mat.customProgramCacheKey = () => `vizor-foliage-v1-${swayAmp.toFixed(2)}-${rimTintHex}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uTime;
    shader.uniforms.uSwayAmp = { value: swayAmp };
    shader.uniforms.uRimColor = { value: rimCol };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uSwayAmp;
        varying float vLeafSun;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 wPosLeaf = modelMatrix * vec4(transformed, 1.0);
        float swayMask = clamp((transformed.y + 0.35) * 0.55, 0.0, 1.25);
        float breeze = sin(uTime * 1.85 + wPosLeaf.x * 0.55 + wPosLeaf.z * 0.42);
        float flutter = cos(uTime * 2.9 + wPosLeaf.x * 1.15 - wPosLeaf.z * 0.9) * 0.32;
        transformed.x += (breeze + flutter) * uSwayAmp * swayMask;
        transformed.z += (breeze * 0.65 - flutter) * uSwayAmp * swayMask;
        vLeafSun = clamp(normal.y * 0.65 + 0.35, 0.0, 1.0);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uRimColor;
        varying float vLeafSun;`,
      )
      .replace(
        '#include <dithering_fragment>',
        `gl_FragColor.rgb += uRimColor * (vLeafSun * 0.075);
        #include <dithering_fragment>`,
      );
  };
}

export function createSharedMaterials(
  tex: IslandTextureSet,
  sharedUniforms?: { uTime: { value: number } },
): SharedMaterials {
  const foliagePalm = new THREE.MeshStandardMaterial({
    map: tex.foliageMap,
    color: 0x429a28,
    roughness: 0.6,
    metalness: 0.01,
    side: THREE.DoubleSide,
  });
  const foliagePine = new THREE.MeshStandardMaterial({
    map: tex.foliageMap,
    color: 0x2f6f2b,
    roughness: 0.7,
    metalness: 0.01,
    side: THREE.DoubleSide,
  });
  const foliageBright = new THREE.MeshStandardMaterial({
    map: tex.foliageMap,
    color: 0x7cc436,
    roughness: 0.56,
    metalness: 0.01,
    side: THREE.DoubleSide,
  });
  const foliageYellow = new THREE.MeshStandardMaterial({
    map: tex.foliageMap,
    color: 0xb9d23f,
    roughness: 0.56,
    metalness: 0.01,
    side: THREE.DoubleSide,
  });

  if (sharedUniforms) {
    attachFoliageShader(foliagePalm, sharedUniforms.uTime, 0.045, 0xffe88c);
    attachFoliageShader(foliagePine, sharedUniforms.uTime, 0.032, 0xc9f584);
    attachFoliageShader(foliageBright, sharedUniforms.uTime, 0.048, 0xfff099);
    attachFoliageShader(foliageYellow, sharedUniforms.uTime, 0.052, 0xfff4ad);
  }

  const mats: SharedMaterials = {
    wood: new THREE.MeshStandardMaterial({
      map: tex.woodMap,
      bumpMap: tex.woodBump,
      bumpScale: 0.045,
      color: 0xffffff,
      roughness: 0.74,
      metalness: 0.03,
    }),
    woodDark: new THREE.MeshStandardMaterial({
      map: tex.woodMap,
      color: 0x5c381c,
      roughness: 0.84,
      metalness: 0.03,
    }),
    woodLight: new THREE.MeshStandardMaterial({
      map: tex.woodMap,
      color: 0xd4a46a,
      roughness: 0.74,
      metalness: 0.02,
    }),
    bark: new THREE.MeshStandardMaterial({
      map: tex.barkMap,
      bumpMap: tex.woodBump,
      bumpScale: 0.055,
      color: 0xf2e4d0,
      roughness: 0.88,
      metalness: 0.01,
    }),
    stone: new THREE.MeshStandardMaterial({
      map: tex.stoneMap,
      bumpMap: tex.stoneBump,
      bumpScale: 0.055,
      color: 0xe6eae2,
      roughness: 0.82,
      metalness: 0.04,
    }),
    stoneDark: new THREE.MeshStandardMaterial({
      map: tex.cliffMap,
      bumpMap: tex.cliffBump,
      bumpScale: 0.065,
      color: 0xb6beb4,
      roughness: 0.88,
      metalness: 0.02,
    }),
    cliffRock: new THREE.MeshStandardMaterial({
      map: tex.cliffMap,
      bumpMap: tex.cliffBump,
      bumpScale: 0.072,
      color: 0xc8d0c5,
      roughness: 0.88,
      metalness: 0.02,
    }),
    gold: new THREE.MeshStandardMaterial({ color: 0xffc633, roughness: 0.22, metalness: 0.82 }),
    roofRed: new THREE.MeshStandardMaterial({
      map: tex.roofRedMap,
      bumpMap: tex.stoneBump,
      bumpScale: 0.035,
      color: 0xffffff,
      roughness: 0.58,
      metalness: 0.05,
    }),
    roofBlue: new THREE.MeshStandardMaterial({
      map: tex.roofBlueMap,
      bumpMap: tex.stoneBump,
      bumpScale: 0.035,
      color: 0xffffff,
      roughness: 0.56,
      metalness: 0.07,
    }),
    stucco: new THREE.MeshStandardMaterial({
      map: tex.stuccoMap,
      color: 0xffffff,
      roughness: 0.82,
      metalness: 0.01,
    }),
    awning: new THREE.MeshStandardMaterial({
      map: tex.awningMap,
      color: 0xffffff,
      roughness: 0.76,
      metalness: 0.01,
    }),
    foliagePalm,
    foliagePine,
    foliageBright,
    foliageYellow,
    soil: new THREE.MeshStandardMaterial({
      map: tex.soilMap,
      bumpMap: tex.soilBump,
      bumpScale: 0.055,
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.0,
    }),
    brass: new THREE.MeshStandardMaterial({ color: 0xe2a034, roughness: 0.28, metalness: 0.78 }),
    lanternGlow: new THREE.MeshStandardMaterial({
      color: 0xfff0b3,
      emissive: 0xffb833,
      emissiveIntensity: 1.4,
      roughness: 0.2,
    }),
    sleepBlue: new THREE.MeshStandardMaterial({
      color: 0x9bd8ff,
      emissive: 0x3b8ec4,
      emissiveIntensity: 0.85,
      roughness: 0.25,
    }),
    berryRed: new THREE.MeshStandardMaterial({ color: 0xeb3338, roughness: 0.34, metalness: 0.05 }),
    clothWhite: new THREE.MeshStandardMaterial({ color: 0xfaf3e6, roughness: 0.82, metalness: 0.0 }),
    clothStripe: new THREE.MeshStandardMaterial({ color: 0xc94a2a, roughness: 0.78, metalness: 0.0 }),
    queueWoodRing: new THREE.MeshBasicMaterial({
      color: 0xffcf40,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
    queueStoneRing: new THREE.MeshBasicMaterial({
      color: 0x52dcff,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
    shadowMat: new THREE.MeshBasicMaterial({
      map: tex.shadowDisc,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
    dispose: () => {
      Object.values(mats).forEach((m) => {
        if (m && typeof (m as THREE.Material).dispose === 'function') {
          (m as THREE.Material).dispose();
        }
      });
    },
  };
  return mats;
}

const shadowGeo = new THREE.CircleGeometry(1, 20);
const invisibleHitMat = new THREE.MeshBasicMaterial({ visible: false });
const organicGeoCache = new Map<string, THREE.BufferGeometry>();
const frondGeoCache = new Map<string, THREE.BufferGeometry>();

/**
 * Smooth organically displaced sphere/boulder geometry (detail=2 icosahedron with gentle
 * low-frequency harmonic displacement) — eliminates harsh low-poly dodecahedron spikes!
 */
export function createOrganicBlobGeo(
  radius: number,
  seed: number,
  roughnessAmt = 0.16,
  flattenY = 1.0,
): THREE.BufferGeometry {
  const key = `blob_${radius.toFixed(2)}_${seed % 11}_${roughnessAmt.toFixed(2)}_${flattenY.toFixed(2)}`;
  const cached = organicGeoCache.get(key);
  if (cached) return cached;

  const geo = new THREE.IcosahedronGeometry(radius, 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const s = (seed % 11) * 1.37 + 0.5;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const len = Math.hypot(x, y, z) || 1;
    const nx = x / len;
    const ny = y / len;
    const nz = z / len;
    const n1 = Math.sin(nx * 2.6 + s) * Math.cos(ny * 2.4 - s * 0.7) * Math.sin(nz * 2.5 + s * 0.4);
    const n2 = Math.cos((nx + nz) * 4.1 + s * 1.3) * 0.35;
    const disp = 1 + (n1 + n2) * roughnessAmt;
    // Slightly flatten bottom so rocks sit firmly rooted in the earth
    const bottomTuck = ny < -0.35 ? 0.86 : 1.0;
    pos.setXYZ(i, x * disp, y * disp * flattenY * bottomTuck, z * disp);
  }
  geo.computeVertexNormals();
  organicGeoCache.set(key, geo);
  return geo;
}

/**
 * Smooth sweeping arched tropical palm frond blade geometry (Vizor Zombie Farm silhouette!).
 * Curves gently upward from the crown then arches gracefully outward and downward with a subtle
 * V-rib center fold so sunlight catches both halves of the leaf!
 */
function createCurvedFrondGeo(length: number, width: number): THREE.BufferGeometry {
  const key = `frond_${length.toFixed(2)}_${width.toFixed(2)}`;
  const cached = frondGeoCache.get(key);
  if (cached) return cached;

  const segs = 7;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i += 1) {
    const t = i / segs;
    const z = t * length;
    // Graceful upward launch then lush drooping tropical arch
    const archY = Math.sin(t * Math.PI * 0.82) * length * 0.24 - t * t * length * 0.34;
    // Leaf blade widens quickly near base, stays lush through middle, tapers smoothly to tip
    const halfW = width * 0.5 * Math.sin(Math.pow(t, 0.72) * Math.PI) * (1 - t * 0.12);
    const ribDip = halfW * 0.22;

    // Left edge, center spine (slightly raised), right edge
    positions.push(-halfW, archY - ribDip, z);
    positions.push(0, archY + ribDip * 0.55, z);
    positions.push(halfW, archY - ribDip, z);

    uvs.push(0, t, 0.5, t, 1, t);
  }

  for (let i = 0; i < segs; i += 1) {
    const row = i * 3;
    const next = (i + 1) * 3;
    // Left half quad
    indices.push(row, next, row + 1);
    indices.push(row + 1, next, next + 1);
    // Right half quad
    indices.push(row + 1, next + 1, row + 2);
    indices.push(row + 2, next + 1, next + 2);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  frondGeoCache.set(key, geo);
  return geo;
}

/**
 * Handcrafted pitched gabled storybook roof with overhanging eaves & wooden ridge trim
 * — zero coplanar face intersections between slopes, gables, ridge beam, and fascia trims!
 */
function createGabledRoofGroup(
  width: number,
  depth: number,
  height: number,
  roofMat: THREE.MeshStandardMaterial,
  trimMat: THREE.MeshStandardMaterial,
  gableWallMat: THREE.MeshStandardMaterial,
): THREE.Group {
  const roofGroup = new THREE.Group();
  const halfW = width * 0.5;
  const overhangX = 0.22;
  const overhangZ = 0.22;

  // Inset triangular gable wall strictly inside roof slopes so it never Z-fights with tiles
  const gableHalfW = Math.max(0.1, halfW - 0.04);
  const gableH = Math.max(0.1, height - 0.04);
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-gableHalfW, 0);
  gableShape.lineTo(gableHalfW, 0);
  gableShape.lineTo(0, gableH);
  gableShape.closePath();

  const gableDepth = Math.max(0.2, depth - 0.08);
  const gableGeo = new THREE.ExtrudeGeometry(gableShape, {
    depth: gableDepth,
    bevelEnabled: false,
  });
  gableGeo.translate(0, 0, -gableDepth * 0.5);
  const gableMesh = new THREE.Mesh(gableGeo, gableWallMat);
  roofGroup.add(gableMesh);

  // Two clean shingled pitched roof planes stopping cleanly beneath the ridge beam (no cross-overlap!)
  const runX = halfW + overhangX;
  const slopeAngle = Math.atan2(height, runX);
  const slopeLen = Math.hypot(runX, height) - 0.04;
  const roofThickness = 0.13;
  const roofDepth = depth + overhangZ * 2;

  const slopeGeo = new THREE.BoxGeometry(slopeLen, roofThickness, roofDepth);
  const offsetFromPeakX = (runX * 0.5) + 0.025;
  const slopeCenterY = height * 0.5 + 0.04;

  const leftSlope = new THREE.Mesh(slopeGeo, roofMat);
  leftSlope.position.set(-offsetFromPeakX, slopeCenterY, 0);
  leftSlope.rotation.z = slopeAngle;

  const rightSlope = new THREE.Mesh(slopeGeo, roofMat);
  rightSlope.position.set(offsetFromPeakX, slopeCenterY, 0);
  rightSlope.rotation.z = -slopeAngle;

  // Carved wooden ridge beam capping the roof peak proudly (no Z-fight with roof planes)
  const ridgeBeam = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.19, roofDepth + 0.16), trimMat);
  ridgeBeam.position.set(0, height + 0.09, 0);

  // Front & back wooden eave fascia trims stepped strictly outside roofDepth (zero coplanar conflict!)
  const trimGeo = new THREE.BoxGeometry(slopeLen + 0.04, 0.16, 0.075);
  for (const tz of [-(roofDepth * 0.5 + 0.042), roofDepth * 0.5 + 0.042]) {
    const tL = new THREE.Mesh(trimGeo, trimMat);
    tL.position.set(-offsetFromPeakX, slopeCenterY, tz);
    tL.rotation.z = slopeAngle;
    const tR = new THREE.Mesh(trimGeo, trimMat);
    tR.position.set(offsetFromPeakX, slopeCenterY, tz);
    tR.rotation.z = -slopeAngle;
    roofGroup.add(tL, tR);
  }

  roofGroup.add(leftSlope, rightSlope, ridgeBeam);
  return roofGroup;
}

function addContactShadow(group: THREE.Group, mat: THREE.MeshBasicMaterial, radius: number): void {
  const disc = new THREE.Mesh(shadowGeo, mat);
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.032;
  disc.scale.set(radius, radius, 1);
  group.add(disc);
}

function enableShadows(group: THREE.Object3D): void {
  group.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      if (mesh.geometry !== shadowGeo && !mesh.userData.noShadow) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    }
  });
}

/**
 * Glowing 3D selection ring placed around trees/rocks currently queued for a Lumberjack or Stonecutter!
 */
export function buildQueueRingMesh(
  mats: SharedMaterials,
  role: 'lumberjack' | 'miner',
  radius: number,
): THREE.Group {
  const g = new THREE.Group();
  g.name = 'queueRing';
  const ringMat = role === 'lumberjack' ? mats.queueWoodRing : mats.queueStoneRing;
  const outer = new THREE.Mesh(new THREE.RingGeometry(radius * 0.96, radius * 1.16, 32), ringMat);
  outer.rotation.x = -Math.PI / 2;
  outer.position.y = 0.14;
  outer.userData.noShadow = true;
  const inner = new THREE.Mesh(new THREE.RingGeometry(radius * 0.74, radius * 0.82, 32), ringMat);
  inner.rotation.x = -Math.PI / 2;
  inner.position.y = 0.145;
  inner.userData.noShadow = true;
  g.add(outer, inner);
  return g;
}

/**
 * Expressive Storybook Colonist (Hero, Lumberjack, or Stonecutter):
 * - Rounded boots, pants, tapered tunic with collar/scarf, belt & brass buckle
 * - Expressive face: white eyes with dark pupils, eyebrows, nose, rosy cheeks, hair/beard
 * - Distinct iconic headwear: Hero explorer hat with plume, Lumberjack knit beanie, Stonecutter miner helmet with glowing lamp
 * - Preserves articulated pivots: `actorBody`, `upperBody`, `leftLegPivot`, `rightLegPivot`, `leftArmPivot`, `toolArm`, `workerTool`, `carriedResource`
 */
let sleepZTexture: THREE.CanvasTexture | null = null;
/** A chunky outlined "Z" drawn once on a canvas, shared by every sleeping helper */
function getSleepZTexture(): THREE.Texture {
  if (sleepZTexture) return sleepZTexture;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  if (g) {
    g.font = '900 52px Rubik, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = 10;
    g.strokeStyle = '#1d3a5c';
    g.strokeText('Z', 32, 34);
    g.fillStyle = '#e8f6ff';
    g.fillText('Z', 32, 34);
  }
  sleepZTexture = new THREE.CanvasTexture(c);
  sleepZTexture.colorSpace = THREE.SRGBColorSpace;
  return sleepZTexture;
}

export function buildColonistMesh(
  mats: SharedMaterials,
  variant: 'hero' | 'lumberjack' | 'miner',
): THREE.Group {
  const root = new THREE.Group();
  addContactShadow(root, mats.shadowMat, 0.54);

  const body = new THREE.Group();
  body.name = 'actorBody';
  root.add(body);

  const coatHex = variant === 'hero' ? 0x266396 : variant === 'lumberjack' ? 0xc23c26 : 0x456078;
  const pantsHex = variant === 'hero' ? 0x3b2c20 : variant === 'lumberjack' ? 0x2c4259 : 0x363d42;
  const hatHex = variant === 'hero' ? 0x4a2f18 : variant === 'lumberjack' ? 0x2b753a : 0xebb126;
  const hairHex = variant === 'hero' ? 0x4f3016 : variant === 'lumberjack' ? 0x6b3a18 : 0x3a2a1e;

  const coatMat = new THREE.MeshStandardMaterial({ color: coatHex, roughness: 0.68, metalness: 0.04 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: pantsHex, roughness: 0.78, metalness: 0.02 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf7caa4, roughness: 0.62, metalness: 0.02 });
  const cheekMat = new THREE.MeshStandardMaterial({ color: 0xe88b7a, roughness: 0.65 });
  const hatMat = new THREE.MeshStandardMaterial({ color: hatHex, roughness: 0.48, metalness: 0.1 });
  const hairMat = new THREE.MeshStandardMaterial({ color: hairHex, roughness: 0.82 });
  const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 });
  const eyePupilMat = new THREE.MeshStandardMaterial({ color: 0x161210, roughness: 0.15 });
  const scarfMat = new THREE.MeshStandardMaterial({
    color: variant === 'hero' ? 0xe0522b : variant === 'lumberjack' ? 0xebcb75 : 0xd6e2ea,
    roughness: 0.72,
  });

  // Articulated legs with rounded boots
  const legGeo = new THREE.CapsuleGeometry(0.072, 0.2, 5, 8);
  const bootGeo = new THREE.SphereGeometry(0.1, 10, 8);

  const leftLegPivot = new THREE.Group();
  leftLegPivot.name = 'leftLegPivot';
  leftLegPivot.position.set(-0.11, 0.38, 0);
  const leftLeg = new THREE.Mesh(legGeo, pantsMat);
  leftLeg.position.y = -0.15;
  const leftBoot = new THREE.Mesh(bootGeo, mats.woodDark);
  leftBoot.scale.set(0.95, 0.72, 1.38);
  leftBoot.position.set(0, -0.32, 0.04);
  leftLegPivot.add(leftLeg, leftBoot);

  const rightLegPivot = new THREE.Group();
  rightLegPivot.name = 'rightLegPivot';
  rightLegPivot.position.set(0.11, 0.38, 0);
  const rightLeg = new THREE.Mesh(legGeo, pantsMat);
  rightLeg.position.y = -0.15;
  const rightBoot = new THREE.Mesh(bootGeo, mats.woodDark);
  rightBoot.scale.set(0.95, 0.72, 1.38);
  rightBoot.position.set(0, -0.32, 0.04);
  rightLegPivot.add(rightLeg, rightBoot);
  body.add(leftLegPivot, rightLegPivot);

  // Upper body
  const upperBody = new THREE.Group();
  upperBody.name = 'upperBody';
  upperBody.position.y = 0.38;
  body.add(upperBody);

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.205, 0.24, 6, 12), coatMat);
  torso.scale.set(1.08, 1.0, 0.92);
  torso.position.y = 0.23;
  upperBody.add(torso);

  // Warm scarf / collar around neck
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.048, 8, 14), scarfMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.44;
  upperBody.add(collar);

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.222, 0.222, 0.075, 12), mats.woodDark);
  belt.position.y = 0.11;
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.085, 0.06), mats.brass);
  buckle.position.set(0, 0.11, 0.2);
  upperBody.add(belt, buckle);

  // Explorer backpack (rounded canvas pack)
  const pack = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.14, 5, 10), mats.wood);
  pack.scale.set(1.15, 1.0, 0.65);
  pack.position.set(0, 0.24, -0.2);
  upperBody.add(pack);

  // Expressive Storybook Head (slightly warm charming proportions like Vizor characters)
  const headGroup = new THREE.Group();
  headGroup.name = 'headGroup';
  headGroup.position.y = 0.72;
  // Chibi proportions: an oversized head on a small round body
  headGroup.scale.setScalar(1.42);
  // Face tilted up towards the overhead camera so the goofy expressions are readable
  headGroup.rotation.x = -0.32;
  headGroup.userData.baseTiltX = -0.32;
  upperBody.add(headGroup);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 14, 12), skinMat);
  head.scale.set(1.0, 1.04, 0.98);
  headGroup.add(head);

  // Ears
  const earGeo = new THREE.SphereGeometry(0.055, 8, 8);
  const earL = new THREE.Mesh(earGeo, skinMat);
  earL.position.set(-0.2, 0.0, 0);
  const earR = new THREE.Mesh(earGeo, skinMat);
  earR.position.set(0.2, 0.0, 0);
  headGroup.add(earL, earR);

  // Expressive bright eyes with dark pupils
  const eyeGeo = new THREE.SphereGeometry(0.064, 12, 10);
  const pupilGeo = new THREE.SphereGeometry(0.036, 10, 8);
  const glintGeo = new THREE.SphereGeometry(0.013, 6, 6);
  const eyes = new THREE.Group();
  eyes.name = 'blinkEyes';
  eyes.position.set(0, 0.035, 0);
  headGroup.add(eyes);
  // Each character gets a slightly different, goofy look
  const eyeSpread = variant === 'miner' ? 0.072 : 0.082;
  const lookUp = variant === 'lumberjack' ? 0.012 : 0;
  for (const sx of [-eyeSpread, eyeSpread]) {
    const eye = new THREE.Mesh(eyeGeo, eyeWhiteMat);
    eye.scale.set(1, variant === 'miner' ? 1.18 : 1.08, 0.7);
    eye.position.set(sx, 0, 0.168);
    const pupil = new THREE.Mesh(pupilGeo, eyePupilMat);
    pupil.scale.set(1, 1.15, 0.6);
    pupil.position.set(sx + (sx < 0 ? 0.008 : -0.008), lookUp - 0.004, 0.207);
    const glint = new THREE.Mesh(glintGeo, eyeWhiteMat);
    glint.position.set(sx + 0.012, lookUp + 0.016, 0.226);
    eyes.add(eye, pupil, glint);
    const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.06, 3, 6), hairMat);
    brow.rotation.z = Math.PI / 2 + (sx < 0 ? -0.22 : 0.22) * (variant === 'miner' ? -1 : 1);
    brow.position.set(sx, 0.105, 0.19);
    headGroup.add(brow);
  }

  // Big toothy grin
  const mouthMat = new THREE.MeshStandardMaterial({ color: 0x5a1a14, roughness: 0.6 });
  const grin = new THREE.Mesh(
    new THREE.SphereGeometry(0.07, 12, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
    mouthMat,
  );
  grin.scale.set(1.05, 0.62, 0.45);
  grin.position.set(0.01, -0.075, 0.178);
  const teeth = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.022, 0.02), eyeWhiteMat);
  teeth.position.set(0.01, -0.082, 0.205);
  headGroup.add(grin, teeth);

  // Cute sculpted nose & rosy cheeks
  const noseMat = variant === 'miner' ? cheekMat : skinMat;
  const nose = new THREE.Mesh(new THREE.SphereGeometry(variant === 'hero' ? 0.042 : 0.056, 10, 8), noseMat);
  nose.scale.set(1, 0.9, 1.1);
  nose.position.set(0, -0.022, 0.222);
  const cheekL = new THREE.Mesh(new THREE.SphereGeometry(0.034, 8, 8), cheekMat);
  cheekL.scale.set(1.2, 0.7, 0.5);
  cheekL.position.set(-0.125, -0.035, 0.165);
  const cheekR = cheekL.clone();
  cheekR.position.x = 0.125;
  headGroup.add(nose, cheekL, cheekR);

  // Back hair cap
  const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.215, 12, 10), hairMat);
  hairBack.position.set(0, 0.04, -0.045);
  headGroup.add(hairBack);

  // Role-specific facial hair & iconic headwear!
  if (variant === 'hero') {
    // Oversized colonial tricorn with gold trim and a floppy red feather
    const crown = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), hatMat);
    crown.scale.set(1.05, 0.85, 1.05);
    crown.position.set(0, 0.15, -0.01);
    const tri = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.1, 3), hatMat);
    tri.rotation.y = Math.PI / 6 + Math.PI;
    tri.position.set(0, 0.17, 0);
    tri.scale.set(1, 1, 0.92);
    // Gold edge: a slightly bigger, thinner triangle under the brim, so only its rim peeks out
    const trim = new THREE.Mesh(new THREE.CylinderGeometry(0.378, 0.378, 0.06, 3), mats.brass);
    trim.rotation.y = tri.rotation.y;
    trim.scale.copy(tri.scale);
    trim.position.set(0, 0.165, 0);
    const feather = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.3, 4, 8), mats.berryRed);
    feather.scale.set(1, 1, 0.45);
    feather.position.set(0.2, 0.33, -0.08);
    feather.rotation.z = -0.9;
    headGroup.add(tri, trim, crown, feather);
  } else if (variant === 'lumberjack') {
    // Warm bushy beard + cozy knit lumberjack beanie!
    const beard = new THREE.Mesh(createOrganicBlobGeo(0.17, 2, 0.12, 0.9), hairMat);
    beard.scale.set(1.15, 1.0, 0.8);
    beard.position.set(0, -0.15, 0.1);
    const plaid = new THREE.MeshStandardMaterial({ color: 0x3a1510, roughness: 0.75 });
    for (const y of [0.17, 0.3]) {
      const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.226, 0.226, 0.035, 14), plaid);
      stripe.scale.set(1.08, 1, 0.92);
      stripe.position.y = y;
      upperBody.add(stripe);
    }
    const beanie = new THREE.Mesh(new THREE.SphereGeometry(0.225, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.58), hatMat);
    beanie.position.y = 0.06;
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.045, 8, 16), mats.clothWhite);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.y = 0.1;
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), mats.clothWhite);
    pom.position.set(0, 0.32, -0.04);
    headGroup.add(beard, beanie, cuff, pom);
  } else {
    // Sturdy yellow miner hard-hat with glowing brass headlamp!
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.235, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), hatMat);
    helmet.position.y = 0.08;
    const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.25, 0.04, 14), hatMat);
    visor.position.set(0, 0.11, 0.04);
    const lampHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.08, 10), mats.brass);
    lampHousing.rotation.x = Math.PI / 2;
    lampHousing.position.set(0, 0.2, 0.22);
    const lampBulb = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), mats.lanternGlow);
    lampBulb.position.set(0, 0.2, 0.25);
    const mustache = new THREE.Group();
    for (const sx of [-1, 1]) {
      const half = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.12, 4, 8), hairMat);
      half.rotation.z = Math.PI / 2 + sx * 0.55;
      half.position.set(sx * 0.07, -0.08, 0.2);
      mustache.add(half);
    }
    headGroup.add(helmet, visor, lampHousing, lampBulb, mustache);
  }

  // Left arm with sleeve & hand
  const armGeo = new THREE.CapsuleGeometry(0.058, 0.2, 5, 8);
  const handGeo = new THREE.SphereGeometry(0.078, 10, 8);
  const leftArmPivot = new THREE.Group();
  leftArmPivot.name = 'leftArmPivot';
  leftArmPivot.position.set(-0.25, 0.4, 0.02);
  const leftArmMesh = new THREE.Mesh(armGeo, coatMat);
  leftArmMesh.position.set(0, -0.14, 0.03);
  const leftHand = new THREE.Mesh(handGeo, skinMat);
  leftHand.position.set(0, -0.28, 0.05);
  leftArmPivot.add(leftArmMesh, leftHand);
  upperBody.add(leftArmPivot);

  // Right arm / tool arm with sleeve & hand
  const armPivot = new THREE.Group();
  armPivot.name = 'toolArm';
  armPivot.position.set(0.25, 0.4, 0.02);
  const rightArmMesh = new THREE.Mesh(armGeo, coatMat);
  rightArmMesh.position.set(0, -0.14, 0.03);
  const rightHand = new THREE.Mesh(handGeo, skinMat);
  rightHand.position.set(0, -0.28, 0.05);
  armPivot.add(rightArmMesh, rightHand);

  if (variant !== 'hero') {
    const toolGroup = new THREE.Group();
    toolGroup.name = 'workerTool';
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.68, 8), mats.woodLight);
    handle.position.set(0, -0.24, 0.3);
    handle.rotation.x = Math.PI / 2 - 0.24;
    toolGroup.add(handle);

    if (variant === 'lumberjack') {
      const axeBlade = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.24, 0.2), mats.stoneDark);
      axeBlade.position.set(0, -0.12, 0.58);
      const axeEdge = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.25, 0.06), mats.clothWhite);
      axeEdge.position.set(0, -0.12, 0.66);
      toolGroup.add(axeBlade, axeEdge);
    } else {
      const pickHead = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.085, 0.09), mats.stoneDark);
      pickHead.position.set(0, -0.1, 0.6);
      const pickTipL = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.16, 6), mats.brass);
      pickTipL.rotation.z = Math.PI / 2;
      pickTipL.position.set(-0.26, -0.1, 0.6);
      const pickTipR = pickTipL.clone();
      pickTipR.rotation.z = -Math.PI / 2;
      pickTipR.position.x = 0.26;
      toolGroup.add(pickHead, pickTipL, pickTipR);
    }
    armPivot.add(toolGroup);

    // Carried 3D resource bundle
    const carried = new THREE.Group();
    carried.name = 'carriedResource';
    carried.position.set(0, 0.34, 0.38);
    carried.visible = false;

    if (variant === 'lumberjack') {
      const logGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.66, 10);
      const log1 = new THREE.Mesh(logGeo, mats.wood);
      log1.rotation.z = Math.PI / 2;
      const log2 = new THREE.Mesh(logGeo, mats.woodDark);
      log2.rotation.z = Math.PI / 2;
      log2.position.set(0, 0.13, -0.05);
      const log3 = new THREE.Mesh(logGeo, mats.woodLight);
      log3.rotation.z = Math.PI / 2;
      log3.position.set(0, 0.06, 0.11);
      carried.add(log1, log2, log3);
    } else {
      const stoneBlock = new THREE.Mesh(createOrganicBlobGeo(0.25, 3, 0.18, 0.88), mats.cliffRock);
      const quartzChip = new THREE.Mesh(new THREE.OctahedronGeometry(0.095, 0), mats.clothWhite);
      quartzChip.position.set(0.12, 0.14, 0.08);
      carried.add(stoneBlock, quartzChip);
    }
    upperBody.add(carried);
  } else {
    // Hero toggleable 3D Shovel (shown during digging/planting/harvesting actions!)
    const shovelGroup = new THREE.Group();
    shovelGroup.name = 'heroShovel';
    shovelGroup.visible = false;
    const sHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.03, 0.86, 8), mats.woodLight);
    sHandle.position.set(0, -0.22, 0.34);
    sHandle.rotation.x = Math.PI / 2 - 0.3;
    const sGrip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.035, 0.04), mats.woodDark);
    sGrip.position.set(0, -0.05, -0.06);
    const sBlade = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.035, 0.26), mats.stone);
    sBlade.position.set(0, -0.35, 0.78);
    sBlade.rotation.x = 0.25;
    const sEdge = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.12, 4), mats.clothWhite);
    sEdge.rotation.x = Math.PI / 2 + 0.25;
    sEdge.rotation.y = Math.PI / 4;
    sEdge.position.set(0, -0.39, 0.94);
    shovelGroup.add(sHandle, sGrip, sBlade, sEdge);
    armPivot.add(shovelGroup);

    // Hero toggleable 3D Carpenter Hammer (shown during building & hammering construction stages!)
    const hammerGroup = new THREE.Group();
    hammerGroup.name = 'heroHammer';
    hammerGroup.visible = false;
    const hHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.03, 0.54, 8), mats.woodLight);
    hHandle.position.set(0, -0.24, 0.26);
    hHandle.rotation.x = Math.PI / 2 - 0.22;
    const hHead = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.26), mats.stoneDark);
    hHead.position.set(0, -0.16, 0.5);
    const hCap = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.15, 0.06), mats.brass);
    hCap.position.set(0, -0.16, 0.62);
    hammerGroup.add(hHandle, hHead, hCap);
    armPivot.add(hammerGroup);

    // Hero axe (chopping trees)
    const axeGroup = new THREE.Group();
    axeGroup.name = 'heroAxe';
    axeGroup.visible = false;
    const aHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.7, 8), mats.woodLight);
    aHandle.position.set(0, -0.24, 0.32);
    aHandle.rotation.x = Math.PI / 2 - 0.22;
    const aHead = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.24, 0.16), mats.stone);
    aHead.position.set(0, -0.08, 0.6);
    const aEdge = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.28, 0.05), mats.clothWhite);
    aEdge.position.set(0, -0.06, 0.69);
    axeGroup.add(aHandle, aHead, aEdge);
    armPivot.add(axeGroup);

    // Hero pickaxe (breaking rocks)
    const pickGroup = new THREE.Group();
    pickGroup.name = 'heroPick';
    pickGroup.visible = false;
    const pHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.7, 8), mats.woodLight);
    pHandle.position.set(0, -0.24, 0.32);
    pHandle.rotation.x = Math.PI / 2 - 0.22;
    const pHead = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.035, 6, 12, Math.PI * 0.9), mats.stoneDark);
    pHead.rotation.y = Math.PI / 2;
    pHead.rotation.x = Math.PI;
    pHead.position.set(0, 0.02, 0.6);
    pickGroup.add(pHandle, pHead);
    armPivot.add(pickGroup);
  }

  upperBody.add(armPivot);

  // Soft floating chill bubbles shown above the worker while lounging on the 3D beach chair (3/3 piles full!)
  if (variant !== 'hero') {
    const sleepPuffs = new THREE.Group();
    sleepPuffs.name = 'sleepPuffs';
    sleepPuffs.visible = false;
    sleepPuffs.position.set(0, 1.62, -0.15);
    // Three cartoon "Z" letters that drift up and fade while the helper snoozes
    const zTex = getSleepZTexture();
    for (let i = 0; i < 3; i += 1) {
      const z = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: zTex, transparent: true, depthWrite: false }),
      );
      z.userData.ignoreRaycast = true;
      z.userData.noShadow = true;
      z.scale.setScalar(0.3);
      sleepPuffs.add(z);
    }
    root.add(sleepPuffs);
  }

  // Colonists are the stars of the island: a touch bigger than life so their faces read
  root.scale.setScalar(1.3);

  enableShadows(root);
  return root;
}

/**
 * Lush Vizor Storybook Tropical Palm Tree — supports 3 distinct sizes ('small' | 'medium' | 'large')!
 * Uses gracefully curving TubeGeometry trunks along CatmullRomCurve3 + sweeping curved leaf blades!
 */
export function buildPalmTree(
  mats: SharedMaterials,
  seed = 1,
  size: ResourceSize = 'medium',
): THREE.Group {
  const group = new THREE.Group();
  const shadowRad = size === 'small' ? 0.56 : size === 'large' ? 1.32 : 1.02;
  addContactShadow(group, mats.shadowMat, shadowRad);

  const stems =
    size === 'small'
      ? [{ ox: 0, oz: 0, h: 1.42, leanX: Math.sin(seed * 2.1) * 0.24, leanZ: Math.cos(seed * 1.9) * 0.24, r: 0.095, fronds: 7, fLen: 0.92, fW: 0.34 }]
      : size === 'large'
        ? [
            { ox: 0, oz: 0, h: 3.1, leanX: Math.sin(seed * 2.1) * 0.32, leanZ: Math.cos(seed * 1.9) * 0.3, r: 0.165, fronds: 11, fLen: 1.68, fW: 0.54 },
            { ox: -0.34, oz: 0.24, h: 2.55, leanX: -0.36, leanZ: 0.26, r: 0.13, fronds: 8, fLen: 1.35, fW: 0.44 },
            { ox: 0.32, oz: -0.22, h: 2.25, leanX: 0.34, leanZ: -0.28, r: 0.115, fronds: 7, fLen: 1.2, fW: 0.4 },
          ]
        : [
            { ox: 0, oz: 0, h: 2.25, leanX: Math.sin(seed * 2.1) * 0.26, leanZ: Math.cos(seed * 1.9) * 0.24, r: 0.135, fronds: 9, fLen: 1.34, fW: 0.45 },
            { ox: -0.24, oz: 0.18, h: 1.72, leanX: -0.28, leanZ: 0.22, r: 0.105, fronds: 6, fLen: 1.05, fW: 0.36 },
          ];

  // Lush base tropical fern rosette
  const fernCount = size === 'small' ? 5 : 7;
  const fernGeo = createCurvedFrondGeo(size === 'small' ? 0.52 : 0.72, size === 'small' ? 0.22 : 0.28);
  for (let i = 0; i < fernCount; i += 1) {
    const a = (i / fernCount) * Math.PI * 2 + seed * 0.5;
    const fern = new THREE.Mesh(fernGeo, i % 2 === 0 ? mats.foliagePine : mats.foliagePalm);
    fern.position.y = 0.08;
    fern.rotation.y = a;
    fern.rotation.x = -0.2;
    group.add(fern);
  }

  for (let sIdx = 0; sIdx < stems.length; sIdx += 1) {
    const st = stems[sIdx];
    const p0 = new THREE.Vector3(st.ox, 0, st.oz);
    const p1 = new THREE.Vector3(st.ox + st.leanX * 0.38, st.h * 0.46, st.oz + st.leanZ * 0.38);
    const p2 = new THREE.Vector3(st.ox + st.leanX, st.h, st.oz + st.leanZ);
    const curve = new THREE.CatmullRomCurve3([p0, p1, p2]);
    const tubeGeo = new THREE.TubeGeometry(curve, 10, st.r, 8, false);
    // Taper trunk smoothly from sturdy root flare to graceful slender top
    const pos = tubeGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i += 1) {
      const py = pos.getY(i);
      const t = Math.max(0, Math.min(1, py / Math.max(0.1, st.h)));
      const center = curve.getPoint(t);
      const taper = 1.28 - t * 0.48 + Math.sin(t * Math.PI * 10) * 0.06; // subtle organic palm bark rings!
      pos.setX(i, center.x + (pos.getX(i) - center.x) * taper);
      pos.setZ(i, center.z + (pos.getZ(i) - center.z) * taper);
    }
    tubeGeo.computeVertexNormals();
    const trunkMesh = new THREE.Mesh(tubeGeo, sIdx % 2 === 0 ? mats.bark : mats.woodLight);
    group.add(trunkMesh);

    // Sweeping arched palm crown at trunk tip
    const crown = new THREE.Group();
    if (sIdx === 0) crown.name = 'swayCrown';
    crown.position.copy(p2);
    group.add(crown);

    if (sIdx === 0 && size !== 'small') {
      for (let cIdx = 0; cIdx < 3; cIdx += 1) {
        const ca = (cIdx / 3) * Math.PI * 2;
        const nut = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), mats.woodDark);
        nut.position.set(Math.cos(ca) * 0.14, -0.06, Math.sin(ca) * 0.14);
        crown.add(nut);
      }
    }

    const frondGeo = createCurvedFrondGeo(st.fLen, st.fW);
    for (let f = 0; f < st.fronds; f += 1) {
      const angle = (f / st.fronds) * Math.PI * 2 + seed * 0.4 + sIdx * 0.9;
      const mat =
        f % 4 === 0
          ? mats.foliageYellow
          : f % 2 === 0
            ? mats.foliageBright
            : mats.foliagePalm;
      const blade = new THREE.Mesh(frondGeo, mat);
      blade.rotation.y = angle;
      // Alternating upper & lower tiers for lush 3D storybook fullness
      blade.rotation.x = f % 2 === 0 ? -0.18 : 0.08;
      blade.position.y = f % 2 === 0 ? 0.06 : -0.02;
      crown.add(blade);
    }
  }

  enableShadows(group);
  return group;
}

/**
 * Lush Organic Storybook Oak Tree — supports 3 distinct sizes ('small' | 'medium' | 'large')!
 * Uses smooth organically-displaced leafy clouds (no harsh flat low-poly dodecahedrons!).
 */
export function buildOakTree(
  mats: SharedMaterials,
  seed = 1,
  size: ResourceSize = 'medium',
): THREE.Group {
  const group = new THREE.Group();
  const s = size === 'small' ? 0.62 : size === 'large' ? 1.32 : 0.98;
  addContactShadow(group, mats.shadowMat, 1.0 * s);

  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(Math.sin(seed) * 0.08 * s, 0.55 * s, Math.cos(seed) * 0.08 * s),
    new THREE.Vector3(Math.sin(seed + 1) * 0.12 * s, 1.15 * s, Math.cos(seed + 1) * 0.1 * s),
  ]);
  const trunkGeo = new THREE.TubeGeometry(curve, 8, 0.22 * s, 10, false);
  const tPos = trunkGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < tPos.count; i += 1) {
    const t = Math.max(0, Math.min(1, tPos.getY(i) / (1.15 * s)));
    const c = curve.getPoint(t);
    const taper = 1.4 - t * 0.6;
    tPos.setX(i, c.x + (tPos.getX(i) - c.x) * taper);
    tPos.setZ(i, c.z + (tPos.getZ(i) - c.z) * taper);
  }
  trunkGeo.computeVertexNormals();
  group.add(new THREE.Mesh(trunkGeo, mats.bark));

  const crown = new THREE.Group();
  crown.name = 'swayCrown';
  crown.position.set(0, 1.48 * s, 0);
  crown.rotation.y = seed * 0.7;
  group.add(crown);

  const puffs: Array<[number, number, number, number, THREE.MeshStandardMaterial]> =
    size === 'small'
      ? [
          [0, 0.14, 0, 0.62, mats.foliagePalm],
          [-0.36, -0.06, 0.22, 0.42, mats.foliageBright],
          [0.36, -0.02, -0.18, 0.42, mats.foliageYellow],
        ]
      : [
          [0, 0.22, 0, 0.78, mats.foliagePalm],
          [-0.52, -0.06, 0.3, 0.52, mats.foliagePine],
          [0.54, -0.04, -0.24, 0.54, mats.foliagePalm],
          [0.16, 0.05, 0.52, 0.48, mats.foliageBright],
          [-0.22, 0.6, -0.16, 0.48, mats.foliageYellow],
          [0.24, 0.52, 0.2, 0.4, mats.foliageBright],
        ];

  for (let i = 0; i < puffs.length; i += 1) {
    const [x, y, z, r, mat] = puffs[i];
    const puff = new THREE.Mesh(createOrganicBlobGeo(r * s, seed + i * 3, 0.13, 0.86), mat);
    puff.position.set(x * s, y * s, z * s);
    crown.add(puff);
  }

  enableShadows(group);
  return group;
}

/**
 * Lush Organic Storybook Pine Tree — supports 3 distinct sizes ('small' | 'medium' | 'large')!
 * Uses softly layered evergreen bough clusters instead of harsh flat cones.
 */
export function buildPineTree(
  mats: SharedMaterials,
  seed = 1,
  size: ResourceSize = 'medium',
): THREE.Group {
  const group = new THREE.Group();
  const s = size === 'small' ? 0.64 : size === 'large' ? 1.32 : 0.98;
  addContactShadow(group, mats.shadowMat, 0.88 * s);

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * s, 0.24 * s, 0.85 * s, 10), mats.bark);
  trunk.position.y = 0.42 * s;
  group.add(trunk);

  const crown = new THREE.Group();
  crown.name = 'swayCrown';
  group.add(crown);

  const tierCount = size === 'small' ? 2 : size === 'large' ? 4 : 3;
  for (let t = 0; t < tierCount; t += 1) {
    const progress = t / Math.max(1, tierCount - 1);
    const tierY = (0.85 + t * 0.58) * s;
    const tierR = (0.78 - progress * 0.42) * s;
    const mat = t === 0 ? mats.foliagePine : t === tierCount - 1 ? mats.foliageBright : mats.foliagePalm;

    // Soft central bough dome + scalloped outer pine tufts
    const core = new THREE.Mesh(createOrganicBlobGeo(tierR * 0.72, seed + t * 5, 0.12, 0.82), mat);
    core.position.y = tierY;
    crown.add(core);

    const tuftCount = 5;
    for (let k = 0; k < tuftCount; k += 1) {
      const a = (k / tuftCount) * Math.PI * 2 + t * 0.6;
      const tuft = new THREE.Mesh(createOrganicBlobGeo(tierR * 0.46, seed + k + t, 0.14, 0.72), mat);
      tuft.position.set(Math.cos(a) * tierR * 0.52, tierY - 0.12 * s, Math.sin(a) * tierR * 0.52);
      crown.add(tuft);
    }
  }

  // Soft pointed top leader
  const tip = new THREE.Mesh(
    createOrganicBlobGeo(0.24 * s, seed + 9, 0.1, 1.35),
    mats.foliageYellow,
  );
  tip.position.y = (0.85 + tierCount * 0.54) * s;
  crown.add(tip);

  enableShadows(group);
  return group;
}

/**
 * Smooth Sculpted Vizor Moss-Draped Dark Slate Boulders or Gold Monoliths —
 * supports 3 distinct sizes ('small' 1x1 | 'medium' 2x2 | 'large' 2x2)!
 */
export function buildRockBoulder(
  mats: SharedMaterials,
  isGold: boolean,
  seed = 1,
  size: ResourceSize = 'medium',
): THREE.Group {
  const group = new THREE.Group();
  const s = size === 'small' ? 0.48 : size === 'large' ? 0.98 : 0.78;
  addContactShadow(group, mats.shadowMat, 0.94 * s);

  const mainRock = new THREE.Mesh(createOrganicBlobGeo(0.76 * s, seed, 0.18, 0.98), mats.cliffRock);
  mainRock.position.set(0, 0.54 * s, 0);
  mainRock.scale.set(1.16, 1.06, 1.02);
  group.add(mainRock);

  if (size !== 'small') {
    const sideRock = new THREE.Mesh(createOrganicBlobGeo(0.48 * s, seed + 2, 0.17, 0.9), mats.stoneDark);
    sideRock.position.set(0.5 * s, 0.34 * s, 0.26 * s);
    const backRock = new THREE.Mesh(createOrganicBlobGeo(0.42 * s, seed + 5, 0.16, 0.85), mats.stoneDark);
    backRock.position.set(-0.46 * s, 0.28 * s, -0.22 * s);
    group.add(sideRock, backRock);
  } else {
    const pebble = new THREE.Mesh(createOrganicBlobGeo(0.32 * s, seed + 4, 0.15, 0.8), mats.stoneDark);
    pebble.position.set(0.48 * s, 0.2 * s, 0.28 * s);
    group.add(pebble);
  }

  if (size === 'large') {
    // Tall dramatic crag spire like Reference 2's big boulders!
    const peak = new THREE.Mesh(createOrganicBlobGeo(0.5 * s, seed + 7, 0.2, 1.32), mats.cliffRock);
    peak.position.set(-0.18 * s, 0.96 * s, -0.1 * s);
    group.add(peak);
  }

  // Pillowy emerald moss cushions seated cleanly onto boulder tops (no flicker!)
  const moss1 = new THREE.Mesh(createOrganicBlobGeo(0.34 * s, seed + 1, 0.14, 0.44), mats.foliageBright);
  moss1.position.set(-0.1 * s, (size === 'large' ? 1.54 : 1.12) * s, 0.1 * s);
  moss1.scale.set(1.38, 1, 1.16);
  group.add(moss1);

  const moss2 = new THREE.Mesh(createOrganicBlobGeo(0.26 * s, seed + 3, 0.14, 0.5), mats.foliagePalm);
  moss2.position.set(0.4 * s, 0.66 * s, 0.38 * s);
  moss2.scale.set(1.18, 1, 1.04);
  group.add(moss2);

  if (size !== 'small') {
    const moss3 = new THREE.Mesh(createOrganicBlobGeo(0.22 * s, seed + 6, 0.13, 0.48), mats.foliageYellow);
    moss3.position.set(-0.46 * s, 0.56 * s, 0.12 * s);
    group.add(moss3);
  }

  if (isGold) {
    const count = size === 'large' ? 5 : 3;
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2 + 0.4;
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.22 * s, 0), mats.gold);
      crystal.position.set(
        Math.cos(angle) * 0.44 * s,
        (0.76 + (i % 2) * 0.24) * s,
        Math.sin(angle) * 0.4 * s,
      );
      crystal.rotation.set(0.4, angle, 0.3);
      group.add(crystal);
    }
  }

  enableShadows(group);
  return group;
}

/** Sunlit Golden-Green Vizor Tropical Shrub with Wildflower Buds (upper cliff scenery) */
export function buildBerryBush(mats: SharedMaterials): THREE.Group {
  const group = new THREE.Group();
  addContactShadow(group, mats.shadowMat, 0.52);

  const puffs: Array<[number, number, number, number, THREE.MeshStandardMaterial]> = [
    [0, 0.36, 0, 0.36, mats.foliageYellow],
    [-0.24, 0.26, 0.16, 0.27, mats.foliageBright],
    [0.24, 0.26, -0.16, 0.28, mats.foliagePalm],
    [0.08, 0.5, 0.08, 0.24, mats.foliageYellow],
    [-0.12, 0.32, -0.2, 0.22, mats.foliagePine],
  ];
  for (let i = 0; i < puffs.length; i += 1) {
    const [x, y, z, r, mat] = puffs[i];
    const leaf = new THREE.Mesh(createOrganicBlobGeo(r, i + 2, 0.14, 0.9), mat);
    leaf.position.set(x, y, z);
    group.add(leaf);
  }
  for (let b = 0; b < 5; b += 1) {
    const angle = (b / 5) * Math.PI * 2;
    const bud = new THREE.Mesh(
      new THREE.SphereGeometry(0.065, 8, 8),
      b % 2 === 0 ? mats.berryRed : mats.sleepBlue,
    );
    bud.position.set(Math.cos(angle) * 0.28, 0.36 + (b % 2) * 0.1, Math.sin(angle) * 0.26);
    group.add(bud);
  }

  enableShadows(group);
  return group;
}

/** Composite Pirate Treasure Chest (1x1 fine cell) */
export function buildPirateChest(mats: SharedMaterials): THREE.Group {
  const group = new THREE.Group();
  addContactShadow(group, mats.shadowMat, 0.52);

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.38, 0.5), mats.wood);
  body.position.y = 0.2;
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.74, 12, 1, false, 0, Math.PI), mats.woodDark);
  lid.rotation.z = Math.PI / 2;
  lid.position.y = 0.4;
  const bandL = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.44, 0.54), mats.brass);
  bandL.position.set(-0.22, 0.26, 0);
  const bandR = bandL.clone();
  bandR.position.x = 0.22;
  const lock = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.15, 0.07), mats.gold);
  lock.position.set(0, 0.35, 0.26);
  const sparkle = new THREE.Mesh(new THREE.OctahedronGeometry(0.1, 0), mats.lanternGlow);
  sparkle.name = 'floatingBadge';
  sparkle.position.set(0, 0.85, 0);

  group.add(body, lid, bandL, bandR, lock, sparkle);
  enableShadows(group);
  return group;
}

/** Authentic Vizor Wooden Construction Site Scaffolding */
export function buildScaffolding(
  mats: SharedMaterials,
  stage: number,
  maxStages: number,
  sizeW = 2,
  sizeD = 2,
): THREE.Group {
  const group = new THREE.Group();
  const w = sizeW * 0.92;
  const d = sizeD * 0.92;
  addContactShadow(group, mats.shadowMat, Math.max(w, d) * 0.65);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(w, 0.14, d), mats.wood);
  deck.position.y = 0.24;
  group.add(deck);

  for (const px of [-w * 0.44, w * 0.44]) {
    for (const pz of [-d * 0.44, d * 0.44]) {
      const stilt = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.3, 0.14), mats.woodDark);
      stilt.position.set(px, 0.15, pz);
      group.add(stilt);
    }
  }

  const step = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.12, 0.24), mats.woodDark);
  step.position.set(0, 0.1, d * 0.55);
  const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.1, 0.24, 10), mats.stone);
  bucket.position.set(w * 0.36, 0.12, d * 0.54);
  group.add(step, bucket);

  if (stage === 0) {
    const plank1 = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, 0.08, 0.16), mats.woodDark);
    plank1.position.set(-0.08, 0.38, 0);
    plank1.rotation.y = 0.45;
    plank1.rotation.z = 0.16;
    const plank2 = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 0.08, 0.16), mats.wood);
    plank2.position.set(0.1, 0.42, -0.05);
    plank2.rotation.y = -0.5;
    plank2.rotation.z = -0.14;
    group.add(plank1, plank2);
  }

  const ratio = Math.max(0, Math.min(1, stage / Math.max(1, maxStages)));
  if (stage >= 1) {
    for (const px of [-w * 0.42, w * 0.42]) {
      for (const pz of [-d * 0.42, d * 0.42]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.4, 8), mats.woodDark);
        pole.position.set(px, 0.94, pz);
        group.add(pole);
      }
    }
    const wallH = 0.48 + ratio * 0.72;
    const partialWall = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, wallH, d * 0.76), mats.stucco);
    partialWall.position.y = 0.31 + wallH / 2;
    group.add(partialWall);
  }

  if (stage >= 2) {
    const rafters = createGabledRoofGroup(w * 0.82, d * 0.8, 0.65, mats.wood, mats.woodDark, mats.woodLight);
    rafters.position.y = 1.42;
    group.add(rafters);
  }

  const badge = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), mats.lanternGlow);
  badge.name = 'floatingBadge';
  badge.position.set(0, stage === 0 ? 1.15 : 2.2, 0);
  group.add(badge);

  enableShadows(group);
  return group;
}

/** Composite Farm Plot occupying 2x2 = 4 subdivided cells */
export function buildFarmPlot(
  mats: SharedMaterials,
  cropId?: CropId,
  stage: 0 | 1 | 2 | 3 = 0,
): THREE.Group {
  const group = new THREE.Group();

  // Soil bed strictly inset inside the wooden timber frame (zero corner/side Z-fighting!)
  const soil = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.11, 1.64), mats.soil);
  soil.position.y = 0.055;
  group.add(soil);

  // Soft furrowed soil ridges seated cleanly above bed surface
  const ridgeGeo = new THREE.CylinderGeometry(0.075, 0.11, 1.56, 8);
  for (const rz of [-0.5, 0, 0.5]) {
    const ridge = new THREE.Mesh(ridgeGeo, mats.soil);
    ridge.rotation.z = Math.PI / 2;
    ridge.scale.set(0.62, 1, 1.15);
    ridge.position.set(0, 0.118, rz);
    group.add(ridge);
  }

  // Clean butt-jointed timber borders (front/back 1.88, left/right 1.64 strictly between them -> ZERO overlap!)
  const frameLong = new THREE.BoxGeometry(1.88, 0.16, 0.11);
  const frameShort = new THREE.BoxGeometry(0.11, 0.16, 1.64);
  const f1 = new THREE.Mesh(frameLong, mats.wood);
  f1.position.set(0, 0.08, 0.875);
  const f2 = f1.clone();
  f2.position.z = -0.875;
  const f3 = new THREE.Mesh(frameShort, mats.wood);
  f3.position.set(0.875, 0.08, 0);
  const f4 = f3.clone();
  f4.position.x = -0.875;
  group.add(f1, f2, f3, f4);

  // Corner wooden pegs standing cleanly proud of the frame joints
  const pegGeo = new THREE.CylinderGeometry(0.068, 0.078, 0.25, 8);
  for (const px of [-0.88, 0.88]) {
    for (const pz of [-0.88, 0.88]) {
      const peg = new THREE.Mesh(pegGeo, mats.woodDark);
      peg.position.set(px, 0.125, pz);
      group.add(peg);
    }
  }

  if (cropId && stage > 0) {
    const def = CROPS[cropId];
    const fruitMat = new THREE.MeshStandardMaterial({
      color: def.colorHex,
      roughness: 0.45,
      metalness: 0.04,
      emissive: stage === 3 ? def.colorHex : '#000000',
      emissiveIntensity: stage === 3 ? 0.18 : 0,
    });
    const leafMat = new THREE.MeshStandardMaterial({ color: def.accentHex, roughness: 0.68 });

    const offsets = [
      [-0.45, -0.45],
      [0.45, -0.45],
      [-0.45, 0.45],
      [0.45, 0.45],
    ];
    for (const [ox, oz] of offsets) {
      if (stage === 1) {
        const sprout = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.26, 8), leafMat);
        sprout.position.set(ox, 0.22, oz);
        group.add(sprout);
      } else if (stage === 2) {
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.085, 0.44, 8), leafMat);
        stem.position.set(ox, 0.32, oz);
        const bud = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), fruitMat);
        bud.position.set(ox, 0.54, oz);
        group.add(stem, bud);
      } else if (cropId === 'potato') {
        // Leafy potato bush with tubers peeking out of the soil
        for (const [bx, bz, r] of [
          [0, 0, 0.2],
          [0.12, 0.1, 0.15],
          [-0.12, 0.08, 0.14],
        ] as const) {
          const leaf = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), leafMat);
          leaf.position.set(ox + bx, 0.32 + r * 0.4, oz + bz);
          group.add(leaf);
        }
        const flower = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), mats.clothWhite);
        flower.position.set(ox, 0.58, oz);
        group.add(flower);
        for (const [tx, tz] of [
          [0.2, 0.18],
          [-0.18, 0.2],
        ] as const) {
          const tuber = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), fruitMat);
          tuber.scale.set(1.25, 0.85, 1);
          tuber.position.set(ox + tx, 0.17, oz + tz);
          group.add(tuber);
        }
      } else if (cropId === 'corn') {
        // Tall corn stalk with long leaves and a golden cob
        const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.07, 1.05, 8), leafMat);
        stalk.position.set(ox, 0.62, oz);
        group.add(stalk);
        for (let li = 0; li < 3; li += 1) {
          const blade = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.03, 0.09), leafMat);
          blade.position.set(ox + (li % 2 === 0 ? 0.17 : -0.17), 0.42 + li * 0.2, oz);
          blade.rotation.z = li % 2 === 0 ? -0.45 : 0.45;
          blade.rotation.y = li * 0.9;
          group.add(blade);
        }
        const cob = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.24, 5, 10), fruitMat);
        cob.position.set(ox + 0.09, 0.82, oz + 0.03);
        cob.rotation.z = -0.3;
        const husk = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.22, 8), leafMat);
        husk.position.set(ox + 0.05, 0.68, oz + 0.03);
        husk.rotation.z = Math.PI - 0.3;
        const tassel = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.2, 6), mats.foliageYellow);
        tassel.position.set(ox, 1.22, oz);
        group.add(cob, husk, tassel);
      } else if (cropId === 'pumpkin') {
        // Fat ribbed pumpkin on a vine with big leaves
        const body = new THREE.Mesh(new THREE.SphereGeometry(0.26, 14, 10), fruitMat);
        body.scale.set(1.1, 0.78, 1.1);
        body.position.set(ox, 0.31, oz);
        group.add(body);
        const ribMat = new THREE.MeshStandardMaterial({ color: '#c96a12', roughness: 0.55 });
        for (let ri = 0; ri < 4; ri += 1) {
          const rib = new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.022, 6, 16), ribMat);
          rib.scale.set(1.1, 0.78, 1.1);
          rib.rotation.y = (ri / 4) * Math.PI;
          rib.position.set(ox, 0.31, oz);
          group.add(rib);
        }
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.045, 0.14, 6), mats.woodDark);
        stem.position.set(ox, 0.56, oz);
        stem.rotation.z = 0.25;
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 6), leafMat);
        leaf.scale.set(1.2, 0.3, 1);
        leaf.position.set(ox - 0.2, 0.2, oz - 0.22);
        group.add(stem, leaf);
      } else {
        // Golden Wheat sheaf cluster
        const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 0.72, 8), leafMat);
        stalk.position.set(ox, 0.45, oz);
        const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.28, 5, 10), fruitMat);
        ear.position.set(ox + 0.05, 0.68, oz);
        const sideEar = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.22, 5, 8), fruitMat);
        sideEar.position.set(ox - 0.08, 0.6, oz + 0.06);
        sideEar.rotation.z = 0.25;
        group.add(stalk, ear, sideEar);
      }
    }

    if (stage === 3) {
      const ripeBadge = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), mats.lanternGlow);
      ripeBadge.name = 'floatingBadge';
      ripeBadge.position.set(0, 1.18, 0);
      group.add(ripeBadge);
    }
  }

  enableShadows(group);
  return group;
}

/**
 * Handcrafted Storybook Colony Hall (3x3 footprint):
 * Stone foundation with front steps, timber-framed cream walls, overhanging pitched gabled
 * terracotta roof, arched doorway, shuttered windows with flower boxes, chimney & bell cupola!
 */
export function buildColonyHall(mats: SharedMaterials): THREE.Group {
  const group = new THREE.Group();
  addContactShadow(group, mats.shadowMat, 1.78);

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.68, 0.36, 2.46), mats.stone);
  plinth.position.y = 0.18;
  const frontStep = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.18, 0.36), mats.stoneDark);
  frontStep.position.set(0, 0.09, 1.32);
  group.add(plinth, frontStep);

  const walls = new THREE.Mesh(new THREE.BoxGeometry(2.36, 1.42, 2.04), mats.stucco);
  walls.position.y = 1.07;
  group.add(walls);

  // Corner & mid timber framing beams cleanly stepped proud of stucco walls (zero coplanar Z-fighting!)
  const beamGeo = new THREE.BoxGeometry(0.17, 1.38, 0.17);
  for (const bx of [-1.14, 1.14]) {
    for (const bz of [-0.98, 0.98]) {
      const beam = new THREE.Mesh(beamGeo, mats.woodDark);
      beam.position.set(bx, 1.05, bz);
      group.add(beam);
    }
  }
  const midTrim = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.11, 2.18), mats.woodDark);
  midTrim.position.y = 1.745;
  group.add(midTrim);

  // Arched wooden doorway with clean stepped relief (zero coplanar sharing with stucco wall!)
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.96, 0.08), mats.wood);
  doorFrame.position.set(0, 0.84, 1.055);
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.84, 0.05), mats.woodDark);
  door.position.set(0, 0.79, 1.1);
  const porchAwning = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.08, 0.44), mats.roofBlue);
  porchAwning.position.set(0, 1.38, 1.2);
  porchAwning.rotation.x = 0.25;
  group.add(doorFrame, door, porchAwning);

  // Warm glowing shuttered windows + flower boxes (clean layered Z depth!)
  for (const wx of [-0.72, 0.72]) {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.07), mats.woodDark);
    frame.position.set(wx, 1.16, 1.05);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.04), mats.lanternGlow);
    glass.position.set(wx, 1.16, 1.088);
    const flowerBox = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.14, 0.18), mats.wood);
    flowerBox.position.set(wx, 0.88, 1.11);
    const bush = new THREE.Mesh(createOrganicBlobGeo(0.14, 2, 0.12, 0.7), mats.foliageBright);
    bush.position.set(wx, 0.98, 1.13);
    const flower = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), mats.berryRed);
    flower.position.set(wx + 0.08, 1.03, 1.17);
    group.add(frame, glass, flowerBox, bush, flower);
  }

  // Handcrafted pitched gabled terracotta roof!
  const roof = createGabledRoofGroup(2.42, 2.08, 1.05, mats.roofRed, mats.woodDark, mats.stucco);
  roof.position.y = 1.78;
  group.add(roof);

  // Stone chimney
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.36, 1.15, 0.36), mats.stoneDark);
  chimney.position.set(-0.78, 2.38, -0.42);
  const chimneyRim = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.12, 0.44), mats.stone);
  chimneyRim.position.set(-0.78, 2.98, -0.42);
  group.add(chimney, chimneyRim);

  // Charming wooden bell cupola with blue spire & golden weathervane finial
  const tower = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.72, 0.68), mats.woodLight);
  tower.position.set(0.15, 2.94, 0.05);
  const bell = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.25, 10), mats.brass);
  bell.position.set(0.15, 3.04, 0.05);
  const spire = new THREE.Mesh(new THREE.ConeGeometry(0.56, 0.68, 8), mats.roofBlue);
  spire.position.set(0.15, 3.62, 0.05);
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), mats.gold);
  finial.position.set(0.15, 4.02, 0.05);
  group.add(tower, bell, spire, finial);

  enableShadows(group);
  return group;
}

/** Colony Windmill (2x2 footprint) with stone-stucco tower & rotating canvas sails */
export function buildWindmill(mats: SharedMaterials): THREE.Group {
  const group = new THREE.Group();
  addContactShadow(group, mats.shadowMat, 1.18);

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.94, 0.96, 12), mats.stone);
  base.position.y = 0.48;
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.82, 0.12, 12), mats.woodDark);
  ring.position.y = 0.98;
  const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.75, 1.45, 12), mats.stucco);
  upper.position.y = 1.72;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.74, 0.8, 12), mats.roofRed);
  cap.position.y = 2.8;
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.64, 0.14), mats.woodDark);
  door.position.set(0, 0.34, 0.84);

  const sails = new THREE.Group();
  sails.name = 'windmillSails';
  sails.position.set(0, 2.1, 0.72);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.28, 10), mats.woodDark);
  hub.rotation.x = Math.PI / 2;
  sails.add(hub);

  for (let i = 0; i < 4; i += 1) {
    const armGroup = new THREE.Group();
    armGroup.rotation.z = (i * Math.PI) / 2;
    const spar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.32, 0.06), mats.woodDark);
    spar.position.y = 0.7;
    const canvas = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.98, 0.03), mats.clothWhite);
    canvas.position.set(0.2, 0.8, 0.02);
    armGroup.add(spar, canvas);
    sails.add(armGroup);
  }

  group.add(base, ring, upper, cap, door, sails);
  enableShadows(group);
  return group;
}

/**
 * Shared handcrafted 3D Beach Lounger ("Шезлонг") + tilted tropical Sun Umbrella
 * seated in the sunny back-right corner of every worker dirt work yard!
 */
function buildBeachLounger(mats: SharedMaterials, role: 'lumberjack' | 'miner'): THREE.Group {
  const lounger = new THREE.Group();
  lounger.position.set(LOUNGER_LOCAL_X, 0.14, LOUNGER_LOCAL_Z);
  lounger.rotation.y = LOUNGER_LOCAL_YAW;
  lounger.scale.setScalar(0.84);

  // 4 short wooden frame legs
  const legGeo = new THREE.BoxGeometry(0.065, 0.22, 0.065);
  for (const lx of [-0.31, 0.31]) {
    for (const lz of [-0.56, 0.56]) {
      const leg = new THREE.Mesh(legGeo, mats.woodDark);
      leg.position.set(lx, 0.11, lz);
      lounger.add(leg);
    }
  }

  // Horizontal teak slatted lounger deck
  const frameBase = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.07, 1.38), mats.wood);
  frameBase.position.set(0, 0.22, 0.02);
  lounger.add(frameBase);

  // Lower seat & leg cushion
  const cushionMat = role === 'lumberjack' ? mats.awning : mats.roofBlue;
  const seatCushion = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.085, 0.84), cushionMat);
  seatCushion.position.set(0, 0.295, 0.24);
  lounger.add(seatCushion);

  // Angled reclined wooden backrest + striped sun cushion (tilted back toward -Z!)
  const backGroup = new THREE.Group();
  backGroup.position.set(0, 0.26, -0.18);
  backGroup.rotation.x = -0.66;
  const backWood = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.065, 0.68), mats.wood);
  backWood.position.set(0, 0.03, -0.32);
  const backPad = new THREE.Mesh(new THREE.BoxGeometry(0.63, 0.08, 0.62), cushionMat);
  backPad.position.set(0, 0.095, -0.31);
  // Rolled cream headrest pillow
  const pillow = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.52, 10), mats.clothWhite);
  pillow.rotation.z = Math.PI / 2;
  pillow.position.set(0, 0.175, -0.52);
  backGroup.add(backWood, backPad, pillow);
  lounger.add(backGroup);

  // Small wooden armrest rails on sides
  for (const ax of [-0.35, 0.35]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.045, 0.72), mats.woodLight);
    arm.position.set(ax, 0.39, 0.04);
    lounger.add(arm);
  }

  // Cheerful tilted beach sun-umbrella framed behind headrest so the lounging worker stays 100% visible!
  const umbGroup = new THREE.Group();
  umbGroup.position.set(-0.6, 0, -0.76);
  umbGroup.rotation.z = -0.18;
  umbGroup.rotation.x = -0.12;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.04, 1.96, 8), mats.woodLight);
  pole.position.y = 0.98;
  const canopy = new THREE.Mesh(
    new THREE.ConeGeometry(0.68, 0.3, 8),
    role === 'lumberjack' ? mats.roofRed : mats.roofBlue,
  );
  canopy.position.y = 1.9;
  const canopyTrim = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.032, 6, 16), mats.clothWhite);
  canopyTrim.rotation.x = Math.PI / 2;
  canopyTrim.position.y = 1.76;
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), mats.gold);
  finial.position.y = 2.08;
  umbGroup.add(pole, canopy, canopyTrim, finial);
  lounger.add(umbGroup);

  return lounger;
}

/** Shared 3x3 packed-earth dirt yard base ("ділянка землі") strictly inside 3.0 x 3.0 footprint (zero overhang!) */
function buildDirtYardBase(
  mats: SharedMaterials,
  role: 'lumberjack' | 'miner',
): THREE.Group {
  const yard = new THREE.Group();
  addContactShadow(yard, mats.shadowMat, 1.62);

  // Outer rich earth rim (2.82 x 2.82 strictly inside 3.0 x 3.0 footprint -> zero overlap with adjacent tiles!)
  const earthRimMat = new THREE.MeshStandardMaterial({
    color: role === 'lumberjack' ? 0x6f4a28 : 0x7b6a54,
    roughness: 0.97,
    metalness: 0.0,
  });
  const earthPad = new THREE.Mesh(new THREE.BoxGeometry(2.82, 0.1, 2.82), earthRimMat);
  earthPad.position.y = 0.05;
  yard.add(earthPad);

  // Main natural packed-dirt work surface ("ділянка землі" — no wood planks or stone tiles!)
  const packedDirtMat = new THREE.MeshStandardMaterial({
    color: role === 'lumberjack' ? 0x9c6e40 : 0xa58e6d,
    roughness: 0.96,
    metalness: 0.0,
  });
  const workClearing = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.032, 2.6), packedDirtMat);
  workClearing.position.y = 0.115;
  yard.add(workClearing);

  // Subtle organic earth patches & pebbles pressed into the dirt clearing
  const patchMat = new THREE.MeshStandardMaterial({
    color: role === 'lumberjack' ? 0x865b32 : 0x8d795c,
    roughness: 0.98,
  });
  const patches: ReadonlyArray<[number, number, number]> = [
    [-0.68, -0.14, 0.34],
    [0.1, -0.28, 0.38],
    [0.9, 0.14, 0.28],
    [-0.28, 0.42, 0.3],
  ];
  for (const [px, pz, rad] of patches) {
    const patch = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 1.08, 0.014, 9), patchMat);
    patch.position.set(px, 0.135, pz);
    yard.add(patch);
  }

  // Low natural border framing strictly within +-1.46 of center (inside 3.0 x 3.0 footprint!)
  if (role === 'lumberjack') {
    const logLongGeo = new THREE.CylinderGeometry(0.068, 0.072, 2.88, 8);
    const logShortGeo = new THREE.CylinderGeometry(0.068, 0.072, 2.68, 8);
    const frontLog = new THREE.Mesh(logLongGeo, mats.bark);
    frontLog.rotation.z = Math.PI / 2;
    frontLog.position.set(0, 0.08, 1.4);
    const backLog = frontLog.clone();
    backLog.position.z = -1.4;
    const rightLog = new THREE.Mesh(logShortGeo, mats.bark);
    rightLog.rotation.x = Math.PI / 2;
    rightLog.position.set(1.4, 0.08, 0);
    const leftLog = rightLog.clone();
    leftLog.position.x = -1.4;
    yard.add(frontLog, backLog, rightLog, leftLog);
  } else {
    const curbLong = new THREE.BoxGeometry(2.88, 0.12, 0.11);
    const curbShort = new THREE.BoxGeometry(0.11, 0.12, 2.68);
    const cFront = new THREE.Mesh(curbLong, mats.cliffRock);
    cFront.position.set(0, 0.065, 1.4);
    const cBack = cFront.clone();
    cBack.position.z = -1.4;
    const cRight = new THREE.Mesh(curbShort, mats.cliffRock);
    cRight.position.set(1.4, 0.065, 0);
    const cLeft = cRight.clone();
    cLeft.position.x = -1.4;
    yard.add(cFront, cBack, cRight, cLeft);
  }

  // Corner wooden stakes / natural granite boulders cleanly flush at +-1.39
  for (const cx of [-1.39, 1.39]) {
    for (const cz of [-1.39, 1.39]) {
      const post =
        role === 'lumberjack'
          ? new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.078, 0.34, 8), mats.wood)
          : new THREE.Mesh(createOrganicBlobGeo(0.12, Math.abs(cx * 3 + cz), 0.14, 1.05), mats.cliffRock);
      post.position.set(cx, role === 'lumberjack' ? 0.17 : 0.13, cz);
      yard.add(post);

      const tuft = new THREE.Mesh(
        new THREE.ConeGeometry(0.085, 0.14, 5),
        mats.foliageBright,
      );
      tuft.position.set(cx * 0.94, 0.09, cz * 0.94);
      tuft.rotation.z = cx > 0 ? -0.2 : 0.2;
      yard.add(tuft);
    }
  }

  return yard;
}

const PILE_OFFSETS: ReadonlyArray<[number, number]> = [
  [-0.84, 0.68],
  [0.0, 0.76],
  [0.84, 0.68],
];

/**
 * 3x3 Open Dirt Work Yard for Lumberjack ("Станція лісоруба"):
 * - Packed earth clearing strictly inside 3x3 footprint with timber curb & chopping stump corner
 * - 3 distinct wooden skid pads that dynamically stack 0..3 logs each (up to 3/3 piles = 9 items!)
 * - Differentiates regular wood logs vs tropical palm logs (with emerald palm leaf tucked on top)
 * - Sunny 3D beach lounger ("шезлонг") + umbrella where the worker relaxes when 3/3 piles are full!
 */
export function buildLumberjackHut(
  mats: SharedMaterials,
  storedItems: StationStoredItem[] = [],
): THREE.Group {
  const group = buildDirtYardBase(mats, 'lumberjack');

  // Back-left tool corner: chopping stump + embedded axe + spare log crate
  const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.34, 10), mats.bark);
  stump.position.set(-0.88, 0.3, -0.78);
  const stumpTop = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.036, 10), mats.woodLight);
  stumpTop.position.set(-0.88, 0.48, -0.78);
  const axeHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.5, 8), mats.woodLight);
  axeHandle.position.set(-0.82, 0.65, -0.76);
  axeHandle.rotation.z = -0.35;
  const axeHead = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.05), mats.stoneDark);
  axeHead.position.set(-0.9, 0.51, -0.76);
  const crate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.34, 0.4), mats.wood);
  crate.position.set(-0.34, 0.3, -0.92);
  group.add(stump, stumpTop, axeHandle, axeHead, crate);

  // 3x3 Stacked Wood / Tropical Wood Pile Pads (3 piles of up to 3 logs each!)
  const logGeo = new THREE.CylinderGeometry(0.092, 0.096, 0.68, 10);
  const capGeo = new THREE.CylinderGeometry(0.072, 0.072, 0.7, 10);
  const skidGeo = new THREE.BoxGeometry(0.62, 0.055, 0.075);

  for (let p = 0; p < 3; p += 1) {
    const [px, pz] = PILE_OFFSETS[p];
    const padGroup = new THREE.Group();
    padGroup.position.set(px, 0.135, pz);

    // Pair of low timber skid sleepers marking each pile slot even when empty
    const skid1 = new THREE.Mesh(skidGeo, mats.woodDark);
    skid1.position.set(0, 0.028, -0.22);
    const skid2 = skid1.clone();
    skid2.position.z = 0.22;
    padGroup.add(skid1, skid2);

    const pileItems = storedItems.slice(p * 3, p * 3 + 3);
    const slotCoords: ReadonlyArray<[number, number, number]> = [
      [-0.115, 0.15, 0],
      [0.115, 0.15, 0],
      [0.0, 0.31, 0],
    ];

    pileItems.forEach((item, idx) => {
      const [lx, ly, lz] = slotCoords[idx];
      const isTropical = item.res === 'tropicalWood';
      const logMesh = new THREE.Mesh(logGeo, isTropical ? mats.woodLight : mats.bark);
      logMesh.rotation.x = Math.PI / 2;
      logMesh.position.set(lx, ly, lz);
      const endCap = new THREE.Mesh(capGeo, isTropical ? mats.wood : mats.woodLight);
      endCap.rotation.x = Math.PI / 2;
      endCap.position.set(lx, ly, lz);
      padGroup.add(logMesh, endCap);

      // Show a crisp tropical palm frond draped on top of tropical wood logs!
      if (isTropical) {
        const frond = new THREE.Mesh(
          new THREE.BoxGeometry(0.14, 0.032, 0.36),
          idx === 2 ? mats.foliageBright : mats.foliagePalm,
        );
        frond.position.set(lx, ly + 0.105, lz);
        frond.rotation.y = idx === 0 ? -0.25 : idx === 1 ? 0.25 : 0.08;
        padGroup.add(frond);
      }
    });

    group.add(padGroup);
  }

  // Sunny 3D Beach Lounger ("Шезлонг") + Umbrella
  group.add(buildBeachLounger(mats, 'lumberjack'));

  // Floating golden collection indicator when all 3/3 piles are full!
  if (storedItems.length >= 9) {
    const fullBadge = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), mats.lanternGlow);
    fullBadge.name = 'floatingBadge';
    fullBadge.position.set(0, 1.32, 0.72);
    group.add(fullBadge);
  }

  enableShadows(group);
  return group;
}

/**
 * 3x3 Open Dirt Work Yard for Stonecutter ("Станція каменяра"):
 * - Packed earth quarry pad strictly inside 3x3 footprint with granite curb stones & masonry anvil bench
 * - 3 distinct stone hearth pads that dynamically stack 0..3 natural boulders each (up to 3/3 piles = 9!)
 * - Sunny 3D beach lounger ("шезлонг") + umbrella where the worker relaxes when 3/3 piles are full!
 */
export function buildStonecutterCamp(
  mats: SharedMaterials,
  storedItems: StationStoredItem[] = [],
): THREE.Group {
  const group = buildDirtYardBase(mats, 'miner');

  // Back-left masonry corner: timber workbench + iron stone anvil + spare pickaxe crate
  const bench = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.36, 0.44), mats.wood);
  bench.position.set(-0.82, 0.31, -0.84);
  const anvil = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.2, 0.24), mats.stoneDark);
  anvil.position.set(-0.82, 0.59, -0.84);
  const toolBox = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.3, 0.38), mats.woodDark);
  toolBox.position.set(-0.24, 0.28, -0.92);
  group.add(bench, anvil, toolBox);

  // 3x3 Stacked Stone Boulder Pile Pads (3 piles of up to 3 stones each!)
  const slabGeo = new THREE.BoxGeometry(0.68, 0.05, 0.6);
  for (let p = 0; p < 3; p += 1) {
    const [px, pz] = PILE_OFFSETS[p];
    const padGroup = new THREE.Group();
    padGroup.position.set(px, 0.135, pz);

    // Flat slate slab marking each pile slot even when empty
    const slab = new THREE.Mesh(slabGeo, mats.stone);
    slab.position.y = 0.025;
    padGroup.add(slab);

    const pileItems = storedItems.slice(p * 3, p * 3 + 3);
    const slotCoords: ReadonlyArray<[number, number, number]> = [
      [-0.14, 0.19, 0.04],
      [0.14, 0.19, -0.04],
      [0.0, 0.38, 0.0],
    ];

    pileItems.forEach((_item, idx) => {
      const [sx, sy, sz] = slotCoords[idx];
      const boulder = new THREE.Mesh(
        createOrganicBlobGeo(idx === 2 ? 0.17 : 0.185, p * 11 + idx * 3 + 2, 0.17, 0.84),
        idx === 1 ? mats.stoneDark : mats.cliffRock,
      );
      boulder.position.set(sx, sy, sz);
      padGroup.add(boulder);
    });

    group.add(padGroup);
  }

  // Sunny 3D Beach Lounger ("Шезлонг") + Umbrella
  group.add(buildBeachLounger(mats, 'miner'));

  // Floating golden collection indicator when all 3/3 piles are full!
  if (storedItems.length >= 9) {
    const fullBadge = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), mats.lanternGlow);
    fullBadge.name = 'floatingBadge';
    fullBadge.position.set(0, 1.38, 0.85);
    group.add(fullBadge);
  }

  enableShadows(group);
  return group;
}

/** Handcrafted Storybook Colony Kitchen / Bakery (3x2 footprint) */
export type KitchenStatus = 'idle' | 'cooking' | 'ready';

/**
 * Colonists' Field Kitchen (2x2 footprint): a small timber cook-house with a red roof,
 * a big domed stone oven whose mouth glows while cooking, a chimney and a serving table.
 * When a dish is ready, it sits on the table under a spinning badge.
 */
export function buildKitchen(
  mats: SharedMaterials,
  status: KitchenStatus = 'idle',
  dishHex = '#c98a3d',
): THREE.Group {
  const group = new THREE.Group();
  addContactShadow(group, mats.shadowMat, 1.3);

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.2, 2.3), mats.stone);
  plinth.position.y = 0.1;
  group.add(plinth);

  // Cook-house (back-left)
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.95, 1.05), mats.stucco);
  body.position.set(-0.5, 0.67, -0.52);
  const roof = createGabledRoofGroup(1.3, 1.12, 0.6, mats.roofRed, mats.woodDark, mats.stucco);
  roof.position.set(-0.5, 1.14, -0.52);
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.6, 0.06), mats.woodDark);
  door.position.set(-0.5, 0.5, 0.0);
  const beamGeo = new THREE.BoxGeometry(0.07, 0.95, 0.07);
  for (const bx of [-1.08, 0.08]) {
    const beam = new THREE.Mesh(beamGeo, mats.wood);
    beam.position.set(bx, 0.67, 0.0);
    group.add(beam);
  }
  const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 0.9, 10), mats.stoneDark);
  chimney.position.set(-0.85, 1.75, -0.75);
  group.add(body, roof, door, chimney);

  // Smoke puffs while cooking
  if (status === 'cooking') {
    const smokeMat = new THREE.MeshStandardMaterial({
      color: '#f4f1ea',
      roughness: 1,
      transparent: true,
      opacity: 0.82,
    });
    for (let i = 0; i < 3; i += 1) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.2 + i * 0.08, 10, 8), smokeMat);
      puff.position.set(-0.85 + i * 0.08, 2.3 + i * 0.28, -0.75 - i * 0.04);
      puff.name = 'smokePuff';
      puff.userData.noShadow = true;
      group.add(puff);
    }
    group.userData.hasSmoke = true;
  }

  // Domed stone oven (right)
  const ovenBase = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.62, 0.3, 16), mats.stoneDark);
  ovenBase.position.set(0.52, 0.35, -0.42);
  const ovenDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.55, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    mats.stone,
  );
  ovenDome.position.set(0.52, 0.5, -0.42);
  const mouthMat =
    status === 'cooking'
      ? new THREE.MeshStandardMaterial({
          color: '#ff8a1e',
          emissive: '#ff6a00',
          emissiveIntensity: 1.4,
        })
      : mats.woodDark;
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.22, 0.1), mouthMat);
  mouth.position.set(0.52, 0.62, 0.1);
  const arch = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.05, 6, 12, Math.PI), mats.stoneDark);
  arch.position.set(0.52, 0.66, 0.12);
  group.add(ovenBase, ovenDome, mouth, arch);

  // Serving table (front)
  const table = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.08, 0.5), mats.woodLight);
  table.position.set(0.45, 0.6, 0.72);
  const legGeo = new THREE.BoxGeometry(0.07, 0.4, 0.07);
  for (const lx of [0.08, 0.82]) {
    for (const lz of [0.52, 0.92]) {
      const leg = new THREE.Mesh(legGeo, mats.wood);
      leg.position.set(lx, 0.38, lz);
      group.add(leg);
    }
  }
  group.add(table);

  // Firewood stack by the oven
  const logGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.5, 8);
  for (let i = 0; i < 3; i += 1) {
    const log = new THREE.Mesh(logGeo, mats.bark);
    log.rotation.z = Math.PI / 2;
    log.position.set(0.95, 0.28 + (i === 2 ? 0.14 : 0), -0.95 + (i === 2 ? 0.08 : i * 0.17));
    group.add(log);
  }

  if (status === 'ready') {
    const dishMat = new THREE.MeshStandardMaterial({
      color: dishHex,
      roughness: 0.5,
      emissive: dishHex,
      emissiveIntensity: 0.15,
    });
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.05, 14), mats.clothWhite);
    plate.position.set(0.45, 0.67, 0.72);
    const dish = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), dishMat);
    dish.scale.set(1.15, 0.9, 1);
    dish.position.set(0.45, 0.69, 0.72);
    group.add(plate, dish);
    const badge = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), mats.lanternGlow);
    badge.name = 'floatingBadge';
    badge.position.set(0.3, 1.9, 0.2);
    group.add(badge);
  }

  enableShadows(group);
  return group;
}

/** Colony Lighthouse (2x2 footprint) */
export function buildLighthouse(mats: SharedMaterials): THREE.Group {
  const group = new THREE.Group();
  addContactShadow(group, mats.shadowMat, 1.18);

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.94, 0.42, 12), mats.stoneDark);
  base.position.y = 0.21;
  const seg1 = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.72, 0.85, 14), mats.clothWhite);
  seg1.position.y = 0.83;
  const seg2 = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.58, 0.82, 14), mats.roofRed);
  seg2.position.y = 1.66;
  const seg3 = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.48, 0.78, 14), mats.clothWhite);
  seg3.position.y = 2.46;
  const gallery = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.5, 0.14, 14), mats.woodDark);
  gallery.position.y = 2.89;
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.52, 12), mats.lanternGlow);
  lantern.position.y = 3.21;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.54, 12), mats.roofBlue);
  cap.position.y = 3.72;

  group.add(base, seg1, seg2, seg3, gallery, lantern, cap);
  enableShadows(group);
  return group;
}

/** Rustic Colonial Split-Rail Wooden Fence (1x1 fine cell) */
export function buildFence(mats: SharedMaterials): THREE.Group {
  const group = new THREE.Group();
  addContactShadow(group, mats.shadowMat, 0.42);

  for (const px of [-0.36, 0.36]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.082, 0.7, 8), mats.woodDark);
    post.position.set(px, 0.35, 0);
    group.add(post);
  }
  const railTop = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.085, 0.055), mats.woodLight);
  railTop.position.set(0, 0.52, 0.055);
  const railBot = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.085, 0.055), mats.wood);
  railBot.position.set(0, 0.26, 0.055);
  group.add(railTop, railBot);

  enableShadows(group);
  return group;
}

/** Colonial Decorations (1x1 fine cell) */
export function buildDecoration(
  mats: SharedMaterials,
  kind: 'decor_lantern' | 'decor_flowerbed' | 'decor_flag' | 'decor_fence',
): THREE.Group {
  if (kind === 'decor_fence') return buildFence(mats);

  const group = new THREE.Group();
  addContactShadow(group, mats.shadowMat, 0.44);

  if (kind === 'decor_lantern') {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.2, 10), mats.stoneDark);
    base.position.y = 0.1;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 1.25, 8), mats.woodDark);
    pole.position.y = 0.8;
    const lamp = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), mats.lanternGlow);
    lamp.position.y = 1.48;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.14, 8), mats.brass);
    cap.position.y = 1.66;
    group.add(base, pole, lamp, cap);
  } else if (kind === 'decor_flowerbed') {
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.45, 0.18, 12), mats.stone);
    rim.position.y = 0.09;
    const dirt = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.17, 12), mats.soil);
    dirt.position.y = 0.115;
    group.add(rim, dirt);
    const colors = [0xe84a5f, 0xffd166, 0x9b5de5, 0xff8c42, 0xf15bb5];
    for (let i = 0; i < 5; i += 1) {
      const a = (i / 5) * Math.PI * 2;
      const flower = new THREE.Mesh(
        new THREE.SphereGeometry(0.1, 8, 8),
        new THREE.MeshStandardMaterial({ color: colors[i], roughness: 0.45 }),
      );
      flower.position.set(Math.cos(a) * 0.2, 0.28, Math.sin(a) * 0.2);
      group.add(flower);
    }
  } else {
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.22, 10), mats.stone);
    plinth.position.y = 0.11;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.055, 1.9, 8), mats.wood);
    mast.position.y = 1.14;
    const banner = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.42, 0.04), mats.roofRed);
    banner.name = 'swayCrown';
    banner.position.set(0.35, 1.84, 0);
    const crest = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), mats.gold);
    crest.position.y = 2.12;
    group.add(plinth, mast, banner, crest);
  }

  enableShadows(group);
  return group;
}

/** Build a 3D hologram preview mesh for placement mode */
export function buildGhostPreviewMesh(kind: EntityKind, mats: SharedMaterials): THREE.Group {
  let group: THREE.Group;
  switch (kind) {
    case 'plot':
      group = buildFarmPlot(mats);
      break;
    case 'lumberjack_hut':
      group = buildLumberjackHut(mats, []);
      break;
    case 'stonecutter_camp':
      group = buildStonecutterCamp(mats, []);
      break;
    case 'kitchen':
      group = buildKitchen(mats);
      break;
    default:
      group = buildFarmPlot(mats);
      break;
  }
  for (let i = group.children.length - 1; i >= 0; i -= 1) {
    const c = group.children[i] as THREE.Mesh;
    if (c.isMesh && c.geometry === shadowGeo) {
      group.remove(c);
    }
  }
  return group;
}

/** Dispatcher that builds the right 3D composite model for any MapEntity (with size, stored piles & queue ring!) */
/** Stable 32-bit hash of an entity id (FNV-1a) */
function hashEntityId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i += 1) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function isNaturalVariantKind(kind: string): boolean {
  return kind.startsWith('tree_') || kind.startsWith('rock_');
}

export function buildEntityMesh(
  entity: MapEntity,
  mats: SharedMaterials,
  now: number,
  queueRole?: 'lumberjack' | 'miner' | null,
): THREE.Group {
  const fp = getEffectiveFootprint(entity.kind, 0, entity.size);
  const size: ResourceSize = entity.size ?? 'medium';
  const idHash = hashEntityId(entity.id);
  const seed = (idHash % 997) + 1;
  let group: THREE.Group;

  if (isUnderConstruction(entity)) {
    group = buildScaffolding(mats, entity.buildStage ?? 0, entity.buildMaxStages ?? 3, fp.w, fp.d);
  } else {
    switch (entity.kind) {
      case 'tree_palm':
        group = buildPalmTree(mats, seed, size);
        break;
      case 'tree_oak':
        group = buildOakTree(mats, seed, size);
        break;
      case 'tree_pine':
        group = buildPineTree(mats, seed, size);
        break;
      case 'rock_boulder':
        group = buildRockBoulder(mats, false, seed, size);
        break;
      case 'rock_gold':
        group = buildRockBoulder(mats, true, seed, size);
        break;
      case 'plot': {
        let stage: 0 | 1 | 2 | 3 = 0;
        if (entity.cropId && entity.plantedAt) {
          const def = CROPS[entity.cropId];
          const progress = (now - entity.plantedAt) / (def.growDurationSec * 1000);
          stage = progress >= 1 ? 3 : progress >= 0.45 ? 2 : 1;
        }
        group = buildFarmPlot(mats, entity.cropId, stage);
        break;
      }
      case 'lumberjack_hut':
        group = buildLumberjackHut(mats, entity.storedItems ?? []);
        break;
      case 'stonecutter_camp':
        group = buildStonecutterCamp(mats, entity.storedItems ?? []);
        break;
      case 'kitchen': {
        const recipe = entity.cookRecipeId;
        const ready =
          recipe && entity.cookStartedAt
            ? now - entity.cookStartedAt >= RECIPES[recipe].cookSec * 1000
            : false;
        group = buildKitchen(
          mats,
          recipe ? (ready ? 'ready' : 'cooking') : 'idle',
          recipe ? RESOURCE_META[recipe].color : undefined,
        );
        break;
      }
    }
  }

  // Wild trees and rocks: each gets its own turn, size and a nudge off the grid so groves look grown, not planted
  if (!isUnderConstruction(entity) && isNaturalVariantKind(entity.kind)) {
    const inner = group;
    const r1 = ((idHash >>> 4) % 1000) / 1000;
    const r2 = ((idHash >>> 11) % 1000) / 1000;
    const r3 = ((idHash >>> 17) % 1000) / 1000;
    const r4 = ((idHash >>> 23) % 1000) / 1000;
    const reach = size === 'small' ? 0.22 : 0.3;
    inner.rotation.y = r1 * Math.PI * 2;
    inner.scale.multiplyScalar(0.88 + r2 * 0.24);
    inner.position.x += (r3 - 0.5) * 2 * reach;
    inner.position.z += (r4 - 0.5) * 2 * reach;
    group = new THREE.Group();
    group.add(inner);
  }

  // Tag ONLY real visible meshes (NEVER flat ground shadows!) with isVisual so pixel-exact clicks
  // hit exactly what the player sees and ground shadows never steal taps on adjacent objects!
  group.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      if (child.geometry === shadowGeo || child.material === mats.shadowMat) {
        child.userData.ignoreRaycast = true;
      } else {
        child.userData.entityId = entity.id;
        child.userData.isVisual = true;
      }
    }
  });

  if (queueRole) {
    const isStation = entity.kind === 'lumberjack_hut' || entity.kind === 'stonecutter_camp';
    const ringRadius = isStation ? 2.15 : size === 'small' ? 0.68 : size === 'large' ? 1.38 : 1.08;
    const ring = buildQueueRingMesh(mats, queueRole, ringRadius);
    ring.userData.ignoreRaycast = true;
    group.add(ring);
  }

  // Snug, category-accurate secondary hitbox (checked ONLY if pixel-exact visual mesh raycast missed):
  const isPlot = entity.kind === 'plot';
  const isStation = entity.kind === 'lumberjack_hut' || entity.kind === 'stonecutter_camp';

  let hitW: number;
  let hitH: number;
  let hitD: number;
  if (isPlot) {
    hitW = fp.w * TILE_SIZE * 0.96;
    hitH = 0.24;
    hitD = fp.d * TILE_SIZE * 0.96;
  } else if (isStation) {
    hitW = fp.w * TILE_SIZE * 0.94;
    hitH = 0.42;
    hitD = fp.d * TILE_SIZE * 0.94;
  } else {
    hitW = Math.max(0.68, fp.w * TILE_SIZE * 0.74);
    hitH = 0.65;
    hitD = Math.max(0.68, fp.d * TILE_SIZE * 0.74);
  }

  const hitbox = new THREE.Mesh(new THREE.BoxGeometry(hitW, hitH, hitD), invisibleHitMat);
  hitbox.position.y = hitH * 0.5;
  hitbox.userData.entityId = entity.id;
  hitbox.userData.isHitbox = true;
  hitbox.userData.noShadow = true;
  group.add(hitbox);

  group.userData.entityId = entity.id;
  return group;
}
