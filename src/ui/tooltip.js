// Hover tooltip (raycast once per frame at most) and click-to-pin info card.

import * as THREE from 'three';

const CLICK_SLOP_PX = 5;
/** Re-pick at most this often (the planet turns under a still mouse). */
const PICK_INTERVAL_MS = 90;

export function createTooltip({ canvas, camera, planet, store }) {
  const tip = document.createElement('div');
  tip.className = 'tooltip glass';
  tip.hidden = true;
  tip.setAttribute('aria-hidden', 'true');

  const card = document.createElement('div');
  card.className = 'info-card glass';
  card.hidden = true;
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-label', 'Pinned location');
  document.body.append(tip, card);

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let pointer = null; // last hover position, processed in update()
  let down = null;
  let buttons = 0;
  let lastPick = 0;

  const describe = (info) => {
    const elev = info.ocean ? `Depth ${Math.abs(info.meters).toLocaleString()} m` : `Elevation ${info.meters.toLocaleString()} m`;
    return `<strong>${info.biome}</strong>
      <span>${elev}</span>
      <span>Temperature ${info.temperature.toFixed(1)} °C</span>
      <span>Rainfall ${Math.round(info.moisture * 100)}%</span>`;
  };

  const pickAt = (x, y) => {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    return planet.pick(raycaster);
  };

  canvas.addEventListener('pointermove', (e) => {
    buttons = e.buttons;
    if (e.pointerType === 'mouse') pointer = { x: e.clientX, y: e.clientY };
  });
  canvas.addEventListener('pointerleave', () => {
    pointer = null;
    tip.hidden = true;
  });
  canvas.addEventListener('pointerdown', (e) => {
    down = { x: e.clientX, y: e.clientY };
  });
  canvas.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > CLICK_SLOP_PX) return;
    down = null;
    const info = pickAt(e.clientX, e.clientY);
    if (!info) {
      card.hidden = true;
      return;
    }
    card.innerHTML = `<button type="button" class="icon-btn close" aria-label="Close">×</button>${describe(info)}`;
    card.hidden = false;
    card.querySelector('.close').focus({ preventScroll: true });
  });
  card.addEventListener('click', (e) => {
    if (e.target.closest('.close')) card.hidden = true;
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') card.hidden = true;
  });

  return {
    /** Called once per frame. */
    update() {
      if (!pointer || buttons || store.get('dragging')) {
        if (buttons) tip.hidden = true;
        return;
      }
      const now = performance.now();
      if (now - lastPick < PICK_INTERVAL_MS) return;
      lastPick = now;
      const { x, y } = pointer;
      const info = pickAt(x, y);
      if (!info) {
        tip.hidden = true;
        return;
      }
      tip.innerHTML = describe(info);
      tip.style.transform = `translate(${x + 14}px, ${y + 14}px)`;
      tip.hidden = false;
    },
  };
}
