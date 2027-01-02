import { BufferAttribute, MathUtils, Vector3 } from 'three';
export function canopy(g) {
  const { position: p, normal: n } = g.attributes;
  // Blend the ellipsoid gradient of this tree with the outward normal
  // of its own cluster. Opposite faces share both lighting and wind.
  g.computeBoundingBox();
  const centre = g.boundingBox.getCenter(new Vector3()),
    size = g.boundingBox.getSize(new Vector3());
  const a = new Vector3(),
    b = new Vector3();
  for (let i = 0; i < n.count; i++) {
    a.fromBufferAttribute(p, i).sub(centre);
    a.set(
      a.x / Math.max(size.x, 1),
      a.y / Math.max(size.y, 1) + 0.68,
      a.z / Math.max(size.z, 1),
    ).normalize();
    b.fromBufferAttribute(n, i);
    a.addScaledVector(b, 0.3 * MathUtils.smoothstep(b.y, 0, 0.45)).normalize();
    n.setXYZ(i, a.x, a.y, a.z);
  }
  n.needsUpdate = true;
}
export function frame(id) {
  const u = (id % 7) / 3 - 1,
    v = Math.floor(id / 7) / 3 - 1;
  const x = (u + v) / 2,
    z = (u - v) / 2;
  const direction = new Vector3(x, Math.max(0, 1 - Math.abs(x) - Math.abs(z)), z).normalize();
  const right = new Vector3(direction.z, 0, -direction.x).normalize();
  if (!right.lengthSq()) right.set(1, 0, 0);
  const up = new Vector3().crossVectors(direction, right);
  return { direction, right, up };
}
export function views(d) {
  const k = 3 / (Math.abs(d.x) + Math.max(d.y, 0) + Math.abs(d.z) || 1);
  const u = Math.min(6, Math.max(0, 3 + (d.x + d.z) * k)),
    v = Math.min(6, Math.max(0, 3 + (d.x - d.z) * k));
  const x = Math.min(5, Math.floor(u)),
    y = Math.min(5, Math.floor(v)),
    i = x + y * 7,
    a = u - x,
    b = v - y;
  return a + b <= 1
    ? [
        { id: i, weight: 1 - (a + b) },
        { id: i + 1, weight: a },
        { id: i + 7, weight: b },
      ]
    : [
        { id: i + 8, weight: a + b - 1 },
        { id: i + 7, weight: 1 - a },
        { id: i + 1, weight: 1 - b },
      ];
}

// Instance attributes arrive interpolated in the fragment shader. A tiny
// negative error at a multiple of seven used to sample the previous row.
export function tile(frameId) {
  const id = frameId.add(0.5).floor();
  const row = id.add(0.5).div(7).floor();
  return [id.sub(row.mul(7)), row];
}

// Test the whole stem against the horizontal camera segment. Cutting by fragment
// depth would slice a tree behind the player when the camera pitches down.
export function trunkVisibility(eye, target, tree, size) {
  const dx = eye.x - target.x,
    dz = eye.z - target.z;
  const x = tree.x - target.x,
    z = tree.z - target.z;
  const t = Math.min(1, Math.max(0, (x * dx + z * dz) / (dx * dx + dz * dz || 1)));
  const gap = Math.hypot(x - t * dx, z - t * dz) - 0.6 * size;
  const u = Math.min(1, Math.max(0, (gap + 0.02) / 0.3));
  return u * u * (3 - 2 * u);
}

export function branchDepth(eye, feet) {
  const room = Math.hypot(eye.x - feet.x, eye.y - (feet.y + 1.02), eye.z - feet.z);
  return Math.max(0, Math.min(12, room) - 1.5);
}

// One depth interval across the whole view, even at the edges of a wide screen.
export function branchFade(depth) {
  return [depth - 0.42, depth];
}

export function useLevels(query) {
  return new URLSearchParams(query).get('trees') === 'levels';
}
// Bring the distant silhouette up first so at least one version always
// covers the samples behind twigs and holes in the leaves.
export function oakBlend(distance) {
  const haze = 1 - MathUtils.smoothstep(distance, 145, 169);
  return [1 - MathUtils.smoothstep(distance, 70, 78), MathUtils.smoothstep(distance, 62, 70) * haze];
}

// The portable oak has a reversed copy of each curved shoot. In WebGPU
// one two-sided draw can use the exact same wind, pigment and crown normal.
// Only compact verified mirrored pairs. Leave differently authored data alone.
export function facePairs(g) {
  const index = g.index.array;
  if (!index.length || index.length % 24) return false;
  const front = new index.constructor(index.length / 2);
  const channels = ['position', 'normal', 'color', '_wind', 'uv']
    .map((name) => g.attributes[name])
    .filter(Boolean);
  const reverse = [0, 2, 1];
  for (let i = 0; i < index.length; i += 24) {
    for (let j = 0; j < 12; j++) {
      const a = index[i + j],
        b = index[i + 12 + j - (j % 3) + reverse[j % 3]];
      for (const ch of channels)
        for (let k = 0; k < ch.itemSize; k++)
          if (ch.getComponent(a, k) !== ch.getComponent(b, k)) return false;
      front[i / 2 + j] = a;
    }
  }
  g.setIndex(new BufferAttribute(front, 1));
  return true;
}
