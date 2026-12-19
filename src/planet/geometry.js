// Icosphere generation + face adjacency, cached per subdivision level.
//
// Output ("sphere" object) is plain typed arrays so it can be shared with a
// Web Worker later and never allocates per-face objects:
//   vertexCount, faceCount
//   vertices    Float32Array(vertexCount*3)  unit-sphere vertex positions
//   faces       Uint32Array(faceCount*3)     vertex indices (CCW, outward)
//   centroids   Float32Array(faceCount*3)    face centroids projected to the unit sphere
//   neighbors   Int32Array(faceCount*3)      the 3 edge-adjacent faces of each face
//   vertexFaceOffsets Uint32Array(vertexCount+1) + vertexFaceList Uint32Array:
//               CSR list of faces touching each vertex (5 or 6 per vertex),
//               used to average per-face values onto shared vertices.

const cache = new Map();

/** Get (and cache) an icosphere at the given subdivision level. */
export function getIcosphere(level) {
  if (!cache.has(level)) cache.set(level, buildIcosphere(level));
  return cache.get(level);
}

function buildIcosphere(level) {
  // --- base icosahedron -----------------------------------------------------
  const t = (1 + Math.sqrt(5)) / 2;
  const verts = [
    [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
    [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
    [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
  ].map(normalize);
  let faces = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
    [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];

  // --- subdivision: split each triangle into 4, sharing edge midpoints -----
  for (let l = 0; l < level; l++) {
    const midCache = new Map();
    const midpoint = (a, b) => {
      // Order-independent numeric key (vertex counts stay well below 2^16 * 2^16).
      const key = a < b ? a * 0x10000 + b : b * 0x10000 + a;
      let idx = midCache.get(key);
      if (idx === undefined) {
        const va = verts[a];
        const vb = verts[b];
        idx = verts.length;
        verts.push(normalize([(va[0] + vb[0]) / 2, (va[1] + vb[1]) / 2, (va[2] + vb[2]) / 2]));
        midCache.set(key, idx);
      }
      return idx;
    };
    const next = [];
    for (const [a, b, c] of faces) {
      const ab = midpoint(a, b);
      const bc = midpoint(b, c);
      const ca = midpoint(c, a);
      next.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    faces = next;
  }

  // --- pack into typed arrays -----------------------------------------------
  const vertexCount = verts.length;
  const faceCount = faces.length;
  const vertices = new Float32Array(vertexCount * 3);
  verts.forEach((v, i) => vertices.set(v, i * 3));

  const faceArr = new Uint32Array(faceCount * 3);
  const centroids = new Float32Array(faceCount * 3);
  for (let f = 0; f < faceCount; f++) {
    const [a, b, c] = faces[f];
    faceArr[f * 3] = a;
    faceArr[f * 3 + 1] = b;
    faceArr[f * 3 + 2] = c;
    const cx = (verts[a][0] + verts[b][0] + verts[c][0]) / 3;
    const cy = (verts[a][1] + verts[b][1] + verts[c][1]) / 3;
    const cz = (verts[a][2] + verts[b][2] + verts[c][2]) / 3;
    const len = Math.hypot(cx, cy, cz);
    centroids[f * 3] = cx / len;
    centroids[f * 3 + 1] = cy / len;
    centroids[f * 3 + 2] = cz / len;
  }

  // --- face adjacency: two faces are neighbors if they share an edge -------
  // Each undirected edge is seen exactly twice on a closed mesh.
  const neighbors = new Int32Array(faceCount * 3).fill(-1);
  const edgeOwner = new Map(); // edgeKey -> (face * 3 + edgeSlot)
  for (let f = 0; f < faceCount; f++) {
    for (let e = 0; e < 3; e++) {
      const a = faceArr[f * 3 + e];
      const b = faceArr[f * 3 + ((e + 1) % 3)];
      const key = a < b ? a * vertexCount + b : b * vertexCount + a;
      const other = edgeOwner.get(key);
      if (other === undefined) {
        edgeOwner.set(key, f * 3 + e);
      } else {
        neighbors[f * 3 + e] = Math.floor(other / 3);
        neighbors[other] = f;
        edgeOwner.delete(key);
      }
    }
  }

  // --- vertex -> faces (CSR) -------------------------------------------------
  const counts = new Uint32Array(vertexCount);
  for (let i = 0; i < faceArr.length; i++) counts[faceArr[i]]++;
  const vertexFaceOffsets = new Uint32Array(vertexCount + 1);
  for (let v = 0; v < vertexCount; v++) vertexFaceOffsets[v + 1] = vertexFaceOffsets[v] + counts[v];
  const vertexFaceList = new Uint32Array(vertexFaceOffsets[vertexCount]);
  const fill = vertexFaceOffsets.slice(0, vertexCount);
  for (let f = 0; f < faceCount; f++) {
    for (let k = 0; k < 3; k++) vertexFaceList[fill[faceArr[f * 3 + k]]++] = f;
  }

  return {
    level,
    vertexCount,
    faceCount,
    vertices,
    faces: faceArr,
    centroids,
    neighbors,
    vertexFaceOffsets,
    vertexFaceList,
  };
}

function normalize(v) {
  const len = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / len, v[1] / len, v[2] / len];
}
