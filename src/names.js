// Planet names from the seed via a syllable generator, e.g. "Veloria-7".

import { createRng } from './rng.js';

const START = ['Ve', 'Ka', 'Zo', 'Mi', 'Tor', 'Ae', 'Lu', 'Sa', 'Ny', 'Or', 'Qua', 'Re', 'Thal', 'Bri', 'Ca', 'Ilo', 'Ul', 'Pe', 'Xa', 'Do'];
const MIDDLE = ['lo', 'ra', 'ne', 'vi', 'ta', 'mo', 'ri', 'sha', 'lu', 'den', 'ka', 'phi', 'ro', 'zan', 'el'];
const END = ['ria', 'nia', 'tis', 'ra', 'on', 'us', 'ea', 'ix', 'ar', 'is', 'ova', 'ion', 'ae', 'um'];

export function planetName(seed) {
  const rng = createRng(seed, 'name');
  let name = rng.pick(START);
  if (rng.chance(0.6)) name += rng.pick(MIDDLE);
  name += rng.pick(END);
  return `${name}-${rng.int(1, 99)}`;
}
