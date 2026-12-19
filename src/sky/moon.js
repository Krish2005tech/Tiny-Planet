// Optional small low-poly moon on a slow inclined orbit. Casts no shadows.

import * as THREE from 'three';
import { MOON } from '../config.js';

export function createMoon() {
  const geometry = new THREE.IcosahedronGeometry(MOON.RADIUS, 1);
  const material = new THREE.MeshStandardMaterial({ color: MOON.COLOR, flatShading: true, roughness: 1 });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'moon';
  const pivot = new THREE.Group();
  pivot.rotation.z = MOON.INCLINATION;
  pivot.add(mesh);
  mesh.position.set(MOON.ORBIT_RADIUS, 0, 0);

  return {
    object: pivot,
    tick(elapsed) {
      const a = elapsed * MOON.ORBIT_SPEED;
      mesh.position.set(Math.cos(a) * MOON.ORBIT_RADIUS, 0, -Math.sin(a) * MOON.ORBIT_RADIUS);
      mesh.rotation.y = -a; // tidally locked
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
