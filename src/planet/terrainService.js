// Runs terrain generation in a Web Worker, falling back to the main thread
// when Workers are unavailable or the worker fails. "Latest wins": while a
// job is running, newer requests replace the queued one, so dragging a slider
// never builds up a backlog.

import { getIcosphere } from './geometry.js';
import { generateTerrain } from './terrain.js';

export function createTerrainService(onResult) {
  let worker = null;
  let busy = false;
  let pending = null;
  let inFlight = null;
  let nextId = 1;

  try {
    worker = new Worker(new URL('../worker/terrain.worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => finish(e.data);
    worker.onerror = (err) => {
      console.warn('[terrain] worker failed, falling back to main thread', err.message);
      err.preventDefault?.();
      worker.terminate();
      worker = null;
      busy = false;
      if (inFlight && !pending) pending = inFlight;
      pump();
    };
  } catch {
    worker = null;
  }

  function finish(result) {
    busy = false;
    inFlight = null;
    onResult(result);
    pump();
  }

  function pump() {
    if (busy || !pending) return;
    const params = { ...pending, id: nextId++ };
    pending = null;
    busy = true;
    inFlight = params;
    if (worker) {
      worker.postMessage(params);
    } else {
      // Yield first so the UI can paint the slider change.
      setTimeout(() => {
        const result = generateTerrain(getIcosphere(params.level), params);
        finish({ id: params.id, params, ...result });
      }, 0);
    }
  }

  return {
    request(params) {
      pending = params;
      pump();
    },
    get usingWorker() {
      return worker !== null;
    },
    dispose() {
      worker?.terminate();
    },
  };
}
