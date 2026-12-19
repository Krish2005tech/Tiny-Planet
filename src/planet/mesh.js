// Terrain mesh: one non-indexed BufferGeometry, one draw call.
//
// Low-poly look: each face owns its 3 vertices in the buffer, so it gets a
// single flat normal and a single color (taken at its centroid). Displacement
// is applied per *shared* vertex (radius per sphere vertex), so neighboring
// faces never crack apart even though the buffer is non-indexed.
//
// Color changes are tweened: setFaceColors(colors, animate) stores a target
// and tick() lerps the color attribute toward it for COLORS.TRANSITION_MS.

import * as THREE from 'three';
import { COLORS, MATERIAL } from '../config.js';

export class PlanetMesh {
  /**
   * @param {{ value: THREE.Vector3 }} sunDirUniform world-space direction to the sun
   */
  constructor(sunDirUniform) {
    this.material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: MATERIAL.TERRAIN_ROUGHNESS,
      metalness: MATERIAL.TERRAIN_METALNESS,
    });
    // Warm sunrise/sunset tint along the terminator.
    this.material.onBeforeCompile = (shader) => {
      shader.uniforms.uSunDir = sunDirUniform;
      shader.uniforms.uDusk = { value: new THREE.Color(COLORS.DUSK) };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSphereN;')
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvSphereN = normalize(mat3(modelMatrix) * position);',
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSphereN;\nuniform vec3 uSunDir;\nuniform vec3 uDusk;')
        .replace(
          '#include <opaque_fragment>',
          `float sunDot = dot(normalize(vSphereN), uSunDir);
          float dusk = smoothstep(-0.18, 0.02, sunDot) * (1.0 - smoothstep(0.02, 0.32, sunDot));
          outgoingLight += diffuseColor.rgb * uDusk * dusk * 0.3;
          #include <opaque_fragment>`,
        );
    };
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.material);
    this.mesh.name = 'terrain';
    this.sphere = null;
    this.tweenT = 1;
  }

  /** (Re)allocate buffers for a new subdivision level. */
  setSphere(sphere) {
    this.sphere = sphere;
    const n = sphere.faceCount * 9;
    const geometry = new THREE.BufferGeometry();
    this.positions = new THREE.BufferAttribute(new Float32Array(n), 3);
    this.normals = new THREE.BufferAttribute(new Float32Array(n), 3);
    this.colors = new THREE.BufferAttribute(new Float32Array(n), 3);
    geometry.setAttribute('position', this.positions);
    geometry.setAttribute('normal', this.normals);
    geometry.setAttribute('color', this.colors);
    this.fromColors = new Float32Array(sphere.faceCount * 3);
    this.toColors = new Float32Array(sphere.faceCount * 3);
    this.curColors = new Float32Array(sphere.faceCount * 3);
    this.tweenT = 1;

    this.mesh.geometry.dispose();
    this.mesh.geometry = geometry;
  }

  /**
   * Write positions from per-sphere-vertex radii and recompute flat face normals.
   * @param {Float32Array} radii length = sphere.vertexCount
   */
  setVertexRadii(radii) {
    const { faces, vertices, faceCount } = this.sphere;
    const pos = this.positions.array;
    const nor = this.normals.array;
    for (let f = 0; f < faceCount; f++) {
      const o = f * 9;
      for (let k = 0; k < 3; k++) {
        const v = faces[f * 3 + k];
        const r = radii[v];
        pos[o + k * 3] = vertices[v * 3] * r;
        pos[o + k * 3 + 1] = vertices[v * 3 + 1] * r;
        pos[o + k * 3 + 2] = vertices[v * 3 + 2] * r;
      }
      // Flat normal = normalize((b - a) x (c - a)).
      const ux = pos[o + 3] - pos[o], uy = pos[o + 4] - pos[o + 1], uz = pos[o + 5] - pos[o + 2];
      const vx = pos[o + 6] - pos[o], vy = pos[o + 7] - pos[o + 1], vz = pos[o + 8] - pos[o + 2];
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;
      for (let k = 0; k < 3; k++) {
        nor[o + k * 3] = nx;
        nor[o + k * 3 + 1] = ny;
        nor[o + k * 3 + 2] = nz;
      }
    }
    this.positions.needsUpdate = true;
    this.normals.needsUpdate = true;
    this.mesh.geometry.computeBoundingSphere();
  }

  /**
   * Set one linear-space RGB color per face, optionally fading from the current colors.
   * @param {Float32Array} faceColors length = faceCount*3
   */
  setFaceColors(faceColors, animate) {
    if (animate) {
      this.fromColors.set(this.curColors);
      this.toColors.set(faceColors);
      this.tweenT = 0;
    } else {
      this.toColors.set(faceColors);
      this.tweenT = 1;
      this.writeColors(faceColors);
    }
  }

  tick(dtMs) {
    if (this.tweenT >= 1) return;
    this.tweenT = Math.min(1, this.tweenT + dtMs / COLORS.TRANSITION_MS);
    const t = this.tweenT * this.tweenT * (3 - 2 * this.tweenT);
    const { fromColors: a, toColors: b, curColors: c } = this;
    for (let i = 0; i < c.length; i++) c[i] = a[i] + (b[i] - a[i]) * t;
    this.writeColors(c);
  }

  writeColors(faceColors) {
    if (faceColors !== this.curColors) this.curColors.set(faceColors);
    const col = this.colors.array;
    const { faceCount } = this.sphere;
    for (let f = 0; f < faceCount; f++) {
      const r = faceColors[f * 3], g = faceColors[f * 3 + 1], b = faceColors[f * 3 + 2];
      const o = f * 9;
      col[o] = col[o + 3] = col[o + 6] = r;
      col[o + 1] = col[o + 4] = col[o + 7] = g;
      col[o + 2] = col[o + 5] = col[o + 8] = b;
    }
    this.colors.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
