// The agreed way (MikkTSpace) to say which way a normal picture lies on a mesh. Points are split where it has to change.
import * as THREE from 'three';
import * as MIKK from 'three/examples/jsm/libs/mikktspace.module.js';
import {
  computeMikkTSpaceTangents,
  mergeVertices,
} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
/** Gives the new points as numbers of old ones, the new triangles, and a tangent for each new point. */
export async function tangents(P, N, uv, I) {
  await MIKK.ready;
  const g = new THREE.BufferGeometry(),
    id = new Float32Array(P.length / 3).map((_, i) => i);
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(P), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(N), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from(uv), 2));
  g.setAttribute('id', new THREE.BufferAttribute(id, 1));
  g.setIndex(new THREE.BufferAttribute(Uint32Array.from(I), 1));
  const m = mergeVertices(computeMikkTSpaceTangents(g, MIKK, true), 1e-6);
  return {
    from: Int32Array.from(m.attributes.id.array),
    I: Int32Array.from(m.index.array),
    T: Float64Array.from(m.attributes.tangent.array),
  };
}
