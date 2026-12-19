// Starfield: points on a large sphere with per-star size/brightness/tint and
// a shader-driven twinkle. Star placement is seeded (stable between visits);
// twinkle phase is purely cosmetic.

import * as THREE from 'three';
import { STARS } from '../config.js';
import { createRng } from '../rng.js';

const vertexShader = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute vec3 aColor;
  uniform float uTime;
  uniform float uPixelRatio;
  varying vec3 vColor;
  varying float vTwinkle;
  void main() {
    vColor = aColor;
    // Two out-of-phase sines → irregular, gentle flicker.
    vTwinkle = 0.75 + 0.25 * sin(uTime * (1.0 + aPhase) + aPhase * 6.2831)
                    * sin(uTime * 0.37 + aPhase * 12.0);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = aSize * uPixelRatio;
  }
`;

const fragmentShader = /* glsl */ `
  varying vec3 vColor;
  varying float vTwinkle;
  void main() {
    // Soft round dot.
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.0, d);
    gl_FragColor = vec4(vColor * vTwinkle, a * vTwinkle);
  }
`;

export function createStars(pixelRatio) {
  const rng = createRng('starfield', 'stars');
  const n = STARS.COUNT;
  const positions = new Float32Array(n * 3);
  const sizes = new Float32Array(n);
  const phases = new Float32Array(n);
  const colors = new Float32Array(n * 3);
  const v = [0, 0, 0];
  const tint = new THREE.Color();

  for (let i = 0; i < n; i++) {
    rng.unitVector(v);
    positions.set([v[0] * STARS.RADIUS, v[1] * STARS.RADIUS, v[2] * STARS.RADIUS], i * 3);
    // Bias toward small stars: few bright ones read as more natural.
    const s = rng.next() ** 3;
    sizes[i] = STARS.MIN_SIZE + (STARS.MAX_SIZE - STARS.MIN_SIZE) * s;
    phases[i] = rng.next();
    const brightness = 0.45 + 0.55 * s;
    if (rng.chance(STARS.TINT_CHANCE)) {
      tint.setHSL(rng.chance(0.5) ? 0.6 : 0.08, 0.6, 0.8);
    } else {
      tint.setRGB(1, 1, 1);
    }
    colors[i * 3] = tint.r * brightness;
    colors[i * 3 + 1] = tint.g * brightness;
    colors[i * 3 + 2] = tint.b * brightness;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));

  const material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: pixelRatio },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.name = 'stars';
  points.frustumCulled = false;
  points.renderOrder = -1;

  return {
    object: points,
    update(elapsed) {
      material.uniforms.uTime.value = elapsed * STARS.TWINKLE_SPEED;
    },
    setPixelRatio(pr) {
      material.uniforms.uPixelRatio.value = pr;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
