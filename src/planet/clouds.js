// Low-poly cloud layer + storm precipitation.
//
// Clouds are instanced icosahedron "puffs" grouped into clusters. All puff
// positions are computed in the vertex shader from (lat, lon, altitude, scale)
// plus time, so differential drift by latitude costs no CPU per frame:
//   lonOffset(lat, t) = -cos(3·lat) · DRIFT · t
// → westward in the tropics, eastward at mid-latitudes, westward near poles.
//
// Which clusters are visible depends on rainfall + cover bias: clusters are
// ranked by a seeded noise score (boosted on the equator and ~50° storm
// belts) and the top fraction is shown. Scales tween on the CPU so clouds
// grow and shrink smoothly when sliders move.

import * as THREE from 'three';
import { CLOUDS } from '../config.js';
import { createRng } from '../rng.js';
import { createNoise3D } from '../noise.js';
import { seaLevelTemperature } from './climate.js';

const DRIFT_GLSL = /* glsl */ `
  uniform float uTime;
  uniform float uDrift;
  vec3 dirFromLatLon(float lat, float lon) {
    return vec3(cos(lat) * sin(lon), sin(lat), cos(lat) * cos(lon));
  }
  float driftLon(float lat, float lon) {
    return lon - cos(3.0 * lat) * uDrift * uTime;
  }
`;

const puffVertex = /* glsl */ `
  attribute vec4 aPuff;   // lat, lon, altitude, base scale
  attribute vec2 aState;  // visible amount 0..1, storm darkness 0..1
  ${DRIFT_GLSL}
  varying vec3 vWorldPos;
  varying vec3 vSphereN;
  varying float vDark;
  void main() {
    float lat = aPuff.x;
    float lon = driftLon(lat, aPuff.y);
    vec3 up = dirFromLatLon(lat, lon);
    vec3 east = normalize(vec3(cos(lon), 0.0, -sin(lon)));
    vec3 north = cross(east, up);
    float s = aPuff.w * aState.x;
    vec3 local = position * vec3(1.0, 0.62, 1.0) * s; // squashed along "up"
    vec3 p = up * aPuff.z + east * local.x + up * local.y + north * local.z;
    vec4 wp = modelMatrix * vec4(p, 1.0);
    vWorldPos = wp.xyz;
    vSphereN = normalize(mat3(modelMatrix) * up);
    vDark = aState.y;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const puffFragment = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uColor;
  uniform vec3 uStorm;
  uniform vec3 uDusk;
  varying vec3 vWorldPos;
  varying vec3 vSphereN;
  varying float vDark;
  void main() {
    vec3 fn = normalize(cross(dFdx(vWorldPos), dFdy(vWorldPos)));
    float wrap = clamp((dot(fn, uSunDir) + 0.35) / 1.35, 0.0, 1.0);
    float day = smoothstep(-0.25, 0.2, dot(vSphereN, uSunDir));
    float sd = dot(vSphereN, uSunDir);
    float dusk = smoothstep(-0.2, 0.0, sd) * (1.0 - smoothstep(0.0, 0.3, sd));
    vec3 base = mix(uColor, uStorm, vDark);
    vec3 col = base * (0.05 + 0.95 * wrap * day) + uDusk * dusk * 0.35;
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const precipVertex = /* glsl */ `
  attribute vec4 aBase;   // lat, lon, top altitude, phase
  attribute float aSnow;  // 0 rain, 1 snow
  attribute float aOn;    // 0 hidden, 1 visible
  ${DRIFT_GLSL}
  uniform float uPixelRatio;
  uniform float uRainSpeed;
  uniform float uSnowSpeed;
  varying float vSnow;
  varying float vAlpha;
  void main() {
    float speed = mix(uRainSpeed, uSnowSpeed, aSnow);
    float f = fract(uTime * speed + aBase.w);
    float lat = aBase.x;
    float lon = driftLon(lat, aBase.y) + aSnow * 0.004 * sin(uTime * 3.0 + aBase.w * 40.0);
    float alt = mix(aBase.z, 1.012, f);
    vec3 p = dirFromLatLon(lat, lon) * alt;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = mix(5.0, 4.0, aSnow) * uPixelRatio * (3.0 / -mv.z) * aOn;
    vSnow = aSnow;
    vAlpha = aOn * smoothstep(0.0, 0.15, f) * (1.0 - smoothstep(0.85, 1.0, f));
  }
`;

const precipFragment = /* glsl */ `
  varying float vSnow;
  varying float vAlpha;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float snow = smoothstep(0.5, 0.2, length(c));
    float rain = smoothstep(0.12, 0.0, abs(c.x)) * smoothstep(0.5, 0.2, abs(c.y));
    float a = mix(rain, snow, vSnow) * vAlpha;
    vec3 col = mix(vec3(0.7, 0.82, 1.0), vec3(1.0), vSnow);
    gl_FragColor = vec4(col, a * 0.8);
  }
`;

export class Clouds {
  constructor({ sunDirUniform, duskColor, pixelRatio, reducedMotion, isMobile }) {
    this.group = new THREE.Group();
    this.group.name = 'clouds';
    this.clusterCount = isMobile ? CLOUDS.MOBILE_CLUSTERS : CLOUDS.CLUSTERS;
    this.maxPuffs = this.clusterCount * CLOUDS.MAX_PUFFS;
    this.maxPrecip = CLOUDS.MAX_STORMS * CLOUDS.PRECIP_PER_STORM;

    const shared = {
      uTime: { value: 0 },
      uDrift: { value: CLOUDS.DRIFT_SPEED * (reducedMotion ? CLOUDS.REDUCED_MOTION_DRIFT : 1) },
    };
    this.shared = shared;

    // --- puffs
    const base = new THREE.IcosahedronGeometry(1, 0);
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', base.getAttribute('position'));
    geo.setAttribute('normal', base.getAttribute('normal'));
    base.dispose();
    this.aPuff = new THREE.InstancedBufferAttribute(new Float32Array(this.maxPuffs * 4), 4);
    this.aState = new THREE.InstancedBufferAttribute(new Float32Array(this.maxPuffs * 2), 2);
    this.aState.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aPuff', this.aPuff);
    geo.setAttribute('aState', this.aState);
    geo.instanceCount = 0;
    this.puffMaterial = new THREE.ShaderMaterial({
      vertexShader: puffVertex,
      fragmentShader: puffFragment,
      uniforms: {
        ...shared,
        uSunDir: sunDirUniform,
        uColor: { value: new THREE.Color(CLOUDS.COLOR) },
        uStorm: { value: new THREE.Color(CLOUDS.STORM_COLOR) },
        uDusk: { value: new THREE.Color(duskColor) },
      },
    });
    this.puffs = new THREE.Mesh(geo, this.puffMaterial);
    this.puffs.frustumCulled = false;
    this.group.add(this.puffs);

    // --- precipitation
    const pgeo = new THREE.BufferGeometry();
    pgeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.maxPrecip * 3), 3));
    this.aBase = new THREE.BufferAttribute(new Float32Array(this.maxPrecip * 4), 4);
    this.aSnow = new THREE.BufferAttribute(new Float32Array(this.maxPrecip), 1);
    this.aOn = new THREE.BufferAttribute(new Float32Array(this.maxPrecip), 1);
    pgeo.setAttribute('aBase', this.aBase);
    pgeo.setAttribute('aSnow', this.aSnow);
    pgeo.setAttribute('aOn', this.aOn);
    this.precipMaterial = new THREE.ShaderMaterial({
      vertexShader: precipVertex,
      fragmentShader: precipFragment,
      uniforms: {
        ...shared,
        uPixelRatio: { value: pixelRatio },
        uRainSpeed: { value: CLOUDS.RAIN_SPEED },
        uSnowSpeed: { value: CLOUDS.SNOW_SPEED },
      },
      transparent: true,
      depthWrite: false,
    });
    this.precip = new THREE.Points(pgeo, this.precipMaterial);
    this.precip.frustumCulled = false;
    this.group.add(this.precip);

    this.current = new Float32Array(this.maxPuffs * 2);
    this.from = new Float32Array(this.maxPuffs * 2);
    this.target = new Float32Array(this.maxPuffs * 2);
    this.tweenT = 1;
    this.seed = null;
  }

  /** Build clusters for a seed (positions, puff shapes, ranking). */
  setSeed(seed) {
    if (seed === this.seed) return;
    this.seed = seed;
    const rng = createRng(seed, 'clouds');
    const noise = createNoise3D(createRng(seed, 'cloud-noise'));
    const clusters = [];
    const v = [0, 0, 0];
    let puffIndex = 0;
    const puff = this.aPuff.array;
    for (let c = 0; c < this.clusterCount; c++) {
      rng.unitVector(v);
      const lat = Math.asin(v[1]);
      const lon = Math.atan2(v[0], v[2]);
      const latDeg = Math.abs(lat) * (180 / Math.PI);
      // Score: coherent noise + equatorial / storm-belt bonus.
      const nf = CLOUDS.NOISE_FREQ;
      const band = 0.35 * Math.exp(-((latDeg / 12) ** 2)) + 0.25 * Math.exp(-(((latDeg - 50) / 12) ** 2));
      const score = noise(v[0] * nf, v[1] * nf, v[2] * nf) * 0.5 + band + rng.next() * 0.25;
      const n = rng.int(CLOUDS.MIN_PUFFS, CLOUDS.MAX_PUFFS);
      const first = puffIndex;
      for (let i = 0; i < n; i++) {
        const o = puffIndex * 4;
        const spread = i === 0 ? 0 : CLOUDS.SPREAD;
        puff[o] = lat + rng.range(-spread, spread) * 0.6;
        puff[o + 1] = lon + rng.range(-spread, spread) / Math.max(0.3, Math.cos(lat));
        puff[o + 2] = CLOUDS.ALTITUDE + rng.range(-CLOUDS.ALTITUDE_JITTER, CLOUDS.ALTITUDE_JITTER);
        puff[o + 3] = rng.range(CLOUDS.PUFF_MIN, CLOUDS.PUFF_MAX) * (i === 0 ? 1.25 : 1);
        puffIndex++;
      }
      clusters.push({ lat, lon, score, first, count: n });
    }
    // Rank → uniform 0..1 coverage key, so "coverage = 0.4" shows ~40% of clusters.
    const order = clusters.map((_, i) => i).sort((a, b) => clusters[b].score - clusters[a].score);
    order.forEach((ci, rank) => { clusters[ci].rank = rank / clusters.length; });
    this.clusters = clusters;
    this.puffCount = puffIndex;
    this.aPuff.needsUpdate = true;
    this.puffs.geometry.instanceCount = puffIndex;
    this.current.fill(0);

    // Precipitation particle offsets (positions assigned per storm in update()).
    const prng = createRng(seed, 'precip');
    this.precipJitter = new Float32Array(this.maxPrecip * 3);
    for (let i = 0; i < this.maxPrecip; i++) {
      this.precipJitter[i * 3] = prng.range(-1, 1);
      this.precipJitter[i * 3 + 1] = prng.range(-1, 1);
      this.precipJitter[i * 3 + 2] = prng.next();
    }
  }

  /**
   * Recompute visibility targets from climate.
   * @param {{rainfall:number, cloudCover:number, temperature:number, seasonDelta:number}} p
   */
  update(p) {
    const coverage = Math.min(1, Math.max(0, 0.08 + p.rainfall * 0.75 + p.cloudCover * 0.5));
    const stormCount =
      p.rainfall > CLOUDS.STORM_THRESHOLD
        ? Math.ceil(((p.rainfall - CLOUDS.STORM_THRESHOLD) / (1 - CLOUDS.STORM_THRESHOLD)) * CLOUDS.MAX_STORMS)
        : 0;
    this.from.set(this.current);
    const target = this.target;
    target.fill(0);
    const storms = [];
    for (const cl of this.clusters) {
      // Soft threshold so clusters near the cutoff fade rather than pop.
      const amount = smooth((coverage - cl.rank) / 0.08);
      const dark = cl.rank < stormCount / this.clusters.length && amount > 0.5 ? 1 : 0;
      if (dark) storms.push(cl);
      for (let i = cl.first; i < cl.first + cl.count; i++) {
        target[i * 2] = amount * (dark ? 1.3 : 1);
        target[i * 2 + 1] = dark;
      }
    }
    this.tweenT = 0;

    // Precipitation below storm clusters; snow where it's below freezing.
    const per = CLOUDS.PRECIP_PER_STORM;
    const base = this.aBase.array, snow = this.aSnow.array, on = this.aOn.array;
    on.fill(0);
    storms.forEach((cl, s) => {
      const isSnow = seaLevelTemperature(cl.lat, p.temperature, p.seasonDelta) < 0 ? 1 : 0;
      for (let k = 0; k < per; k++) {
        const i = s * per + k;
        base[i * 4] = cl.lat + this.precipJitter[i * 3] * CLOUDS.SPREAD * 0.7;
        base[i * 4 + 1] = cl.lon + (this.precipJitter[i * 3 + 1] * CLOUDS.SPREAD * 0.9) / Math.max(0.3, Math.cos(cl.lat));
        base[i * 4 + 2] = CLOUDS.ALTITUDE - 0.01;
        base[i * 4 + 3] = this.precipJitter[i * 3 + 2];
        snow[i] = isSnow;
        on[i] = 1;
      }
    });
    this.aBase.needsUpdate = this.aSnow.needsUpdate = this.aOn.needsUpdate = true;
  }

  tick(dtMs, elapsed) {
    this.shared.uTime.value = elapsed;
    if (this.tweenT >= 1) return;
    this.tweenT = Math.min(1, this.tweenT + dtMs / CLOUDS.TWEEN_MS);
    const t = this.tweenT * this.tweenT * (3 - 2 * this.tweenT);
    const n = this.puffCount * 2;
    const { from, target, current } = this;
    for (let i = 0; i < n; i++) current[i] = from[i] + (target[i] - from[i]) * t;
    this.aState.array.set(current.subarray(0, n));
    this.aState.needsUpdate = true;
  }

  setPixelRatio(pr) {
    this.precipMaterial.uniforms.uPixelRatio.value = pr;
  }

  dispose() {
    this.puffs.geometry.dispose();
    this.precip.geometry.dispose();
    this.puffMaterial.dispose();
    this.precipMaterial.dispose();
  }
}

function smooth(x) {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
}
