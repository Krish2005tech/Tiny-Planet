// Instanced decor: pines, broadleaf trees, palms, cacti, rocks and peaks,
// one InstancedMesh (one draw call) per type, plus optional city lights.
//
// Placement is deterministic: each face has a seeded hash u ∈ [0,1). A face
// spawns type k if u falls inside k's slot of the biome's cumulative density
// list. Because u is fixed per face and densities change continuously, sliding
// temperature/rainfall swaps decor face-by-face instead of reshuffling.
//
// Pop-in/out: per face we track (current type, next type, anim 0..1). When the
// type changes, the old instance shrinks to 0, then the new one grows to 1.
// Matrices are rewritten only while some face is animating.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DECOR } from '../config.js';
import { BIOME } from './biomes.js';

export const DECOR_TYPE = { NONE: 0, PINE: 1, BROADLEAF: 2, PALM: 3, CACTUS: 4, ROCK: 5, PEAK: 6 };
const TYPE_COUNT = 7;

/** Relative size per type. */
const TYPE_SCALE = [0, 1, 1, 1.1, 0.8, 0.7, 2.6];

/** Biome → cumulative [type, density] list (density = probability per face). */
const BIOME_DECOR = [];
BIOME_DECOR[BIOME.TAIGA] = [[DECOR_TYPE.PINE, 0.55]];
BIOME_DECOR[BIOME.TEMPERATE_FOREST] = [[DECOR_TYPE.BROADLEAF, 0.45], [DECOR_TYPE.PINE, 0.1]];
BIOME_DECOR[BIOME.RAINFOREST] = [[DECOR_TYPE.BROADLEAF, 0.5], [DECOR_TYPE.PALM, 0.15]];
BIOME_DECOR[BIOME.SAVANNA] = [[DECOR_TYPE.BROADLEAF, 0.06], [DECOR_TYPE.PALM, 0.02]];
BIOME_DECOR[BIOME.GRASSLAND] = [[DECOR_TYPE.BROADLEAF, 0.05]];
BIOME_DECOR[BIOME.SWAMP] = [[DECOR_TYPE.BROADLEAF, 0.22]];
BIOME_DECOR[BIOME.BEACH] = [[DECOR_TYPE.PALM, 0.14]];
BIOME_DECOR[BIOME.DESERT] = [[DECOR_TYPE.CACTUS, 0.07], [DECOR_TYPE.ROCK, 0.03]];
BIOME_DECOR[BIOME.BADLANDS] = [[DECOR_TYPE.ROCK, 0.09], [DECOR_TYPE.CACTUS, 0.03]];
BIOME_DECOR[BIOME.TUNDRA] = [[DECOR_TYPE.ROCK, 0.04], [DECOR_TYPE.PINE, 0.03]];
BIOME_DECOR[BIOME.ALPINE] = [[DECOR_TYPE.PEAK, 0.22], [DECOR_TYPE.ROCK, 0.1]];
BIOME_DECOR[BIOME.SNOW_PEAK] = [[DECOR_TYPE.PEAK, 0.3]];

const CITY_BIOMES = new Set([BIOME.GRASSLAND, BIOME.TEMPERATE_FOREST, BIOME.SAVANNA, BIOME.BEACH]);

// --- low-poly shape builders (vertex-colored, unit height ≈ 1, base at y = 0) ---------

function part(geometry, hex, tx = 0, ty = 0, tz = 0, sx = 1, sy = 1, sz = 1, rz = 0) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  if (g !== geometry) geometry.dispose();
  g.scale(sx, sy, sz);
  if (rz) g.rotateZ(rz);
  g.translate(tx, ty, tz);
  const c = new THREE.Color(hex);
  const n = g.getAttribute('position').count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.deleteAttribute('uv');
  return g;
}

function merge(parts) {
  const g = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  g.computeVertexNormals();
  return g;
}

const TRUNK = 0x7a5a3c;
const SHAPES = {
  [DECOR_TYPE.PINE]: () =>
    merge([
      part(new THREE.CylinderGeometry(0.06, 0.08, 0.3, 5), TRUNK, 0, 0.15),
      part(new THREE.ConeGeometry(0.34, 0.55, 6), 0x3f6e4c, 0, 0.5),
      part(new THREE.ConeGeometry(0.25, 0.45, 6), 0x4b7d57, 0, 0.82),
    ]),
  [DECOR_TYPE.BROADLEAF]: () =>
    merge([
      part(new THREE.CylinderGeometry(0.06, 0.08, 0.4, 5), TRUNK, 0, 0.2),
      part(new THREE.IcosahedronGeometry(0.34, 0), 0x5c9e55, 0, 0.62),
      part(new THREE.IcosahedronGeometry(0.22, 0), 0x6aad5f, 0.14, 0.78, 0.06),
    ]),
  [DECOR_TYPE.PALM]: () => {
    const parts = [part(new THREE.CylinderGeometry(0.035, 0.06, 0.8, 5), 0x9a7b55, 0.05, 0.4, 0, 1, 1, 1, -0.12)];
    for (let i = 0; i < 5; i++) {
      const leaf = part(new THREE.ConeGeometry(0.07, 0.45, 3), 0x4f9a4f, 0, 0, 0, 1, 1, 0.35, Math.PI / 2.4);
      leaf.translate(0.16, 0, 0);
      leaf.rotateY((i / 5) * Math.PI * 2);
      leaf.translate(0.1, 0.8, 0);
      parts.push(leaf);
    }
    return merge(parts);
  },
  [DECOR_TYPE.CACTUS]: () =>
    merge([
      part(new THREE.CylinderGeometry(0.07, 0.08, 0.7, 6), 0x5f9a5a, 0, 0.35),
      part(new THREE.CylinderGeometry(0.045, 0.05, 0.26, 5), 0x5f9a5a, 0.13, 0.42),
      part(new THREE.CylinderGeometry(0.04, 0.045, 0.2, 5), 0x5f9a5a, -0.12, 0.5),
      part(new THREE.CylinderGeometry(0.03, 0.03, 0.12, 5), 0x5f9a5a, 0.07, 0.32, 0, 1, 1, 1, Math.PI / 2),
      part(new THREE.CylinderGeometry(0.03, 0.03, 0.12, 5), 0x5f9a5a, -0.07, 0.4, 0, 1, 1, 1, Math.PI / 2),
    ]),
  [DECOR_TYPE.ROCK]: () =>
    merge([
      part(new THREE.DodecahedronGeometry(0.3, 0), 0x8f8a84, 0, 0.12, 0, 1, 0.65, 0.9),
      part(new THREE.DodecahedronGeometry(0.18, 0), 0x9b968f, 0.25, 0.08, 0.1, 1, 0.7, 1),
    ]),
  [DECOR_TYPE.PEAK]: () =>
    merge([
      part(new THREE.ConeGeometry(0.5, 0.75, 5), 0x8b8680, 0, 0.375),
      part(new THREE.ConeGeometry(0.2, 0.3, 5), 0xffffff, 0, 0.6),
    ]),
};

export class Decor {
  constructor({ isMobile }) {
    this.group = new THREE.Group();
    this.group.name = 'decor';
    this.capacity = isMobile ? DECOR.MAX_INSTANCES_MOBILE : DECOR.MAX_INSTANCES;
    this.capacityScale = 1;
    this.material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.9,
      metalness: 0,
    });
    this.meshes = [null];
    for (let t = 1; t < TYPE_COUNT; t++) {
      const geometry = SHAPES[t]();
      const mesh = new THREE.InstancedMesh(geometry, this.material, this.capacity);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0;
      mesh.frustumCulled = false;
      // Per-instance tint (snow-dusted rocks, darker cold pines…).
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.capacity * 3), 3);
      this.meshes.push(mesh);
      this.group.add(mesh);
    }
    this.animating = false;
    this.counts = new Int32Array(TYPE_COUNT);
    this.sphere = null;
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3();
    this._up = new THREE.Vector3();
    this._yaw = new THREE.Quaternion();
    this._Y = new THREE.Vector3(0, 1, 0);
    this._c = new THREE.Color();
  }

  setSphere(sphere) {
    this.sphere = sphere;
    const n = sphere.faceCount;
    this.cur = new Uint8Array(n);
    this.next = new Uint8Array(n);
    this.anim = new Float32Array(n);
    this.pose = new Float32Array(n * 8); // position xyz, quaternion xyzw, scale
    this.tint = new Float32Array(n * 3);
    this.active = new Int32Array(n);
    this.activeCount = 0;
    // Smaller faces at higher levels → smaller decor, and vice versa.
    this.levelScale = Math.min(1.6, Math.max(0.7, 2 ** (5 - sphere.level)));
    for (let t = 1; t < TYPE_COUNT; t++) this.meshes[t].count = 0;
  }

  /** Halve capacity (auto-quality fallback). */
  reduce() {
    this.capacityScale = Math.max(0.25, this.capacityScale * 0.5);
  }

  /**
   * Decide which decor each face should have and start pop animations.
   * @param {object} terrain generateTerrain() result
   * @param {import('./climate.js').Climate} climate
   * @param {Float32Array} radii per-vertex terrain radius
   * @param {{snap?: boolean, repose?: boolean}} opts snap: skip animation (new level);
   *   repose: terrain heights changed, so recompute every instance position
   */
  populate(terrain, climate, radii, { snap = false, repose = false } = {}) {
    const { faceCount, faces, vertices } = this.sphere;
    const { hashA, hashB } = terrain;
    const { biome, temperature } = climate;
    const cap = Math.floor(this.capacity * this.capacityScale);

    // Expected count at full density → global scale so we stay under the cap.
    let expected = 0;
    for (let f = 0; f < faceCount; f++) {
      const list = BIOME_DECOR[biome[f]];
      if (list) for (const [, d] of list) expected += d;
    }
    const densityScale = Math.min(1, (cap * 0.95) / Math.max(1, expected));

    let count = 0;
    for (let f = 0; f < faceCount; f++) {
      let type = DECOR_TYPE.NONE;
      const list = BIOME_DECOR[biome[f]];
      if (list && count < cap) {
        let acc = 0;
        const u = hashA[f];
        for (const [t, d] of list) {
          acc += d * densityScale;
          if (u < acc) { type = t; break; }
        }
      }
      if (type) count++;
      this.next[f] = type;
      if (type && (this.cur[f] !== type || snap || repose)) this.computePose(f, type, terrain, radii, faces, vertices);
      if (type) {
        // Tint: snow on cold rocks/peaks, frosty pines.
        const T = temperature[f];
        let r = 1, g = 1, b = 1;
        if ((type === DECOR_TYPE.ROCK || type === DECOR_TYPE.PINE) && T < 0) { r = 1.25; g = 1.3; b = 1.4; }
        if (type === DECOR_TYPE.BROADLEAF && T > 22) { r = 0.95; g = 1.05; b = 0.85; }
        const jitter = 0.9 + hashB[f] * 0.2;
        this.tint[f * 3] = r * jitter;
        this.tint[f * 3 + 1] = g * jitter;
        this.tint[f * 3 + 2] = b * jitter;
      }
      if (snap) {
        this.cur[f] = type;
        this.anim[f] = type ? 1 : 0;
      }
    }

    // Active faces: anything showing or about to show.
    let a = 0;
    for (let f = 0; f < faceCount; f++) if (this.cur[f] || this.next[f]) this.active[a++] = f;
    this.activeCount = a;
    this.animating = true;
    if (snap) this.tick(0);
  }

  computePose(f, type, terrain, radii, faces, vertices) {
    const { hashA, hashB } = terrain;
    // Seeded barycentric jitter inside the triangle (kept away from the edges).
    const h1 = (hashB[f] * 7.31) % 1, h2 = (hashA[f] * 13.7 + hashB[f] * 3.1) % 1;
    let wa = 0.2 + 0.6 * h1, wb = (1 - wa) * (0.25 + 0.5 * h2);
    if (type === DECOR_TYPE.PEAK) { wa = 1 / 3; wb = 1 / 3; }
    const wc = 1 - wa - wb;
    const ia = faces[f * 3], ib = faces[f * 3 + 1], ic = faces[f * 3 + 2];
    const p = this._p.set(
      vertices[ia * 3] * radii[ia] * wa + vertices[ib * 3] * radii[ib] * wb + vertices[ic * 3] * radii[ic] * wc,
      vertices[ia * 3 + 1] * radii[ia] * wa + vertices[ib * 3 + 1] * radii[ib] * wb + vertices[ic * 3 + 1] * radii[ic] * wc,
      vertices[ia * 3 + 2] * radii[ia] * wa + vertices[ib * 3 + 2] * radii[ib] * wb + vertices[ic * 3 + 2] * radii[ic] * wc,
    );
    const up = this._up.copy(p).normalize();
    this._q.setFromUnitVectors(this._Y, up);
    this._yaw.setFromAxisAngle(this._Y, hashB[f] * Math.PI * 2);
    this._q.multiply(this._yaw);
    const scale = DECOR.BASE_SIZE * this.levelScale * TYPE_SCALE[type] * (0.7 + 0.6 * ((hashA[f] * 31.7) % 1));
    const o = f * 8;
    this.pose[o] = p.x; this.pose[o + 1] = p.y; this.pose[o + 2] = p.z;
    this.pose[o + 3] = this._q.x; this.pose[o + 4] = this._q.y; this.pose[o + 5] = this._q.z; this.pose[o + 6] = this._q.w;
    this.pose[o + 7] = scale;
  }

  tick(dtMs) {
    if (!this.animating) return;
    const step = dtMs / DECOR.POP_MS;
    const counts = this.counts;
    counts.fill(0);
    let still = false;
    const { cur, next, anim, pose, tint, meshes } = this;
    const m = this._m, q = this._q, p = this._p, s = this._s, c = this._c;
    for (let i = 0; i < this.activeCount; i++) {
      const f = this.active[i];
      if (cur[f] !== next[f]) {
        anim[f] -= step;
        if (anim[f] <= 0) { anim[f] = 0; cur[f] = next[f]; }
        still = true;
      } else if (cur[f] && anim[f] < 1) {
        anim[f] = Math.min(1, anim[f] + step);
        still = true;
      }
      const type = cur[f];
      if (!type || anim[f] <= 0) continue;
      const mesh = meshes[type];
      const idx = counts[type];
      if (idx >= this.capacity) continue;
      counts[type]++;
      const o = f * 8;
      const k = easeOutBack(anim[f]) * pose[o + 7];
      p.set(pose[o], pose[o + 1], pose[o + 2]);
      q.set(pose[o + 3], pose[o + 4], pose[o + 5], pose[o + 6]);
      s.set(k, k, k);
      m.compose(p, q, s);
      mesh.setMatrixAt(idx, m);
      mesh.setColorAt(idx, c.setRGB(tint[f * 3], tint[f * 3 + 1], tint[f * 3 + 2]));
    }
    for (let t = 1; t < TYPE_COUNT; t++) {
      meshes[t].count = counts[t];
      meshes[t].instanceMatrix.needsUpdate = true;
      meshes[t].instanceColor.needsUpdate = true;
    }
    this.animating = still;
  }

  dispose() {
    for (let t = 1; t < TYPE_COUNT; t++) {
      this.meshes[t].geometry.dispose();
      this.meshes[t].dispose();
    }
    this.material.dispose();
  }
}

function easeOutBack(t) {
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
}

// --- city lights -----------------------------------------------------------------------

const cityVertex = /* glsl */ `
  attribute float aSize;
  uniform vec3 uSunDir;
  uniform float uPixelRatio;
  varying float vNight;
  void main() {
    vec3 n = normalize(mat3(modelMatrix) * position);
    vNight = smoothstep(0.05, -0.2, dot(n, uSunDir));
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = aSize * uPixelRatio * (3.0 / -mv.z);
  }
`;
const cityFragment = /* glsl */ `
  uniform vec3 uColor;
  varying float vNight;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.0, d) * vNight;
    if (a < 0.01) discard;
    gl_FragColor = vec4(uColor * 1.6, a);
  }
`;

export class CityLights {
  constructor(sunDirUniform, pixelRatio) {
    const geometry = new THREE.BufferGeometry();
    this.positions = new THREE.BufferAttribute(new Float32Array(DECOR.CITY_MAX * 3), 3);
    this.sizes = new THREE.BufferAttribute(new Float32Array(DECOR.CITY_MAX), 1);
    geometry.setAttribute('position', this.positions);
    geometry.setAttribute('aSize', this.sizes);
    geometry.setDrawRange(0, 0);
    this.material = new THREE.ShaderMaterial({
      vertexShader: cityVertex,
      fragmentShader: cityFragment,
      uniforms: {
        uSunDir: sunDirUniform,
        uPixelRatio: { value: pixelRatio },
        uColor: { value: new THREE.Color(DECOR.CITY_COLOR) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geometry, this.material);
    this.points.name = 'cities';
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
  }

  /** Clusters of lights on coastal, temperate/grassland faces. */
  populate(sphere, terrain, climate, radii) {
    const { faceCount, faces, vertices } = sphere;
    const { hashA, hashB } = terrain;
    const pos = this.positions.array;
    const size = this.sizes.array;
    let n = 0;
    for (let f = 0; f < faceCount && n < DECOR.CITY_MAX - 3; f++) {
      if (!CITY_BIOMES.has(climate.biome[f]) || climate.coastDist[f] > 3) continue;
      if (hashB[f] > 0.4) continue;
      const lights = 1 + Math.floor(hashA[f] * 3);
      for (let l = 0; l < lights; l++) {
        const w1 = (hashA[f] * (l + 3.7) * 9.1) % 1, w2 = (hashB[f] * (l + 1.3) * 7.3) % 1;
        const wa = 0.15 + 0.7 * w1, wb = (1 - wa) * w2, wc = 1 - wa - wb;
        for (let k = 0; k < 3; k++) {
          const ia = faces[f * 3], ib = faces[f * 3 + 1], ic = faces[f * 3 + 2];
          pos[n * 3 + k] =
            (vertices[ia * 3 + k] * radii[ia] * wa + vertices[ib * 3 + k] * radii[ib] * wb + vertices[ic * 3 + k] * radii[ic] * wc) * 1.002;
        }
        size[n] = DECOR.CITY_SIZE * (0.6 + w1 * 0.8);
        n++;
      }
    }
    this.points.geometry.setDrawRange(0, n);
    this.positions.needsUpdate = true;
    this.sizes.needsUpdate = true;
  }

  setPixelRatio(pr) {
    this.material.uniforms.uPixelRatio.value = pr;
  }

  dispose() {
    this.points.geometry.dispose();
    this.material.dispose();
  }
}
