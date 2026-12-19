// Bootstraps renderer, scene, camera, controls, UI and the render loop.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CAMERA, COLORS, DAY, INTRO, PERF, RENDER } from './config.js';
import { store } from './state.js';
import { randomSeedString } from './rng.js';
import { readUrl, buildUrl, startUrlSync } from './url.js';
import { Planet } from './planet/planet.js';
import { createStars } from './sky/stars.js';
import { createSun } from './sky/sun.js';
import { createMoon } from './sky/moon.js';
import { createPanel } from './ui/panel.js';
import { createHud } from './ui/hud.js';
import { createTooltip } from './ui/tooltip.js';

const isMobile =
  window.matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// State from the URL first, so every subsystem starts with the shared planet.
store.set(readUrl());

// --- renderer -----------------------------------------------------------------
const container = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = RENDER.TONE_MAPPING_EXPOSURE;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.domElement.setAttribute('aria-label', 'Planet view. Drag to orbit, scroll or pinch to zoom.');
container.appendChild(renderer.domElement);

const pixelRatio = () =>
  Math.min(window.devicePixelRatio || 1, isMobile ? RENDER.MAX_DPR_MOBILE : RENDER.MAX_DPR);

// --- scene & camera -----------------------------------------------------------
const scene = new THREE.Scene();
scene.background = new THREE.Color(COLORS.BACKGROUND);

const camera = new THREE.PerspectiveCamera(CAMERA.FOV, 1, CAMERA.NEAR, CAMERA.FAR);
const HOME_DIR = new THREE.Vector3(0, 0.45, 1).normalize();
camera.position.copy(HOME_DIR).multiplyScalar(reducedMotion ? CAMERA.START_DISTANCE : CAMERA.INTRO_START_DISTANCE);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = CAMERA.DAMPING;
controls.enablePan = false;
controls.minDistance = CAMERA.MIN_DISTANCE;
controls.maxDistance = CAMERA.MAX_DISTANCE;
controls.autoRotate = false;
controls.autoRotateSpeed = CAMERA.AUTO_ROTATE_SPEED;
controls.enabled = false; // after the intro

// Auto-rotate only while idle: stop on any interaction, resume after a pause.
let lastInteraction = performance.now();
controls.addEventListener('start', () => {
  controls.autoRotate = false;
  cameraTween = null;
  lastInteraction = performance.now();
});
controls.addEventListener('end', () => (lastInteraction = performance.now()));

// --- sky ------------------------------------------------------------------------
const stars = createStars(pixelRatio());
const sun = createSun();
const moon = createMoon();
scene.add(stars.object, sun.object, moon.object);
moon.object.visible = store.get('moon');
store.subscribe('moon', (v) => (moon.object.visible = v));

// --- UI -------------------------------------------------------------------------
const hud = createHud({
  store,
  onScreenshot: screenshot,
  onFullscreen: toggleFullscreen,
  onResetCamera: resetCamera,
});
const panel = createPanel({ store, onShare: share, onDaily: dailyPlanet, isMobile });

// --- planet ---------------------------------------------------------------------
const planet = new Planet({
  store,
  sun,
  pixelRatio: pixelRatio(),
  isMobile,
  reducedMotion,
  onStats: (s) => {
    hud.setStats(s);
    panel.setTemperatureReadout(s.avgTemp);
  },
});
scene.add(planet.root);
planet.root.scale.setScalar(reducedMotion ? 1 : INTRO.START_SCALE);

const tooltip = createTooltip({ canvas: renderer.domElement, camera, planet, store });
startUrlSync(store);

// --- intro: the planet scales in while the camera swoops toward it -------------
let introStart = -1;
const introFrom = camera.position.clone();
const introTo = HOME_DIR.clone().multiplyScalar(CAMERA.START_DISTANCE);
const easeOutCubic = (t) => 1 - (1 - t) ** 3;

planet.onFirstTerrain = () => {
  if (reducedMotion) {
    controls.enabled = true;
    return;
  }
  introStart = performance.now();
};

function updateIntro(now) {
  const t = Math.min(1, (now - introStart) / INTRO.DURATION_MS);
  const e = easeOutCubic(t);
  planet.root.scale.setScalar(INTRO.START_SCALE + (1 - INTRO.START_SCALE) * e);
  camera.position.lerpVectors(introFrom, introTo, e);
  camera.lookAt(0, 0, 0);
  if (t >= 1) {
    introStart = -1;
    controls.enabled = true;
    lastInteraction = now;
  }
}

// --- camera reset -----------------------------------------------------------------
let cameraTween = null;
function resetCamera() {
  cameraTween = { start: performance.now(), from: camera.position.clone() };
  controls.autoRotate = false;
  lastInteraction = performance.now();
}
function updateCameraTween(now) {
  const t = Math.min(1, (now - cameraTween.start) / CAMERA.RESET_MS);
  const e = easeOutCubic(t);
  // Interpolate direction and distance separately so the path arcs around the planet.
  const dir = cameraTween.from.clone().normalize().lerp(HOME_DIR, e).normalize();
  const dist = THREE.MathUtils.lerp(cameraTween.from.length(), CAMERA.START_DISTANCE, e);
  camera.position.copy(dir.multiplyScalar(dist));
  if (t >= 1) cameraTween = null;
}

// --- actions -----------------------------------------------------------------------
function screenshot() {
  // Render and read back in the same task, so no preserveDrawingBuffer is needed.
  renderer.render(scene, camera);
  renderer.domElement.toBlob((blob) => {
    if (!blob) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${hud.name.replace(/[^\w-]+/g, '_') || 'planet'}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    hud.toast('Screenshot saved');
  }, 'image/png');
}

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen?.();
  else document.documentElement.requestFullscreen?.().catch(() => hud.toast('Fullscreen not available'));
}

async function share() {
  const url = buildUrl(store.all);
  history.replaceState(null, '', url);
  if (isMobile && navigator.share) {
    try {
      await navigator.share({ title: hud.name, url });
      return;
    } catch (err) {
      if (err.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    hud.toast('Link copied to clipboard');
  } catch {
    // Fallback: a selectable field.
    const field = document.createElement('input');
    field.type = 'text';
    field.readOnly = true;
    field.value = url;
    field.setAttribute('aria-label', 'Share link');
    hud.toast('Copy this link:', { ms: 8000, node: field });
    field.focus();
    field.select();
  }
}

function dailyPlanet() {
  const today = new Date().toISOString().slice(0, 10); // UTC date → same for everyone
  store.set({ seed: `daily-${today}`, name: '' });
  hud.toast(`Daily planet for ${today}`);
}

// --- keyboard --------------------------------------------------------------------
window.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const tag = e.target.tagName;
  if (tag === 'INPUT' && e.target.type === 'text') return;
  if (tag === 'TEXTAREA' || e.target.isContentEditable) return;
  const key = e.key.toLowerCase();
  if (key === ' ') {
    // Let Space activate a focused button/checkbox normally.
    if (tag === 'BUTTON' || (tag === 'INPUT' && e.target.type === 'checkbox') || tag === 'SUMMARY') return;
    e.preventDefault();
    store.set({ dayPlaying: !store.get('dayPlaying') });
  } else if (key === 'r') store.set({ seed: randomSeedString(), name: '' });
  else if (key === 's') screenshot();
  else if (key === 'h') document.body.classList.toggle('ui-hidden');
  else if (key === 'f') hud.toggleFps();
});

// --- resize -------------------------------------------------------------------------
function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const pr = pixelRatio();
  renderer.setPixelRatio(pr);
  renderer.setSize(w, h, false);
  stars.setPixelRatio(pr);
  planet.setPixelRatio(pr);
  camera.aspect = w / h;
  // Portrait screens: keep the *horizontal* field of view so the planet still fits.
  camera.fov =
    camera.aspect < 1
      ? THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(CAMERA.FOV / 2)) / camera.aspect))
      : CAMERA.FOV;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', resize);
resize();

// --- WebGL context loss ----------------------------------------------------------
const lostOverlay = document.getElementById('context-lost');
renderer.domElement.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  renderer.setAnimationLoop(null);
  lostOverlay.hidden = false;
  document.getElementById('reload-btn').focus();
});
document.getElementById('reload-btn').addEventListener('click', () => location.reload());

// --- FPS meter + auto-quality ------------------------------------------------------
let fpsFrames = 0;
let fpsWindowStart = performance.now();
let lowSince = -1;
let graceUntil = performance.now() + PERF.GRACE_MS;
document.addEventListener('visibilitychange', () => {
  graceUntil = performance.now() + PERF.GRACE_MS;
  lowSince = -1;
});
store.subscribe('quality', () => (graceUntil = performance.now() + PERF.GRACE_MS));

function updateFps(now) {
  fpsFrames++;
  const span = now - fpsWindowStart;
  if (span < 500) return;
  const fps = (fpsFrames * 1000) / span;
  fpsFrames = 0;
  fpsWindowStart = now;
  hud.setFps(fps, planet.level);
  if (now < graceUntil || document.hidden) return;
  if (fps >= PERF.MIN_FPS) {
    lowSince = -1;
  } else if (lowSince < 0) {
    lowSince = now;
  } else if (now - lowSince > PERF.LOW_FPS_MS) {
    lowSince = -1;
    graceUntil = now + PERF.GRACE_MS;
    if (planet.lowerQuality()) hud.toast('Lowered detail for smoother performance');
  }
}

// --- loop ------------------------------------------------------------------------------
let last = performance.now();
renderer.setAnimationLoop(() => {
  const now = performance.now();
  const dt = Math.min(100, now - last); // clamp after tab switches
  last = now;
  const elapsed = now / 1000;

  const s = store.all;
  if (s.dayPlaying && s.daySpeed > 0) {
    const t = (s.timeOfDay + (dt / 1000) * (24 / DAY.SECONDS_PER_DAY) * s.daySpeed) % 24;
    store.set({ timeOfDay: t });
  }

  if (introStart >= 0) updateIntro(now);
  else {
    if (cameraTween) updateCameraTween(now);
    if (!reducedMotion && controls.enabled && !controls.autoRotate && now - lastInteraction > CAMERA.IDLE_RESUME_MS) {
      controls.autoRotate = true;
    }
    controls.update(dt / 1000);
  }

  planet.tick(dt, elapsed);
  stars.update(elapsed);
  if (moon.object.visible) moon.tick(elapsed);
  tooltip.update();
  updateFps(now);
  renderer.render(scene, camera);
});

// Dev-only handle for poking at state from the console, e.g. __planet.store.set({ seed: 'hello' })
if (import.meta.env.DEV) window.__planet = { store, planet, scene, renderer, camera };
