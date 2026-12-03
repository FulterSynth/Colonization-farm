import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createToonPost } from './toonPost';
import { getEffectiveFootprint, ISLANDS } from '../catalog';
import { colonyAudio } from '../audio';
import {
  canPlaceAt,
  getCropProgress,
  isCookReady,
  getStationQueue,
  getStationStoredItems,
  getWorkerRemainingMs,
  WORKER_HARVEST_DURATION_MS,
  isEntityOnLockedCliff,
  isStationFull,
  isUnderConstruction,
  isWorkerStation,
} from '../engine';
import {
  CLIFF_WALL_START,
  getCliffRockFactor,
  getIslandSquircleMetric,
  getSandFactor,
  getTerrainHeight,
  GRID_MAX,
  GRID_MIN,
  ISLAND_HALF_SPAN,
  isOnUpperCliff,
  TILE_SIZE,
} from '../terrain';
import {
  canWorkerReachEntity,
  buildCollisionGrid,
  findEntityApproachPoint,
  findFootprintApproachPoint,
  findNearestWalkableCell,
  findStrictEntityPath,
  findStrictWalkPath,
  findWalkPath,
  isCellWalkable,
  type WorldPoint,
} from '../pathfinding';
import type {
  ColonyState,
  EntityKind,
  GameFeedbackEvent,
  HeroQueuedTask,
  IslandMapState,
  ResourceSize,
  RotationStep,
} from '../types';
import {
  buildColonistMesh,
  buildEntityMesh,
  buildGhostPreviewMesh,
  createOrganicBlobGeo,
  createSharedMaterials,
  LOUNGER_LOCAL_X,
  LOUNGER_LOCAL_YAW,
  LOUNGER_LOCAL_Z,
  type SharedMaterials,
} from './models';
import { createIslandTextures, type IslandTextureSet } from './textures';

export interface FloatingPopup {
  id: string;
  screenX: number;
  screenY: number;
  text: string;
  tone: GameFeedbackEvent['tone'];
}

export interface QueueBadgeProjection {
  entityId: string;
  role: 'lumberjack' | 'miner';
  order: number;
  /** the helper is working on it right now */
  active: boolean;
  /** the helper cannot walk there (walled in) — it waits in the queue */
  blocked: boolean;
  hp: number;
  maxHp: number;
  size: ResourceSize;
  screenX: number;
  screenY: number;
}

/** Hit-points bar over a tree / rock that is damaged, being chopped or hovered */
export interface ResourceBarProjection {
  entityId: string;
  kind: 'tree' | 'rock';
  hp: number;
  maxHp: number;
  /** hits a helper still has ordered on it (all of its hp while it sits in a worker queue) */
  pending: number;
  /** 0..1 progress of the helper's current hit on it, 0 if none */
  progress: number;
  /** the player's order number for it, if ordered */
  order: number | null;
  /** a helper works on it right now on his own (not ordered) */
  auto: boolean;
  hovered: boolean;
  screenX: number;
  screenY: number;
}

export interface IslandViewportHandle {
  resetCamera: () => void;
  triggerFeedbackBurst: (events: GameFeedbackEvent[]) => void;
  enqueueHeroTask: (task: HeroQueuedTask) => void;
  clearHeroTasks: () => void;
  /** Projects a grid cell to viewport pixel coordinates (for flying reward icons) */
  projectGridToScreen: (gx: number, gz: number, lift?: number) => { x: number; y: number } | null;
}

interface IslandViewportProps {
  gameState: ColonyState;
  phase: 'title' | 'playing' | 'paused';
  buildModeKind: EntityKind | null;
  buildRotation: RotationStep;
  ignoreEntityId?: string | null;
  focusedStationId: string | null;
  suppressHeroWalk?: boolean;
  /** Blocks empty ground & upper-cliff clicks while a building/worker window is open */
  blockGroundClicks?: boolean;
  /** Blocks ALL canvas pointer/wheel interactions while a full modal dialog is open */
  blockAllCanvasClicks?: boolean;
  onRotateBuild: () => void;
  onEntityClick: (entityId: string) => void;
  onWorkerClick: (stationId: string) => void;
  onGroundClick?: () => void;
  onTileBuildClick: (gx: number, gz: number) => void;
  onHeroTaskArrive?: (task: HeroQueuedTask) => void;
  onLockedCliffClick: () => void;
  onPopupsSpawn?: (popups: FloatingPopup[]) => void;
  onQueueBadgesChange?: (badges: QueueBadgeProjection[]) => void;
  onResourceBarsChange?: (bars: ResourceBarProjection[]) => void;
}

const _vec3 = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();

// True Vizor isometric elevation angle (~35.26 deg) framed cleanly for the expanded island
const ISO_ELEVATION = Math.atan(Math.SQRT1_2);
/** How long one axe / pickaxe hit takes the hero */
const ISO_DISTANCE = 62;
const FRUSTUM_SIZE = 29.8;

interface Particle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
}

function entityWorldCenter(
  gx: number,
  gz: number,
  kind: EntityKind,
  rotation: RotationStep = 0,
  size?: ResourceSize,
): [number, number] {
  const { w, d } = getEffectiveFootprint(kind, rotation, size);
  return [(gx + (w - 1) * 0.5) * TILE_SIZE, (gz + (d - 1) * 0.5) * TILE_SIZE];
}

function worldToGrid(wx: number, wz: number): [number, number] {
  return [Math.round(wx / TILE_SIZE), Math.round(wz / TILE_SIZE)];
}

/**
 * Builds the enlarged Vizor "Зомбі Ферма" Starter Island terrain mesh:
 * - Lower island: spacious flat sunlit meadow & warm golden sand beach (accessible)
 * - Upper back section: steep craggy dark-slate rocky cliff rising sharply to a flat grassy
 *   cliff plateau ("ділянка землі на скелі", locked for now)
 */
function buildSculptedTerrainGeometry(grassHex: string, sandHex: string): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(54, 54, 124, 124);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const biomeWeights = new Float32Array(pos.count * 3);

  const grassBase = new THREE.Color(grassHex).lerp(new THREE.Color('#5f9c2c'), 0.28);
  const grassPlateau = new THREE.Color('#457f24');
  const grassSun = new THREE.Color('#aed24c');
  const sandWarm = new THREE.Color(sandHex).lerp(new THREE.Color('#e8ca74'), 0.35);
  const sandWet = new THREE.Color('#9c7b40');
  const cliffRockLight = new THREE.Color('#7d8379');
  const cliffRockDark = new THREE.Color('#4c524b');
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i += 1) {
    const wx = pos.getX(i);
    const wz = pos.getZ(i);
    const y = getTerrainHeight(wx, wz);
    pos.setY(i, y);

    const m = getIslandSquircleMetric(wx, wz);
    const sandF = getSandFactor(wx, wz);
    const rockF = getCliffRockFactor(wx, wz);

    const plateauBlend = Math.max(0, Math.min(1, (y - 2.0) / 0.95));
    const sunPatch = Math.sin(wx * 0.38 + 0.5) * Math.cos(wz * 0.38 - 0.3) * 0.5 + 0.5;
    tmp.copy(grassBase).lerp(grassSun, sunPatch * 0.34).lerp(grassPlateau, plateauBlend * 0.38);

    if (rockF > 0.02) {
      const strata = Math.sin(y * 5.6 + wx * 0.6 - wz * 0.5) * 0.5 + 0.5;
      const cliffShade = cliffRockDark.clone().lerp(cliffRockLight, strata * 0.65 + 0.18);
      tmp.lerp(cliffShade, Math.min(1, rockF * 1.05));
    }

    tmp.lerp(sandWarm, sandF);

    let wetF = 0;
    if (m > 1.05 && rockF < 0.35) {
      wetF = Math.min(1, (m - 1.05) / 0.32);
      tmp.lerp(sandWet, wetF);
    }

    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;

    biomeWeights[i * 3] = sandF;
    biomeWeights[i * 3 + 1] = rockF;
    biomeWeights[i * 3 + 2] = wetF;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('biomeWeights', new THREE.BufferAttribute(biomeWeights, 3));
  geo.computeVertexNormals();
  return geo;
}

/** Organic rounded-square soft-feathered coastal surf shader ribbon hugging the sculpted shoreline */
function buildCoastalFoamMesh(sharedUniforms: { uTime: { value: number } }): THREE.Mesh {
  const segs = 128;
  const innerPts: THREE.Vector3[] = [];
  const midPts: THREE.Vector3[] = [];
  const outerPts: THREE.Vector3[] = [];
  const angles: number[] = [];

  for (let i = 0; i <= segs; i += 1) {
    const a = (i / segs) * Math.PI * 2;
    angles.push(a);
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    // Binary-search exact shoreline radius where terrain meets sea level (-0.56)
    let lo = 14.0;
    let hi = 28.5;
    for (let it = 0; it < 14; it += 1) {
      const mid = (lo + hi) * 0.5;
      if (getTerrainHeight(ca * mid, sa * mid) > -0.56) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    const shoreR = (lo + hi) * 0.5;
    const rIn = shoreR - 0.16;
    const rMid = shoreR + 0.18;
    const rOut = shoreR + 0.84;
    // Sit cleanly above wave crests (-0.36) with polygonOffset so foam NEVER clips or Z-fights!
    innerPts.push(new THREE.Vector3(ca * rIn, -0.36, sa * rIn));
    midPts.push(new THREE.Vector3(ca * rMid, -0.36, sa * rMid));
    outerPts.push(new THREE.Vector3(ca * rOut, -0.36, sa * rOut));
  }

  const verts: number[] = [];
  const alphas: number[] = [];
  const uCoords: number[] = [];

  const pushTri = (
    p0: THREE.Vector3,
    a0: number,
    u0: number,
    p1: THREE.Vector3,
    a1: number,
    u1: number,
    p2: THREE.Vector3,
    a2: number,
    u2: number,
  ) => {
    verts.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
    alphas.push(a0, a1, a2);
    uCoords.push(u0, u1, u2);
  };

  for (let i = 0; i < segs; i += 1) {
    const u0 = angles[i];
    const u1 = angles[i + 1];
    // Inner feathered ramp (0.0 -> 0.68)
    pushTri(innerPts[i], 0.0, u0, midPts[i], 0.68, u0, innerPts[i + 1], 0.0, u1);
    pushTri(midPts[i], 0.68, u0, midPts[i + 1], 0.68, u1, innerPts[i + 1], 0.0, u1);
    // Outer feathered ramp (0.68 -> 0.0)
    pushTri(midPts[i], 0.68, u0, outerPts[i], 0.0, u0, midPts[i + 1], 0.68, u1);
    pushTri(outerPts[i], 0.0, u0, outerPts[i + 1], 0.0, u1, midPts[i + 1], 0.68, u1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('aAlpha', new THREE.Float32BufferAttribute(alphas, 1));
  geo.setAttribute('aAngle', new THREE.Float32BufferAttribute(uCoords, 1));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: sharedUniforms.uTime,
    },
    vertexShader: `
      attribute float aAlpha;
      attribute float aAngle;
      uniform float uTime;
      varying float vAlpha;
      varying float vAngle;
      void main() {
        vAlpha = aAlpha;
        vAngle = aAngle;
        vec3 pos = position;
        float breathe = sin(aAngle * 7.0 + uTime * 1.9) * 0.06;
        pos.x *= 1.0 + breathe * 0.05;
        pos.z *= 1.0 + breathe * 0.05;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying float vAlpha;
      varying float vAngle;
      void main() {
        float ripple = 0.78 + 0.22 * sin(vAngle * 14.0 - uTime * 2.4);
        float alpha = vAlpha * ripple;
        vec3 col = mix(vec3(0.76, 0.96, 1.0), vec3(0.97, 0.99, 1.0), smoothstep(0.25, 0.68, vAlpha));
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  return new THREE.Mesh(geo, mat);
}

export const IslandViewport = forwardRef<IslandViewportHandle, IslandViewportProps>(
  function IslandViewport(
    {
      gameState,
      phase,
      buildModeKind,
      buildRotation,
      ignoreEntityId = null,
      focusedStationId,
      suppressHeroWalk = false,
      blockGroundClicks = false,
      blockAllCanvasClicks = false,
      onRotateBuild,
      onEntityClick,
      onWorkerClick,
      onGroundClick,
      onTileBuildClick,
      onHeroTaskArrive,
      onLockedCliffClick,
      onPopupsSpawn,
      onQueueBadgesChange,
      onResourceBarsChange,
    },
    ref,
  ) {
    const mountRef = useRef<HTMLDivElement | null>(null);

    const stateRef = useRef(gameState);
    stateRef.current = gameState;
    const phaseRef = useRef(phase);
    phaseRef.current = phase;
    const buildModeRef = useRef(buildModeKind);
    buildModeRef.current = buildModeKind;
    const buildRotRef = useRef(buildRotation);
    buildRotRef.current = buildRotation;
    const ignoreEntityRef = useRef(ignoreEntityId);
    ignoreEntityRef.current = ignoreEntityId;
    const focusedStationRef = useRef(focusedStationId);
    focusedStationRef.current = focusedStationId;
    const suppressHeroRef = useRef(suppressHeroWalk);
    suppressHeroRef.current = suppressHeroWalk;
    const blockGroundRef = useRef(blockGroundClicks);
    blockGroundRef.current = blockGroundClicks;
    const blockAllCanvasRef = useRef(blockAllCanvasClicks);
    blockAllCanvasRef.current = blockAllCanvasClicks;
    const callbacksRef = useRef({
      onRotateBuild,
      onEntityClick,
      onWorkerClick,
      onGroundClick,
      onTileBuildClick,
      onHeroTaskArrive,
      onLockedCliffClick,
      onPopupsSpawn,
      onQueueBadgesChange,
      onResourceBarsChange,
    });
    callbacksRef.current = {
      onRotateBuild,
      onEntityClick,
      onWorkerClick,
      onGroundClick,
      onTileBuildClick,
      onHeroTaskArrive,
      onLockedCliffClick,
      onPopupsSpawn,
      onQueueBadgesChange,
      onResourceBarsChange,
    };

    const apiRef = useRef<{
      resetCamera: () => void;
      triggerBurst: (events: GameFeedbackEvent[]) => void;
      enqueueHeroTask: (task: HeroQueuedTask) => void;
      clearHeroTasks: () => void;
      syncEntities: () => void;
      syncIslandPalette: () => void;
      syncBuildGhost: () => void;
      projectGrid: (gx: number, gz: number, lift?: number) => { x: number; y: number } | null;
    } | null>(null);

    useImperativeHandle(ref, () => ({
      resetCamera: () => apiRef.current?.resetCamera(),
      triggerFeedbackBurst: (events) => apiRef.current?.triggerBurst(events),
      enqueueHeroTask: (task) => apiRef.current?.enqueueHeroTask(task),
      clearHeroTasks: () => apiRef.current?.clearHeroTasks(),
      projectGridToScreen: (gx, gz, lift) => apiRef.current?.projectGrid(gx, gz, lift) ?? null,
    }));

    useEffect(() => {
      apiRef.current?.syncIslandPalette();
      apiRef.current?.syncEntities();
    }, [gameState, focusedStationId]);

    useEffect(() => {
      apiRef.current?.syncBuildGhost();
    }, [buildModeKind, buildRotation, ignoreEntityId]);

    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const isSoftwareGl = (() => {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      })();

      const isMobileDevice =
        typeof window !== 'undefined' &&
        (window.matchMedia?.('(pointer: coarse)').matches ||
          /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent));

      const width = container.clientWidth || window.innerWidth;
      const height = container.clientHeight || window.innerHeight;
      const aspect = width / Math.max(1, height);

      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      // Neutral tone mapping keeps saturated "toy" colours instead of ACES' filmic desaturation
      renderer.toneMapping = THREE.NeutralToneMapping;
      renderer.toneMappingExposure = 1.0;
      renderer.setPixelRatio(
        isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, isMobileDevice ? 1.5 : 2),
      );
      renderer.setSize(width, height);
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = isMobileDevice ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
      container.innerHTML = '';
      container.appendChild(renderer.domElement);
      // Ink outlines + warm grade give every model one hand-painted look
      const toonPost = createToonPost(renderer, { multisample: !isSoftwareGl });

      const scene = new THREE.Scene();
      const initialIslandDef = ISLANDS[stateRef.current.activeIsland];
      scene.background = new THREE.Color(initialIslandDef.waterHex);
      scene.fog = null;

      const pmrem = new THREE.PMREMGenerator(renderer);
      const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTex;
      scene.environmentIntensity = 0.58;
      pmrem.dispose();

      // True Isometric Orthographic Camera — balanced near/far planes for mobile depth precision & full zoom-out
      const camera = new THREE.OrthographicCamera(
        (-FRUSTUM_SIZE * aspect) / 2,
        (FRUSTUM_SIZE * aspect) / 2,
        FRUSTUM_SIZE / 2,
        -FRUSTUM_SIZE / 2,
        -45,
        220,
      );
      const camTarget = new THREE.Vector3(0, 0.45, 0.5);
      const camTargetGoal = new THREE.Vector3(0, 0.45, 0.5);
      let camAzimuth = Math.PI / 4;
      let camAzimuthGoal = Math.PI / 4;
      let camZoom = 1.0;
      let camZoomGoal = 1.0;
      camera.zoom = camZoom;
      camera.updateProjectionMatrix();

      // Rich sunlit Vizor storybook daylight lighting
      const hemi = new THREE.HemisphereLight(0xd2f1ff, 0x4f7a2a, 0.8);
      scene.add(hemi);

      const sun = new THREE.DirectionalLight(0xfff0c4, 1.75);
      sun.position.set(22, 34, 16);
      if (!isSoftwareGl) {
        sun.castShadow = true;
        const shadowRes = isMobileDevice ? 768 : 1024;
        sun.shadow.mapSize.set(shadowRes, shadowRes);
        sun.shadow.camera.left = -32;
        sun.shadow.camera.right = 32;
        sun.shadow.camera.top = 32;
        sun.shadow.camera.bottom = -32;
        sun.shadow.camera.near = 4;
        sun.shadow.camera.far = 92;
        sun.shadow.bias = -0.0005;
        sun.shadow.normalBias = 0.025;
      }
      scene.add(sun);

      const rim = new THREE.DirectionalLight(0x66c6f0, 0.44);
      rim.position.set(-22, 16, -20);
      scene.add(rim);

      const maxAniso = Math.min(renderer.capabilities.getMaxAnisotropy(), isMobileDevice ? 4 : 8);
      const shaderUniforms = { uTime: { value: 0 } };
      let currentIslandId = stateRef.current.activeIsland;
      let textures: IslandTextureSet = createIslandTextures(
        maxAniso,
        initialIslandDef.grassHex,
        initialIslandDef.sandHex,
      );
      let mats: SharedMaterials = createSharedMaterials(textures, shaderUniforms);

      // --- Stylized Mobile-Friendly Vizor Tropical Ocean Shader ---
      const oceanGeo = new THREE.PlaneGeometry(360, 360, 48, 48);
      oceanGeo.rotateX(-Math.PI / 2);
      const oceanMat = new THREE.MeshStandardMaterial({
        map: textures.waterMap,
        color: new THREE.Color(initialIslandDef.waterHex).multiplyScalar(0.88),
        roughness: 0.24,
        metalness: 0.06,
      });
      oceanMat.customProgramCacheKey = () => 'vizor-tropical-ocean-v1';
      oceanMat.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = shaderUniforms.uTime;
        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            `#include <common>
             uniform float uTime;
             varying vec3 vOceanWorldPos;
             varying float vWaveCrest;`,
          )
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
             float w1 = sin(position.x * 0.2 + uTime * 1.25) * 0.075;
             float w2 = cos(position.z * 0.22 + uTime * 1.05) * 0.06;
             transformed.y += w1 + w2;
             vWaveCrest = w1 + w2;
             vOceanWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
          );
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
             uniform float uTime;
             varying vec3 vOceanWorldPos;
             varying float vWaveCrest;`,
          )
          .replace(
            '#include <map_fragment>',
            `#ifdef USE_MAP
               vec2 uvA = vOceanWorldPos.xz * 0.062 + vec2(uTime * 0.016, uTime * 0.011);
               vec2 uvB = vOceanWorldPos.xz * 0.092 - vec2(uTime * 0.013, -uTime * 0.017);
               vec3 cA = texture2D(map, uvA).rgb;
               vec3 cB = texture2D(map, uvB).rgb;
               vec3 caustic = (cA + cB) * 0.52;

               vec2 sq = abs(vOceanWorldPos.xz) / ${ISLAND_HALF_SPAN.toFixed(1)};
               float squircleM = pow(sq.x, 4.0) + pow(sq.y, 4.0);
               float shallow = 1.0 - smoothstep(0.95, 2.35, squircleM);
               float surfEdge = 1.0 - smoothstep(0.92, 1.32, squircleM);

               vec3 shallowCol = vec3(0.11, 0.72, 0.80);
               vec3 waterBase = mix(diffuseColor.rgb, shallowCol, shallow * 0.76);

               float shimmer = smoothstep(0.58, 0.92, max(cA.b, cB.b)) * (0.14 + shallow * 0.22);
               float crestGlint = smoothstep(0.04, 0.12, vWaveCrest) * 0.09;
               float lapWave = sin(squircleM * 16.0 - uTime * 2.1) * 0.5 + 0.5;
               float shoreFoam = surfEdge * smoothstep(0.56, 0.92, lapWave) * 0.32;

               diffuseColor.rgb = waterBase * (0.76 + caustic * 0.38)
                 + vec3(0.42, 0.88, 0.96) * (shimmer + crestGlint)
                 + vec3(0.92, 0.98, 1.0) * shoreFoam;
             #endif`,
          );
      };
      const ocean = new THREE.Mesh(oceanGeo, oceanMat);
      ocean.position.y = -0.6;
      ocean.receiveShadow = true;
      scene.add(ocean);

      // --- Tri-Biome Seamless World-Space Terrain Shader (Grass + Sand + Vertical-Triplanar Cliff + Sun Dapple) ---
      const terrainUniforms = {
        uTime: shaderUniforms.uTime,
        uGrassMap: { value: textures.grassMap },
        uSandMap: { value: textures.sandMap },
        uCliffMap: { value: textures.cliffMap },
      };
      const terrainMat = new THREE.MeshStandardMaterial({
        map: textures.grassMap,
        bumpMap: textures.grassBump,
        bumpScale: 0.065,
        vertexColors: true,
        roughness: 0.84,
        metalness: 0.02,
      });
      terrainMat.customProgramCacheKey = () => 'vizor-tribiome-terrain-v1';
      terrainMat.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = terrainUniforms.uTime;
        shader.uniforms.uGrassMap = terrainUniforms.uGrassMap;
        shader.uniforms.uSandMap = terrainUniforms.uSandMap;
        shader.uniforms.uCliffMap = terrainUniforms.uCliffMap;
        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            `#include <common>
             attribute vec3 biomeWeights;
             varying vec3 vBiomeWeights;
             varying vec3 vTerrainWorldPos;`,
          )
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
             vBiomeWeights = biomeWeights;
             vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
          );
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
             uniform sampler2D uGrassMap;
             uniform sampler2D uSandMap;
             uniform sampler2D uCliffMap;
             uniform float uTime;
             varying vec3 vBiomeWeights;
             varying vec3 vTerrainWorldPos;`,
          )
          .replace(
            '#include <map_fragment>',
            `vec2 grassUv = vTerrainWorldPos.xz * 0.24;
             vec2 sandUv = vTerrainWorldPos.xz * 0.22;
             vec2 cliffUv = vec2((vTerrainWorldPos.x + vTerrainWorldPos.z) * 0.22, vTerrainWorldPos.y * 0.34);
             vec3 grassTex = texture2D(uGrassMap, grassUv).rgb;
             vec3 sandTex = texture2D(uSandMap, sandUv).rgb;
             vec3 cliffTex = texture2D(uCliffMap, cliffUv).rgb;

             float wSand = clamp(vBiomeWeights.x, 0.0, 1.0);
             float wRock = clamp(vBiomeWeights.y, 0.0, 1.0);
             float wWet = clamp(vBiomeWeights.z, 0.0, 1.0);

             vec3 terrainTex = mix(grassTex, cliffTex, smoothstep(0.06, 0.62, wRock));
             terrainTex = mix(terrainTex, sandTex, smoothstep(0.08, 0.70, wSand));
             terrainTex = mix(vec3(1.0), terrainTex * 1.18, 0.76);

             float sunDapple = sin(vTerrainWorldPos.x * 0.14 + uTime * 0.26)
               * cos(vTerrainWorldPos.z * 0.13 - uTime * 0.20);
             terrainTex *= (1.0 + sunDapple * 0.042);
             terrainTex *= mix(1.0, 0.87, wWet);
             diffuseColor.rgb *= terrainTex;`,
          )
          .replace(
            '#include <roughnessmap_fragment>',
            `#include <roughnessmap_fragment>
             roughnessFactor = mix(roughnessFactor, 0.36, clamp(vBiomeWeights.z, 0.0, 1.0));`,
          );
      };
      let terrainGeo = buildSculptedTerrainGeometry(initialIslandDef.grassHex, initialIslandDef.sandHex);
      const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
      terrainMesh.receiveShadow = true;
      scene.add(terrainMesh);

      const foamRing = buildCoastalFoamMesh(shaderUniforms);
      scene.add(foamRing);

      // Smooth sculpted stratified mossy slate cliffs wrapped continuously around the ENTIRE elevated plateau!
      const cliffWallProps = new THREE.Group();
      const cliffStoneAltMat = new THREE.MeshStandardMaterial({
        map: textures.cliffMap,
        bumpMap: textures.cliffBump,
        bumpScale: 0.075,
        color: 0xa4aca0,
        roughness: 0.88,
        metalness: 0.02,
      });

      const addCliffBoulder = (
        wx: number,
        wz: number,
        baseY: number,
        rad: number,
        seed: number,
        altMat: boolean,
        mossOffsetX: number,
        mossOffsetZ: number,
        withFlower: boolean,
        flowerRed: boolean,
      ) => {
        const cragMesh = new THREE.Mesh(
          createOrganicBlobGeo(rad, seed, 0.2, 1.18),
          altMat ? mats.cliffRock : cliffStoneAltMat,
        );
        cragMesh.position.set(wx, baseY, wz);
        cragMesh.scale.set(1.26, 1.38, 1.18);
        cragMesh.rotation.set(0.08, seed * 0.65, 0.1);
        cliffWallProps.add(cragMesh);

        const mossCap = new THREE.Mesh(
          createOrganicBlobGeo(0.5 + (seed % 4) * 0.055, seed + 4, 0.14, 0.44),
          seed % 2 === 0 ? mats.foliageBright : mats.foliagePalm,
        );
        mossCap.position.set(wx + mossOffsetX, baseY + rad * 1.06, wz + mossOffsetZ);
        mossCap.scale.set(1.48, 1.0, 1.26);
        cliffWallProps.add(mossCap);

        if (withFlower) {
          const flower = new THREE.Mesh(
            new THREE.SphereGeometry(0.11, 8, 8),
            flowerRed ? mats.berryRed : mats.sleepBlue,
          );
          flower.position.set(wx + mossOffsetX * 0.75, baseY + rad * 1.24, wz + mossOffsetZ * 0.75);
          cliffWallProps.add(flower);
        }
      };

      // 1. Front diagonal cliff wall facing the sunlit lower island
      let frontIdx = 0;
      for (let perp = -27.0; perp <= 27.0; perp += 1.48) {
        const crag = Math.sin(perp * 0.34 + 0.5) * 0.68 + Math.cos(perp * 0.7 - 0.3) * 0.26;
        const sumNeg = CLIFF_WALL_START + 0.72 - crag;
        const wx = (-sumNeg + perp) * 0.5;
        const wz = (-sumNeg - perp) * 0.5;
        if (getIslandSquircleMetric(wx, wz) > 1.02) continue;
        frontIdx += 1;
        const baseY = getTerrainHeight(wx, wz) - 0.08;
        const rad = 1.02 + Math.abs(Math.sin(perp * 2.1)) * 0.34;
        addCliffBoulder(
          wx,
          wz,
          baseY,
          rad,
          frontIdx + 1,
          frontIdx % 2 === 0,
          -0.24,
          -0.24,
          frontIdx % 3 === 0,
          perp > 0,
        );
      }

      // 2. Wrap the ENTIRE outer perimeter of the elevated plateau (left shoulder, back crest, right shoulder)
      const HALF_SPAN = ISLAND_HALF_SPAN;
      const RIM_METRIC = 0.87;
      let prevRimX = 1e9;
      let prevRimZ = 1e9;
      let rimIdx = 0;
      const RIM_STEPS = 160;
      for (let i = 0; i < RIM_STEPS; i += 1) {
        const theta = (i / RIM_STEPS) * Math.PI * 2;
        const cx = Math.cos(theta);
        const cz = Math.sin(theta);
        const denom = Math.pow(Math.abs(cx), 4) + Math.pow(Math.abs(cz), 4);
        const r = HALF_SPAN * Math.pow(RIM_METRIC / Math.max(0.0001, denom), 0.25);
        const wx = r * cx;
        const wz = r * cz;

        // Only along the elevated plateau section (including corners meeting the front wall)
        const diag = -(wx + wz);
        const perp = wx - wz;
        const crag = Math.sin(perp * 0.36 + 0.5) * 0.72 + Math.cos(perp * 0.74 - 0.3) * 0.28;
        if (diag + crag < CLIFF_WALL_START - 0.2) continue;

        const dist = Math.hypot(wx - prevRimX, wz - prevRimZ);
        if (dist < 1.52) continue;
        prevRimX = wx;
        prevRimZ = wz;
        rimIdx += 1;

        // Place main cliff bastion slightly outward on the steep shoulder, rising right up to the plateau lip
        const outX = wx * 1.045;
        const outZ = wz * 1.045;
        const rad = 1.15 + Math.abs(Math.sin(theta * 9.0 + 0.4)) * 0.34;
        const baseY = 1.48 + Math.sin(theta * 7.0) * 0.14;
        // Inward vector toward plateau center so moss cushions hug the grassy cliff edge
        const inLen = Math.hypot(wx, wz) || 1;
        const mossOffX = (-wx / inLen) * 0.48;
        const mossOffZ = (-wz / inLen) * 0.48;

        addCliffBoulder(
          outX,
          outZ,
          baseY,
          rad,
          rimIdx * 7 + 19,
          rimIdx % 2 === 0,
          mossOffX,
          mossOffZ,
          rimIdx % 3 === 0,
          rimIdx % 2 === 0,
        );

        // Lower supporting sea-cliff rock tier beneath the shoulder so the cliff meets the water solidly
        const footRock = new THREE.Mesh(
          createOrganicBlobGeo(rad * 0.96, rimIdx * 5 + 3, 0.22, 1.05),
          rimIdx % 2 === 1 ? mats.cliffRock : cliffStoneAltMat,
        );
        footRock.position.set(wx * 1.08, 0.18, wz * 1.08);
        footRock.scale.set(1.22, 1.18, 1.22);
        footRock.rotation.y = theta * 1.7;
        cliffWallProps.add(footRock);
      }

      scene.add(cliffWallProps);

      // --- Dynamic Entity Container ---
      const entityRoot = new THREE.Group();
      scene.add(entityRoot);

      const entityMeshMap = new Map<string, { group: THREE.Group; signature: string; wobble: number; hitFlash: number }>();
      let entityVisualMeshes: THREE.Object3D[] = [];
      let entityHitboxes: THREE.Object3D[] = [];
      let entitiesSyncedOnce = false;
      /** Felled trees toppling over / broken rocks crumbling, played out before they vanish */
      const dyingMeshes: Array<{ group: THREE.Group; kind: 'tree' | 'rock'; t: number; dir: number }> = [];
      function animateDying(dt: number): void {
        for (let i = dyingMeshes.length - 1; i >= 0; i -= 1) {
          const d = dyingMeshes[i];
          d.t += dt;
          if (d.kind === 'tree') {
            // Lean, then crash down with a little bounce, then sink away
            const fall = Math.min(1, d.t / 0.7);
            const eased = fall * fall;
            const bounce = d.t > 0.7 && d.t < 0.95 ? Math.sin(((d.t - 0.7) / 0.25) * Math.PI) * 0.12 : 0;
            d.group.rotation.z = d.dir * (eased * (Math.PI / 2 - 0.12) - bounce);
            if (d.t > 1.0) d.group.scale.setScalar(Math.max(0.001, 1 - (d.t - 1.0) / 0.35));
            if (d.t >= 1.35) {
              entityRoot.remove(d.group);
              dyingMeshes.splice(i, 1);
            }
          } else {
            // Rocks squash flat and pop away
            const k = Math.min(1, d.t / 0.35);
            d.group.scale.set(1 + k * 0.35, Math.max(0.001, 1 - k), 1 + k * 0.35);
            if (d.t >= 0.35) {
              entityRoot.remove(d.group);
              dyingMeshes.splice(i, 1);
            }
          }
        }
      }

      // --- Hover highlight (glowing pulse on the object under the cursor) ---
      const highlightCache = new Map<THREE.Material, THREE.MeshStandardMaterial>();
      const highlightSwaps: Array<{ mesh: THREE.Mesh; orig: THREE.Material }> = [];
      let hoveredEntityId: string | null = null;
      let hoveredGroup: THREE.Group | null = null;
      function clearHighlight() {
        for (const sw of highlightSwaps) sw.mesh.material = sw.orig;
        highlightSwaps.length = 0;
        hoveredGroup = null;
      }
      function applyHighlight(group: THREE.Group) {
        clearHighlight();
        group.traverse((child) => {
          const m = child as THREE.Mesh;
          if (!m.isMesh || m.userData.isHitbox || Array.isArray(m.material)) return;
          const orig = m.material as THREE.Material;
          if (!(orig as THREE.MeshStandardMaterial).isMeshStandardMaterial) return;
          let hl = highlightCache.get(orig);
          if (!hl) {
            hl = (orig as THREE.MeshStandardMaterial).clone();
            // keep custom shader tweaks (e.g. foliage wind sway) on the glowing copy
            hl.onBeforeCompile = orig.onBeforeCompile;
            hl.customProgramCacheKey = orig.customProgramCacheKey.bind(orig);
            hl.emissive = new THREE.Color(0xffc94a);
            hl.emissiveIntensity = 0.15;
            highlightCache.set(orig, hl);
          }
          highlightSwaps.push({ mesh: m, orig });
          m.material = hl;
        });
        hoveredGroup = group;
      }
      function setHoveredEntity(id: string | null) {
        if (id === hoveredEntityId && (!id || entityMeshMap.get(id)?.group === hoveredGroup)) return;
        hoveredEntityId = id;
        const rec = id ? entityMeshMap.get(id) : undefined;
        if (rec) applyHighlight(rec.group);
        else clearHighlight();
      }

      // Hero Colonist standing on open lower clearing near Colony Hall (A* collision-avoiding walk & walk-before-action!)
      // Cartoon life for every colonist: blinking eyes and a bobbling big head
      const lively: Array<{ root: THREE.Object3D; eyes: THREE.Object3D | undefined; head: THREE.Object3D | undefined; seed: number }> = [];
      function makeLively(mesh: THREE.Object3D): void {
        lively.push({
          root: mesh,
          eyes: mesh.getObjectByName('blinkEyes'),
          head: mesh.getObjectByName('headGroup'),
          seed: Math.random() * 10,
        });
      }
      function animateLively(t: number): void {
        for (let i = lively.length - 1; i >= 0; i -= 1) {
          const l = lively[i];
          if (l.root !== heroMesh && !l.root.parent) {
            lively.splice(i, 1);
            continue;
          }
          const period = 3.1 + (l.seed % 1.7);
          const ph = (t + l.seed) % period;
          if (l.eyes) l.eyes.scale.y = ph < 0.12 ? 0.12 : 1;
          if (l.head) {
            l.head.rotation.z = Math.sin(t * 1.7 + l.seed) * 0.06;
            l.head.rotation.x = (l.head.userData.baseTiltX ?? 0) + Math.sin(t * 1.3 + l.seed * 2) * 0.035;
          }
        }
      }

      const heroMesh = buildColonistMesh(mats, 'hero');
      heroMesh.position.set(1.2, getTerrainHeight(1.2, 4.2), 4.2);
      scene.add(heroMesh);
      makeLively(heroMesh);
      let heroDanceTimer = 0;
      let lastSeenLevel: number | null = null;
      let danceOwed = false;
      let danceClearFor = 0;
      let heroWaypoints: WorldPoint[] = [];
      let heroTaskQueue: HeroQueuedTask[] = [];
      let heroActiveTask: HeroQueuedTask | null = null;
      let heroActionPhase: 'idle' | 'walking' | 'acting' = 'idle';
      let heroActionTimer = 0;
      let heroWalkPhase = 0;

      // Subtle golden ground destination ring when player clicks to walk (polygonOffset prevents Z-fighting)
      const walkMarkerMat = new THREE.MeshBasicMaterial({
        color: 0xffe478,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const walkMarker = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.42, 24), walkMarkerMat);
      walkMarker.rotation.x = -Math.PI / 2;
      walkMarker.visible = false;
      scene.add(walkMarker);
      let walkMarkerTimer = 0;

      // Glowing pending-action beacon showing where the Hero is currently walking to work!
      const actionBeaconMat = new THREE.MeshBasicMaterial({
        color: 0x52ff8b,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const actionBeacon = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.56, 28), actionBeaconMat);
      actionBeacon.rotation.x = -Math.PI / 2;
      actionBeacon.visible = false;
      scene.add(actionBeacon);

      function startNextHeroTask(): void {
        const island = stateRef.current.islands[stateRef.current.activeIsland];
        while (heroTaskQueue.length > 0) {
          const next = heroTaskQueue.shift()!;
          let goalPt: WorldPoint = { x: next.targetX, z: next.targetZ };
          let strictWaypoints: WorldPoint[] = [];
          let isReachable = true;

          if (next.targetEntityId) {
            const targetEnt = island.entities.find((e) => e.id === next.targetEntityId);
            if (!targetEnt) continue;
            const strict = findStrictEntityPath(
              island,
              heroMesh.position.x,
              heroMesh.position.z,
              targetEnt,
            );
            if (!strict.reached || !strict.approach) {
              isReachable = false;
            } else {
              goalPt = strict.approach;
              strictWaypoints = strict.waypoints;
            }
          } else {
            if (
              !next.standOnTarget &&
              next.buildKind &&
              typeof next.gx === 'number' &&
              typeof next.gz === 'number'
            ) {
              goalPt = findFootprintApproachPoint(
                island,
                next.gx,
                next.gz,
                next.buildKind,
                next.rotation ?? 0,
                heroMesh.position.x,
                heroMesh.position.z,
              );
            }
            const strict = findStrictWalkPath(
              island,
              heroMesh.position.x,
              heroMesh.position.z,
              goalPt.x,
              goalPt.z,
            );
            isReachable = strict.reached;
            strictWaypoints = strict.waypoints;
          }

          if (!isReachable) {
            // Never allow Hero to walk through solid buildings, trees, rocks, or cliffs!
            continue;
          }

          heroActiveTask = next;
          const distNow = Math.hypot(goalPt.x - heroMesh.position.x, goalPt.z - heroMesh.position.z);
          actionBeacon.position.set(
            next.targetX,
            getTerrainHeight(next.targetX, next.targetZ) + 0.08,
            next.targetZ,
          );
          actionBeacon.visible = true;

          if (distNow <= 0.42) {
            heroWaypoints = [];
            heroActionPhase = 'acting';
            heroActionTimer = 0;
          } else {
            heroWaypoints = strictWaypoints;
            heroActionPhase = heroWaypoints.length > 0 ? 'walking' : 'acting';
            heroActionTimer = 0;
          }
          return;
        }
        heroActiveTask = null;
        heroActionPhase = 'idle';
        actionBeacon.visible = false;
      }

      function enqueueHeroTask(task: HeroQueuedTask): void {
        // Avoid duplicate queueing for the exact same entity or build tile
        const already =
          (heroActiveTask &&
            ((task.targetEntityId && heroActiveTask.targetEntityId === task.targetEntityId) ||
              (typeof task.gx === 'number' &&
                heroActiveTask.gx === task.gx &&
                heroActiveTask.gz === task.gz &&
                heroActiveTask.actionKind === task.actionKind))) ||
          heroTaskQueue.some(
            (q) =>
              (task.targetEntityId && q.targetEntityId === task.targetEntityId) ||
              (typeof task.gx === 'number' &&
                q.gx === task.gx &&
                q.gz === task.gz &&
                q.actionKind === task.actionKind),
          );
        if (already) return;
        heroTaskQueue.push(task);
        if (!heroActiveTask) {
          startNextHeroTask();
        }
      }

      function clearHeroTasks(): void {
        heroTaskQueue = [];
        heroActiveTask = null;
        heroActionPhase = 'idle';
        heroActionTimer = 0;
        actionBeacon.visible = false;
      }

      type WorkerAnimPhase =
        | 'idle'
        | 'walk_to_target'
        | 'harvesting'
        | 'walk_back_carry'
        | 'deliver_pause'
        | 'resting_lounger';
      interface WorkerVisual {
        id: string;
        role: 'lumberjack' | 'miner';
        mesh: THREE.Group;
        homeX: number;
        homeZ: number;
        loungerX: number;
        loungerZ: number;
        loungerYaw: number;
        state: WorkerAnimPhase;
        targetEntityId: string | null;
        targetX: number;
        targetZ: number;
        standX: number;
        standZ: number;
        waypoints: WorldPoint[];
        timer: number;
        hitStep: number;
        walkPhase: number;
        lastSeenWorkAt: number;
        /** target he could not find a path to, and when to try again (no path search every frame) */
        failedTargetId?: string | null;
        retryAt?: number;
      }
      const workersGroup = new THREE.Group();
      scene.add(workersGroup);
      let workerVisuals: WorkerVisual[] = [];
      let workerVisualMeshes: THREE.Object3D[] = [];
      let workerHitboxes: THREE.Object3D[] = [];
      const workerHitMat = new THREE.MeshBasicMaterial({ visible: false });

      /** Immediately seats and reclines the worker snugly on their 3D beach lounger ("шезлонг") */
      function applyLoungerRestPose(w: WorkerVisual, animTime: number): void {
        const wBody = w.mesh.getObjectByName('actorBody');
        const wUpper = w.mesh.getObjectByName('upperBody');
        const wLeftLeg = w.mesh.getObjectByName('leftLegPivot');
        const wRightLeg = w.mesh.getObjectByName('rightLegPivot');
        const wLeftArm = w.mesh.getObjectByName('leftArmPivot');
        const wToolArm = w.mesh.getObjectByName('toolArm');
        const wTool = w.mesh.getObjectByName('workerTool');
        const wCarried = w.mesh.getObjectByName('carriedResource');
        const wSleepPuffs = w.mesh.getObjectByName('sleepPuffs');

        if (wTool) wTool.visible = false;
        if (wCarried) wCarried.visible = false;
        const loungerGroundY = getTerrainHeight(w.loungerX, w.loungerZ);
        w.mesh.position.set(w.loungerX, loungerGroundY + 0.34, w.loungerZ);
        w.mesh.rotation.y = w.loungerYaw;

        const breathe = Math.sin(animTime * 2.1 + w.loungerX);
        const legBounce = Math.sin(animTime * 2.5 + w.loungerZ);
        if (wBody) {
          wBody.rotation.x = -0.68;
          wBody.rotation.z = Math.sin(animTime * 1.1) * 0.03;
          wBody.position.y = 0.05 + breathe * 0.015;
          wBody.position.z = -0.05;
        }
        if (wUpper) wUpper.rotation.x = -0.08 + breathe * 0.03;
        if (wLeftLeg) wLeftLeg.rotation.x = -0.82 + legBounce * 0.08;
        if (wRightLeg) wRightLeg.rotation.x = -0.74 - legBounce * 0.08;
        if (wLeftArm) wLeftArm.rotation.x = -2.35 + breathe * 0.05;
        if (wToolArm) wToolArm.rotation.x = -2.35 - breathe * 0.05;

        if (wSleepPuffs) {
          wSleepPuffs.visible = true;
          wSleepPuffs.position.y = 1.2;
          wSleepPuffs.children.forEach((z, idx) => {
            // Each Z rises from the snorer's head, wobbles sideways, grows and fades out
            const t = (animTime * 0.55 + idx / 3) % 1;
            z.position.set(0.12 + t * 0.35 + Math.sin(t * Math.PI * 3) * 0.06, t * 0.9, 0);
            z.scale.setScalar(0.16 + t * 0.26);
            const m = (z as THREE.Sprite).material;
            if (m) m.opacity = Math.min(1, t * 5) * (1 - Math.max(0, t - 0.65) / 0.35);
          });
        }
      }

      /**
       * Syncs the worker's visual animation target directly with their station's authoritative
       * activeTargetId & 3/3 pile fullness, computing A* paths around buildings or lounging on the beach chair!
       */
      function assignWorkerFromStation(w: WorkerVisual): void {
        const island = stateRef.current.islands[stateRef.current.activeIsland];
        const station = island.entities.find((e) => e.id === w.id);

        if (station && isStationFull(station)) {
          w.targetEntityId = null;
          w.waypoints = [];
          w.state = 'resting_lounger';
          w.timer = 0;
          w.hitStep = 0;
          applyLoungerRestPose(w, 0);
          return;
        }

        const activeId = station?.activeTargetId ?? null;
        const chosenEnt = activeId ? island.entities.find((e) => e.id === activeId) ?? null : null;

        // Couldn't find a way there a moment ago: wait a second before searching again
        if (
          chosenEnt &&
          w.state === 'idle' &&
          w.failedTargetId === chosenEnt.id &&
          performance.now() < (w.retryAt ?? 0)
        ) {
          return;
        }

        if (chosenEnt && !isEntityOnLockedCliff(chosenEnt)) {
          const strict = findStrictEntityPath(
            island,
            w.mesh.position.x,
            w.mesh.position.z,
            chosenEnt,
          );
          if (strict.reached && strict.approach) {
            const [ex, ez] = entityWorldCenter(
              chosenEnt.gx,
              chosenEnt.gz,
              chosenEnt.kind,
              chosenEnt.rotation ?? 0,
              chosenEnt.size,
            );
            w.targetEntityId = chosenEnt.id;
            w.targetX = ex;
            w.targetZ = ez;
            w.standX = strict.approach.x;
            w.standZ = strict.approach.z;
            w.waypoints = strict.waypoints;
            w.state = 'walk_to_target';
            w.timer = 0;
            w.hitStep = 0;
            w.failedTargetId = null;
            return;
          }
          w.failedTargetId = chosenEnt.id;
          w.retryAt = performance.now() + 1000;
        }

        w.targetEntityId = null;
        w.state = 'idle';
        w.waypoints = findWalkPath(
          island,
          w.mesh.position.x,
          w.mesh.position.z,
          w.homeX,
          w.homeZ,
        );
        w.timer = 0;
        w.hitStep = 0;
      }

      // --- Hover Tile (Normal Mode) & Luminous Green/Red Rotatable 3D Ghost (Build Mode) ---
      // --- Sky life: puffy drifting cartoon clouds + circling seagulls ---
      const skyRoot = new THREE.Group();
      scene.add(skyRoot);
      const cloudGeo = new THREE.IcosahedronGeometry(1, 2);
      const cloudMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xdcecff,
        emissiveIntensity: 0.35,
        roughness: 1,
        metalness: 0,
        transparent: true,
        opacity: 0.92,
      });
      interface CloudVisual { group: THREE.Group; speed: number; }
      const clouds: CloudVisual[] = [];
      const cloudSeeds: Array<[number, number, number, number]> = [
        // x, z, height, scale — kept around the shoreline so the farm stays readable
        [-36, -10, 15, 0.95],
        [-20, -36, 17, 0.8],
        [32, -28, 16, 0.9],
        [40, 14, 14, 0.7],
        [-34, 30, 13, 0.8],
        [12, 42, 12, 0.65],
      ];
      for (const [cx, cz, cy, cs] of cloudSeeds) {
        const g = new THREE.Group();
        const puffs: Array<[number, number, number, number]> = [
          [0, 0, 0, 2.3],
          [2.2, -0.3, 0.4, 1.8],
          [-2.1, -0.4, -0.2, 1.7],
          [0.9, 1.0, -0.3, 1.6],
          [-0.9, 0.8, 0.5, 1.4],
          [3.6, -0.7, 0.1, 1.1],
          [-3.4, -0.8, 0.3, 1.0],
        ];
        for (const [px, py, pz, pr] of puffs) {
          const puff = new THREE.Mesh(cloudGeo, cloudMat);
          puff.position.set(px, py, pz);
          puff.scale.set(pr, pr * 0.82, pr);
          puff.userData.ignoreRaycast = true;
          g.add(puff);
        }
        g.position.set(cx, cy, cz);
        g.scale.setScalar(cs);
        skyRoot.add(g);
        clouds.push({ group: g, speed: 0.5 + Math.random() * 0.45 });
      }

      const gullMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 });
      const gullTipMat = new THREE.MeshStandardMaterial({ color: 0x2f3a44, roughness: 0.8 });
      const gullWingGeo = new THREE.BoxGeometry(0.9, 0.05, 0.32);
      const gullTipGeo = new THREE.BoxGeometry(0.28, 0.06, 0.24);
      const gullBodyGeo = new THREE.CapsuleGeometry(0.13, 0.42, 3, 6);
      interface GullVisual { group: THREE.Group; left: THREE.Object3D; right: THREE.Object3D; radius: number; height: number; speed: number; phase: number; }
      const gulls: GullVisual[] = [];
      const gullSeeds: Array<[number, number, number, number]> = [
        [21, 9.5, 0.32, 0],
        [24, 10.5, 0.27, 2.2],
        [18, 8.5, -0.36, 4.1],
      ];
      for (const [radius, height, speed, phase] of gullSeeds) {
        const g = new THREE.Group();
        const body = new THREE.Mesh(gullBodyGeo, gullMat);
        body.rotation.x = Math.PI / 2;
        g.add(body);
        const makeWing = (side: 1 | -1) => {
          const pivot = new THREE.Group();
          const wing = new THREE.Mesh(gullWingGeo, gullMat);
          wing.position.x = side * 0.45;
          const tip = new THREE.Mesh(gullTipGeo, gullTipMat);
          tip.position.x = side * 0.95;
          pivot.add(wing, tip);
          g.add(pivot);
          return pivot;
        };
        const left = makeWing(-1);
        const right = makeWing(1);
        g.traverse((c) => (c.userData.ignoreRaycast = true));
        skyRoot.add(g);
        gulls.push({ group: g, left, right, radius, height, speed, phase });
      }

      function updateSkyLife(dt: number, t: number) {
        for (const c of clouds) {
          c.group.position.x += c.speed * dt;
          if (c.group.position.x > 48) c.group.position.x = -48;
          c.group.position.y += Math.sin(t * 0.6 + c.speed * 10) * 0.002;
        }
        for (const gl of gulls) {
          const a = gl.phase + t * gl.speed;
          const x = Math.cos(a) * gl.radius;
          const z = Math.sin(a) * gl.radius * 0.8;
          gl.group.position.set(x, gl.height + Math.sin(t * 1.3 + gl.phase) * 0.6, z);
          // face along the direction of travel
          const dir = gl.speed > 0 ? 1 : -1;
          gl.group.rotation.y = Math.atan2(-Math.sin(a) * dir, Math.cos(a) * 0.8 * dir);
          const flap = Math.sin(t * 9 + gl.phase) * 0.55;
          gl.left.rotation.z = flap;
          gl.right.rotation.z = -flap;
        }
      }
      function disposeSkyLife() {
        cloudGeo.dispose();
        cloudMat.dispose();
        gullMat.dispose();
        gullTipMat.dispose();
        gullWingGeo.dispose();
        gullTipGeo.dispose();
        gullBodyGeo.dispose();
      }

      const hoverMat = new THREE.MeshBasicMaterial({
        color: 0xffe07d,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const hoverTile = new THREE.Mesh(new THREE.PlaneGeometry(TILE_SIZE * 0.94, TILE_SIZE * 0.94), hoverMat);
      hoverTile.rotation.x = -Math.PI / 2;
      hoverTile.visible = false;
      scene.add(hoverTile);

      const ghostValidMat = new THREE.MeshStandardMaterial({
        color: 0x3bf779,
        emissive: 0x16cc54,
        emissiveIntensity: 0.95,
        transparent: true,
        opacity: 0.72,
        roughness: 0.35,
        depthWrite: false,
      });
      const ghostInvalidMat = new THREE.MeshStandardMaterial({
        color: 0xff4747,
        emissive: 0xe01b1b,
        emissiveIntensity: 0.95,
        transparent: true,
        opacity: 0.72,
        roughness: 0.35,
        depthWrite: false,
      });
      const ghostPadValidMat = new THREE.MeshBasicMaterial({
        color: 0x39f578,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const ghostPadInvalidMat = new THREE.MeshBasicMaterial({
        color: 0xff3b3b,
        transparent: true,
        opacity: 0.58,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });

      const ghostRoot = new THREE.Group();
      ghostRoot.visible = false;
      scene.add(ghostRoot);

      let ghostMeshGroup: THREE.Group | null = null;
      let ghostFootprintPads: THREE.Mesh[] = [];
      let ghostLastGx = 3;
      let ghostLastGz = 5;
      let ghostHasHover = false;

      function updateGhostVisualAt(gx: number, gz: number): void {
        const kind = buildModeRef.current;
        if (!kind || !ghostMeshGroup) {
          ghostRoot.visible = false;
          return;
        }
        const rot = buildRotRef.current;
        const island = stateRef.current.islands[stateRef.current.activeIsland];
        const valid = canPlaceAt(island, gx, gz, kind, rot, ignoreEntityRef.current ?? undefined);
        const [wx, wz] = entityWorldCenter(gx, gz, kind, rot);
        const wy = getTerrainHeight(wx, wz);

        ghostRoot.visible = true;
        ghostMeshGroup.position.set(wx, wy + 0.03, wz);
        ghostMeshGroup.rotation.y = -rot * (Math.PI / 2);

        const bodyMat = valid ? ghostValidMat : ghostInvalidMat;
        ghostMeshGroup.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            (child as THREE.Mesh).material = bodyMat;
          }
        });

        const { w, d } = getEffectiveFootprint(kind, rot);
        const padMat = valid ? ghostPadValidMat : ghostPadInvalidMat;
        let idx = 0;
        for (let dx = 0; dx < w; dx += 1) {
          for (let dz = 0; dz < d; dz += 1) {
            const pad = ghostFootprintPads[idx];
            idx += 1;
            if (!pad) continue;
            const cx = (gx + dx) * TILE_SIZE;
            const cz = (gz + dz) * TILE_SIZE;
            pad.position.set(cx, getTerrainHeight(cx, cz) + 0.06, cz);
            pad.material = padMat;
            pad.visible = true;
          }
        }
      }

      function syncBuildGhost(): void {
        while (ghostRoot.children.length > 0) {
          ghostRoot.remove(ghostRoot.children[0]);
        }
        ghostMeshGroup = null;
        ghostFootprintPads = [];

        const kind = buildModeRef.current;
        if (!kind) {
          ghostRoot.visible = false;
          return;
        }

        hoverTile.visible = false;
        ghostMeshGroup = buildGhostPreviewMesh(kind, mats);
        ghostRoot.add(ghostMeshGroup);

        const { w, d } = getEffectiveFootprint(kind, buildRotRef.current);
        const cellGeo = new THREE.PlaneGeometry(TILE_SIZE * 0.9, TILE_SIZE * 0.9);
        cellGeo.rotateX(-Math.PI / 2);
        for (let i = 0; i < w * d; i += 1) {
          const pad = new THREE.Mesh(cellGeo, ghostPadValidMat);
          ghostFootprintPads.push(pad);
          ghostRoot.add(pad);
        }

        if (!ghostHasHover) {
          ghostLastGx = 3;
          ghostLastGz = 5;
        }
        updateGhostVisualAt(ghostLastGx, ghostLastGz);
      }

      // --- Zero-GC Pooled Particle Ring Buffer ---
      const MAX_PARTICLES = 120;
      const particleGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16);
      const particleMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 });
      const particleMesh = new THREE.InstancedMesh(particleGeo, particleMat, MAX_PARTICLES);
      particleMesh.frustumCulled = false;
      scene.add(particleMesh);

      const particles: Particle[] = Array.from({ length: MAX_PARTICLES }, () => ({
        active: false,
        x: 0,
        y: -10,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.6,
        size: 1,
      }));
      let particleCursor = 0;

      function spawnParticles(wx: number, wz: number, colorHex: number, count: number): void {
        _color.setHex(colorHex);
        const baseY = getTerrainHeight(wx, wz);
        for (let i = 0; i < count; i += 1) {
          const p = particles[particleCursor];
          const idx = particleCursor;
          particleCursor = (particleCursor + 1) % MAX_PARTICLES;
          const angle = Math.random() * Math.PI * 2;
          const spd = 1.4 + Math.random() * 2.6;
          p.active = true;
          p.x = wx + (Math.random() - 0.5) * 0.5;
          p.y = baseY + 0.7 + Math.random() * 0.5;
          p.z = wz + (Math.random() - 0.5) * 0.5;
          p.vx = Math.cos(angle) * spd;
          p.vy = 2.6 + Math.random() * 2.5;
          p.vz = Math.sin(angle) * spd;
          p.life = 0;
          p.maxLife = 0.45 + Math.random() * 0.35;
          p.size = 0.7 + Math.random() * 0.65;
          particleMesh.setColorAt(idx, _color);
        }
        if (particleMesh.instanceColor) particleMesh.instanceColor.needsUpdate = true;
      }

      _scale.set(0, 0, 0);
      _quat.identity();
      for (let i = 0; i < MAX_PARTICLES; i += 1) {
        _vec3.set(0, -100, 0);
        _mat4.compose(_vec3, _quat, _scale);
        particleMesh.setMatrixAt(i, _mat4);
      }
      particleMesh.instanceMatrix.needsUpdate = true;

      let cameraTrauma = 0;
      let hitstopTimer = 0;
      let lastBadgesSig = '';

      // Which orders can't be reached is worked out once per game state, not every frame
      let blockedCacheState: unknown = null;
      let blockedCache = new Set<string>();
      function blockedOrders(island: IslandMapState): Set<string> {
        if (blockedCacheState === stateRef.current) return blockedCache;
        blockedCacheState = stateRef.current;
        blockedCache = new Set();
        for (const s of island.entities) {
          if (!isWorkerStation(s.kind) || isUnderConstruction(s)) continue;
          for (const id of getStationQueue(s)) {
            const ent = island.entities.find((e) => e.id === id);
            if (ent && !canWorkerReachEntity(island, s, ent)) blockedCache.add(id);
          }
        }
        return blockedCache;
      }

      /** Order numbers (#1, #2, ...) over every tree / rock the player ordered */
      function projectQueueBadges(): void {
        const cb = callbacksRef.current.onQueueBadgesChange;
        if (!cb) return;
        const st = stateRef.current;
        const island = st.islands[st.activeIsland];
        const rect = renderer.domElement.getBoundingClientRect();
        const badges: QueueBadgeProjection[] = [];
        if (phaseRef.current === 'playing' && rect.width > 0 && rect.height > 0) {
          const blocked = blockedOrders(island);
          for (const station of island.entities) {
            if (!isWorkerStation(station.kind) || isUnderConstruction(station)) continue;
            const role: 'lumberjack' | 'miner' = station.kind === 'lumberjack_hut' ? 'lumberjack' : 'miner';
            let order = 0;
            for (const id of getStationQueue(station)) {
              const ent = island.entities.find((e) => e.id === id);
              if (!ent) continue;
              order += 1;
              const [wx, wz] = entityWorldCenter(ent.gx, ent.gz, ent.kind, ent.rotation ?? 0, ent.size);
              const hOffset = ent.size === 'small' ? 1.55 : ent.size === 'large' ? 3.1 : 2.35;
              _vec3.set(wx, getTerrainHeight(wx, wz) + hOffset, wz);
              _vec3.project(camera);
              if (_vec3.z < -1 || _vec3.z > 1) continue;
              badges.push({
                entityId: ent.id,
                role,
                order,
                active: station.activeTargetId === ent.id,
                blocked: blocked.has(ent.id),
                hp: ent.hp,
                maxHp: ent.maxHp,
                size: ent.size ?? 'medium',
                screenX: Math.round(((_vec3.x + 1) / 2) * rect.width),
                screenY: Math.round(((-_vec3.y + 1) / 2) * rect.height),
              });
            }
          }
        }

        const sig = badges
          .map((b) => `${b.entityId}:${b.order}:${b.active ? 1 : 0}:${b.blocked ? 1 : 0}:${b.hp}:${b.screenX}:${b.screenY}`)
          .join('|');
        if (sig !== lastBadgesSig) {
          lastBadgesSig = sig;
          cb(badges);
        }
      }

      /** Hit-point bars over trees/rocks: damaged ones, ones the hero is chopping, and the hovered one */
      let lastBarsSig = '';
      function projectResourceBars(): void {
        const cb = callbacksRef.current.onResourceBarsChange;
        if (!cb) return;
        const st = stateRef.current;
        const island = st.islands[st.activeIsland];
        // Trees / rocks ordered to a helper, and how far the helper's current hit has got
        const queuedIds = new Set<string>();
        const orderNo = new Map<string, number>();
        const autoIds = new Set<string>();
        const hitProgress = new Map<string, number>();
        const nowMs = Date.now();
        for (const st of island.entities) {
          if (!isWorkerStation(st.kind)) continue;
          getStationQueue(st).forEach((id, i) => {
            queuedIds.add(id);
            orderNo.set(id, i + 1);
          });
          if (st.activeTargetId) {
            queuedIds.add(st.activeTargetId);
            if (st.activeIsAuto) autoIds.add(st.activeTargetId);
          }
          if (st.activeTargetId && st.harvestStartedAt) {
            const left = getWorkerRemainingMs(st, nowMs);
            hitProgress.set(st.activeTargetId, 1 - left / WORKER_HARVEST_DURATION_MS);
          }
        }

        const bars: ResourceBarProjection[] = [];
        if (phaseRef.current === 'playing') {
          const rect = renderer.domElement.getBoundingClientRect();
          for (const ent of island.entities) {
            const isTree = ent.kind.startsWith('tree_');
            if (!isTree && !ent.kind.startsWith('rock_')) continue;
            const hovered = ent.id === hoveredEntityId;
            const p = queuedIds.has(ent.id) ? ent.hp : 0;
            if (!hovered && p === 0 && ent.hp >= ent.maxHp) continue;
            const [wx, wz] = entityWorldCenter(ent.gx, ent.gz, ent.kind, ent.rotation ?? 0, ent.size);
            const hOffset = isTree
              ? ent.size === 'small'
                ? 2.0
                : ent.size === 'large'
                  ? 3.9
                  : 3.0
              : ent.size === 'small'
                ? 1.0
                : ent.size === 'large'
                  ? 2.2
                  : 1.6;
            _vec3.set(wx, getTerrainHeight(wx, wz) + hOffset, wz);
            _vec3.project(camera);
            if (_vec3.z < -1 || _vec3.z > 1) continue;
            bars.push({
              entityId: ent.id,
              kind: isTree ? 'tree' : 'rock',
              hp: ent.hp,
              maxHp: ent.maxHp,
              pending: p,
              progress: Math.max(0, Math.min(1, hitProgress.get(ent.id) ?? 0)),
              order: orderNo.get(ent.id) ?? null,
              auto: autoIds.has(ent.id),
              hovered,
              screenX: Math.round(((_vec3.x + 1) / 2) * rect.width),
              screenY: Math.round(((-_vec3.y + 1) / 2) * rect.height),
            });
          }
        }
        const sig = bars
          .map((b) => `${b.entityId}:${b.hp}:${b.pending}:${b.order ?? 0}:${b.auto ? 1 : 0}:${Math.round(b.progress * 20)}:${b.hovered ? 1 : 0}:${b.screenX}:${b.screenY}`)
          .join('|');
        if (sig !== lastBarsSig) {
          lastBarsSig = sig;
          cb(bars);
        }
      }

      function syncEntities(): void {
        const st = stateRef.current;
        const island = st.islands[st.activeIsland];
        const now = Date.now();
        const activeIds = new Set<string>();

        // Only highlight queue rings for the currently focused worker station!
        const focusedId = focusedStationRef.current;
        const focusedStation = focusedId
          ? island.entities.find(
              (e) => e.id === focusedId && isWorkerStation(e.kind) && !isUnderConstruction(e),
            )
          : null;
        const focusedRole: 'lumberjack' | 'miner' | null = focusedStation
          ? focusedStation.kind === 'lumberjack_hut'
            ? 'lumberjack'
            : 'miner'
          : null;
        const focusedQueueSet = new Set(focusedStation ? getStationQueue(focusedStation) : []);

        for (const ent of island.entities) {
          activeIds.add(ent.id);
          const cropStage =
            ent.kind === 'plot' && ent.cropId
              ? getCropProgress(ent, now) >= 1
                ? 3
                : getCropProgress(ent, now) >= 0.45
                  ? 2
                  : 1
              : 0;
          const buildSig = isUnderConstruction(ent) ? `b${ent.buildStage ?? 0}` : 'done';
          const rot = ent.rotation ?? 0;
          const queueRole: 'lumberjack' | 'miner' | null =
            focusedRole && (ent.id === focusedId || focusedQueueSet.has(ent.id))
              ? focusedRole
              : null;
          const storedSig = isWorkerStation(ent.kind)
            ? getStationStoredItems(ent)
                .map((it) => it.res[0])
                .join('')
            : '';
          const cookSig =
            ent.kind === 'kitchen' && ent.cookRecipeId
              ? `${ent.cookRecipeId}${isCookReady(ent, now) ? 'R' : 'C'}`
              : '';
          const sig = `${ent.kind}_${ent.gx}_${ent.gz}_r${rot}_s${ent.size ?? 'm'}_${ent.cropId ?? ''}_${cropStage}_${buildSig}_q${queueRole ?? 'n'}_p${storedSig}_k${cookSig}`;
          const existing = entityMeshMap.get(ent.id);

          if (!existing || existing.signature !== sig) {
            if (existing) {
              entityRoot.remove(existing.group);
            }
            const mesh = buildEntityMesh(ent, mats, now, queueRole);
            const [wx, wz] = entityWorldCenter(ent.gx, ent.gz, ent.kind, rot, ent.size);
            mesh.position.set(wx, getTerrainHeight(wx, wz), wz);
            mesh.rotation.y = -rot * (Math.PI / 2);
            entityRoot.add(mesh);
            entityMeshMap.set(ent.id, {
              group: mesh,
              signature: sig,
              // Squash-and-stretch "pop" whenever an object appears or changes stage
              wobble: entitiesSyncedOnce ? 1 : 0,
              hitFlash: 0,
            });
          }
        }

        const wasSynced = entitiesSyncedOnce;
        entitiesSyncedOnce = true;
        const gone = [...entityMeshMap.entries()].filter(([id]) => !activeIds.has(id));
        // A handful at once means trees felled / rocks broken; a whole island at once means switching islands
        const animateGone = wasSynced && gone.length <= 4;
        for (const [id, rec] of gone) {
          entityMeshMap.delete(id);
          const isTree = rec.signature.startsWith('tree_');
          const isRock = rec.signature.startsWith('rock_');
          if (animateGone && (isTree || isRock)) {
            rec.group.scale.setScalar(1);
            dyingMeshes.push({ group: rec.group, kind: isTree ? 'tree' : 'rock', t: 0, dir: Math.random() < 0.5 ? -1 : 1 });
            const p = rec.group.position;
            spawnParticles(p.x, p.z, isTree ? 0x7fbf3a : 0xb4bcc2, isTree ? 16 : 14);
            if (isTree) colonyAudio.play('timber');
          } else {
            entityRoot.remove(rec.group);
          }
        }

        entityVisualMeshes = [];
        entityHitboxes = [];
        for (const rec of entityMeshMap.values()) {
          rec.group.traverse((child) => {
            if (!(child as THREE.Mesh).isMesh) return;
            if (child.userData.ignoreRaycast) return;
            if (child.userData.entityId) {
              if (child.userData.isHitbox) {
                entityHitboxes.push(child);
              } else {
                entityVisualMeshes.push(child);
              }
            }
          });
        }

        const completedHuts = island.entities.filter(
          (e) => isWorkerStation(e.kind) && !isUnderConstruction(e),
        );
        const existingById = new Map(workerVisuals.map((w) => [w.id, w]));
        const nextWorkers: WorkerVisual[] = [];

        for (const hut of completedHuts) {
          const rot = hut.rotation ?? 0;
          const [hx, hz] = entityWorldCenter(hut.gx, hut.gz, hut.kind, rot);
          // Compute exact world-space seat of the yard's 3D beach lounger ("шезлонг")
          const theta = -rot * (Math.PI / 2);
          const cosT = Math.cos(theta);
          const sinT = Math.sin(theta);
          const loungerX = hx + LOUNGER_LOCAL_X * cosT + LOUNGER_LOCAL_Z * sinT;
          const loungerZ = hz - LOUNGER_LOCAL_X * sinT + LOUNGER_LOCAL_Z * cosT;
          const loungerYaw = theta + LOUNGER_LOCAL_YAW;

          // Always pick a guaranteed walkable adjacent tile in front of the station
          const homeSpot = findEntityApproachPoint(island, hut, hx, hz + 2.6);
          const prev = existingById.get(hut.id);
          if (prev) {
            prev.homeX = homeSpot.x;
            prev.homeZ = homeSpot.z;
            prev.loungerX = loungerX;
            prev.loungerZ = loungerZ;
            prev.loungerYaw = loungerYaw;
            nextWorkers.push(prev);
            existingById.delete(hut.id);
          } else {
            const role: 'lumberjack' | 'miner' = hut.kind === 'lumberjack_hut' ? 'lumberjack' : 'miner';
            const wMesh = buildColonistMesh(mats, role);
            makeLively(wMesh);
            // Tag visible worker meshes first (excluding flat ground contact shadow)
            wMesh.traverse((c) => {
              if ((c as THREE.Mesh).isMesh) {
                if ((c as THREE.Mesh).material === mats.shadowMat) {
                  c.userData.ignoreRaycast = true;
                } else {
                  c.userData.workerStationId = hut.id;
                  c.userData.isVisual = true;
                }
              }
            });
            // Compact cylinder secondary hitbox so tapping a moving/lounging worker on phones is effortless
            const wHit = new THREE.Mesh(
              new THREE.CylinderGeometry(0.48, 0.48, 1.72, 10),
              workerHitMat,
            );
            wHit.position.y = 0.86;
            wHit.userData.workerStationId = hut.id;
            wHit.userData.isHitbox = true;
            wHit.userData.noShadow = true;
            wMesh.add(wHit);

            const startsFull = isStationFull(hut);
            const startX = startsFull ? loungerX : homeSpot.x;
            const startZ = startsFull ? loungerZ : homeSpot.z;
            wMesh.position.set(startX, getTerrainHeight(startX, startZ), startZ);
            workersGroup.add(wMesh);
            const created: WorkerVisual = {
              id: hut.id,
              role,
              mesh: wMesh,
              homeX: homeSpot.x,
              homeZ: homeSpot.z,
              loungerX,
              loungerZ,
              loungerYaw,
              state: startsFull ? 'resting_lounger' : 'idle',
              targetEntityId: null,
              targetX: homeSpot.x,
              targetZ: homeSpot.z,
              standX: homeSpot.x,
              standZ: homeSpot.z,
              waypoints: [],
              timer: 0,
              hitStep: 0,
              walkPhase: 0,
              lastSeenWorkAt: hut.lastWorkAt ?? 0,
            };
            if (startsFull) {
              applyLoungerRestPose(created, 0);
            }
            nextWorkers.push(created);
          }
        }
        for (const orphan of existingById.values()) {
          workersGroup.remove(orphan.mesh);
        }
        workerVisuals = nextWorkers;

        workerVisualMeshes = [];
        workerHitboxes = [];
        for (const w of workerVisuals) {
          w.mesh.traverse((child) => {
            if (!(child as THREE.Mesh).isMesh || child.userData.ignoreRaycast) return;
            if (child.userData.workerStationId) {
              if (child.userData.isHitbox) {
                workerHitboxes.push(child);
              } else {
                workerVisualMeshes.push(child);
              }
            }
          });
        }

        // Sync worker animation with authoritative station activeTargetId, lastWorkAt & 3/3 pile fullness!
        for (const w of workerVisuals) {
          const station = completedHuts.find((h) => h.id === w.id);
          if (!station) continue;
          const full = isStationFull(station);
          const workAt = station.lastWorkAt ?? 0;

          if (workAt > w.lastSeenWorkAt && w.state !== 'walk_back_carry') {
            w.lastSeenWorkAt = workAt;
            // A 15-min resource (or 1-Ruby rush) just completed -> worker carries logs/stone back to pile!
            w.state = 'walk_back_carry';
            w.waypoints = findWalkPath(
              island,
              w.mesh.position.x,
              w.mesh.position.z,
              w.homeX,
              w.homeZ,
            );
            w.timer = 0;
          } else if (full && w.state !== 'walk_back_carry' && w.state !== 'resting_lounger') {
            // 3/3 piles filled -> immediately relax on the 3D beach lounger!
            w.state = 'resting_lounger';
            w.targetEntityId = null;
            w.waypoints = [];
            w.timer = 0;
            applyLoungerRestPose(w, 0);
          } else if (full && w.state === 'resting_lounger') {
            applyLoungerRestPose(w, 0);
          } else if (!full && w.state === 'resting_lounger') {
            // Player collected piles -> stand up from beach lounger & resume harvesting!
            w.mesh.position.set(w.homeX, getTerrainHeight(w.homeX, w.homeZ), w.homeZ);
            assignWorkerFromStation(w);
          } else if (w.state === 'idle' && station.activeTargetId && !full) {
            assignWorkerFromStation(w);
          } else if (
            (w.state === 'walk_to_target' || w.state === 'harvesting') &&
            w.targetEntityId !== station.activeTargetId
          ) {
            assignWorkerFromStation(w);
          } else if (w.state === 'walk_to_target' && w.waypoints.length > 0) {
            w.waypoints = findWalkPath(
              island,
              w.mesh.position.x,
              w.mesh.position.z,
              w.standX,
              w.standZ,
            );
          } else if (w.state === 'walk_back_carry' && w.waypoints.length > 0) {
            w.waypoints = findWalkPath(
              island,
              w.mesh.position.x,
              w.mesh.position.z,
              w.homeX,
              w.homeZ,
            );
          }
        }

        // Ensure Hero and upright Workers are NEVER stuck intersecting a newly placed/moved building!
        const heroGx = Math.round(heroMesh.position.x / TILE_SIZE);
        const heroGz = Math.round(heroMesh.position.z / TILE_SIZE);
        if (!isCellWalkable(island, heroGx, heroGz)) {
          const cGrid = buildCollisionGrid(island);
          const safe = findNearestWalkableCell(cGrid, heroGx, heroGz, 0, 5, 8);
          if (safe) {
            const sx = safe[0] * TILE_SIZE;
            const sz = safe[1] * TILE_SIZE;
            heroMesh.position.set(sx, getTerrainHeight(sx, sz), sz);
          }
        }
        for (const w of workerVisuals) {
          if (w.state === 'resting_lounger') continue;
          const wgx = Math.round(w.mesh.position.x / TILE_SIZE);
          const wgz = Math.round(w.mesh.position.z / TILE_SIZE);
          if (!isCellWalkable(island, wgx, wgz)) {
            w.mesh.position.set(w.homeX, getTerrainHeight(w.homeX, w.homeZ), w.homeZ);
            w.waypoints = [];
          }
        }

        // Also re-plan Hero path strictly around any newly placed/moved buildings!
        if (heroWaypoints.length > 0) {
          const finalWp = heroWaypoints[heroWaypoints.length - 1];
          const strictReplan = findStrictWalkPath(
            island,
            heroMesh.position.x,
            heroMesh.position.z,
            finalWp.x,
            finalWp.z,
          );
          heroWaypoints = strictReplan.reached ? strictReplan.waypoints : [];
        }

        projectQueueBadges();
      }

      function syncIslandPalette(): void {
        const nextId = stateRef.current.activeIsland;
        if (nextId === currentIslandId) return;
        currentIslandId = nextId;
        const def = ISLANDS[nextId];
        scene.background = new THREE.Color(def.waterHex);
        oceanMat.color.set(def.waterHex);

        const nextGeo = buildSculptedTerrainGeometry(def.grassHex, def.sandHex);
        terrainMesh.geometry = nextGeo;
        terrainGeo.dispose();
        terrainGeo = nextGeo;

        for (const rec of entityMeshMap.values()) {
          entityRoot.remove(rec.group);
        }
        entityMeshMap.clear();
        clearHeroTasks();
        heroWaypoints = [];
        heroMesh.position.set(1.2, getTerrainHeight(1.2, 4.2), 4.2);
        camTargetGoal.set(0, 0.45, 0.5);
      }

      syncEntities();
      syncBuildGhost();

      // --- Precision Input & Multi-Stage Raycasting (Tuned for Mouse + Phone Touch!) ---
      const raycaster = new THREE.Raycaster();
      const pointer = new THREE.Vector2();
      const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
      const keysHeld = new Set<string>();

      let isDragging = false;
      let dragMoved = false;
      let downPtrX = 0;
      let downPtrY = 0;
      let downPointerType = 'mouse';
      let lastPtrX = 0;
      let lastPtrY = 0;
      let lastHoverCheck = 0;
      const activePointers = new Map<number, { x: number; y: number }>();
      let pinchStartDist = 0;
      let pinchStartZoom = 1;
      let wasPinching = false;

      function updatePointer(clientX: number, clientY: number): void {
        const rect = renderer.domElement.getBoundingClientRect();
        pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      }

      function pickTerrainPoint(): THREE.Vector3 | null {
        const hits = raycaster.intersectObject(terrainMesh, false);
        if (hits.length > 0) return hits[0].point;
        if (raycaster.ray.intersectPlane(groundPlane, _vec3)) return _vec3;
        return null;
      }

      /**
       * Three-stage precision picker:
       * 1) Pixel-exact visible 3D mesh intersection (workers & entities compared by true camera depth)
       * 2) Snug category-sized hitbox & exact grid footprint fallback (catches thin posts & plot borders)
       * 3) Mobile touch-assist (touch pointers only): tight 15–18px screen-space assist for workers & 1x1 objects
       */
      function pickTargetAtClient(
        clientX: number,
        clientY: number,
        pointerType: string,
      ): { type: 'worker'; stationId: string } | { type: 'entity'; entityId: string } | null {
        updatePointer(clientX, clientY);
        raycaster.setFromCamera(pointer, camera);

        const allowWorkers = !suppressHeroRef.current;

        // Stage 1: Exact visible pixel hit (nearest to camera wins; workers get tiny 0.35u front tie-break)
        const wVisHits = allowWorkers ? raycaster.intersectObjects(workerVisualMeshes, false) : [];
        const eVisHits = raycaster.intersectObjects(entityVisualMeshes, false);

        const topWVis = wVisHits.find((h) => Boolean(h.object.userData.workerStationId));
        const topEVis = eVisHits.find((h) => Boolean(h.object.userData.entityId));

        if (topWVis && topEVis) {
          if (topWVis.distance <= topEVis.distance + 0.35) {
            return { type: 'worker', stationId: topWVis.object.userData.workerStationId as string };
          }
          return { type: 'entity', entityId: topEVis.object.userData.entityId as string };
        }
        if (topWVis) {
          return { type: 'worker', stationId: topWVis.object.userData.workerStationId as string };
        }
        if (topEVis) {
          return { type: 'entity', entityId: topEVis.object.userData.entityId as string };
        }

        // Stage 2: Snug hitbox check (non-occluding base cores, flat plot slabs, thin decor boxes)
        const wBoxHits = allowWorkers ? raycaster.intersectObjects(workerHitboxes, false) : [];
        const eBoxHits = raycaster.intersectObjects(entityHitboxes, false);
        const topWBox = wBoxHits.find((h) => Boolean(h.object.userData.workerStationId));
        const topEBox = eBoxHits.find((h) => Boolean(h.object.userData.entityId));

        if (topWBox && topEBox) {
          if (topWBox.distance <= topEBox.distance + 0.35) {
            return { type: 'worker', stationId: topWBox.object.userData.workerStationId as string };
          }
          return { type: 'entity', entityId: topEBox.object.userData.entityId as string };
        }
        if (topWBox) {
          return { type: 'worker', stationId: topWBox.object.userData.workerStationId as string };
        }
        if (topEBox) {
          return { type: 'entity', entityId: topEBox.object.userData.entityId as string };
        }

        // Stage 2b: Exact grid footprint fallback on terrain point (catches small gaps inside plots/footprints)
        const terrainPt = pickTerrainPoint();
        if (terrainPt && !isOnUpperCliff(terrainPt.x, terrainPt.z)) {
          const [gx, gz] = worldToGrid(terrainPt.x, terrainPt.z);
          const island = stateRef.current.islands[stateRef.current.activeIsland];
          for (const ent of island.entities) {
            const fp = getEffectiveFootprint(ent.kind, ent.rotation ?? 0, ent.size);
            if (gx >= ent.gx && gx < ent.gx + fp.w && gz >= ent.gz && gz < ent.gz + fp.d) {
              return { type: 'entity', entityId: ent.id };
            }
          }
        }

        // Stage 3: Mobile touch-assist (strictly for touch pointers, never hijacking open-grass hero walk)
        if (pointerType === 'touch') {
          const rect = renderer.domElement.getBoundingClientRect();
          const localX = clientX - rect.left;
          const localY = clientY - rect.top;

          let bestDist = Infinity;
          let bestPick:
            | { type: 'worker'; stationId: string }
            | { type: 'entity'; entityId: string }
            | null = null;

          if (allowWorkers) {
            for (const w of workerVisuals) {
              _vec3.set(w.mesh.position.x, w.mesh.position.y + 0.9, w.mesh.position.z);
              _vec3.project(camera);
              if (_vec3.z < -1 || _vec3.z > 1) continue;
              const sx = ((_vec3.x + 1) / 2) * rect.width;
              const sy = ((-_vec3.y + 1) / 2) * rect.height;
              const d = Math.hypot(sx - localX, sy - localY);
              if (d <= 20 && d < bestDist) {
                bestDist = d;
                bestPick = { type: 'worker', stationId: w.id };
              }
            }
          }

          const island = stateRef.current.islands[stateRef.current.activeIsland];
          for (const ent of island.entities) {
            if (isEntityOnLockedCliff(ent)) continue;
            const fp = getEffectiveFootprint(ent.kind, ent.rotation ?? 0, ent.size);
            // Assist only compact 1x1 entities (small trees/rocks, decor, chests) where fingers can miss thin silhouettes
            if (fp.w > 1 || fp.d > 1) continue;
            const [wx, wz] = entityWorldCenter(ent.gx, ent.gz, ent.kind, ent.rotation ?? 0, ent.size);
            _vec3.set(wx, getTerrainHeight(wx, wz) + 0.65, wz);
            _vec3.project(camera);
            if (_vec3.z < -1 || _vec3.z > 1) continue;
            const sx = ((_vec3.x + 1) / 2) * rect.width;
            const sy = ((-_vec3.y + 1) / 2) * rect.height;
            const d = Math.hypot(sx - localX, sy - localY);
            if (d <= 16 && d < bestDist) {
              bestDist = d;
              bestPick = { type: 'entity', entityId: ent.id };
            }
          }

          if (bestPick) return bestPick;
        }

        return null;
      }

      const onPointerDown = (e: PointerEvent) => {
        if (phaseRef.current !== 'playing' || blockAllCanvasRef.current) return;
        // Right-click in build mode rotates the building immediately!
        if (e.button === 2 && buildModeRef.current) {
          callbacksRef.current.onRotateBuild();
          return;
        }
        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (activePointers.size >= 2) {
          const pts = Array.from(activePointers.values());
          pinchStartDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          pinchStartZoom = camZoomGoal;
          wasPinching = true;
          dragMoved = true;
          isDragging = false;
          return;
        }
        isDragging = true;
        dragMoved = false;
        wasPinching = false;
        downPtrX = e.clientX;
        downPtrY = e.clientY;
        downPointerType = e.pointerType || 'mouse';
        lastPtrX = e.clientX;
        lastPtrY = e.clientY;
      };

      const onPointerMove = (e: PointerEvent) => {
        if (phaseRef.current !== 'playing' || blockAllCanvasRef.current) {
          hoverTile.visible = false;
          return;
        }
        if (activePointers.has(e.pointerId)) {
          activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        }
        if (activePointers.size >= 2) {
          const pts = Array.from(activePointers.values());
          const curDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          if (pinchStartDist > 12) {
            const ratio = curDist / pinchStartDist;
            camZoomGoal = THREE.MathUtils.clamp(pinchStartZoom * ratio, 0.58, 2.2);
          }
          dragMoved = true;
          return;
        }
        if (isDragging) {
          const totalMove = Math.hypot(e.clientX - downPtrX, e.clientY - downPtrY);
          const tapSlop = downPointerType === 'touch' ? 14 : 6;
          if (!dragMoved) {
            if (totalMove < tapSlop) {
              // Stay completely steady inside tap slop so taps NEVER jitter camera or get eaten!
              return;
            }
            dragMoved = true;
            lastPtrX = e.clientX;
            lastPtrY = e.clientY;
            return;
          }

          const dx = e.clientX - lastPtrX;
          const dy = e.clientY - lastPtrY;
          lastPtrX = e.clientX;
          lastPtrY = e.clientY;

          if (e.buttons === 2 || e.shiftKey) {
            camAzimuthGoal -= dx * 0.007;
          } else {
            const panSpeed = 0.032 / Math.max(0.5, camZoom);
            const sinA = Math.sin(camAzimuth);
            const cosA = Math.cos(camAzimuth);
            camTargetGoal.x = THREE.MathUtils.clamp(
              camTargetGoal.x + (-dx * cosA - dy * sinA) * panSpeed,
              -22,
              22,
            );
            camTargetGoal.z = THREE.MathUtils.clamp(
              camTargetGoal.z + (dx * sinA - dy * cosA) * panSpeed,
              -22,
              22,
            );
          }
          return;
        }

        // Hover preview only for non-touch pointers (saves mobile CPU & avoids phantom hover jumps)
        if (e.pointerType === 'touch') return;

        const nowMs = performance.now();
        if (nowMs - lastHoverCheck < 40) return;
        lastHoverCheck = nowMs;
        updatePointer(e.clientX, e.clientY);
        raycaster.setFromCamera(pointer, camera);

        // Object hover: glow + contextual cursor (order flag over trees / rocks, sickle over ripe wheat).
        // With a worker yard open the player is picking trees, so hover stays on.
        if (!buildModeRef.current && (!blockGroundRef.current || focusedStationRef.current)) {
          const target = pickTargetAtClient(e.clientX, e.clientY, e.pointerType);
          raycaster.setFromCamera(pointer, camera);
          let hoverKind = '';
          if (target?.type === 'entity') {
            setHoveredEntity(target.entityId);
            const ent = stateRef.current.islands[stateRef.current.activeIsland].entities.find(
              (x) => x.id === target.entityId,
            );
            if (ent) {
              if (ent.kind.startsWith('tree_')) hoverKind = 'tree';
              else if (ent.kind.startsWith('rock_')) hoverKind = 'rock';
              else if (ent.kind === 'plot' && ent.cropId && getCropProgress(ent, Date.now()) >= 1)
                hoverKind = 'ready';
              else if (ent.kind === 'kitchen' && isCookReady(ent, Date.now())) hoverKind = 'hand';
              else hoverKind = 'hand';
            }
          } else {
            setHoveredEntity(null);
            if (target?.type === 'worker') hoverKind = 'hand';
          }
          if (renderer.domElement.dataset.hover !== hoverKind) {
            renderer.domElement.dataset.hover = hoverKind;
          }
        } else if (hoveredEntityId) {
          setHoveredEntity(null);
          renderer.domElement.dataset.hover = '';
        }

        const pt = pickTerrainPoint();
        if (!pt) {
          hoverTile.visible = false;
          return;
        }
        const [gx, gz] = worldToGrid(pt.x, pt.z);
        if (gx < GRID_MIN || gx > GRID_MAX || gz < GRID_MIN || gz > GRID_MAX) {
          hoverTile.visible = false;
          return;
        }

        if (buildModeRef.current) {
          ghostHasHover = true;
          ghostLastGx = gx;
          ghostLastGz = gz;
          updateGhostVisualAt(gx, gz);
          hoverTile.visible = false;
        } else if (blockGroundRef.current) {
          // Do not highlight ground tiles when a building window is open
          hoverTile.visible = false;
        } else {
          const wx = gx * TILE_SIZE;
          const wz = gz * TILE_SIZE;
          hoverTile.position.set(wx, getTerrainHeight(wx, wz) + 0.04, wz);
          hoverTile.visible = true;
        }
      };

      const onPointerCancel = (e: PointerEvent) => {
        activePointers.delete(e.pointerId);
        if (activePointers.size === 0) {
          isDragging = false;
          wasPinching = false;
        }
      };

      const onPointerUp = (e: PointerEvent) => {
        const wasActive = activePointers.has(e.pointerId);
        activePointers.delete(e.pointerId);
        if (phaseRef.current !== 'playing' || blockAllCanvasRef.current) return;
        const wasDrag = dragMoved || wasPinching;
        if (activePointers.size === 0) {
          isDragging = false;
          wasPinching = false;
        } else if (activePointers.size === 1) {
          const remaining = Array.from(activePointers.values())[0];
          lastPtrX = remaining.x;
          lastPtrY = remaining.y;
          return;
        }
        if (!wasActive || wasDrag || e.button === 2) return;

        // On touchscreens, use initial finger-down coordinates to eliminate finger-lift drift!
        const tapX = e.pointerType === 'touch' ? downPtrX : e.clientX;
        const tapY = e.pointerType === 'touch' ? downPtrY : e.clientY;

        if (buildModeRef.current) {
          updatePointer(tapX, tapY);
          raycaster.setFromCamera(pointer, camera);
          const pt = pickTerrainPoint();
          if (pt) {
            const [gx, gz] = worldToGrid(pt.x, pt.z);
            if (gx >= GRID_MIN && gx <= GRID_MAX && gz >= GRID_MIN && gz <= GRID_MAX) {
              ghostHasHover = true;
              ghostLastGx = gx;
              ghostLastGz = gz;
              updateGhostVisualAt(gx, gz);
              callbacksRef.current.onTileBuildClick(gx, gz);
            }
          }
          return;
        }

        // Precision 3-stage picking (exact visible meshes -> snug hitboxes & grid footprint -> mobile touch assist)
        const picked = pickTargetAtClient(tapX, tapY, e.pointerType || 'mouse');
        if (picked) {
          if (picked.type === 'worker') {
            callbacksRef.current.onWorkerClick(picked.stationId);
          } else {
            callbacksRef.current.onEntityClick(picked.entityId);
          }
          return;
        }

        // REQUIREMENT: When a building/station/crop window is open, clicking ground does NOTHING!
        if (blockGroundRef.current) {
          return;
        }

        // Click anywhere on accessible lower ground -> Hero routes around buildings & walks there!
        updatePointer(tapX, tapY);
        raycaster.setFromCamera(pointer, camera);
        const pt = pickTerrainPoint();
        if (pt) {
          if (isOnUpperCliff(pt.x, pt.z)) {
            callbacksRef.current.onLockedCliffClick();
            return;
          }
          if (callbacksRef.current.onGroundClick) {
            callbacksRef.current.onGroundClick();
          }
          if (!suppressHeroRef.current && getIslandSquircleMetric(pt.x, pt.z) <= 0.83) {
            clearHeroTasks();
            const island = stateRef.current.islands[stateRef.current.activeIsland];
            const strict = findStrictWalkPath(
              island,
              heroMesh.position.x,
              heroMesh.position.z,
              pt.x,
              pt.z,
            );
            if (strict.reached && strict.waypoints.length > 0) {
              heroWaypoints = strict.waypoints;
              const dest = strict.waypoints[strict.waypoints.length - 1];
              const ty = getTerrainHeight(dest.x, dest.z);
              walkMarker.position.set(dest.x, ty + 0.05, dest.z);
              walkMarker.scale.setScalar(1);
              walkMarker.visible = true;
              walkMarkerTimer = 0.7;
            }
          }
        }
      };

      const onWheel = (e: WheelEvent) => {
        if (phaseRef.current !== 'playing' || blockAllCanvasRef.current) return;
        e.preventDefault();
        camZoomGoal = THREE.MathUtils.clamp(camZoomGoal - e.deltaY * 0.0011, 0.58, 2.2);
      };

      const onContextMenu = (e: MouseEvent) => e.preventDefault();

      const onKeyDown = (e: KeyboardEvent) => {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        keysHeld.add(e.code);
        if (e.code === 'KeyC' && phaseRef.current === 'playing') {
          camTargetGoal.set(0, 0.45, 0.5);
          camAzimuthGoal = Math.PI / 4;
          camZoomGoal = 1.0;
        }
      };

      const onKeyUp = (e: KeyboardEvent) => {
        keysHeld.delete(e.code);
      };

      const clearHeld = () => {
        keysHeld.clear();
        activePointers.clear();
        isDragging = false;
        wasPinching = false;
      };

      const canvas = renderer.domElement;
      canvas.addEventListener('pointerdown', onPointerDown);
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerCancel);
      canvas.addEventListener('wheel', onWheel, { passive: false });
      canvas.addEventListener('contextmenu', onContextMenu);
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      window.addEventListener('blur', clearHeld);

      const onResize = () => {
        if (!container) return;
        const w = container.clientWidth || window.innerWidth;
        const h = container.clientHeight || window.innerHeight;
        const asp = w / Math.max(1, h);
        camera.left = (-FRUSTUM_SIZE * asp) / 2;
        camera.right = (FRUSTUM_SIZE * asp) / 2;
        camera.top = FRUSTUM_SIZE / 2;
        camera.bottom = -FRUSTUM_SIZE / 2;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        toonPost.setSize(w, h);
        toonPost.render(scene, camera);
      };
      const resizeObserver = new ResizeObserver(onResize);
      resizeObserver.observe(container);

      apiRef.current = {
        resetCamera: () => {
          camTargetGoal.set(0, 0.45, 0.5);
          camAzimuthGoal = Math.PI / 4;
          camZoomGoal = 1.0;
        },
        triggerBurst: (events: GameFeedbackEvent[]) => {
          const rect = renderer.domElement.getBoundingClientRect();
          const popups: FloatingPopup[] = [];
          for (const ev of events) {
            const wx = ev.gx * TILE_SIZE;
            const wz = ev.gz * TILE_SIZE;
            const burstColor =
              ev.tone === 'wood'
                ? 0xc47f3b
                : ev.tone === 'stone'
                  ? 0xb4bcc2
                  : ev.tone === 'ruby'
                    ? 0xe84a7a
                    : 0xffd152;
            spawnParticles(wx, wz, burstColor, ev.heavy ? 20 : 8);
            for (const ent of stateRef.current.islands[stateRef.current.activeIsland].entities) {
              if (ent.gx === ev.gx && ent.gz === ev.gz) {
                const rec = entityMeshMap.get(ent.id);
                if (rec) rec.wobble = Math.max(rec.wobble, ev.heavy ? 1 : 0.6);
              }
            }
            if (ev.heavy) {
              cameraTrauma = Math.min(1, cameraTrauma + 0.38);
              hitstopTimer = 0.04;
            }
            _vec3.set(wx, getTerrainHeight(wx, wz) + 1.8, wz);
            _vec3.project(camera);
            if (_vec3.z >= -1 && _vec3.z <= 1) {
              popups.push({
                id: ev.id,
                screenX: ((_vec3.x + 1) / 2) * rect.width,
                screenY: ((-_vec3.y + 1) / 2) * rect.height,
                text: ev.text,
                tone: ev.tone,
              });
            }
          }
          if (popups.length > 0 && callbacksRef.current.onPopupsSpawn) {
            callbacksRef.current.onPopupsSpawn(popups);
          }
        },
        projectGrid: (gx: number, gz: number, lift = 1.2) => {
          const rect = renderer.domElement.getBoundingClientRect();
          const wx = gx * TILE_SIZE;
          const wz = gz * TILE_SIZE;
          _vec3.set(wx, getTerrainHeight(wx, wz) + lift, wz);
          _vec3.project(camera);
          if (_vec3.z < -1 || _vec3.z > 1) return null;
          return {
            x: rect.left + ((_vec3.x + 1) / 2) * rect.width,
            y: rect.top + ((-_vec3.y + 1) / 2) * rect.height,
          };
        },
        enqueueHeroTask,
        clearHeroTasks,
        syncEntities,
        syncIslandPalette,
        syncBuildGhost,
      };

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }

      let frameId = 0;
      let disposed = false;
      let lastTime = performance.now();
      let elapsed = 0;
      let cropRefreshAcc = 0;
      let badgeRefreshAcc = 0;

      function afterDraw(cb: () => void) {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) return;
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      }

      function tick() {
        if (disposed) return;
        const now = performance.now();
        const rawDt = (now - lastTime) / 1000;
        lastTime = now;
        const dt = Math.min(Math.max(rawDt, 0.001), isSoftwareGl ? 0.2 : 0.05);

        if (hitstopTimer > 0) {
          hitstopTimer = Math.max(0, hitstopTimer - dt);
        }
        const simDt = hitstopTimer > 0 ? 0 : dt;
        elapsed += simDt;
        shaderUniforms.uTime.value = elapsed;
        animateLively(elapsed);
        const lvl = stateRef.current.level;
        if (lastSeenLevel !== null && lvl > lastSeenLevel && phaseRef.current === 'playing') danceOwed = true;
        lastSeenLevel = lvl;
        // Dance once the level-up window is closed, so the player actually sees it
        // (the window shows up a frame after the level changes, so wait until it has been closed for a moment)
        if (danceOwed) danceClearFor = blockAllCanvasRef.current ? 0 : danceClearFor + dt;
        if (danceOwed && danceClearFor > 0.5) {
          danceOwed = false;
          danceClearFor = 0;
          heroDanceTimer = 2.6;
          colonyAudio.play('levelup');
        }
        animateDying(simDt);

        cropRefreshAcc += dt;
        if (cropRefreshAcc >= 1.5) {
          cropRefreshAcc = 0;
          syncEntities();
        }

        badgeRefreshAcc += dt;
        if (badgeRefreshAcc >= 0.08) {
          badgeRefreshAcc = 0;
          projectQueueBadges();
          projectResourceBars();
        }

        const horiz = Math.cos(ISO_ELEVATION) * ISO_DISTANCE;
        const vert = Math.sin(ISO_ELEVATION) * ISO_DISTANCE;

        if (phaseRef.current === 'title') {
          const orbitAngle = elapsed * 0.1 + Math.PI / 4;
          const targetZoom = 0.92;
          if (Math.abs(camera.zoom - targetZoom) > 0.001) {
            camera.zoom = targetZoom;
            camera.updateProjectionMatrix();
          }
          camera.position.set(Math.sin(orbitAngle) * horiz, vert, Math.cos(orbitAngle) * horiz);
          camera.lookAt(0, 0.6, 0.5);
        } else {
          if (phaseRef.current === 'playing') {
            const panStep = (11.5 / Math.max(0.5, camZoom)) * simDt;
            const sinA = Math.sin(camAzimuth);
            const cosA = Math.cos(camAzimuth);
            let moveX = 0;
            let moveZ = 0;
            if (keysHeld.has('KeyW') || keysHeld.has('ArrowUp')) moveZ -= 1;
            if (keysHeld.has('KeyS') || keysHeld.has('ArrowDown')) moveZ += 1;
            if (keysHeld.has('KeyA') || keysHeld.has('ArrowLeft')) moveX -= 1;
            if (keysHeld.has('KeyD') || keysHeld.has('ArrowRight')) moveX += 1;
            if (moveX !== 0 || moveZ !== 0) {
              camTargetGoal.x = THREE.MathUtils.clamp(
                camTargetGoal.x + (moveX * cosA + moveZ * sinA) * panStep,
                -22,
                22,
              );
              camTargetGoal.z = THREE.MathUtils.clamp(
                camTargetGoal.z + (-moveX * sinA + moveZ * cosA) * panStep,
                -22,
                22,
              );
            }
            if (keysHeld.has('KeyQ')) camAzimuthGoal -= 1.5 * simDt;
            if (keysHeld.has('KeyE')) camAzimuthGoal += 1.5 * simDt;
          }

          const dampK = 1 - Math.exp(-8 * dt);
          camTarget.lerp(camTargetGoal, dampK);
          camAzimuth += (camAzimuthGoal - camAzimuth) * dampK;
          camZoom += (camZoomGoal - camZoom) * dampK;
          if (Math.abs(camera.zoom - camZoom) > 0.0005) {
            camera.zoom = camZoom;
            camera.updateProjectionMatrix();
          }

          const shakeAmt = cameraTrauma * cameraTrauma * 0.35;
          cameraTrauma = Math.max(0, cameraTrauma - dt * 2.2);
          const shakeX = shakeAmt > 0.001 ? Math.sin(now * 0.07) * shakeAmt : 0;
          const shakeY = shakeAmt > 0.001 ? Math.cos(now * 0.09) * shakeAmt : 0;

          camera.position.set(
            camTarget.x + Math.sin(camAzimuth) * horiz + shakeX,
            camTarget.y + vert + shakeY,
            camTarget.z + Math.cos(camAzimuth) * horiz,
          );
          camera.lookAt(camTarget);
        }

        // Gentle surf foam motion around clean natural shoreline
        foamRing.scale.setScalar(1 + Math.sin(elapsed * 1.5) * 0.012);

        // Hero Colonist A* collision-avoiding walk + walk-before-action with 3D Shovel / Hammer!
        if (walkMarkerTimer > 0) {
          walkMarkerTimer = Math.max(0, walkMarkerTimer - simDt);
          const p = 1 - walkMarkerTimer / 0.7;
          walkMarker.scale.setScalar(0.8 + p * 0.7);
          walkMarkerMat.opacity = (1 - p) * 0.85;
          if (walkMarkerTimer <= 0) walkMarker.visible = false;
        }
        if (actionBeacon.visible) {
          const pulse = 0.92 + Math.sin(elapsed * 7) * 0.12;
          actionBeacon.scale.setScalar(pulse);
        }

        const heroBody = heroMesh.getObjectByName('actorBody');
        const heroUpper = heroMesh.getObjectByName('upperBody');
        const heroLeftLeg = heroMesh.getObjectByName('leftLegPivot');
        const heroRightLeg = heroMesh.getObjectByName('rightLegPivot');
        const heroLeftArm = heroMesh.getObjectByName('leftArmPivot');
        const heroRightArm = heroMesh.getObjectByName('toolArm');
        const heroShovel = heroMesh.getObjectByName('heroShovel');
        const heroHammer = heroMesh.getObjectByName('heroHammer');
        const heroAxe = heroMesh.getObjectByName('heroAxe');
        const heroPick = heroMesh.getObjectByName('heroPick');

        if (heroActiveTask && heroActionPhase === 'acting') {
          // Face exact action spot and swing Shovel (dig/plant/harvest) or Hammer (build/hammer)!
          const lookDx = heroActiveTask.targetX - heroMesh.position.x;
          const lookDz = heroActiveTask.targetZ - heroMesh.position.z;
          if (Math.hypot(lookDx, lookDz) > 0.05) {
            heroMesh.rotation.y = Math.atan2(lookDx, lookDz);
          }

          const useShovel =
            heroActiveTask.actionKind === 'dig' ||
            heroActiveTask.actionKind === 'plant' ||
            heroActiveTask.actionKind === 'harvest';
          const useHammer =
            heroActiveTask.actionKind === 'hammer' ||
            heroActiveTask.actionKind === 'build' ||
            heroActiveTask.actionKind === 'place_stored';
          if (heroShovel) heroShovel.visible = useShovel;
          if (heroHammer) heroHammer.visible = useHammer;
          if (heroAxe) heroAxe.visible = false;
          if (heroPick) heroPick.visible = false;

          heroActionTimer += simDt;
          const actDur = 0.34;
          const tAct = Math.min(1, heroActionTimer / actDur);
          const swing = Math.sin(tAct * Math.PI * 2);
          if (heroBody) heroBody.position.y = Math.abs(swing) * 0.05;
          if (heroUpper) heroUpper.rotation.x = Math.max(0, swing) * 0.34;
          if (heroRightArm) heroRightArm.rotation.x = -0.8 + swing * 1.1;
          if (heroLeftArm) heroLeftArm.rotation.x = -0.45 + swing * 0.35;
          if (heroLeftLeg) heroLeftLeg.rotation.x = 0.14;
          if (heroRightLeg) heroRightLeg.rotation.x = -0.14;

          if (heroActionTimer >= actDur) {
            const finishedTask = heroActiveTask;
            if (heroShovel) heroShovel.visible = false;
            if (heroHammer) heroHammer.visible = false;
            if (heroAxe) heroAxe.visible = false;
            if (heroPick) heroPick.visible = false;
            if (heroUpper) heroUpper.rotation.x = 0;

            spawnParticles(
              finishedTask.targetX,
              finishedTask.targetZ,
              useShovel ? 0x7d4c24 : 0xd9a14a,
              10,
            );
            if (finishedTask.targetEntityId) {
              const rec = entityMeshMap.get(finishedTask.targetEntityId);
              if (rec) rec.wobble = 0.72;
            }

            heroActiveTask = null;
            heroActionPhase = 'idle';
            heroActionTimer = 0;
            actionBeacon.visible = false;
            callbacksRef.current.onHeroTaskArrive?.(finishedTask);
            startNextHeroTask();
          }
        } else if (heroWaypoints.length > 0) {
          if (heroShovel) heroShovel.visible = false;
          if (heroHammer) heroHammer.visible = false;
          if (heroAxe) heroAxe.visible = false;
          if (heroPick) heroPick.visible = false;
          if (heroUpper) heroUpper.rotation.x = 0.06;

          let remainingStep = 6.2 * simDt;
          let movedX = 0;
          let movedZ = 0;
          while (remainingStep > 0 && heroWaypoints.length > 0) {
            const wp = heroWaypoints[0];
            const dx = wp.x - heroMesh.position.x;
            const dz = wp.z - heroMesh.position.z;
            const dist = Math.hypot(dx, dz);
            if (dist <= remainingStep + 0.06) {
              heroMesh.position.x = wp.x;
              heroMesh.position.z = wp.z;
              movedX = dx;
              movedZ = dz;
              remainingStep -= dist;
              heroWaypoints.shift();
            } else {
              heroMesh.position.x += (dx / dist) * remainingStep;
              heroMesh.position.z += (dz / dist) * remainingStep;
              movedX = dx;
              movedZ = dz;
              remainingStep = 0;
            }
          }
          heroMesh.position.y = getTerrainHeight(heroMesh.position.x, heroMesh.position.z);
          if (Math.hypot(movedX, movedZ) > 0.001) {
            heroMesh.rotation.y = Math.atan2(movedX, movedZ);
          }

          heroWalkPhase += simDt * 13.5;
          const stride = Math.sin(heroWalkPhase);
          // Bouncy cartoon trot
          if (heroBody) heroBody.position.y = Math.abs(stride) * 0.16;
          if (heroLeftLeg) heroLeftLeg.rotation.x = stride * 0.74;
          if (heroRightLeg) heroRightLeg.rotation.x = -stride * 0.74;
          if (heroLeftArm) heroLeftArm.rotation.x = -stride * 0.62;
          if (heroRightArm) heroRightArm.rotation.x = stride * 0.62;

          if (heroWaypoints.length === 0 && heroActiveTask) {
            heroActionPhase = 'acting';
            heroActionTimer = 0;
          }
        } else if (heroDanceTimer > 0) {
          // Level-up victory dance: hop, spin, arms waving in the air
          heroDanceTimer = Math.max(0, heroDanceTimer - simDt);
          const dp = elapsed * 9;
          if (heroShovel) heroShovel.visible = false;
          if (heroHammer) heroHammer.visible = false;
          if (heroBody) heroBody.position.y = Math.abs(Math.sin(dp)) * 0.32;
          heroMesh.rotation.y += simDt * 5.5;
          if (heroUpper) heroUpper.rotation.x = 0;
          if (heroLeftArm) heroLeftArm.rotation.x = -2.6 + Math.sin(dp) * 0.5;
          if (heroRightArm) heroRightArm.rotation.x = -2.6 - Math.sin(dp) * 0.5;
          if (heroLeftLeg) heroLeftLeg.rotation.x = Math.sin(dp) * 0.5;
          if (heroRightLeg) heroRightLeg.rotation.x = -Math.sin(dp) * 0.5;
          if (Math.floor((heroDanceTimer + simDt) * 4) !== Math.floor(heroDanceTimer * 4)) {
            spawnParticles(heroMesh.position.x, heroMesh.position.z, 0xffd152, 6);
          }
        } else {
          if (heroShovel) heroShovel.visible = false;
          if (heroHammer) heroHammer.visible = false;
          if (heroUpper) heroUpper.rotation.x = 0;
          if (heroBody) heroBody.position.y = Math.sin(elapsed * 2.4) * 0.02;
          if (heroLeftLeg) heroLeftLeg.rotation.x *= 0.8;
          if (heroRightLeg) heroRightLeg.rotation.x *= 0.8;
          if (heroLeftArm) heroLeftArm.rotation.x *= 0.8;
          if (heroRightArm) heroRightArm.rotation.x *= 0.8;
        }

        // Helper to step any Worker smoothly along its A* collision-avoiding waypoints
        const advanceWorkerWaypoints = (
          w: WorkerVisual,
          speed: number,
          strideRate: number,
        ): boolean => {
          if (w.waypoints.length === 0) return true;
          let remaining = speed * simDt;
          let moveDx = 0;
          let moveDz = 0;
          while (remaining > 0 && w.waypoints.length > 0) {
            const wp = w.waypoints[0];
            const dx = wp.x - w.mesh.position.x;
            const dz = wp.z - w.mesh.position.z;
            const dist = Math.hypot(dx, dz);
            if (dist <= remaining + 0.08) {
              w.mesh.position.x = wp.x;
              w.mesh.position.z = wp.z;
              moveDx = dx;
              moveDz = dz;
              remaining -= dist;
              w.waypoints.shift();
            } else {
              w.mesh.position.x += (dx / dist) * remaining;
              w.mesh.position.z += (dz / dist) * remaining;
              moveDx = dx;
              moveDz = dz;
              remaining = 0;
            }
          }
          w.mesh.position.y = getTerrainHeight(w.mesh.position.x, w.mesh.position.z);
          if (Math.hypot(moveDx, moveDz) > 0.001) {
            w.mesh.rotation.y = Math.atan2(moveDx, moveDz);
          }
          w.walkPhase += simDt * strideRate;
          return w.waypoints.length === 0;
        };

        // Player-ordered Lumberjacks & Stonecutters: Route around ALL buildings, stack 3x3 piles & lounge on chair when 3/3 full!
        const activeIslandState = stateRef.current.islands[stateRef.current.activeIsland];
        for (const w of workerVisuals) {
          const wBody = w.mesh.getObjectByName('actorBody');
          const wUpper = w.mesh.getObjectByName('upperBody');
          const wLeftLeg = w.mesh.getObjectByName('leftLegPivot');
          const wRightLeg = w.mesh.getObjectByName('rightLegPivot');
          const wLeftArm = w.mesh.getObjectByName('leftArmPivot');
          const wToolArm = w.mesh.getObjectByName('toolArm');
          const wTool = w.mesh.getObjectByName('workerTool');
          const wCarried = w.mesh.getObjectByName('carriedResource');
          const wSleepPuffs = w.mesh.getObjectByName('sleepPuffs');
          const station = activeIslandState.entities.find((e) => e.id === w.id);
          const activeTargetId = station?.activeTargetId ?? null;
          const stationFull = station ? isStationFull(station) : false;

          if (w.state === 'resting_lounger') {
            if (!stationFull) {
              if (wBody) {
                wBody.rotation.x = 0;
                wBody.rotation.z = 0;
                wBody.position.z = 0;
              }
              if (wSleepPuffs) wSleepPuffs.visible = false;
              w.mesh.position.set(w.homeX, getTerrainHeight(w.homeX, w.homeZ), w.homeZ);
              assignWorkerFromStation(w);
              continue;
            }

            applyLoungerRestPose(w, elapsed);
            continue;
          }

          // Ensure upright standing orientation in all non-lounging states
          if (wBody) {
            wBody.rotation.x = 0;
            wBody.position.z = 0;
          }
          if (wSleepPuffs) wSleepPuffs.visible = false;

          if (w.state === 'idle') {
            if (wTool) wTool.visible = true;
            if (wCarried) wCarried.visible = false;
            if (wUpper) wUpper.rotation.x = 0;
            if (wBody) wBody.rotation.z = 0;

            if (stationFull) {
              w.state = 'resting_lounger';
              applyLoungerRestPose(w, elapsed);
              continue;
            }
            if (activeTargetId) {
              assignWorkerFromStation(w);
            } else {
              const distHome = Math.hypot(w.homeX - w.mesh.position.x, w.homeZ - w.mesh.position.z);
              if (distHome > 0.25) {
                if (w.waypoints.length === 0) {
                  w.waypoints = findWalkPath(
                    activeIslandState,
                    w.mesh.position.x,
                    w.mesh.position.z,
                    w.homeX,
                    w.homeZ,
                  );
                }
                advanceWorkerWaypoints(w, 2.8, 10);
                const stride = Math.sin(w.walkPhase);
                if (wBody) wBody.position.y = Math.abs(stride) * 0.08;
                if (wLeftLeg) wLeftLeg.rotation.x = stride * 0.65;
                if (wRightLeg) wRightLeg.rotation.x = -stride * 0.65;
                if (wLeftArm) wLeftArm.rotation.x = -stride * 0.5;
                if (wToolArm) wToolArm.rotation.x = stride * 0.45;
              } else {
                w.waypoints = [];
                if (wBody) wBody.position.y = Math.sin(elapsed * 2.2 + w.homeX) * 0.02;
                if (wLeftLeg) wLeftLeg.rotation.x *= 0.8;
                if (wRightLeg) wRightLeg.rotation.x *= 0.8;
                if (wLeftArm) wLeftArm.rotation.x *= 0.8;
                if (wToolArm) wToolArm.rotation.x *= 0.8;
              }
            }
          } else if (w.state === 'walk_to_target') {
            if (wTool) wTool.visible = true;
            if (wCarried) wCarried.visible = false;
            if (wUpper) wUpper.rotation.x = 0.06;

            if (
              stationFull ||
              !w.targetEntityId ||
              !entityMeshMap.has(w.targetEntityId) ||
              activeTargetId !== w.targetEntityId
            ) {
              assignWorkerFromStation(w);
              continue;
            }

            const arrived = advanceWorkerWaypoints(w, 3.45, 11);
            if (!arrived) {
              const stride = Math.sin(w.walkPhase);
              if (wBody) wBody.position.y = Math.abs(stride) * 0.09;
              if (wLeftLeg) wLeftLeg.rotation.x = stride * 0.72;
              if (wRightLeg) wRightLeg.rotation.x = -stride * 0.72;
              if (wLeftArm) wLeftArm.rotation.x = -stride * 0.58;
              if (wToolArm) wToolArm.rotation.x = stride * 0.52;
            } else {
              w.state = 'harvesting';
              w.timer = 0;
              w.hitStep = 0;
            }
          } else if (w.state === 'harvesting') {
            if (
              stationFull ||
              !w.targetEntityId ||
              !entityMeshMap.has(w.targetEntityId) ||
              activeTargetId !== w.targetEntityId
            ) {
              assignWorkerFromStation(w);
              continue;
            }

            if (wTool) wTool.visible = true;
            if (wCarried) wCarried.visible = false;
            w.mesh.rotation.y = Math.atan2(w.targetX - w.mesh.position.x, w.targetZ - w.mesh.position.z);
            if (wLeftLeg) wLeftLeg.rotation.x = 0.12;
            if (wRightLeg) wRightLeg.rotation.x = -0.12;
            if (wBody) wBody.position.y = 0;

            w.timer += simDt;
            const chopCycle = w.timer * 3.4;
            const swingWave = Math.sin(chopCycle);
            if (wToolArm) wToolArm.rotation.x = -0.75 + swingWave * 1.15;
            if (wLeftArm) wLeftArm.rotation.x = -0.45 + swingWave * 0.35;
            if (wUpper) wUpper.rotation.x = Math.max(0, swingWave) * 0.28;

            const curHit = Math.floor((w.timer + 0.25) / 1.4);
            if (curHit > w.hitStep) {
              w.hitStep = curHit;
              if (w.targetEntityId) {
                const rec = entityMeshMap.get(w.targetEntityId);
                if (rec) rec.wobble = 0.72;
              }
              spawnParticles(
                w.targetX,
                w.targetZ,
                w.role === 'lumberjack' ? 0xc47f3b : 0xb8c2c8,
                5,
              );
            }
          } else if (w.state === 'walk_back_carry') {
            if (wTool) wTool.visible = false;
            if (wCarried) wCarried.visible = true;
            if (wUpper) wUpper.rotation.x = -0.08;

            if (w.waypoints.length === 0) {
              const distHome = Math.hypot(w.homeX - w.mesh.position.x, w.homeZ - w.mesh.position.z);
              if (distHome > 0.25) {
                w.waypoints = findWalkPath(
                  activeIslandState,
                  w.mesh.position.x,
                  w.mesh.position.z,
                  w.homeX,
                  w.homeZ,
                );
              }
            }
            const arrived = advanceWorkerWaypoints(w, 2.65, 9.5);
            if (!arrived) {
              const stride = Math.sin(w.walkPhase);
              if (wBody) {
                wBody.position.y = Math.abs(stride) * 0.07;
                wBody.rotation.z = stride * 0.06;
              }
              if (wLeftLeg) wLeftLeg.rotation.x = stride * 0.62;
              if (wRightLeg) wRightLeg.rotation.x = -stride * 0.62;
              if (wLeftArm) wLeftArm.rotation.x = -1.18 + Math.abs(stride) * 0.08;
              if (wToolArm) wToolArm.rotation.x = -1.18 + Math.abs(stride) * 0.08;
            } else {
              if (wBody) wBody.rotation.z = 0;
              if (wCarried) wCarried.visible = false;
              if (wTool) wTool.visible = true;
              w.state = 'deliver_pause';
              w.timer = 0;
            }
          } else {
            if (wLeftLeg) wLeftLeg.rotation.x *= 0.8;
            if (wRightLeg) wRightLeg.rotation.x *= 0.8;
            if (wLeftArm) wLeftArm.rotation.x *= 0.8;
            if (wToolArm) wToolArm.rotation.x *= 0.8;
            if (wUpper) wUpper.rotation.x = 0;
            w.timer += simDt;
            if (w.timer >= 0.45) {
              assignWorkerFromStation(w);
            }
          }
        }

        // Entity sway, Windmill sails, badges, queue rings, wobble
        for (const rec of entityMeshMap.values()) {
          if (rec.wobble > 0.005) {
            rec.wobble = Math.max(0, rec.wobble - dt * 4.5);
            const s = Math.sin(rec.wobble * Math.PI * 3) * rec.wobble * 0.14;
            rec.group.rotation.z = s;
            rec.group.scale.set(1 + rec.wobble * 0.08, 1 - rec.wobble * 0.08, 1 + rec.wobble * 0.08);
          } else if (rec.group === hoveredGroup) {
            // hovered objects "breathe" slightly bigger so they read as clickable
            rec.group.rotation.z = 0;
            const hs = 1.04 + Math.sin(elapsed * 6.5) * 0.015;
            rec.group.scale.set(hs, hs, hs);
          } else {
            rec.group.rotation.z = 0;
            rec.group.scale.set(1, 1, 1);
          }

          const sway = rec.group.getObjectByName('swayCrown');
          if (sway) {
            sway.rotation.z = Math.sin(elapsed * 1.7 + rec.group.position.x) * 0.05;
          }
          const sails = rec.group.getObjectByName('windmillSails');
          if (sails) {
            sails.rotation.z -= simDt * 1.35;
          }
          if (rec.group.userData.hasSmoke) rec.group.traverse((child) => {
            if (child.name === 'smokePuff') {
              const base = (child.userData.baseY ??= child.position.y) as number;
              const t = (elapsed * 0.45 + child.position.x * 3) % 1;
              child.position.y = base + t * 0.5;
              child.scale.setScalar(0.8 + t * 0.7);
            }
          });
          const badge = rec.group.getObjectByName('floatingBadge');
          if (badge) {
            badge.rotation.y = elapsed * 2.2;
            badge.position.y += Math.sin(elapsed * 4.2) * 0.004;
          }
          const qRing = rec.group.getObjectByName('queueRing');
          if (qRing) {
            qRing.rotation.y = elapsed * 0.8;
          }
        }

        // Hover glow pulse (and re-apply if the hovered object was rebuilt)
        if (hoveredEntityId) {
          const rec = entityMeshMap.get(hoveredEntityId);
          if (!rec) setHoveredEntity(null);
          else if (rec.group !== hoveredGroup) applyHighlight(rec.group);
          const glow = 0.1 + Math.sin(elapsed * 6.5) * 0.05;
          for (const hl of highlightCache.values()) hl.emissiveIntensity = glow;
        }

        updateSkyLife(simDt, elapsed);

        // Subtle luminous breathing on build ghost
        if (ghostRoot.visible) {
          const pulse = 0.78 + Math.sin(elapsed * 6) * 0.18;
          ghostValidMat.emissiveIntensity = pulse;
          ghostInvalidMat.emissiveIntensity = pulse;
        }

        // Update pooled particle ring buffer
        let anyParticleMoved = false;
        for (let i = 0; i < MAX_PARTICLES; i += 1) {
          const p = particles[i];
          if (!p.active) continue;
          anyParticleMoved = true;
          p.life += dt;
          if (p.life >= p.maxLife) {
            p.active = false;
            _vec3.set(0, -100, 0);
            _scale.set(0, 0, 0);
            _mat4.compose(_vec3, _quat, _scale);
            particleMesh.setMatrixAt(i, _mat4);
          } else {
            p.vy -= 9.5 * dt;
            p.x += p.vx * dt;
            p.y = Math.max(0.08, p.y + p.vy * dt);
            p.z += p.vz * dt;
            const s = p.size * (1 - p.life / p.maxLife);
            _vec3.set(p.x, p.y, p.z);
            _scale.set(s, s, s);
            _mat4.compose(_vec3, _quat, _scale);
            particleMesh.setMatrixAt(i, _mat4);
          }
        }
        if (anyParticleMoved) {
          particleMesh.instanceMatrix.needsUpdate = true;
        }

        toonPost.render(scene, camera);

        if (isSoftwareGl) {
          afterDraw(tick);
        } else {
          frameId = requestAnimationFrame(tick);
        }
      }

      tick();

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        resizeObserver.disconnect();
        canvas.removeEventListener('pointerdown', onPointerDown);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerCancel);
        canvas.removeEventListener('wheel', onWheel);
        canvas.removeEventListener('contextmenu', onContextMenu);
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        window.removeEventListener('blur', clearHeld);
        envTex.dispose();
        textures.dispose();
        mats.dispose();
        terrainGeo.dispose();
        terrainMat.dispose();
        oceanGeo.dispose();
        oceanMat.dispose();
        foamRing.geometry.dispose();
        (foamRing.material as THREE.Material).dispose();
        hoverTile.geometry.dispose();
        hoverMat.dispose();
        clearHighlight();
        for (const hl of highlightCache.values()) hl.dispose();
        disposeSkyLife();
        walkMarker.geometry.dispose();
        walkMarkerMat.dispose();
        actionBeacon.geometry.dispose();
        actionBeaconMat.dispose();
        ghostValidMat.dispose();
        ghostInvalidMat.dispose();
        ghostPadValidMat.dispose();
        ghostPadInvalidMat.dispose();
        particleGeo.dispose();
        particleMat.dispose();
        cliffStoneAltMat.dispose();
        toonPost.dispose();
        renderer.dispose();
      };
    }, []);

    return (
      <div
        ref={mountRef}
        data-testid="island-3d-viewport"
        className="fixed inset-0 w-full h-full z-0 cursor-pointer touch-none"
      />
    );
  },
);
