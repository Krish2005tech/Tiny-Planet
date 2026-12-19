// Floating glass control panel (bottom drawer on mobile). Every control
// writes to the store; every store change updates the control, so URL loads,
// presets and keyboard shortcuts stay in sync with the UI.

import { PRESETS, RANGES, PLANET } from '../config.js';
import { randomSeedString } from '../rng.js';

const TEMP_LABELS = [
  [-0.6, 'Ice Age'], [-0.2, 'Cold'], [0.2, 'Temperate'], [0.6, 'Warm'], [Infinity, 'Hothouse'],
];
const RAIN_LABELS = [[0.2, 'Arid'], [0.45, 'Dry'], [0.7, 'Moderate'], [0.85, 'Wet'], [Infinity, 'Stormy']];
const TECT_LABELS = [[0.25, 'Calm'], [0.6, 'Active'], [0.85, 'Restless'], [Infinity, 'Violent']];
const QUALITY_LABELS = { 3: 'Low', 4: 'Medium', 5: 'High', 6: 'Ultra' };

const pick = (labels, v) => labels.find(([max]) => v < max)[1];
const hours = (h) => {
  const hh = Math.floor(h) % 24;
  const mm = Math.floor((h % 1) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
};
const signed = (v) => (v > 0 ? '+' : '') + v.toFixed(2);

const SLIDERS = {
  temperature: { label: 'Temperature', step: 0.01, big: true, format: (v) => pick(TEMP_LABELS, v) },
  rainfall: { label: 'Rainfall', step: 0.01, big: true, format: (v) => `${pick(RAIN_LABELS, v)} · ${Math.round(v * 100)}%` },
  tectonics: { label: 'Tectonic activity', step: 0.01, big: true, format: (v) => `${pick(TECT_LABELS, v)} · ${Math.round(v * 100)}%` },
  timeOfDay: { label: 'Time of day', step: 0.05, format: hours },
  daySpeed: { label: 'Day speed', step: 0.1, format: (v) => `${v.toFixed(1)}×` },
  axialTilt: { label: 'Axial tilt', step: 0.1, format: (v) => `${v.toFixed(1)}°` },
  oceanBias: { label: 'Ocean level', step: 0.01, format: signed },
  roughness: { label: 'Terrain roughness', step: 0.01, format: (v) => `${Math.round(v * 100)}%` },
  cloudCover: { label: 'Cloud cover', step: 0.01, format: (v) => (Math.abs(v) < 0.005 ? 'Auto' : signed(v)) },
  quality: { label: 'Planet quality', step: 1, format: (v) => `${QUALITY_LABELS[v]} · ${20 * 4 ** v} faces` },
};

const TOGGLES = {
  seasons: 'Seasons',
  erosion: 'Erosion',
  civilization: 'Civilization',
  moon: 'Moon',
};

export function createPanel({ store, onShare, onDaily, isMobile }) {
  const el = document.createElement('aside');
  el.className = 'panel glass';
  el.id = 'panel';
  el.setAttribute('aria-label', 'Planet controls');
  el.innerHTML = `
    <div class="panel-head">
      <h1>Tiny Planet</h1>
      <button type="button" class="icon-btn drawer-toggle" aria-controls="panel-body" aria-expanded="true" aria-label="Collapse controls">▾</button>
    </div>
    <div class="panel-body" id="panel-body">
      <section class="row seed-row">
        <label for="seed-input" class="visually-hidden">Seed</label>
        <input id="seed-input" type="text" spellcheck="false" autocomplete="off" maxlength="64" aria-describedby="seed-hint" />
        <button type="button" class="icon-btn" data-action="dice" aria-label="Random seed (R)" title="Random seed (R)">🎲</button>
        <button type="button" class="pill" data-action="daily" title="Same planet for everyone today">Daily</button>
      </section>
      <p id="seed-hint" class="hint">Type any word as a seed.</p>
      <section class="presets" aria-label="Presets">
        ${Object.keys(PRESETS).map((name) => `<button type="button" class="chip" data-preset="${name}">${name}</button>`).join('')}
      </section>
      <section class="main-sliders">
        ${sliderHtml('temperature')}
        <p class="hint readout" id="temp-readout" aria-live="polite"></p>
        ${sliderHtml('rainfall')}
        ${sliderHtml('tectonics')}
      </section>
      <section class="daynight">
        <div class="row">
          <button type="button" class="icon-btn" data-action="play" aria-label="Pause day cycle (Space)" title="Play / pause (Space)">❚❚</button>
          <div class="grow">${sliderHtml('timeOfDay')}</div>
        </div>
        ${sliderHtml('daySpeed')}
      </section>
      <section class="toggles">
        ${Object.entries(TOGGLES)
          .map(([key, label]) => `<label class="toggle"><input type="checkbox" data-toggle="${key}" /> <span>${label}</span></label>`)
          .join('')}
      </section>
      <details class="advanced">
        <summary>Advanced</summary>
        ${['axialTilt', 'oceanBias', 'roughness', 'cloudCover', 'quality'].map(sliderHtml).join('')}
      </details>
      <section class="row share-row">
        <button type="button" class="pill primary grow" data-action="share">Copy link</button>
      </section>
    </div>`;
  document.body.appendChild(el);

  const $ = (sel) => el.querySelector(sel);

  // --- sliders
  for (const key of Object.keys(SLIDERS)) {
    const input = el.querySelector(`input[data-key="${key}"]`);
    const out = el.querySelector(`output[data-key="${key}"]`);
    const parse = SLIDERS[key].step >= 1 ? (v) => parseInt(v, 10) : parseFloat;
    const update = (v) => {
      input.value = v;
      const text = SLIDERS[key].format(v);
      out.textContent = text;
      input.setAttribute('aria-valuetext', text);
    };
    input.addEventListener('input', () => store.set({ [key]: parse(input.value) }));
    input.addEventListener('pointerdown', () => store.set({ dragging: true }));
    input.addEventListener('change', () => store.set({ dragging: false }));
    store.subscribe(key, update);
    update(store.get(key));
  }
  // A pointer released outside the slider must still end the drag.
  window.addEventListener('pointerup', () => store.get('dragging') && store.set({ dragging: false }));
  window.addEventListener('pointercancel', () => store.get('dragging') && store.set({ dragging: false }));

  // --- toggles
  for (const key of Object.keys(TOGGLES)) {
    const box = el.querySelector(`input[data-toggle="${key}"]`);
    box.addEventListener('change', () => store.set({ [key]: box.checked }));
    store.subscribe(key, (v) => (box.checked = v));
    box.checked = store.get(key);
  }

  // --- seed
  const seedInput = $('#seed-input');
  seedInput.value = store.get('seed');
  const commitSeed = () => {
    const v = seedInput.value.trim();
    if (v) store.set({ seed: v, name: '' });
    else seedInput.value = store.get('seed');
  };
  seedInput.addEventListener('change', commitSeed);
  seedInput.addEventListener('keydown', (e) => e.key === 'Enter' && seedInput.blur());
  store.subscribe('seed', (v) => (seedInput.value = v));

  // --- buttons
  const playBtn = $('[data-action="play"]');
  const updatePlay = (playing) => {
    playBtn.textContent = playing ? '❚❚' : '▶';
    playBtn.setAttribute('aria-label', playing ? 'Pause day cycle (Space)' : 'Play day cycle (Space)');
    playBtn.setAttribute('aria-pressed', String(playing));
  };
  store.subscribe('dayPlaying', updatePlay);
  updatePlay(store.get('dayPlaying'));

  el.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const action = btn.dataset.action;
    if (btn.dataset.preset) store.set(PRESETS[btn.dataset.preset]);
    else if (action === 'dice') store.set({ seed: randomSeedString(), name: '' });
    else if (action === 'daily') onDaily();
    else if (action === 'play') store.set({ dayPlaying: !store.get('dayPlaying') });
    else if (action === 'share') onShare();
  });

  // --- mobile drawer
  const toggle = $('.drawer-toggle');
  const setOpen = (open) => {
    el.classList.toggle('collapsed', !open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Collapse controls' : 'Expand controls');
    toggle.textContent = open ? '▾' : '▴';
  };
  toggle.addEventListener('click', () => setOpen(el.classList.contains('collapsed')));
  setOpen(!isMobile);

  return {
    el,
    setTemperatureReadout(avg) {
      $('#temp-readout').textContent = `Global average ${avg.toFixed(1)} °C`;
    },
  };
}

function sliderHtml(key) {
  const s = SLIDERS[key];
  const [min, max] = RANGES[key] ?? [PLANET.MIN_QUALITY, PLANET.MAX_QUALITY];
  const id = `slider-${key}`;
  return `
    <div class="slider ${s.big ? 'big' : ''}">
      <div class="slider-label">
        <label for="${id}">${s.label}</label>
        <output for="${id}" data-key="${key}"></output>
      </div>
      <input id="${id}" type="range" data-key="${key}" min="${min}" max="${max}" step="${s.step}" />
    </div>`;
}
