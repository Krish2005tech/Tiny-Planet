// Atmosphere rim glow: a back-faced sphere slightly larger than the planet.
// Intensity follows a fresnel-like falloff in view space; color shifts from
// blue on the day side to orange near the terminator and fades out at night.

import * as THREE from 'three';
import { ATMOSPHERE } from '../config.js';

const vertexShader = /* glsl */ `
  varying vec3 vViewNormal;
  varying vec3 vWorldNormal;
  void main() {
    vViewNormal = normalize(normalMatrix * normal);
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uDay;
  uniform vec3 uDusk;
  uniform float uIntensity;
  uniform float uPower;
  varying vec3 vViewNormal;
  varying vec3 vWorldNormal;
  void main() {
    // Back faces: the view-space normal points away from the viewer. Its -z grows
    // from 0 at the outer limb to ~0.5 at the planet silhouette, so the glow is
    // brightest hugging the planet and fades to nothing at the outer edge.
    float t = clamp(-vViewNormal.z / 0.55, 0.0, 1.0);
    float rim = pow(t, uPower);
    float sd = dot(vWorldNormal, uSunDir);
    float day = smoothstep(-0.35, 0.25, sd);
    float dusk = exp(-sd * sd * 14.0);
    vec3 col = mix(uDay, uDusk, dusk * 0.85);
    gl_FragColor = vec4(col * rim * day * uIntensity, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createAtmosphere(sunDirUniform) {
  const geometry = new THREE.IcosahedronGeometry(ATMOSPHERE.RADIUS, 5);
  const material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      uSunDir: sunDirUniform,
      uDay: { value: new THREE.Color(ATMOSPHERE.DAY_COLOR) },
      uDusk: { value: new THREE.Color(ATMOSPHERE.DUSK_COLOR) },
      uIntensity: { value: ATMOSPHERE.INTENSITY },
      uPower: { value: ATMOSPHERE.POWER },
    },
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'atmosphere';
  mesh.renderOrder = 2;
  return {
    object: mesh,
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
