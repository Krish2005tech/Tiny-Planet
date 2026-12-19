// Plate-tectonic terrain generation. Pure function of (sphere, params):
// no DOM, no three.js, no Math.random → runs identically in a Worker or on
// the main thread, on every device.
//
// Pipeline per face centroid p:
//   1. Warp p with vector noise, find nearest + second-nearest plate center.
//      The gap between those two angular distances ≈ distance to the border.
//   2. Base elevation from the plate type, blended toward the neighbor plate's
//      base near the border so heights stay continuous across it.
//   3. Boundary uplift from relative plate drift projected on the border normal:
//      convergent → mountains / trenches / island arcs,
//      divergent → rifts / mid-ocean ridges, transform → jaggedness.
//   4. + continent-scale noise + fBm detail, then smoothing and optional erosion.

import { PLANET, TERRAIN } from '../config.js';
import { createRng } from '../rng.js';
import { createNoise3D, fbm, ridged } from '../noise.js';

/** Radius of the sea surface for a given sea level (elevation units). */
export function seaRadius(sea) {
  return PLANET.RADIUS + sea * PLANET.SEA_OFFSET_SCALE;
}

/**
 * Terrain radius for elevation e, relative to the current sea level: land gets a
 * small shore lift so even low plains sit clearly above the waves, and heights
 * scale from the waterline (so max land ≈ 0.06 above the sea at any sea level).
 */
export function elevationToRadius(e, sea) {
  const r = seaRadius(sea);
  return e >= sea
    ? r + PLANET.SHORE_LIFT + (e - sea) * PLANET.LAND_SCALE
    : r - (sea - e) * PLANET.OCEAN_FLOOR_SCALE;
}

/** Plate list for a seed. The first N are used, so changing N keeps the seed's character. */
function buildPlates(seed) {
  const rng = createRng(seed, 'plates');
  const plates = [];
  let minAngle = TERRAIN.PLATE_MIN_ANGLE;
  let rejects = 0;
  while (plates.length < TERRAIN.MAX_PLATES) {
    const c = rng.unitVector([0, 0, 0]);
    const minDot = Math.cos(minAngle);
    if (plates.some((pl) => pl.c[0] * c[0] + pl.c[1] * c[1] + pl.c[2] * c[2] > minDot)) {
      // Poisson-like rejection; relax the spacing if the sphere is getting full.
      if (++rejects > 200) {
        minAngle *= 0.9;
        rejects = 0;
      }
      continue;
    }
    rejects = 0;
    // Random tangent drift at the plate center.
    const r = rng.unitVector([0, 0, 0]);
    const d = r[0] * c[0] + r[1] * c[1] + r[2] * c[2];
    let dx = r[0] - c[0] * d, dy = r[1] - c[1] * d, dz = r[2] - c[2] * d;
    const len = Math.hypot(dx, dy, dz) || 1;
    const speed = rng.range(0.3, 1);
    dx = (dx / len) * speed; dy = (dy / len) * speed; dz = (dz / len) * speed;
    // Guarantee at least two continents among the first plates.
    const continental = plates.length < 2 || rng.chance(TERRAIN.CONTINENTAL_CHANCE);
    plates.push({ c, drift: [dx, dy, dz], continental, base: continental ? TERRAIN.CONTINENTAL_BASE : TERRAIN.OCEANIC_BASE });
  }
  return plates;
}

/**
 * @param {ReturnType<import('./geometry.js').getIcosphere>} sphere
 * @param {{seed: string, tectonics: number, roughness: number, erosion: boolean}} params
 */
export function generateTerrain(sphere, params) {
  const { seed, tectonics, roughness, erosion } = params;
  const { faceCount, centroids, neighbors } = sphere;

  const noise = createNoise3D(createRng(seed, 'terrain-noise'));
  const warpNoise = createNoise3D(createRng(seed, 'warp-noise'));
  const climateNoise = createNoise3D(createRng(seed, 'climate-noise'));
  const plates = buildPlates(seed);
  const plateCount = Math.round(TERRAIN.MIN_PLATES + tectonics * (TERRAIN.MAX_PLATES - TERRAIN.MIN_PLATES));
  const strength = TERRAIN.TECTONIC_MIN_STRENGTH + tectonics;
  const detailAmp = TERRAIN.DETAIL_AMP * (0.4 + roughness * 1.2) * (0.7 + tectonics * 0.6);

  const elevation = new Float32Array(faceCount);
  const plateId = new Uint8Array(faceCount);

  for (let f = 0; f < faceCount; f++) {
    const px = centroids[f * 3], py = centroids[f * 3 + 1], pz = centroids[f * 3 + 2];

    // 1. Domain-warped nearest / second-nearest plate.
    const wf = TERRAIN.WARP_FREQ;
    let qx = px + TERRAIN.WARP_AMOUNT * fbm(warpNoise, px * wf, py * wf, pz * wf, 3);
    let qy = py + TERRAIN.WARP_AMOUNT * fbm(warpNoise, px * wf + 31.7, py * wf, pz * wf, 3);
    let qz = pz + TERRAIN.WARP_AMOUNT * fbm(warpNoise, px * wf, py * wf - 17.3, pz * wf, 3);
    const ql = Math.hypot(qx, qy, qz);
    qx /= ql; qy /= ql; qz /= ql;

    let best = -2, second = -2, bi = 0, si = 0;
    for (let i = 0; i < plateCount; i++) {
      const c = plates[i].c;
      const d = qx * c[0] + qy * c[1] + qz * c[2];
      if (d > best) { second = best; si = bi; best = d; bi = i; }
      else if (d > second) { second = d; si = i; }
    }
    plateId[f] = bi;
    const A = plates[bi], B = plates[si];
    const borderDist = (Math.acos(Math.min(1, second)) - Math.acos(Math.min(1, best))) * 0.5;
    const w = borderDist / TERRAIN.BOUNDARY_WIDTH;
    const falloff = Math.exp(-w * w);

    // 2. Base elevation, continuous across the border (both sides meet at the average).
    const base = A.base + ((A.base + B.base) * 0.5 - A.base) * falloff;

    // 3. Boundary interaction.
    let nx = B.c[0] - A.c[0], ny = B.c[1] - A.c[1], nz = B.c[2] - A.c[2];
    const nd = nx * px + ny * py + nz * pz;
    nx -= px * nd; ny -= py * nd; nz -= pz * nd;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    const rx = A.drift[0] - B.drift[0], ry = A.drift[1] - B.drift[1], rz = A.drift[2] - B.drift[2];
    const conv = rx * nx + ry * ny + rz * nz; // > 0: plates collide
    const sx = rx - nx * conv, sy = ry - ny * conv, sz = rz - nz * conv;
    const shear = Math.hypot(sx, sy, sz);
    const rf = TERRAIN.RIDGE_FREQ;
    const ridge = ridged(noise, px * rf + 5.1, py * rf, pz * rf, 4);

    let uplift = 0;
    if (conv > 0) {
      if (A.continental && B.continental) uplift = TERRAIN.MOUNTAIN_UPLIFT * conv * (0.4 + ridge);
      else if (A.continental) uplift = TERRAIN.COASTAL_UPLIFT * conv * (0.4 + ridge);
      else if (B.continental) uplift = -TERRAIN.TRENCH_DEPTH * conv * falloff; // subduction: narrower
      else uplift = TERRAIN.ISLAND_ARC_UPLIFT * conv * ridge * ridge * 1.6; // volcanic island arcs
    } else {
      const div = -conv;
      uplift = A.continental ? -TERRAIN.RIFT_DEPTH * div : TERRAIN.OCEAN_RIDGE * div * ridge;
    }
    uplift += TERRAIN.TRANSFORM_JAG * shear * noise(px * 9, py * 9, pz * 9);

    // 4. Continent-scale variation + fine detail.
    const cf = TERRAIN.CONTINENT_NOISE_FREQ;
    const df = TERRAIN.DETAIL_FREQ;
    elevation[f] =
      base +
      uplift * falloff * strength +
      TERRAIN.CONTINENT_NOISE_AMP * fbm(noise, px * cf + 11, py * cf, pz * cf, 3) +
      detailAmp * fbm(noise, px * df, py * df + 7, pz * df, TERRAIN.DETAIL_OCTAVES);
  }

  // Neighbor-averaging smoothing: removes single-face spikes.
  const tmp = new Float32Array(faceCount);
  for (let pass = 0; pass < TERRAIN.SMOOTH_PASSES; pass++) {
    for (let f = 0; f < faceCount; f++) {
      const n0 = neighbors[f * 3], n1 = neighbors[f * 3 + 1], n2 = neighbors[f * 3 + 2];
      tmp[f] = elevation[f] * 0.5 + (elevation[n0] + elevation[n1] + elevation[n2]) / 6;
    }
    elevation.set(tmp);
  }

  // Thermal erosion: material slides from a face to lower neighbors when the
  // height difference exceeds the talus threshold.
  if (erosion) {
    for (let pass = 0; pass < TERRAIN.EROSION_PASSES; pass++) {
      tmp.set(elevation);
      for (let f = 0; f < faceCount; f++) {
        for (let k = 0; k < 3; k++) {
          const n = neighbors[f * 3 + k];
          const diff = elevation[f] - elevation[n];
          if (diff > TERRAIN.EROSION_TALUS) {
            const move = (diff - TERRAIN.EROSION_TALUS) * TERRAIN.EROSION_RATE * 0.5;
            tmp[f] -= move;
            tmp[n] += move;
          }
        }
      }
      elevation.set(tmp);
    }
  }

  for (let f = 0; f < faceCount; f++) {
    elevation[f] = Math.min(PLANET.ELEVATION_MAX, Math.max(PLANET.ELEVATION_MIN, elevation[f]));
  }

  // Shared-vertex elevation = mean of the faces around it (keeps the mesh watertight).
  const { vertexCount, vertexFaceOffsets, vertexFaceList } = sphere;
  const vertexElevation = new Float32Array(vertexCount);
  for (let v = 0; v < vertexCount; v++) {
    let sum = 0;
    const a = vertexFaceOffsets[v], b = vertexFaceOffsets[v + 1];
    for (let i = a; i < b; i++) sum += elevation[vertexFaceList[i]];
    vertexElevation[v] = sum / (b - a);
  }

  // Sorted copy → sea level from any ocean-coverage percentile in O(1).
  const sortedElevation = elevation.slice().sort();

  // Seed-only per-face fields used by climate, coloring and decor.
  const tempNoise = new Float32Array(faceCount);
  const moistNoise = new Float32Array(faceCount);
  const jitter = new Float32Array(faceCount);
  const hashA = new Float32Array(faceCount);
  const hashB = new Float32Array(faceCount);
  const hashRng = createRng(seed, 'face-hash');
  for (let f = 0; f < faceCount; f++) {
    const px = centroids[f * 3], py = centroids[f * 3 + 1], pz = centroids[f * 3 + 2];
    tempNoise[f] = fbm(climateNoise, px * 2.5, py * 2.5, pz * 2.5, 3);
    moistNoise[f] = fbm(climateNoise, px * 3 + 40, py * 3, pz * 3, 3);
  }
  // Hash values must not depend on level-dependent iteration beyond face order,
  // which is deterministic for a given level.
  for (let f = 0; f < faceCount; f++) {
    jitter[f] = hashRng.next() * 2 - 1;
    hashA[f] = hashRng.next();
    hashB[f] = hashRng.next();
  }

  return {
    level: sphere.level,
    elevation,
    vertexElevation,
    sortedElevation,
    plateId,
    tempNoise,
    moistNoise,
    jitter,
    hashA,
    hashB,
  };
}

/** Buffers to transfer from the worker (zero-copy). */
export function terrainTransferables(t) {
  return [
    t.elevation, t.vertexElevation, t.sortedElevation, t.plateId,
    t.tempNoise, t.moistNoise, t.jitter, t.hashA, t.hashB,
  ].map((a) => a.buffer);
}
