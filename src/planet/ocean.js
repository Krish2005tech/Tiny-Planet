// Ocean: an icosphere at the same level as the terrain (so its vertices line
// up with terrain vertices and per-vertex depth can be baked directly), drawn
// with a custom shader:
//   - 3 summed sine waves displace vertices radially (gentle, ~0.003)
//   - facet normals from screen-space derivatives → low-poly sparkle
//   - color shallow→deep by baked depth, foam where shallow, sea ice blend
//   - Blinn-Phong sun glint and a fresnel rim

import * as THREE from 'three';
import { OCEAN } from '../config.js';

const vertexShader = /* glsl */ `
  attribute float aDepth;
  attribute float aIce;
  uniform float uTime;
  uniform float uRadius;
  uniform float uWaveAmp;
  varying float vDepth;
  varying float vIce;
  varying vec3 vWorldPos;
  varying vec3 vSphereN;
  void main() {
    vec3 n = normalize(position);
    float w = 0.5 * sin(dot(n, vec3(23.0, 17.0, 3.0)) + uTime * 1.3)
            + 0.3 * sin(dot(n, vec3(-11.0, 29.0, 13.0)) + uTime * 1.7)
            + 0.2 * sin(dot(n, vec3(7.0, -5.0, 31.0)) + uTime * 0.9);
    vec3 p = n * (uRadius + w * uWaveAmp);
    vec4 wp = modelMatrix * vec4(p, 1.0);
    vWorldPos = wp.xyz;
    vSphereN = normalize(mat3(modelMatrix) * n);
    vDepth = aDepth;
    vIce = aIce;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uShallow;
  uniform vec3 uDeep;
  uniform vec3 uFoam;
  uniform vec3 uIce;
  uniform vec3 uRim;
  uniform float uTime;
  uniform float uDepthScale;
  uniform float uFoamDepth;
  uniform float uAlphaShallow;
  uniform float uAlphaDeep;
  uniform float uShininess;
  uniform float uSpecular;
  uniform float uRimStrength;
  varying float vDepth;
  varying float vIce;
  varying vec3 vWorldPos;
  varying vec3 vSphereN;
  void main() {
    vec3 fn = normalize(cross(dFdx(vWorldPos), dFdy(vWorldPos)));
    if (dot(fn, vSphereN) < 0.0) fn = -fn;
    vec3 V = normalize(cameraPosition - vWorldPos);

    float d = smoothstep(0.0, 1.0, clamp(vDepth / uDepthScale, 0.0, 1.0));
    vec3 col = mix(uShallow, uDeep, d);

    float foam = 1.0 - smoothstep(0.0, uFoamDepth, vDepth);
    foam *= 0.75 + 0.25 * sin(uTime * 2.0 + (vWorldPos.x + vWorldPos.z) * 60.0);
    col = mix(col, uFoam, foam * 0.85);
    col = mix(col, uIce, vIce);

    float diff = max(dot(fn, uSunDir), 0.0);
    float day = smoothstep(-0.15, 0.25, dot(vSphereN, uSunDir));
    vec3 H = normalize(uSunDir + V);
    float spec = pow(max(dot(fn, H), 0.0), uShininess) * (1.0 - vIce) * day;
    float fres = pow(1.0 - max(dot(fn, V), 0.0), 3.0);

    vec3 lit = col * (0.06 + 0.85 * diff * uSunColor)
             + spec * uSunColor * uSpecular
             + fres * uRim * uRimStrength * day;
    float alpha = mix(uAlphaShallow, uAlphaDeep, d);
    alpha = max(alpha, max(foam * 0.85, vIce));
    gl_FragColor = vec4(lit, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class Ocean {
  constructor(sunDirUniform, sunColor, reducedMotion) {
    this.material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      transparent: true,
      uniforms: {
        uTime: { value: 0 },
        uRadius: { value: 1 },
        uWaveAmp: { value: reducedMotion ? 0 : OCEAN.WAVE_AMPLITUDE },
        uSunDir: sunDirUniform,
        uSunColor: { value: new THREE.Color(sunColor) },
        uShallow: { value: new THREE.Color(OCEAN.SHALLOW) },
        uDeep: { value: new THREE.Color(OCEAN.DEEP) },
        uFoam: { value: new THREE.Color(OCEAN.FOAM) },
        uIce: { value: new THREE.Color(OCEAN.ICE) },
        uRim: { value: new THREE.Color(OCEAN.RIM) },
        uDepthScale: { value: OCEAN.DEPTH_SCALE },
        uFoamDepth: { value: OCEAN.FOAM_DEPTH },
        uAlphaShallow: { value: OCEAN.ALPHA_SHALLOW },
        uAlphaDeep: { value: OCEAN.ALPHA_DEEP },
        uShininess: { value: OCEAN.SHININESS },
        uSpecular: { value: OCEAN.SPECULAR },
        uRimStrength: { value: OCEAN.RIM },
      },
    });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.material);
    this.mesh.name = 'ocean';
    this.mesh.renderOrder = 1;
    this.radiusFrom = 1;
    this.radiusTo = 1;
    this.radiusT = 1;
    this.reducedMotion = reducedMotion;
  }

  setSphere(sphere) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(sphere.vertices.slice(), 3));
    geometry.setIndex(new THREE.BufferAttribute(sphere.faces.slice(), 1));
    this.depth = new THREE.BufferAttribute(new Float32Array(sphere.vertexCount), 1);
    this.ice = new THREE.BufferAttribute(new Float32Array(sphere.vertexCount), 1);
    geometry.setAttribute('aDepth', this.depth);
    geometry.setAttribute('aIce', this.ice);
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.1);
    this.mesh.geometry.dispose();
    this.mesh.geometry = geometry;
  }

  setAttributes(vertexDepth, vertexIce) {
    this.depth.array.set(vertexDepth);
    this.ice.array.set(vertexIce);
    this.depth.needsUpdate = true;
    this.ice.needsUpdate = true;
  }

  /** Move the sea surface, easing over OCEAN.EASE_MS unless `snap`. */
  setRadius(r, snap) {
    if (snap) {
      this.radiusFrom = this.radiusTo = r;
      this.radiusT = 1;
      this.material.uniforms.uRadius.value = r;
      return;
    }
    if (r === this.radiusTo) return;
    this.radiusFrom = this.material.uniforms.uRadius.value;
    this.radiusTo = r;
    this.radiusT = 0;
  }

  tick(dtMs, elapsed) {
    this.material.uniforms.uTime.value = elapsed * OCEAN.WAVE_SPEED;
    if (this.radiusT < 1) {
      this.radiusT = Math.min(1, this.radiusT + dtMs / OCEAN.EASE_MS);
      const e = 1 - (1 - this.radiusT) ** 3;
      this.material.uniforms.uRadius.value = this.radiusFrom + (this.radiusTo - this.radiusFrom) * e;
    }
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
