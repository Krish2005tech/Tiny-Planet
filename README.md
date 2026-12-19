# Tiny Planet Weather Sandbox

A procedural low-poly planet floating in space. Drag the **Temperature**, **Rainfall** and
**Tectonic activity** sliders and watch oceans, biomes, clouds and ice caps respond in real
time. Every planet is fully determined by its seed + sliders, which live in the URL, so any
planet can be shared by link.

Vanilla JS (ES modules) · Vite · three.js. No framework.

## Setup

```bash
npm install
npm run dev       # dev server (Vite prints the URL)
npm run build     # production build → dist/
npm run preview   # serve the production build
```

## Controls

| Input | Action |
|---|---|
| Drag / one-finger drag | Orbit the planet |
| Wheel / pinch | Zoom (1.4 to 6 planet radii) |
| Hover (mouse) | Tooltip: biome, elevation, temperature, rainfall |
| Click / tap | Pin an info card for that spot (Esc closes) |
| Idle 6 s | Camera auto-rotates |
| **Space** | Play / pause the day cycle |
| **R** | Random seed |
| **S** | Screenshot (PNG download) |
| **H** | Hide / show the UI |
| **F** | FPS meter |

Panel: seed field + 🎲 + **Daily** (date-based seed, the same for everyone that day),
presets (Earthlike, Ice World, Desert World, Water World, Jungle World, Volcanic), the
three main sliders, day/night (time, play/pause, speed), toggles (Seasons, Erosion,
Civilization lights, Moon), and an **Advanced** section (axial tilt, ocean level bias,
terrain roughness, cloud cover bias, mesh quality). **Copy link** copies the share URL
(on phones it uses the native share sheet). The planet name at the top is editable.

## URL format

```
#s=<seed>&t=<temperature>&r=<rainfall>&k=<tectonics>&tilt=<deg>&time=<hour>&q=<quality>
```

| Key | Meaning | Range |
|---|---|---|
| `s` | seed (any text, URL-encoded; hashed with cyrb128) | |
| `t` | temperature | -1 (ice age) … 1 (hothouse) |
| `r` | rainfall | 0 … 1 |
| `k` | tectonic activity | 0 … 1 |
| `tilt` | axial tilt, degrees | 0 … 45 |
| `time` | time of day, hours | 0 … 24 |
| `q` | icosphere subdivision level | 3 … 6 |

Optional keys, written only when they differ from the defaults: `o` ocean bias, `ro`
roughness, `c` cloud cover, `ds` day speed, `e` erosion, `se` seasons, `civ`
civilization, `m` moon (booleans as `1`/`0`), `n` custom planet name.

Numbers are rounded to 2 decimals. Values out of range are clamped. The hash is updated
with `history.replaceState`, debounced to 300 ms.

## How it works

| Layer | Recomputed when | Where |
|---|---|---|
| Terrain: plates, boundaries, elevation, smoothing, erosion | seed, tectonics, roughness, erosion, quality | Web Worker (`src/worker/terrain.worker.js`), with a main-thread fallback |
| Climate: sea level, temperature, moisture, ice, biomes, colors | temperature, rainfall, ocean bias, season | main thread, typed arrays, about 7 ms at level 5 |
| Clouds | rainfall, cloud cover, temperature (snow vs rain) | CPU tween; drift runs in the vertex shader |
| Decor | after climate (throttled to 150 ms while dragging) | instanced meshes, pop-in/out |
| Day/night, tilt | every frame | transforms and uniforms only |

While you drag the tectonics or roughness slider, the planet regenerates at level 3 as a
preview (debounced to 80 ms). When you release, it refines to full quality. Colors fade
over 350 ms. Sea-level changes ease the ocean and the terrain heights over 400 ms.

Terrain heights are measured from the current waterline: land always sits at least
`PLANET.SHORE_LIFT` above the waves, and the ocean radius moves slightly with sea level.
This keeps low coasts crisp at every sea level.

If the average frame rate stays under 30 fps for 3 s, the app lowers the mesh level and
halves the decor budget. The level in the URL doesn't change. Phones cap the level at 4
and use a smaller decor budget.

Not implemented (they were optional in the spec): cloud shadows and bloom.

## Project layout

```
src/
  config.js               every tunable constant (see below)
  state.js                store: get / set / subscribe (pub/sub)
  rng.js                  cyrb128 hash, mulberry32 PRNG, helpers
  noise.js                seeded 3D simplex, fBm, ridged noise
  names.js                syllable planet names ("Veloria-7")
  url.js                  hash read/write, share URL
  main.js                 renderer, camera, controls, loop, actions, auto-quality
  planet/geometry.js      icosphere + face adjacency + vertex→face lists (cached per level)
  planet/terrain.js       plates, boundaries, elevation (pure, worker-safe)
  planet/terrainService.js worker + fallback, "latest request wins"
  planet/climate.js       sea level, temperature, moisture, rain shadow, ice, biomes, colors
  planet/biomes.js        biome ids, palette, Whittaker classification
  planet/mesh.js          flat-shaded terrain mesh, color tweening, dusk tint
  planet/ocean.js         ocean shader: depth color, waves, foam, glint, sea ice
  planet/clouds.js        instanced cloud puffs, storms, rain/snow particles
  planet/atmosphere.js    fresnel rim glow, blue by day and orange at the terminator
  planet/decor.js         instanced trees/cacti/rocks/peaks + city lights
  planet/planet.js        orchestrates everything above; scene graph and dependencies
  sky/stars.js, sun.js, moon.js
  ui/panel.js, hud.js, tooltip.js
  worker/terrain.worker.js
```

## Tweakable constants (`src/config.js`)

- `PLANET`: quality levels, elevation → radius scales, shore lift, meters per unit
- `TERRAIN`: plate count range, plate bases, boundary width, uplift/trench/rift
  strengths, noise frequencies and amplitudes, smoothing and erosion passes
- `CLIMATE`: temperature range, polar cooling, lapse rate, season strength, ocean-fraction
  model and clamps, coast/band/rain-shadow weights, ice thresholds
- `BIOME_RULES`: Whittaker thresholds (temperature, moisture, altitude)
- `COLORS` / `OCEAN` / `ATMOSPHERE` / `CLOUDS`: palettes, transparency, waves, foam,
  cloud density, drift, storm and precipitation settings
- `DECOR`: instance caps (desktop/mobile), size, pop duration, throttle, city lights
- `CAMERA`, `RENDER`, `PERF`, `INTRO`, `SUN`, `STARS`, `MOON`, `DAY`, `URL_SYNC`
- `RANGES`, `DEFAULT_STATE`, `PRESETS`

In dev builds, the console exposes `__planet` (`store`, `planet`, `scene`, `renderer`,
`camera`), for example `__planet.store.set({ seed: 'hello', temperature: -0.8 })`.
