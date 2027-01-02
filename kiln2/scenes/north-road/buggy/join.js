import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Reassemble in file order before sampling mud. Keep the same frame node.
export function joinFrame(scene) {
  const frame = scene.getObjectByName('buggy_frame,');
  if (!frame) return;
  const parts = [frame];
  for (let i = 1; ; i++) {
    const part = scene.getObjectByName(`buggy_frame_${i}`);
    if (!part) break;
    if (part.parent !== frame.parent || part.material !== frame.material)
      throw Error('Incompatible frame part');
    parts.push(part);
  }
  if (parts.length === 1) return;
  const joined = mergeGeometries(parts.map((m) => m.geometry));
  if (!joined) throw Error('Cannot join frame');
  frame.geometry = joined;
  for (const part of parts.slice(1)) part.removeFromParent();
}

// Put rigid geometry in bind space. Only the coil meshes retain independent morph tracks.
export function joinMoving(scene, plain = false) {
  scene.updateMatrixWorld(true);
  const pieces = [];
  scene.traverse((m) => {
    if (m.isMesh && (plain || m.name.endsWith('_wheels'))) pieces.push(m);
  });
  if (!pieces.length) return;
  const material = plain
    ? new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.48, roughness: 0.43 })
    : pieces[0].material;
  if (!plain && pieces.some((m) => m.material !== material))
    throw Error('Expected one suspension atlas');
  const geom = new T.BufferGeometry(),
    bones = [];
  let n = 0,
    ix = 0;
  for (const m of pieces) {
    n += m.geometry.attributes.position.count;
    ix += m.geometry.index.count;
  }
  const points = new T.BufferAttribute(new Float32Array(3 * n), 3);
  const normals = new T.BufferAttribute(new Float32Array(3 * n), 3);
  const tangents = new T.BufferAttribute(new Float32Array(4 * n), 4);
  const colors = plain ? new T.BufferAttribute(new Float32Array(3 * n), 3) : null;
  const tex = new T.BufferAttribute(new Float32Array(2 * n), 2);
  const ids = new T.BufferAttribute(new Uint16Array(4 * n), 4);
  const weights = new T.BufferAttribute(new Float32Array(4 * n), 4);
  const indices = new T.BufferAttribute(n > 65535 ? new Uint32Array(ix) : new Uint16Array(ix), 1);
  const v = new T.Vector3();
  n = ix = 0;
  for (const m of pieces) {
    const a = m.geometry.attributes,
      id = bones.length;
    bones.push(m.parent);
    for (let j = 0; j < m.geometry.index.count; j++) indices.setX(ix++, n + m.geometry.index.getX(j));
    for (let j = 0; j < a.position.count; j++, n++) {
      v.fromBufferAttribute(a.position, j).applyMatrix4(m.matrixWorld);
      points.setXYZ(n, v.x, v.y, v.z);
      v.fromBufferAttribute(a.normal, j).transformDirection(m.matrixWorld);
      normals.setXYZ(n, v.x, v.y, v.z);
      if (plain) {
        const c = m.material.color;
        colors.setXYZ(n, c.r, c.g, c.b);
      } else {
        v.fromBufferAttribute(a.tangent, j).transformDirection(m.matrixWorld);
        tangents.setXYZW(n, v.x, v.y, v.z, a.tangent.getW(j));
        tex.setXY(n, a.uv.getX(j), a.uv.getY(j));
      }
      ids.setX(n, id);
      weights.setX(n, 1);
    }
    m.removeFromParent();
  }
  for (const [k, a] of Object.entries({
    position: points,
    normal: normals,
    tangent: tangents,
    uv: tex,
    skinIndex: ids,
    skinWeight: weights,
  }))
    geom.setAttribute(k, a);
  if (plain) {
    geom.setAttribute('color', colors);
    geom.deleteAttribute('uv');
    geom.deleteAttribute('tangent');
  }
  geom.setIndex(indices);
  const skin = new T.SkinnedMesh(geom, material);
  skin.name = 'stiff_assembly';
  skin.bind(new T.Skeleton(bones));
  skin.frustumCulled = false;
  skin.castShadow = skin.receiveShadow = true;
  scene.add(skin);
  return skin;
}
