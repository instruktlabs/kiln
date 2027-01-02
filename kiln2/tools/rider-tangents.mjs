import { BufferAttribute, BufferGeometry } from 'three';
import { glb, unpack } from './scene-maps.mjs';

// After joining the head, supply tangent frames for the normal-mapped
// attachments. Append only. No split or reindex of skin or expression data.
export function addMissingTangents(sourceBuffer) {
  const source = Buffer.isBuffer(sourceBuffer) ? sourceBuffer : Buffer.from(sourceBuffer);
  const { json: g, data } = unpack(source);
  const parts = [data];
  let offset = data.length;
  function attribute(id, width) {
    const a = g.accessors[id],
      v = g.bufferViews[a?.bufferView];
    const Type = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[
      a?.componentType
    ];
    if (
      !Type ||
      v?.buffer !== 0 ||
      v.byteStride ||
      a.sparse ||
      a.normalized ||
      v.extensions?.EXT_meshopt_compression
    )
      throw Error('Expected uncompressed rider attributes');
    const start = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    return new BufferAttribute(new Type(data.buffer, data.byteOffset + start, width * a.count), width);
  }
  for (const mesh of g.meshes)
    for (const p of mesh.primitives) {
      const map = g.materials?.[p.material]?.normalTexture,
        attrs = p.attributes;
      if (!map || attrs.TANGENT !== undefined) continue;
      const geometry = new BufferGeometry();
      geometry.setIndex(attribute(p.indices, 1));
      geometry.setAttribute('position', attribute(attrs.POSITION, 3));
      geometry.setAttribute('normal', attribute(attrs.NORMAL, 3));
      geometry.setAttribute('uv', attribute(attrs['TEXCOORD_' + (map.texCoord ?? 0)], 2));
      geometry.computeTangents();
      const { array, count } = geometry.attributes.tangent;
      parts.push(Buffer.from(array.buffer));
      const bufferView =
        g.bufferViews.push({
          buffer: 0,
          byteOffset: offset,
          byteLength: array.byteLength,
          target: 34962,
        }) - 1;
      attrs.TANGENT = g.accessors.push({ bufferView, componentType: 5126, count, type: 'VEC4' }) - 1;
      offset += array.byteLength;
    }
  if (parts.length === 1) return source;
  g.buffers[0].byteLength = offset;
  return glb(g, Buffer.concat(parts));
}
