// Climate model: sea level, temperature, moisture (with coast distance,
// Hadley-cell banding and rain shadow), ice and biomes → face colors.
// Cheap per-face loops over typed arrays; buffers are allocated once per
// subdivision level and reused on every slider change.

import { CLIMATE, COLORS, BIOME_RULES, PLANET } from '../config.js';
import { BIOME, BIOME_COUNT, BIOME_LINEAR, classifyLand, hexToLinear } from './biomes.js';

const HALF_PI = Math.PI / 2;
const DEG = 180 / Math.PI;
const UNDER_SHALLOW = hexToLinear(COLORS.UNDERWATER_SHALLOW);
const UNDER_DEEP = hexToLinear(COLORS.UNDERWATER_DEEP);

/** Base temperature (°C) at sea level for a latitude, without noise. Used by clouds for snow. */
export function seaLevelTemperature(lat, temperatureSlider, seasonDelta = 0) {
  const latN = Math.abs(lat) / HALF_PI;
  return (
    temperatureSlider * CLIMATE.SLIDER_RANGE +
    CLIMATE.EQUATOR_TEMP -
    CLIMATE.POLE_DROP * latN ** CLIMATE.LATITUDE_EXPONENT +
    CLIMATE.SEASON_GAIN * seasonDelta * Math.sin(lat)
  );
}

/** Target ocean fraction from the climate sliders (see spec §3d). */
export function oceanFraction({ temperature, rainfall, oceanBias }) {
  const f =
    CLIMATE.OCEAN_BASE +
    oceanBias * CLIMATE.OCEAN_BIAS_RANGE -
    Math.max(0, temperature) * CLIMATE.OCEAN_HOT_DROP -
    (0.5 - rainfall) * CLIMATE.OCEAN_DRY_DROP -
    Math.max(0, -temperature) * CLIMATE.OCEAN_ICE_DROP; // ice caps lock up water
  return Math.min(CLIMATE.OCEAN_MAX, Math.max(CLIMATE.OCEAN_MIN, f));
}

/** Moisture modifier by latitude: wet equator and ~50°, dry ~25° (Hadley cells) and poles. */
function latitudeBand(latDeg) {
  const a = Math.abs(latDeg);
  return (
    0.7 * Math.exp(-((a / 12) ** 2)) -
    0.6 * Math.exp(-(((a - 26) / 9) ** 2)) +
    0.35 * Math.exp(-(((a - 52) / 12) ** 2)) -
    0.3 * (a / 90) ** 2
  );
}

const upwindCache = new Map();
const latCache = new Map();

/** Per-level latitude-only terms, computed once: sin(lat), polar cooling, moisture band. */
function getLatitudeTerms(sphere) {
  if (latCache.has(sphere.level)) return latCache.get(sphere.level);
  const { faceCount, centroids } = sphere;
  const sinLat = new Float32Array(faceCount);
  const cooling = new Float32Array(faceCount);
  const band = new Float32Array(faceCount);
  for (let f = 0; f < faceCount; f++) {
    const y = centroids[f * 3 + 1];
    const lat = Math.asin(y);
    sinLat[f] = y;
    cooling[f] = CLIMATE.POLE_DROP * (Math.abs(lat) / HALF_PI) ** CLIMATE.LATITUDE_EXPONENT;
    band[f] = latitudeBand(lat * DEG);
  }
  const terms = { sinLat, cooling, band };
  latCache.set(sphere.level, terms);
  return terms;
}

/**
 * For each face, the neighbor lying most upwind. Prevailing winds by band:
 * tropics (<30°) easterly trades → air comes from the east;
 * mid-latitudes westerlies → from the west; polar easterlies → from the east.
 */
function getUpwind(sphere) {
  if (upwindCache.has(sphere.level)) return upwindCache.get(sphere.level);
  const { faceCount, centroids, neighbors } = sphere;
  const up = new Int32Array(faceCount);
  for (let f = 0; f < faceCount; f++) {
    const x = centroids[f * 3], y = centroids[f * 3 + 1], z = centroids[f * 3 + 2];
    // East = normalize(cross(Y, p)) = (z, 0, -x) / |…|
    let ex = z, ez = -x;
    const el = Math.hypot(ex, ez) || 1;
    ex /= el; ez /= el;
    const latDeg = Math.asin(y) * DEG;
    const a = Math.abs(latDeg);
    const sign = a < 30 || a > 60 ? 1 : -1;
    let best = neighbors[f * 3], bestDot = -Infinity;
    for (let k = 0; k < 3; k++) {
      const n = neighbors[f * 3 + k];
      const d = ((centroids[n * 3] - x) * ex + (centroids[n * 3 + 2] - z) * ez) * sign;
      if (d > bestDot) { bestDot = d; best = n; }
    }
    up[f] = best;
  }
  upwindCache.set(sphere.level, up);
  return up;
}

export class Climate {
  constructor(sphere) {
    this.sphere = sphere;
    const n = sphere.faceCount;
    this.isOcean = new Uint8Array(n);
    this.coastDist = new Uint8Array(n);
    this.temperature = new Float32Array(n);
    this.moisture = new Float32Array(n);
    this.heightMeters = new Float32Array(n);
    this.biome = new Uint8Array(n);
    this.seaIce = new Float32Array(n);
    this.faceColors = new Float32Array(n * 3);
    this.vertexDepth = new Float32Array(sphere.vertexCount);
    this.vertexIce = new Float32Array(sphere.vertexCount);
    this.queue = new Int32Array(n);
    this.upwind = getUpwind(sphere);
    this.lat = getLatitudeTerms(sphere);
    this.counts = new Uint32Array(BIOME_COUNT);
    this.seaLevel = 0;
    this.stats = null;
  }

  /**
   * @param {object} terrain result of generateTerrain (same level)
   * @param {{temperature:number, rainfall:number, oceanBias:number, seasonDelta:number}} p
   */
  compute(terrain, p) {
    const { sphere } = this;
    const { faceCount, neighbors } = sphere;
    const { elevation, sortedElevation, tempNoise, moistNoise, jitter } = terrain;
    const { isOcean, coastDist, temperature, moisture, heightMeters, biome, seaIce, faceColors } = this;

    // --- sea level from the elevation percentile (continuous, never degenerate)
    const frac = oceanFraction(p);
    const pos = frac * (faceCount - 1);
    const i0 = Math.floor(pos);
    const i1 = Math.min(faceCount - 1, i0 + 1);
    const sea = sortedElevation[i0] + (sortedElevation[i1] - sortedElevation[i0]) * (pos - i0);
    this.seaLevel = sea;

    // --- ocean mask, altitude
    for (let f = 0; f < faceCount; f++) {
      const o = elevation[f] < sea;
      isOcean[f] = o ? 1 : 0;
      heightMeters[f] = (elevation[f] - sea) * PLANET.METERS_PER_UNIT;
    }

    // --- distance to ocean: multi-source BFS over face adjacency, capped
    const cap = CLIMATE.COAST_HOPS;
    const q = this.queue;
    let head = 0, tail = 0;
    for (let f = 0; f < faceCount; f++) {
      if (isOcean[f]) { coastDist[f] = 0; q[tail++] = f; }
      else coastDist[f] = 255;
    }
    while (head < tail) {
      const f = q[head++];
      const d = coastDist[f] + 1;
      if (d > cap) continue;
      for (let k = 0; k < 3; k++) {
        const n = neighbors[f * 3 + k];
        if (coastDist[n] > d) { coastDist[n] = d; q[tail++] = n; }
      }
    }

    // --- temperature (same formula as seaLevelTemperature, with cached latitude terms)
    const hopsScale = 2 ** (sphere.level - 5);
    const { sinLat, cooling, band } = this.lat;
    const baseT = p.temperature * CLIMATE.SLIDER_RANGE + CLIMATE.EQUATOR_TEMP;
    const season = CLIMATE.SEASON_GAIN * p.seasonDelta;
    const lapse = CLIMATE.LAPSE_RATE / 1000;
    for (let f = 0; f < faceCount; f++) {
      const h = heightMeters[f] > 0 ? heightMeters[f] : 0;
      temperature[f] =
        baseT - cooling[f] + season * sinLat[f] - lapse * h + CLIMATE.TEMP_NOISE * tempNoise[f];
    }

    // --- moisture: global rainfall + coast proximity + latitude bands + noise − rain shadow
    const shadowHops = Math.max(2, Math.round(CLIMATE.SHADOW_HOPS * hopsScale));
    const coastHops = cap * Math.min(1, Math.max(0.5, hopsScale));
    const up = this.upwind;
    for (let f = 0; f < faceCount; f++) {
      const coast = isOcean[f] ? 1 : Math.max(0, 1 - coastDist[f] / coastHops);
      let m =
        p.rainfall * CLIMATE.RAIN_WEIGHT +
        (coast - 0.5) * CLIMATE.COAST_BOOST +
        band[f] * CLIMATE.BAND_WEIGHT +
        moistNoise[f] * CLIMATE.MOIST_NOISE;
      if (!isOcean[f]) {
        // Rain shadow: walk upwind; mountains taller than us dry the air out.
        let maxH = -Infinity;
        let g = f;
        for (let s = 0; s < shadowHops; s++) {
          g = up[g];
          if (heightMeters[g] > maxH) maxH = heightMeters[g];
        }
        const rise = (maxH - Math.max(0, heightMeters[f])) / 1000;
        if (rise > 0) m -= Math.min(CLIMATE.SHADOW_MAX, rise * CLIMATE.SHADOW_PER_KM);
      }
      moisture[f] = Math.min(1, Math.max(0, m));
    }

    // --- ice, biomes, colors
    const counts = this.counts;
    counts.fill(0);
    let tempSum = 0, oceanCount = 0, iceCount = 0;
    for (let f = 0; f < faceCount; f++) {
      const T = temperature[f];
      tempSum += T;
      let r, g, b;
      if (isOcean[f]) {
        oceanCount++;
        biome[f] = BIOME.OCEAN;
        const ice = smoothstep(CLIMATE.SEA_ICE_START, CLIMATE.SEA_ICE_FULL, T);
        seaIce[f] = ice;
        if (ice > 0.5) iceCount++;
        const d = Math.min(1, (sea - elevation[f]) / COLORS.UNDERWATER_DEPTH);
        r = UNDER_SHALLOW[0] + (UNDER_DEEP[0] - UNDER_SHALLOW[0]) * d;
        g = UNDER_SHALLOW[1] + (UNDER_DEEP[1] - UNDER_SHALLOW[1]) * d;
        b = UNDER_SHALLOW[2] + (UNDER_DEEP[2] - UNDER_SHALLOW[2]) * d;
      } else {
        seaIce[f] = 0;
        const bi = classifyLand(T, moisture[f], heightMeters[f], coastDist[f] === 1);
        biome[f] = bi;
        counts[bi]++;
        if (bi === BIOME.ICE || bi === BIOME.SNOW_PEAK) iceCount++;
        const lift = 1 + BIOME_RULES.ALTITUDE_BRIGHTEN * Math.min(1, heightMeters[f] / 8000);
        r = BIOME_LINEAR[bi * 3] * lift;
        g = BIOME_LINEAR[bi * 3 + 1] * lift;
        b = BIOME_LINEAR[bi * 3 + 2] * lift;
      }
      const j = 1 + jitter[f] * COLORS.FACE_JITTER;
      faceColors[f * 3] = r * j;
      faceColors[f * 3 + 1] = g * j;
      faceColors[f * 3 + 2] = b * j;
    }

    // --- per-vertex ocean attributes (depth below sea, sea-ice amount)
    const { vertexCount, vertexFaceOffsets, vertexFaceList } = sphere;
    const { vertexElevation } = terrain;
    for (let v = 0; v < vertexCount; v++) {
      this.vertexDepth[v] = sea - vertexElevation[v];
      let ice = 0;
      const a = vertexFaceOffsets[v], b = vertexFaceOffsets[v + 1];
      for (let i = a; i < b; i++) ice += seaIce[vertexFaceList[i]];
      this.vertexIce[v] = ice / (b - a);
    }

    let largest = BIOME.OCEAN, largestCount = 0;
    for (let bi = 1; bi < BIOME_COUNT; bi++) {
      if (counts[bi] > largestCount) { largestCount = counts[bi]; largest = bi; }
    }
    this.stats = {
      ocean: oceanCount / faceCount,
      land: 1 - oceanCount / faceCount,
      ice: iceCount / faceCount,
      avgTemp: tempSum / faceCount,
      largestBiome: largest,
    };
    return this.stats;
  }
}

function smoothstep(e0, e1, x) {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}
