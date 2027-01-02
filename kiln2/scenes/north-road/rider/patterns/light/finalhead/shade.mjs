// What hair does to the light, painted into the skin's points (COLOR_0, which every viewer multiplies with the picture), so a far level needs no strands and no pictures of its own.

import sharp from 'sharp';
import * as THREE from 'three';
import { tree } from './measure.mjs';
/** skin: the piece that gets the colours. hair: [[piece, tint], ...]; tint: what a strand leaves of the skin's colour (r, g, b, linear). Lines fall on a small round field about each point, from up to `tilt` degrees aside. */
export function shade(skin, hair, { rays = 64, round = 0.0025, tilt = 50, strong = 1 } = {}) {
  const n = skin.P.length / 3,
    C = new Float64Array(n * 3).fill(1),
    S = tree(skin.P, skin.I),
    H = hair.map(([p, c]) => [
      tree(p.P, p.I),
      c,
      new THREE.Box3().setFromArray(p.P).expandByScalar(round * 2),
    ]),
    ray = new THREE.Ray(),
    at = new THREE.Vector3(),
    N = new THREE.Vector3(),
    e = new THREE.Vector3(),
    f = new THREE.Vector3(),
    d = new THREE.Vector3(),
    cover = new Float64Array(n),
    top = Math.cos((tilt * Math.PI) / 180);
  for (let i = 0; i < n; i++) {
    at.fromArray(skin.P, i * 3);
    N.fromArray(skin.N, i * 3);
    if (!H.some((h) => h[2].containsPoint(at))) continue;
    e.set(Math.abs(N.x) < 0.8 ? 1 : 0, Math.abs(N.x) < 0.8 ? 0 : 1, 0)
      .cross(N)
      .normalize();
    f.crossVectors(N, e);
    let got = [0, 0, 0],
      all = 0;
    for (let k = 0; k < rays; k++) {
      const r = round * Math.sqrt((k + 0.5) / rays),
        a = k * Math.PI * (3 - Math.sqrt(5)) + i,
        z = 1 - ((k * 0.618 + 0.3) % 1) * (1 - top),
        s = Math.sqrt(1 - z * z),
        b = k * 2.1 + i * 0.7;
      d.copy(N)
        .multiplyScalar(z)
        .addScaledVector(e, s * Math.cos(b))
        .addScaledVector(f, s * Math.sin(b));
      ray.origin
        .copy(at)
        .addScaledVector(e, r * Math.cos(a))
        .addScaledVector(f, r * Math.sin(a))
        .addScaledVector(d, 0.012);
      ray.direction.copy(d).negate();
      const w = S.raycastFirst(ray, THREE.DoubleSide);
      all++;
      if (w && w.distance < 0.006) {
        got = got.map((v) => v + 1);
        continue;
      }
      let best = w ? w.distance : 0.016,
        tint = null;
      for (const [T, c] of H) {
        const h = T.raycastFirst(ray, THREE.DoubleSide);
        if (h && h.distance < best) {
          best = h.distance;
          tint = c;
        }
      }
      if (tint) cover[i]++;
      got = got.map((v, j) => v + (tint ? Math.max(0, 1 - strong * (1 - tint[j])) : 1));
    }
    cover[i] /= all;
    for (let c = 0; c < 3; c++) C[i * 3 + c] = got[c] / all;
  }
  const out = new Uint16Array(n * 4);
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) out[i * 4 + c] = Math.round(C[i * 3 + c] * 65535);
    out[i * 4 + 3] = 65535;
  }
  return { C: out, cover };
}

/** The skin's own colour where hair grows: its picture, read at the points that lie within 2 mm of a strand's foot. */
export async function tone(g, skin, hair) {
  const J = g.json,
    T = J.textures[J.materials[skin.raw.material].pbrMetallicRoughness.baseColorTexture.index],
    v = J.bufferViews[J.images[T.source].bufferView],
    { data, info } = await sharp(
      Buffer.from(g.bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength)),
    )
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true }),
    q = new THREE.Vector3(),
    hit = {},
    sum = [0, 0, 0];
  let n = 0;
  const line = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  for (const p of hair) {
    const H = tree(p.P, p.I);
    for (let i = 0; i < skin.P.length / 3; i++) {
      q.fromArray(skin.P, i * 3);
      if (!H.closestPointToPoint(q, hit, 0, 0.002)) continue;
      const x = Math.min(info.width - 1, Math.floor(skin.U[i * 2] * info.width)),
        y = Math.min(info.height - 1, Math.floor(skin.U[i * 2 + 1] * info.height));
      for (let c = 0; c < 3; c++) sum[c] += line(data[(y * info.width + x) * 3 + c] / 255);
      n++;
    }
  }
  return sum.map((s) => s / n);
}
tone.of = (p) =>
  [0, 1, 2].map((c) => {
    let s = 0;
    for (let i = c; i < p.C.length; i += 4) s += p.C[i];
    return s / (p.C.length / 4) / 65535;
  });
