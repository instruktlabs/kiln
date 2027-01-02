// Follow the original flat pattern around the elbows. The cloth simulation
// solves the skirt and torso, while the sleeve turns with the rig under steel.
import { MathUtils, Vector3 } from 'three';
import { raise } from './layer.mjs';
export function sleeves(mesh, from, cut, hung) {
  const pattern = raise({ ...cut, P: hung.S[0] }, { ...cut, step: cut.detail * 1.2 }).pose(cut.rest);
  const { bones, boneInverses } = mesh.skeleton;
  const { attributes: a, morphAttributes: targets } = mesh.geometry;
  const point = new Vector3(),
    normal = new Vector3(),
    pressed = new Set();
  const elbow = (bone) => boneInverses[bones.findIndex((b) => b.name === bone)];
  const arms = [elbow('fore'), elbow('right_fore')];
  let changed = 0;
  for (let i = 0; i < from.length; i++) {
    const name = bones[a.skinIndex.getX(i)].name;
    if (!/^(right_)?(fore|upper)/.test(name)) continue;
    const right = name.startsWith('right_'),
      inv = arms[Number(right)];
    const j = from[i];
    point.fromArray(pattern.P, 3 * j).applyMatrix4(inv);
    const u = point.x * (right ? -1 : 1);
    const t = MathUtils.smoothstep(u, -0.208, -0.13);
    const press =
      0.22 * MathUtils.smoothstep(u, -0.21, -0.177) * (1 - MathUtils.smoothstep(u, -0.136, -0.075));
    if (press > 0 && !pressed.has(j)) {
      pressed.add(j);
      point.y *= 1 - press;
      point.z *= 1 - press;
      point.applyMatrix4(inv.clone().invert()).toArray(pattern.P, 3 * j);
    }
    if (!t) continue;
    changed++;
    for (let c = 0; c < 3; c++) {
      const k = 3 * i + c;
      a.position.array[k] = a.position.array[k] * (1 - t) + pattern.P[3 * j + c] * t;
      a.normal.array[k] = a.normal.array[k] * (1 - t) + pattern.N[3 * j + c] * t;
      for (const attr of targets.position) attr.array[k] *= 1 - t;
      for (const attr of targets.normal) attr.array[k] *= 1 - t;
    }
    normal
      .fromBufferAttribute(a.normal, i)
      .normalize()
      .toArray(a.normal.array, 3 * i);
  }
  console.log('Tailored sleeve vertices', changed);
  if (!changed) throw Error('Missing sleeve binding');
}
