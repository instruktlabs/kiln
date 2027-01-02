import { BufferGeometry, Float32BufferAttribute } from 'three';
import type { Limb, Support } from './branch.js';
import { clamp } from './curve.js';
import { skin } from './fork.js';
import { tube } from './twig.js';

export interface Wood {
  limbs: Limb[];
  flow: number;
  stem: number;
}
export function joinWood(base: Wood, others: Support[], flow: number) {
  const limbs = [...base.limbs];
  for (const f of others) {
    const [x, y, z] = f.line.rows[0];
    let parent = 0,
      hit = limbs[0].line.nearest(x, y, z);
    for (const [id, l] of limbs.entries()) {
      const near = l.line.nearest(x, y, z);
      if (near.d - near.r < hit.d - hit.r) {
        parent = id;
        hit = near;
      }
    }
    if (hit.d > hit.r * 1.1) throw Error('A blended strand must start on the wood.');
    limbs.push({ ...f, parent, s0: hit.s, boughFrom: 0 });
  }
  return { ...base, limbs, flow };
}
export function timber({ limbs, flow, stem }: Wood) {
  const mesh = skin(limbs, { flow: Math.max(flow, 1e-6), rowsPer: 3.8 });
  if (mesh.facts.openEdges) throw Error('The fork has an open edge.');
  for (const k of mesh.left) {
    const l = limbs[k],
      r = l.line.rows[0][3],
      n = mesh.positions.length / 3;
    const t = tube(l.line, {
      sides: r > 0.024 ? 5 : r > 0.014 ? 4 : 3,
      repeat: 2 * clamp(6.28 * r, 0.35, 3),
      collar: r > 0.012 && l.parent >= 0 ? limbs[l.parent].line.at(l.s0).r : 0,
    });
    for (const key of ['positions', 'normals', 'uvs'] as const)
      for (const v of t[key]) mesh[key].push(v);
    for (const id of t.indices) mesh.indices.push(n + id);
    for (const s of t.at) {
      mesh.limb.push(k);
      mesh.s.push(s);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(mesh.positions, 3));
  g.setAttribute('normal', new Float32BufferAttribute(mesh.normals, 3));
  g.setAttribute('uv', new Float32BufferAttribute(mesh.uvs, 2));
  g.setIndex(mesh.indices);
  const height = Math.max(...limbs.map((l) => l.line.rows.reduce((m, p) => Math.max(m, p[1]), 0.01)));
  const reach = (k: number, s: number): number => {
    const l = limbs[k];
    if (l.parent < 0) return Math.max(0, s - stem);
    if (l.bough === undefined) return 0;
    return reach(l.parent, l.s0) + (l.parent ? s : Math.max(0, s - 0.6));
  };
  const wind: number[] = [],
    thick: number[] = [];
  mesh.limb.forEach((k, i) => {
    const l = limbs[k],
      s = mesh.s[i];
    thick.push(l.line.at(s).r);
    wind.push(
      clamp(mesh.positions[i * 3 + 1] / height, 0, 1) ** 1.6,
      clamp(reach(k, s) / 7, 0, 1) ** 1.3,
      0,
      ((l.bough ?? 0) * 0.618) % 1,
    );
  });
  g.setAttribute('wind', new Float32BufferAttribute(wind, 4));
  g.setAttribute('thick', new Float32BufferAttribute(thick, 1));
  return g;
}
