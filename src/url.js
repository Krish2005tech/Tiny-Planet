// Read / write state in the URL hash, e.g.
//   #s=tiny-planet&t=0&r=0.5&k=0.5&tilt=23.4&time=9&q=5
// Core keys are always written; extras only when they differ from the defaults.
// Uses history.replaceState (no history spam), debounced.

import { DEFAULT_STATE, RANGES, URL_SYNC } from './config.js';

// [state key, url key, kind, always written]
const SCHEMA = [
  ['seed', 's', 'str', true],
  ['temperature', 't', 'num', true],
  ['rainfall', 'r', 'num', true],
  ['tectonics', 'k', 'num', true],
  ['axialTilt', 'tilt', 'num', true],
  ['timeOfDay', 'time', 'num', true],
  ['quality', 'q', 'int', true],
  ['oceanBias', 'o', 'num', false],
  ['roughness', 'ro', 'num', false],
  ['cloudCover', 'c', 'num', false],
  ['daySpeed', 'ds', 'num', false],
  ['erosion', 'e', 'bool', false],
  ['seasons', 'se', 'bool', false],
  ['civilization', 'civ', 'bool', false],
  ['moon', 'm', 'bool', false],
  ['name', 'n', 'str', false],
];

const round2 = (x) => Math.round(x * 100) / 100;

/** Parse the current hash into a validated state patch. */
export function readUrl() {
  const params = new URLSearchParams(location.hash.slice(1));
  const patch = {};
  for (const [key, short, kind] of SCHEMA) {
    if (!params.has(short)) continue;
    const raw = params.get(short);
    if (kind === 'str') {
      patch[key] = raw.slice(0, 64);
    } else if (kind === 'bool') {
      patch[key] = raw === '1' || raw === 'true';
    } else {
      let v = kind === 'int' ? parseInt(raw, 10) : parseFloat(raw);
      if (!Number.isFinite(v)) continue;
      const range = RANGES[key];
      if (range) v = Math.min(range[1], Math.max(range[0], v));
      patch[key] = v;
    }
  }
  return patch;
}

/** Build the share URL for the given state. */
export function buildUrl(state) {
  const parts = [];
  for (const [key, short, kind, always] of SCHEMA) {
    const v = state[key];
    if (!always && v === DEFAULT_STATE[key]) continue;
    let s;
    if (kind === 'bool') s = v ? '1' : '0';
    else if (kind === 'num') s = String(round2(v));
    else s = String(v);
    parts.push(`${short}=${encodeURIComponent(s)}`);
  }
  return `${location.origin}${location.pathname}${location.search}#${parts.join('&')}`;
}

/** Keep the hash in sync with the store (debounced). */
export function startUrlSync(store) {
  let timer = 0;
  store.subscribe('*', (changed, all) => {
    // While the day cycle plays, timeOfDay changes every frame; don't rewrite the
    // URL for that alone (browsers rate-limit replaceState). It is saved with the
    // next real change, or when the cycle is paused.
    if (changed.length === 1 && changed[0] === 'timeOfDay' && all.dayPlaying) return;
    if (changed.length === 1 && changed[0] === 'dragging') return;
    clearTimeout(timer);
    timer = setTimeout(() => history.replaceState(null, '', buildUrl(store.all)), URL_SYNC.DEBOUNCE_MS);
  });
  // Back/forward or a pasted link in the same tab.
  window.addEventListener('hashchange', () => store.set(readUrl()));
}
