// Single source of truth for user-facing settings, with a tiny pub/sub.
//
//   store.get('temperature')
//   store.set({ temperature: 0.4 })          // batched; listeners fire once per key
//   const off = store.subscribe('rainfall', (value, all) => …)
//   store.subscribe('*', (changedKeys, all) => …)   // any change
//
// Subscribers receive the new value and a read-only snapshot of the whole state.

import { DEFAULT_STATE } from './config.js';

function createStore(initial) {
  const values = { ...initial };
  /** @type {Map<string, Set<Function>>} */
  const listeners = new Map();

  function emit(key, ...args) {
    const set = listeners.get(key);
    if (!set) return;
    for (const fn of set) fn(...args);
  }

  return {
    get(key) {
      return values[key];
    },

    /** Read-only view of every value (do not mutate). */
    get all() {
      return values;
    },

    /** Merge a patch. Only keys whose value actually changes notify listeners. */
    set(patch) {
      const changed = [];
      for (const key of Object.keys(patch)) {
        if (!(key in values)) {
          console.warn(`[state] unknown key "${key}" ignored`);
          continue;
        }
        if (Object.is(values[key], patch[key])) continue;
        values[key] = patch[key];
        changed.push(key);
      }
      for (const key of changed) emit(key, values[key], values);
      if (changed.length) emit('*', changed, values);
      return changed;
    },

    subscribe(key, fn) {
      if (!listeners.has(key)) listeners.set(key, new Set());
      listeners.get(key).add(fn);
      return () => listeners.get(key).delete(fn);
    },
  };
}

export const store = createStore(DEFAULT_STATE);
