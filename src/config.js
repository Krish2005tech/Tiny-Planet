// Central place for every tunable constant, grouped by subsystem.
// Anything that looks like a "magic number" elsewhere should live here.

export const PLANET = {
  RADIUS: 1.0,
  /** Default icosphere subdivision level (5 → 20 480 faces). */
  DEFAULT_QUALITY: 5,
  MIN_QUALITY: 3,
  MAX_QUALITY: 6,
  /** Highest level used on phones / small touch screens. */
  MOBILE_QUALITY: 4,
  /** Level used for the live preview while dragging the tectonics slider. */
  PREVIEW_QUALITY: 3,
  /** Radius per elevation unit above sea level (max land ≈ 0.06 above the sea). */
  LAND_SCALE: 0.05,
  /** Radius per elevation unit below sea level. */
  OCEAN_FLOOR_SCALE: 0.035,
  /** Land always sits at least this far above the water, so coasts read clearly. */
  SHORE_LIFT: 0.005,
  /** Sea radius = 1 + seaLevel * this (the ocean visibly rises/falls a little). */
  SEA_OFFSET_SCALE: 0.01,
  ELEVATION_MIN: -1,
  ELEVATION_MAX: 1.2,
  /** Meters per elevation unit, for readouts and the lapse rate. */
  METERS_PER_UNIT: 6000,
};

export const TERRAIN = {
  MIN_PLATES: 8,
  MAX_PLATES: 20,
  CONTINENTAL_CHANCE: 0.4,
  CONTINENTAL_BASE: 0.25,
  OCEANIC_BASE: -0.35,
  /** Minimum angular spacing between plate centers (radians), relaxed if needed. */
  PLATE_MIN_ANGLE: 0.55,
  /** Noise warp applied before nearest-plate lookup → organic borders. */
  WARP_FREQ: 1.7,
  WARP_AMOUNT: 0.28,
  /** Angular half-width (radians) of the boundary influence zone. */
  BOUNDARY_WIDTH: 0.11,
  MOUNTAIN_UPLIFT: 0.85,
  COASTAL_UPLIFT: 0.6,
  TRENCH_DEPTH: 0.55,
  ISLAND_ARC_UPLIFT: 0.7,
  RIFT_DEPTH: 0.35,
  OCEAN_RIDGE: 0.18,
  TRANSFORM_JAG: 0.15,
  RIDGE_FREQ: 4.5,
  CONTINENT_NOISE_FREQ: 1.3,
  CONTINENT_NOISE_AMP: 0.22,
  DETAIL_FREQ: 3.2,
  DETAIL_AMP: 0.22,
  DETAIL_OCTAVES: 5,
  /** tectonics 0 → this fraction of boundary effects; 1 → 1 + this. */
  TECTONIC_MIN_STRENGTH: 0.15,
  SMOOTH_PASSES: 2,
  EROSION_PASSES: 3,
  /** Height difference (elevation units) above which material slides. */
  EROSION_TALUS: 0.06,
  EROSION_RATE: 0.25,
};

export const CLIMATE = {
  /** Temperature slider -1…+1 shifts all temperatures by ±this °C. */
  SLIDER_RANGE: 18,
  EQUATOR_TEMP: 30,
  POLE_DROP: 50,
  LATITUDE_EXPONENT: 1.3,
  /** °C per km of altitude above sea level. */
  LAPSE_RATE: 5.5,
  TEMP_NOISE: 3,
  /** °C at the pole when the subsolar latitude is at sin = 1 (scaled by sin). */
  SEASON_GAIN: 40,

  OCEAN_BASE: 0.64,
  OCEAN_BIAS_RANGE: 0.3,
  OCEAN_HOT_DROP: 0.06,
  OCEAN_DRY_DROP: 0.12,
  OCEAN_ICE_DROP: 0.14,
  /** Ocean fraction clamp → land always within [5 %, 90 %]. */
  OCEAN_MIN: 0.1,
  OCEAN_MAX: 0.95,

  COAST_HOPS: 12,
  COAST_BOOST: 0.35,
  RAIN_WEIGHT: 0.9,
  BAND_WEIGHT: 0.3,
  MOIST_NOISE: 0.15,
  /** Rain-shadow walk length at level 5 (scaled with level). */
  SHADOW_HOPS: 5,
  /** Moisture lost per km of upwind mountain above the face. */
  SHADOW_PER_KM: 0.12,
  SHADOW_MAX: 0.45,

  LAND_ICE_TEMP: -5,
  SEA_ICE_START: -6,
  SEA_ICE_FULL: -10,
};

export const BIOME_RULES = {
  SNOW_PEAK_METERS: 4600,
  SNOW_PEAK_TEMP: 2,
  ALPINE_METERS: 3400,
  BEACH_METERS: 150,
  SWAMP_METERS: 250,
  SWAMP_MOISTURE: 0.82,
  SWAMP_TEMP: 8,
  TUNDRA_TEMP: 0,
  TAIGA_TEMP: 6,
  TEMPERATE_TEMP: 19,
  TAIGA_MOISTURE: 0.35,
  COLD_DESERT_MOISTURE: 0.18,
  GRASSLAND_MOISTURE: 0.42,
  HOT_DESERT_MOISTURE: 0.2,
  SAVANNA_MOISTURE: 0.5,
  BADLANDS_METERS: 1100,
  /** Brighten land faces slightly with altitude (fraction at 8 km). */
  ALTITUDE_BRIGHTEN: 0.12,
};

export const COLORS = {
  BACKGROUND: 0x05060f,
  /** Per-face lightness jitter (±fraction) to make facets feel hand-made. */
  FACE_JITTER: 0.04,
  UNDERWATER_SHALLOW: 0x4f9e93,
  UNDERWATER_DEEP: 0x1f3e5e,
  /** Elevation units below sea level considered "deep". */
  UNDERWATER_DEPTH: 0.6,
  /** Colors fade from old to new over this many ms. */
  TRANSITION_MS: 350,
  DUSK: 0xff8a4c,
};

export const MATERIAL = {
  TERRAIN_ROUGHNESS: 0.92,
  TERRAIN_METALNESS: 0.0,
};

export const OCEAN = {
  SHALLOW: 0x3fb6bf,
  DEEP: 0x174a8a,
  FOAM: 0xf4fbff,
  ICE: 0xeef7ff,
  RIM: 0x9fd8ff,
  DEPTH_SCALE: 0.35,
  FOAM_DEPTH: 0.035,
  ALPHA_SHALLOW: 0.62,
  ALPHA_DEEP: 0.95,
  WAVE_AMPLITUDE: 0.003,
  WAVE_SPEED: 1.0,
  SHININESS: 220,
  SPECULAR: 0.45,
  RIM: 0.2,
  /** Sea level changes (ocean + terrain heights) ease over this long. */
  EASE_MS: 400,
};

export const CLOUDS = {
  CLUSTERS: 200,
  MIN_PUFFS: 3,
  MAX_PUFFS: 6,
  ALTITUDE: 1.065,
  ALTITUDE_JITTER: 0.012,
  PUFF_MIN: 0.018,
  PUFF_MAX: 0.036,
  /** Puff spread around its cluster center (radians). */
  SPREAD: 0.06,
  NOISE_FREQ: 1.8,
  /** Base drift (radians / s) — multiplied by a latitude-dependent factor. */
  DRIFT_SPEED: 0.012,
  REDUCED_MOTION_DRIFT: 0.3,
  TWEEN_MS: 600,
  STORM_THRESHOLD: 0.8,
  MAX_STORMS: 6,
  COLOR: 0xffffff,
  STORM_COLOR: 0x6b7385,
  /** Precipitation particles per storm cluster. */
  PRECIP_PER_STORM: 70,
  RAIN_SPEED: 0.9,
  SNOW_SPEED: 0.22,
  MOBILE_CLUSTERS: 140,
};

export const ATMOSPHERE = {
  RADIUS: 1.17,
  DAY_COLOR: 0x6fb6ff,
  DUSK_COLOR: 0xff9a5a,
  INTENSITY: 1.1,
  POWER: 1.6,
};

export const DECOR = {
  MAX_INSTANCES: 6000,
  MAX_INSTANCES_MOBILE: 2500,
  /** World-space size of a tree at level 5; scaled for other levels. */
  BASE_SIZE: 0.016,
  POP_MS: 450,
  /** Repopulate at most this often while a slider is being dragged. */
  THROTTLE_MS: 150,
  CITY_MAX: 3000,
  CITY_COLOR: 0xffc46b,
  CITY_SIZE: 3.2,
};

export const CAMERA = {
  FOV: 40,
  NEAR: 0.05,
  FAR: 400,
  START_DISTANCE: 3.4,
  INTRO_START_DISTANCE: 7.5,
  MIN_DISTANCE: 1.4,
  MAX_DISTANCE: 6,
  DAMPING: 0.08,
  AUTO_ROTATE_SPEED: 0.35,
  /** Resume auto-rotate after this many ms without user input. */
  IDLE_RESUME_MS: 6000,
  RESET_MS: 700,
};

export const RENDER = {
  MAX_DPR: 2,
  MAX_DPR_MOBILE: 1.5,
  TONE_MAPPING_EXPOSURE: 1.05,
};

export const PERF = {
  /** Auto-quality kicks in when the average FPS stays below this… */
  MIN_FPS: 30,
  /** …for this long. */
  LOW_FPS_MS: 3000,
  /** Don't judge FPS for this long after load or after a quality change. */
  GRACE_MS: 4000,
};

export const INTRO = {
  DURATION_MS: 1800,
  START_SCALE: 0.55,
};

export const SUN = {
  /** World-space direction *towards* the sun. Horizontal, so seasons come only from tilt. */
  DIRECTION: [1, 0, 0.55],
  COLOR: 0xfff1dc,
  INTENSITY: 2.8,
  HEMI_SKY: 0x9cc0ff,
  HEMI_GROUND: 0x0b0d1a,
  HEMI_INTENSITY: 0.6,
  SPRITE_DISTANCE: 90,
  SPRITE_SIZE: 22,
};

export const STARS = {
  COUNT: 1500,
  RADIUS: 150,
  MIN_SIZE: 0.6,
  MAX_SIZE: 2.4,
  TWINKLE_SPEED: 1.6,
  TINT_CHANCE: 0.25,
};

export const MOON = {
  RADIUS: 0.14,
  ORBIT_RADIUS: 3.0,
  /** Radians per second. */
  ORBIT_SPEED: 0.05,
  INCLINATION: 0.2,
  COLOR: 0xb8b8c0,
};

export const DAY = {
  /** Real seconds per in-game day at speed 1. */
  SECONDS_PER_DAY: 60,
  /** Real seconds per in-game year when Seasons are on. */
  SECONDS_PER_YEAR: 300,
  /** Recompute climate when sin(subsolar latitude) moves more than this. */
  SEASON_EPSILON: 0.01,
};

export const URL_SYNC = {
  DEBOUNCE_MS: 300,
};

/** Slider ranges; also used to validate values read from the URL. */
export const RANGES = {
  temperature: [-1, 1],
  rainfall: [0, 1],
  tectonics: [0, 1],
  timeOfDay: [0, 24],
  daySpeed: [0, 5],
  axialTilt: [0, 45],
  oceanBias: [-1, 1],
  roughness: [0, 1],
  cloudCover: [-1, 1],
  quality: [PLANET.MIN_QUALITY, PLANET.MAX_QUALITY],
};

export const DEFAULT_STATE = {
  seed: 'tiny-planet',
  name: '', // '' → auto-generated from the seed
  temperature: 0, // -1 ice age … +1 hothouse
  rainfall: 0.5,
  tectonics: 0.5,
  timeOfDay: 9,
  daySpeed: 1,
  dayPlaying: true,
  axialTilt: 23.4,
  oceanBias: 0,
  roughness: 0.5,
  cloudCover: 0, // bias added to rainfall-driven cover; 0 = auto
  quality: PLANET.DEFAULT_QUALITY,
  erosion: true,
  seasons: false,
  civilization: false,
  moon: true,
  /** Transient: true while a slider is being dragged (not saved to the URL). */
  dragging: false,
};

export const PRESETS = {
  Earthlike: { temperature: 0, rainfall: 0.5, tectonics: 0.5, oceanBias: 0 },
  'Ice World': { temperature: -0.85, rainfall: 0.4, tectonics: 0.4, oceanBias: 0 },
  'Desert World': { temperature: 0.6, rainfall: 0.06, tectonics: 0.5, oceanBias: -0.6 },
  'Water World': { temperature: 0.2, rainfall: 0.8, tectonics: 0.35, oceanBias: 1 },
  'Jungle World': { temperature: 0.55, rainfall: 0.95, tectonics: 0.4, oceanBias: 0 },
  Volcanic: { temperature: 0.8, rainfall: 0.15, tectonics: 1, oceanBias: -0.2 },
};
