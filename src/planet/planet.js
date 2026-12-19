// Planet orchestrator: owns every planet subsystem and decides what to
// recompute when state changes (spec §10):
//   seed / tectonics / roughness / erosion / quality → terrain (worker) → climate → colors, decor
//   temperature / rainfall / ocean bias / season      → climate only → colors, ocean, decor, clouds
//   cloud cover                                       → clouds only
//   time of day / tilt                                → transforms only
//
// Scene graph:  root (intro scale, atmosphere)
//                └ tiltGroup (axial tilt; orientation follows the season)
//                   └ spinGroup (day rotation): terrain, ocean, clouds, decor, cities

import * as THREE from 'three';
import { COLORS, DAY, DECOR, OCEAN, PLANET } from '../config.js';
import { getIcosphere } from './geometry.js';
import { elevationToRadius, seaRadius } from './terrain.js';
import { Climate } from './climate.js';
import { BIOME, BIOME_NAMES } from './biomes.js';
import { PlanetMesh } from './mesh.js';
import { Ocean } from './ocean.js';
import { Clouds } from './clouds.js';
import { Decor, CityLights } from './decor.js';
import { createAtmosphere } from './atmosphere.js';
import { createTerrainService } from './terrainService.js';

const TERRAIN_KEYS = ['seed', 'tectonics', 'roughness', 'erosion', 'quality'];
const CLIMATE_KEYS = ['temperature', 'rainfall', 'oceanBias'];
const PREVIEW_DEBOUNCE_MS = 80;

export class Planet {
  constructor({ store, sun, pixelRatio, isMobile, reducedMotion, onStats }) {
    this.store = store;
    this.onStats = onStats;
    this.sunDir = sun.direction.clone();
    this.sunDirUniform = { value: this.sunDir };

    this.root = new THREE.Group();
    this.root.name = 'planet-root';
    this.tiltGroup = new THREE.Group();
    this.spinGroup = new THREE.Group();
    this.root.add(this.tiltGroup);
    this.tiltGroup.add(this.spinGroup);

    this.terrainMesh = new PlanetMesh(this.sunDirUniform);
    this.ocean = new Ocean(this.sunDirUniform, sun.light.color.getHex(), reducedMotion);
    this.clouds = new Clouds({
      sunDirUniform: this.sunDirUniform,
      duskColor: COLORS.DUSK,
      pixelRatio,
      reducedMotion,
      isMobile,
    });
    this.decor = new Decor({ isMobile });
    this.cities = new CityLights(this.sunDirUniform, pixelRatio);
    this.atmosphere = createAtmosphere(this.sunDirUniform);
    this.spinGroup.add(this.terrainMesh.mesh, this.ocean.mesh, this.decor.group, this.clouds.group, this.cities.points);
    this.root.add(this.atmosphere.object);
    this.root.visible = false; // until the first terrain arrives

    this.levelCap = isMobile ? PLANET.MOBILE_QUALITY : PLANET.MAX_QUALITY;
    this.autoCap = PLANET.MAX_QUALITY;
    this.level = -1;
    this.terrain = null;
    this.climate = null;
    this.radii = null;
    this.seasonDelta = 0;
    this.climateSeason = 0;
    this.orbitAngle = 0;
    this.climateDirty = false;
    this.decorPending = false;
    this.lastDecor = 0;
    this.previewTimer = 0;
    this.needsFullTerrain = false;
    this.decorRepose = false;
    this.radiiT = 1;
    this.lastTerrainKey = '';
    this.onFirstTerrain = null;

    this._q = new THREE.Quaternion();
    this._axis = new THREE.Vector3();
    this._pole = new THREE.Vector3();
    this._Y = new THREE.Vector3(0, 1, 0);

    this.service = createTerrainService((r) => this.onTerrain(r));

    // --- subscriptions
    for (const key of TERRAIN_KEYS) store.subscribe(key, () => this.scheduleTerrain(key));
    store.subscribe('dragging', (dragging) => {
      if (!dragging && this.needsFullTerrain) this.requestTerrain(false);
    });
    for (const key of CLIMATE_KEYS) store.subscribe(key, () => (this.climateDirty = true));
    store.subscribe('cloudCover', () => this.updateClouds());
    store.subscribe('seed', (seed) => this.clouds.setSeed(seed));
    store.subscribe('civilization', () => this.updateCities());

    this.clouds.setSeed(store.get('seed'));
    this.cities.points.visible = store.get('civilization');
    this.requestTerrain(false);
  }

  get effectiveLevel() {
    return Math.max(PLANET.MIN_QUALITY, Math.min(this.store.get('quality'), this.levelCap, this.autoCap));
  }

  scheduleTerrain(key) {
    const s = this.store.all;
    const previewable = key === 'tectonics' || key === 'roughness';
    if (s.dragging && previewable) {
      // Low-detail preview while dragging (debounced); full level on release.
      clearTimeout(this.previewTimer);
      this.previewTimer = setTimeout(() => this.requestTerrain(true), PREVIEW_DEBOUNCE_MS);
      this.needsFullTerrain = true;
    } else {
      clearTimeout(this.previewTimer);
      this.requestTerrain(false);
    }
  }

  requestTerrain(preview) {
    const s = this.store.all;
    const level = preview ? Math.min(PLANET.PREVIEW_QUALITY, this.effectiveLevel) : this.effectiveLevel;
    if (!preview) this.needsFullTerrain = false;
    const params = { level, seed: String(s.seed), tectonics: s.tectonics, roughness: s.roughness, erosion: s.erosion };
    const key = JSON.stringify(params);
    if (key === this.lastTerrainKey) return;
    this.lastTerrainKey = key;
    this.service.request(params);
  }

  onTerrain(result) {
    const sphere = getIcosphere(result.level);
    const levelChanged = result.level !== this.level;
    const seedChanged = !this.terrain || this.terrain.params.seed !== result.params.seed;
    if (levelChanged) {
      this.level = result.level;
      this.terrainMesh.setSphere(sphere);
      this.ocean.setSphere(sphere);
      this.decor.setSphere(sphere);
      this.climate = new Climate(sphere);
      this.radii = new Float32Array(sphere.vertexCount); // target radii (decor uses these)
      this.radiiFrom = new Float32Array(sphere.vertexCount);
      this.radiiCur = new Float32Array(sphere.vertexCount);
      this.radiiT = 1;
    }
    this.sphere = sphere;
    this.terrain = result;
    this.recomputeClimate({ snap: levelChanged || seedChanged, repose: true });
    if (!this.root.visible) {
      this.root.visible = true;
      this.onFirstTerrain?.();
    }
  }

  climateParams() {
    const s = this.store.all;
    return {
      temperature: s.temperature,
      rainfall: s.rainfall,
      oceanBias: s.oceanBias,
      seasonDelta: this.seasonDelta,
      cloudCover: s.cloudCover,
    };
  }

  recomputeClimate({ snap = false, repose = false } = {}) {
    if (!this.terrain) return;
    this.climateDirty = false;
    const p = this.climateParams();
    this.climateSeason = p.seasonDelta;
    const prevSea = this.climate.seaLevel;
    const stats = this.climate.compute(this.terrain, p);
    const sea = this.climate.seaLevel;
    this.terrainMesh.setFaceColors(this.climate.faceColors, !snap);
    this.ocean.setAttributes(this.climate.vertexDepth, this.climate.vertexIce);
    this.ocean.setRadius(seaRadius(sea), snap);
    this.clouds.update(p);
    this.onStats?.(stats);

    // Terrain heights are measured from the waterline, so they move with the sea.
    const seaMoved = sea !== prevSea;
    if (snap || repose || seaMoved) this.setTargetRadii(sea, snap);

    // Decor follows; while a climate slider is dragged it is throttled (see tick).
    this.decorRepose = this.decorRepose || repose || seaMoved;
    if (snap || repose || !this.store.get('dragging')) this.populateDecor({ snap });
    else this.decorPending = true;
  }

  /** Compute terrain radii for the current sea level; tween to them unless `snap`. */
  setTargetRadii(sea, snap) {
    const ve = this.terrain.vertexElevation;
    for (let v = 0; v < ve.length; v++) this.radii[v] = elevationToRadius(ve[v], sea);
    if (snap) {
      this.radiiCur.set(this.radii);
      this.radiiT = 1;
      this.terrainMesh.setVertexRadii(this.radiiCur);
    } else {
      this.radiiFrom.set(this.radiiCur);
      this.radiiT = 0;
    }
  }

  tickRadii(dtMs) {
    if (this.radiiT >= 1) return;
    this.radiiT = Math.min(1, this.radiiT + dtMs / OCEAN.EASE_MS);
    const e = 1 - (1 - this.radiiT) ** 3;
    const { radiiFrom: a, radii: b, radiiCur: c } = this;
    for (let i = 0; i < c.length; i++) c[i] = a[i] + (b[i] - a[i]) * e;
    this.terrainMesh.setVertexRadii(c);
  }

  populateDecor({ snap = false } = {}) {
    this.decorPending = false;
    this.lastDecor = performance.now();
    this.decor.populate(this.terrain, this.climate, this.radii, { snap, repose: this.decorRepose });
    this.decorRepose = false;
    this.updateCities();
  }

  updateClouds() {
    this.clouds.update(this.climateParams());
  }

  updateCities() {
    const on = this.store.get('civilization');
    this.cities.points.visible = on;
    if (on && this.terrain) this.cities.populate(this.sphere, this.terrain, this.climate, this.radii);
  }

  /** Auto-quality fallback. Returns false if already at the minimum. */
  lowerQuality() {
    const lvl = this.effectiveLevel;
    this.decor.reduce();
    if (lvl <= PLANET.MIN_QUALITY) {
      this.populateDecor({ snap: true });
      return false;
    }
    this.autoCap = lvl - 1;
    this.requestTerrain(false);
    return true;
  }

  updateTransforms(dtMs) {
    const s = this.store.all;
    // Season: the tilt axis direction rotates relative to the (fixed) sun over a year.
    if (s.seasons) this.orbitAngle = (this.orbitAngle + (dtMs / 1000 / DAY.SECONDS_PER_YEAR) * Math.PI * 2) % (Math.PI * 2);
    else this.orbitAngle = 0;
    // Tilting about an axis parallel to the sun leaves the pole perpendicular to it
    // (equinox); rotate that axis by the orbit angle to sweep through solstices.
    this._axis.copy(this.sunDir).setY(0).normalize().applyAxisAngle(this._Y, this.orbitAngle);
    this._q.setFromAxisAngle(this._axis, THREE.MathUtils.degToRad(s.axialTilt));
    this.tiltGroup.quaternion.copy(this._q);
    this.spinGroup.rotation.y = (s.timeOfDay / 24) * Math.PI * 2;

    // sin(subsolar latitude): +1 means the north pole points straight at the sun.
    this.seasonDelta = this._pole.copy(this._Y).applyQuaternion(this._q).dot(this.sunDir);
    if (Math.abs(this.seasonDelta - this.climateSeason) > DAY.SEASON_EPSILON) this.climateDirty = true;
  }

  tick(dtMs, elapsed) {
    this.updateTransforms(dtMs);
    if (this.climateDirty && this.terrain) this.recomputeClimate();
    if (this.decorPending) {
      const now = performance.now();
      if (!this.store.get('dragging') || now - this.lastDecor > DECOR.THROTTLE_MS) this.populateDecor();
    }
    this.tickRadii(dtMs);
    this.terrainMesh.tick(dtMs);
    this.ocean.tick(dtMs, elapsed);
    this.clouds.tick(dtMs, elapsed);
    this.decor.tick(dtMs);
  }

  setPixelRatio(pr) {
    this.clouds.setPixelRatio(pr);
    this.cities.setPixelRatio(pr);
  }

  /** Raycast the terrain; returns readable info for the face under the ray. */
  pick(raycaster) {
    if (!this.terrain) return null;
    const hit = raycaster.intersectObject(this.terrainMesh.mesh, false)[0];
    if (!hit) return null;
    const f = hit.faceIndex;
    const c = this.climate;
    const ocean = c.isOcean[f] === 1;
    let biome = BIOME_NAMES[c.biome[f]];
    if (ocean && c.seaIce[f] > 0.5) biome = 'Sea ice';
    return {
      face: f,
      point: hit.point,
      biome,
      ocean,
      isIce: c.biome[f] === BIOME.ICE,
      meters: Math.round(c.heightMeters[f] / 10) * 10,
      temperature: c.temperature[f],
      moisture: c.moisture[f],
    };
  }

  dispose() {
    this.service.dispose();
    this.terrainMesh.dispose();
    this.ocean.dispose();
    this.clouds.dispose();
    this.decor.dispose();
    this.cities.dispose();
    this.atmosphere.dispose();
  }
}
