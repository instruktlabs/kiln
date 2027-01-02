import * as T from 'three';
// Only the nonzero prefix is relevant to pose. Preserve interior zeroes:
// their indices still correspond to source morph targets.
export function activeMorphs(weights) {
  let end = weights.length;
  while (end && weights[end - 1] === 0) end--;
  return end;
}
// Import the local wasm32 numeric kernel, no web services or worker required.
export async function solver(coat, cloak, coarse, links, weights, detail, wasm) {
  const bytes = wasm ?? (await (await fetch(new URL('pose.wasm', import.meta.url))).arrayBuffer());
  const { instance } = await WebAssembly.instantiate(bytes);
  const f = instance.exports;
  let off = f.reserve(1800000);
  const allocate = (n, Type = Float64Array) => {
    const v = new Type(f.memory.buffer, off, n);
    off += Math.ceil(v.byteLength / 8) * 8;
    return v;
  };
  const caps = allocate(15 * 14),
    grid = allocate(coarse.length * 11),
    edges = allocate(links.length * 4),
    uv = allocate(weights.length * 6),
    j = allocate(18);
  const ids = new Map();
  for (const [index, a] of coarse.entries()) {
    ids.set(a, index);
    grid.set([a.i, a.v], index * 11 + 9);
  }
  links.forEach(([a, b, len, k], i) => {
    edges.set([ids.get(a), ids.get(b), len, k], 4 * i);
  });
  weights.forEach((w, i) => {
    uv.set(w, i * 6);
    detail[i].toArray(uv, 6 * i + 3);
  });
  function binding(layer) {
    const { original: o, g, P } = layer;
    const { geometry: b, skeleton: s } = o,
      { bones, boneInverses } = s;
    const n = P.count,
      m = b.morphAttributes.position ?? [],
      nb = bones.length;
    if (!b.morphTargetsRelative && m.length) throw Error('Relative position morphs required');
    const src = allocate(3 * n * (1 + m.length)),
      w = allocate(8 * n),
      bonesData = allocate(16 * (nb + 2)),
      morph = allocate(m.length),
      out = allocate(3 * n),
      normal = allocate(3 * n);
    const index = allocate(g.index.count, Uint32Array);
    index.set(g.index.array);
    const a = b.attributes;
    for (const [l, attr] of [a.position, ...m].entries()) {
      for (let i = 0; i < n; i++)
        for (let c = 0; c < 3; c++) src[(l * n + i) * 3 + c] = attr.getComponent(i, c);
    }
    for (let i = 0; i < n; i++)
      for (let k = 0; k < 4; k++) {
        w[i * 8 + k] = a.skinIndex.getComponent(i, k);
        w[i * 8 + k + 4] = a.skinWeight.getComponent(i, k);
      }
    // The driver shapes both garments in local space. Compute lighting
    // normals once, after the final position edit, with the same index buffer.
    const publish = () => {
      f.normals(n, out.byteOffset, index.byteOffset, index.length, normal.byteOffset);
      g.attributes.normal.array.set(normal);
      g.attributes.normal.needsUpdate = true;
    };
    layer.finish = () => {
      out.set(P.array);
      P.needsUpdate = true;
      publish();
    };
    const tmp = new T.Matrix4();
    return {
      n,
      src: src.byteOffset,
      out: out.byteOffset,
      pose() {
        for (let i = 0; i < nb; i++)
          tmp.multiplyMatrices(bones[i].matrixWorld, boneInverses[i]).toArray(bonesData, 16 * i);
        o.bindMatrix.toArray(bonesData, nb * 16);
        o.bindMatrixInverse.toArray(bonesData, (nb + 1) * 16);
        if (m.length) morph.set(o.morphTargetInfluences);
        f.pose(
          n,
          src.byteOffset,
          w.byteOffset,
          bonesData.byteOffset,
          nb,
          morph.byteOffset,
          activeMorphs(morph),
          out.byteOffset,
        );
      },
      finish(defer) {
        layer.fit?.(out);
        P.array.set(out);
        P.needsUpdate = true;
        if (!defer) publish();
      },
    };
  }
  const a = binding(coat),
    b = binding(cloak);
  const target = new Float64Array(f.memory.buffer, b.out, b.n * 3);
  return (_dt, speed, J, axis, colliders, transport, init, ticks, defer) => {
    J.hips.toArray(j);
    J.upper.toArray(j, 3);
    J.right_upper.toArray(j, 6);
    axis.toArray(j, 9);
    transport.toArray(j, 15);
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i],
        k = i * 14;
      c.a.toArray(caps, k);
      c.d.toArray(caps, k + 3);
      caps.set([c.r, c.len, c.x, c.y, c.z, c.X, c.Y, c.Z], k + 6);
    }
    a.pose();
    cloak.fall(target, J.neck, J.hips);
    f.hem(a.n, a.out, a.src, j.byteOffset, caps.byteOffset);
    f.drape(
      b.n,
      b.out,
      grid.byteOffset,
      edges.byteOffset,
      links.length,
      uv.byteOffset,
      j.byteOffset,
      caps.byteOffset,
      init,
      ticks,
      speed,
    );
    a.finish(defer);
    b.finish(defer);
  };
}
