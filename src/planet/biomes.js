// Biome ids, names, palette and Whittaker-style classification.
// Pure (no three.js) so it can run anywhere.

import { BIOME_RULES as R } from '../config.js';

export const BIOME = {
  OCEAN: 0,
  ICE: 1,
  TUNDRA: 2,
  TAIGA: 3,
  TEMPERATE_FOREST: 4,
  GRASSLAND: 5,
  SAVANNA: 6,
  RAINFOREST: 7,
  DESERT: 8,
  BADLANDS: 9,
  ALPINE: 10,
  SNOW_PEAK: 11,
  BEACH: 12,
  SWAMP: 13,
};
export const BIOME_COUNT = 14;

export const BIOME_NAMES = [
  'Ocean', 'Ice sheet', 'Tundra', 'Taiga', 'Temperate forest', 'Grassland', 'Savanna',
  'Rainforest', 'Desert', 'Badlands', 'Alpine rock', 'Snowy peak', 'Beach', 'Swamp',
];

/** sRGB hex palette (slightly desaturated pastel). */
export const BIOME_HEX = [
  0x2a5f8f, // ocean (unused: underwater color is depth-based)
  0xeaf6ff, // ice
  0xb9c4a3, // tundra
  0x4f7a5a, // taiga
  0x5fa05a, // temperate forest
  0x9ccb5b, // grassland
  0xd2c25a, // savanna
  0x2e8b4e, // rainforest
  0xe4c57e, // desert
  0xc57b4b, // badlands
  0x8b8680, // alpine rock
  0xffffff, // snow peak
  0xf1e3a8, // beach
  0x5e7f5a, // swamp
];

function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** Hex sRGB → [r, g, b] linear (the renderer's working color space). */
export function hexToLinear(hex) {
  return [
    srgbToLinear(((hex >> 16) & 255) / 255),
    srgbToLinear(((hex >> 8) & 255) / 255),
    srgbToLinear((hex & 255) / 255),
  ];
}

/** Flat Float32Array of linear RGB per biome id. */
export const BIOME_LINEAR = new Float32Array(BIOME_HEX.flatMap(hexToLinear));

/**
 * Classify a land face. Deterministic and hysteresis-free: the same inputs
 * always give the same biome, and inputs vary continuously with the sliders,
 * so boundaries sweep smoothly across the planet instead of flickering.
 * @param {number} T temperature °C
 * @param {number} M moisture 0…1
 * @param {number} h meters above sea level
 * @param {boolean} coastal land face touching the ocean
 */
export function classifyLand(T, M, h, coastal) {
  if (T < -5) return h > R.SNOW_PEAK_METERS ? BIOME.SNOW_PEAK : BIOME.ICE;
  if (h > R.SNOW_PEAK_METERS) return T < R.SNOW_PEAK_TEMP ? BIOME.SNOW_PEAK : BIOME.ALPINE;
  if (h > R.ALPINE_METERS) return T < R.SNOW_PEAK_TEMP - 4 ? BIOME.SNOW_PEAK : BIOME.ALPINE;
  if (h < R.SWAMP_METERS && M > R.SWAMP_MOISTURE && T > R.SWAMP_TEMP) return BIOME.SWAMP;
  if (coastal && h < R.BEACH_METERS && T > R.TUNDRA_TEMP) return BIOME.BEACH;
  if (T < R.TUNDRA_TEMP) return BIOME.TUNDRA;
  if (T < R.TAIGA_TEMP) return M > R.TAIGA_MOISTURE ? BIOME.TAIGA : BIOME.TUNDRA;
  if (T < R.TEMPERATE_TEMP) {
    if (M < R.COLD_DESERT_MOISTURE) return BIOME.DESERT;
    if (M < R.GRASSLAND_MOISTURE) return BIOME.GRASSLAND;
    return BIOME.TEMPERATE_FOREST;
  }
  if (M < R.HOT_DESERT_MOISTURE) return h > R.BADLANDS_METERS ? BIOME.BADLANDS : BIOME.DESERT;
  if (M < R.SAVANNA_MOISTURE) return BIOME.SAVANNA;
  return BIOME.RAINFOREST;
}
