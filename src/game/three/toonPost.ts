import * as THREE from 'three';

/**
 * Hand-painted social-farm finish for the whole scene, applied as one full-screen pass:
 * - a dark ink outline wherever depth jumps (object silhouettes against ground, sky, each other)
 * - a warm "storybook" colour grade so every model, terrain and effect shares one palette
 *
 * The scene is rendered into an off-screen target with a depth texture, then this pass
 * draws it to the screen with tone mapping and sRGB output applied at the end.
 */
export interface ToonPost {
  render(scene: THREE.Scene, camera: THREE.OrthographicCamera): void;
  setSize(width: number, height: number): void;
  dispose(): void;
}

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform vec2 uTexel;
uniform float uNear;
uniform float uFar;
uniform float uZoom;
uniform float uInk;
varying vec2 vUv;

// Orthographic depth is linear in view space
float viewDepth(vec2 uv) {
  return uNear + texture2D(tDepth, uv).x * (uFar - uNear);
}

void main() {
  vec4 base = texture2D(tColor, vUv);

  float d0 = viewDepth(vUv);
  float dl = viewDepth(vUv - vec2(uTexel.x, 0.0));
  float dr = viewDepth(vUv + vec2(uTexel.x, 0.0));
  float du = viewDepth(vUv + vec2(0.0, uTexel.y));
  float dd = viewDepth(vUv - vec2(0.0, uTexel.y));

  // Second difference ignores smooth slopes (ground, cliffs) and fires only on real depth steps.
  // Thresholds are in world units, scaled by zoom so lines stay stable while zooming.
  float lap = max(abs(dl + dr - 2.0 * d0), abs(du + dd - 2.0 * d0));
  float edge = smoothstep(0.16 / uZoom, 0.42 / uZoom, lap);

  vec3 col = base.rgb;

  // Juicy cartoon grade: punchy saturation, golden highlights, slightly creamy shadows
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(luma), col, 1.04);
  col = max(col, vec3(0.0));
  col *= vec3(1.05, 1.0, 0.9);
  col = mix(col, col * vec3(1.03, 0.97, 0.88) + vec3(0.012, 0.008, 0.0), 0.5);

  // Ink: a deep brown-tinted version of the underlying colour, like a painted outline
  vec3 ink = col * vec3(0.2, 0.17, 0.13) + vec3(0.012, 0.007, 0.003);
  col = mix(col, ink, edge * uInk);

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createToonPost(
  renderer: THREE.WebGLRenderer,
  opts: { multisample: boolean },
): ToonPost {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const depthTexture = new THREE.DepthTexture(size.x, size.y);
  depthTexture.type = THREE.UnsignedIntType;
  const target = new THREE.WebGLRenderTarget(size.x, size.y, {
    type: THREE.HalfFloatType,
    samples: opts.multisample ? 4 : 0,
    depthTexture,
  });

  const material = new THREE.ShaderMaterial({
    uniforms: {
      tColor: { value: target.texture },
      tDepth: { value: depthTexture },
      uTexel: { value: new THREE.Vector2(1 / size.x, 1 / size.y) },
      uNear: { value: 0 },
      uFar: { value: 1 },
      uZoom: { value: 1 },
      uInk: { value: 0.82 },
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    depthTest: false,
    depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const quadScene = new THREE.Scene();
  quadScene.add(quad);
  const quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const updateTexel = (w: number, h: number) => {
    // Line width follows CSS pixels, so outlines look the same on retina and regular screens
    const dpr = renderer.getPixelRatio();
    const px = Math.max(1, dpr * 1.25);
    material.uniforms.uTexel.value.set(px / w, px / h);
  };
  updateTexel(size.x, size.y);

  return {
    render(scene, camera) {
      material.uniforms.uNear.value = camera.near;
      material.uniforms.uFar.value = camera.far;
      material.uniforms.uZoom.value = camera.zoom;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.render(quadScene, quadCamera);
    },
    setSize() {
      const s = renderer.getDrawingBufferSize(new THREE.Vector2());
      target.setSize(s.x, s.y);
      updateTexel(s.x, s.y);
    },
    dispose() {
      target.dispose();
      depthTexture.dispose();
      material.dispose();
      quad.geometry.dispose();
    },
  };
}
