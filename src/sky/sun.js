// Sun: a fixed directional light (the planet spins, the sun does not),
// a dim hemisphere fill for the night side, and a glowing sprite on the sky.

import * as THREE from 'three';
import { SUN } from '../config.js';

export function createSun() {
  const direction = new THREE.Vector3(...SUN.DIRECTION).normalize();
  const group = new THREE.Group();
  group.name = 'sun';

  const light = new THREE.DirectionalLight(SUN.COLOR, SUN.INTENSITY);
  light.position.copy(direction).multiplyScalar(10);
  group.add(light); // target defaults to the origin (the planet)

  const hemi = new THREE.HemisphereLight(SUN.HEMI_SKY, SUN.HEMI_GROUND, SUN.HEMI_INTENSITY);
  group.add(hemi);

  const texture = makeGlowTexture();
  const spriteMaterial = new THREE.SpriteMaterial({
    map: texture,
    color: SUN.COLOR,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const sprite = new THREE.Sprite(spriteMaterial);
  sprite.position.copy(direction).multiplyScalar(SUN.SPRITE_DISTANCE);
  sprite.scale.setScalar(SUN.SPRITE_SIZE);
  group.add(sprite);

  return {
    object: group,
    direction, // world-space unit vector towards the sun (read-only)
    light,
    dispose() {
      texture.dispose();
      spriteMaterial.dispose();
      light.dispose();
      hemi.dispose();
    },
  };
}

/** Radial gradient: bright core, soft warm halo. */
function makeGlowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0.0, 'rgba(255,255,255,1)');
  g.addColorStop(0.12, 'rgba(255,248,230,0.95)');
  g.addColorStop(0.3, 'rgba(255,214,150,0.35)');
  g.addColorStop(1.0, 'rgba(255,180,120,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
