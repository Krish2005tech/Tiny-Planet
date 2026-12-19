// Heads-up display: planet name + stats (top-center), action buttons
// (bottom-right), toast messages and the FPS meter.

import { BIOME_NAMES } from '../planet/biomes.js';
import { planetName } from '../names.js';

export function createHud({ store, onScreenshot, onFullscreen, onResetCamera }) {
  const top = document.createElement('header');
  top.className = 'hud-top glass';
  top.innerHTML = `
    <label for="planet-name" class="visually-hidden">Planet name</label>
    <input id="planet-name" class="planet-name" type="text" maxlength="32" spellcheck="false" autocomplete="off" />
    <div class="stats" aria-live="polite"></div>`;

  const actions = document.createElement('div');
  actions.className = 'hud-actions';
  actions.innerHTML = `
    <button type="button" class="icon-btn glass" data-action="screenshot" aria-label="Save screenshot (S)" title="Screenshot (S)">📷</button>
    <button type="button" class="icon-btn glass" data-action="fullscreen" aria-label="Toggle fullscreen" title="Fullscreen">⛶</button>
    <button type="button" class="icon-btn glass" data-action="camera" aria-label="Reset camera" title="Reset camera">⟲</button>`;

  const toast = document.createElement('div');
  toast.className = 'toast glass';
  toast.setAttribute('role', 'status');
  toast.hidden = true;

  const fps = document.createElement('div');
  fps.className = 'fps glass';
  fps.hidden = true;
  fps.setAttribute('aria-hidden', 'true');

  document.body.append(top, actions, toast, fps);

  // --- name
  const nameInput = top.querySelector('#planet-name');
  const showName = () => {
    nameInput.value = store.get('name') || planetName(store.get('seed'));
    document.title = `${nameInput.value} · Tiny Planet`;
  };
  nameInput.addEventListener('change', () => {
    const v = nameInput.value.trim();
    store.set({ name: v === planetName(store.get('seed')) ? '' : v });
    showName();
  });
  nameInput.addEventListener('keydown', (e) => e.key === 'Enter' && nameInput.blur());
  store.subscribe('seed', showName);
  store.subscribe('name', showName);
  showName();

  actions.addEventListener('click', (e) => {
    const a = e.target.closest('button')?.dataset.action;
    if (a === 'screenshot') onScreenshot();
    else if (a === 'fullscreen') onFullscreen();
    else if (a === 'camera') onResetCamera();
  });

  let toastTimer = 0;
  const stats = top.querySelector('.stats');

  return {
    get name() {
      return nameInput.value;
    },

    setStats(s) {
      const pct = (x) => `${Math.round(x * 100)}%`;
      stats.textContent =
        `Land ${pct(s.land)} · Ocean ${pct(s.ocean)} · Ice ${pct(s.ice)} · ` +
        `${s.avgTemp.toFixed(1)} °C · ${BIOME_NAMES[s.largestBiome]}`;
    },

    /** Show a short message; `html` lets callers include a selectable field. */
    toast(message, { ms = 2200, node = null } = {}) {
      toast.textContent = message;
      if (node) toast.append(node);
      toast.hidden = false;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => (toast.hidden = true), ms);
    },

    toggleFps() {
      fps.hidden = !fps.hidden;
      return !fps.hidden;
    },

    setFps(value, level) {
      if (!fps.hidden) fps.textContent = `${Math.round(value)} fps · L${level}`;
    },
  };
}
