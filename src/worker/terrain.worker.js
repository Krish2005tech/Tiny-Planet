// Terrain generation off the main thread. Receives params, returns typed
// arrays as transferables (zero-copy).

import { getIcosphere } from '../planet/geometry.js';
import { generateTerrain, terrainTransferables } from '../planet/terrain.js';

self.onmessage = (e) => {
  const params = e.data;
  const result = generateTerrain(getIcosphere(params.level), params);
  self.postMessage({ id: params.id, params, ...result }, terrainTransferables(result));
};
