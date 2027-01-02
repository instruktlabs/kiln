// Aim each leg at a standing ankle. Upper-body reach follows the hips with a delay.
import { Euler, Quaternion, Vector3 } from 'three';
import { bind } from './body.js';

const v = (x = 0, y = 0, z = 0) => new Vector3(x, y, z),
  q = (x = 0, y = 0, z = 0) => new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ'));
const pivot = bind.map((b) => v(b[0], b[1], b[2])),
  down = v(0, -1, 0);
const { sin, cos, PI, sqrt } = Math;
export const frames = 64;
export const travels = [0.91, 0.78, 1, 1.03, 0];
/** @param {number} phase @param {number} style */
export function walk(phase, style) {
  const t = phase * 2 * PI,
    w = travels[style],
    alive = style >= 3;
  /** @type {{p:Vector3,rotation:Quaternion}[]} */
  const joints = [];
  /** @param {number} i @param {Quaternion} rotation @param {Vector3} [at] */
  function joint(i, rotation, parent = 0, at) {
    const p =
      at ??
      pivot[i].clone().sub(pivot[parent]).applyQuaternion(joints[parent].rotation).add(joints[parent].p);
    joints[i] = { p, rotation };
  }
  // Drop low at each double-support moment. One leg bears less weight.
  const limp = alive ? 0 : [0.033, 0.059, 0.019][style];
  joint(
    0,
    q(0, 0.079 * cos(t), -0.057 * sin(t)),
    0,
    v(-0.036 * sin(t), 0.881 - 0.027 * cos(t * 2) - limp * (0.53 + 0.47 * sin(t)), 0),
  );
  const lean = alive ? 0.039 : [0.31, 0.42, 0.22][style] + 0.074 * sin(t * 2 - 0.33);
  joint(1, q(lean, -0.151 * cos(t - 0.18), (alive ? 0.057 : 0.108) * sin(t - 0.18)));
  joint(2, q(lean * 0.86, 0.08 * sin(t), 0), 1);
  joint(
    3,
    q(
      alive ? -0.04 : 0.18 + 0.14 * sin(t - 0.61),
      0.15 * sin(t - 0.54),
      alive ? 0.015 : [0.16, -0.23, -0.12][style] + 0.12 * cos(t - 0.39),
    ),
    2,
  );
  for (const s of [-1, 1]) {
    const h = s < 0 ? 10 : 13,
      k = h + 1,
      f = h + 2;
    const u = (phase + (s > 0 ? 0.5 : 0)) % 1;
    const contact = 0.56,
      m = Math.max(0, (u - contact) / (1 - contact));
    const toe = 0.085 + (alive ? 0.092 : s < 0 ? 0.044 : 0.078) * sin(PI * m) ** 2;
    const ankle = v(s * 0.112, toe, w * (contact / 2 - u + m * m * (3 - 2 * m)));
    const hip = pivot[h].clone().sub(pivot[0]).applyQuaternion(joints[0].rotation).add(joints[0].p);
    const aim = ankle.clone().sub(hip),
      dist = aim.length();
    if (dist > 0.845) throw Error(`unreachable ${[phase, style, s, dist]}`);
    const along = (0.43 ** 2 - 0.415 ** 2 + dist ** 2) / (2 * dist);
    const knee = hip.clone().addScaledVector(aim.normalize(), along);
    const pole = v(s * 0.18, 0, 1);
    knee.addScaledVector(
      pole.addScaledVector(aim, -pole.dot(aim)).normalize(),
      sqrt(0.43 ** 2 - along ** 2),
    );
    /** @param {Vector3} a @param {Vector3} b */
    const line = (a, b) => new Quaternion().setFromUnitVectors(down, b.clone().sub(a).normalize());
    joint(h, line(hip, knee), 0, hip);
    joint(k, line(knee, ankle), h, knee);
    joint(f, q(0.28 * sin(m * 2 * PI) * sin(m * PI), s * 0.079), k, ankle);
    const a = s < 0 ? 4 : 7;
    const raise =
      style === 4
        ? 0.05
        : alive
          ? -0.02 - s * 0.34 * cos(t - 0.13)
          : [
              [1.36, 0.68],
              [0.45, 1.1],
              [1.29, 1.41],
            ][style][s > 0 ? 1 : 0] +
            0.157 * s * cos(t - 0.28);
    const extension = raise + (alive ? 0.22 : 0.21 + 0.12 * sin(t - 0.62));
    joint(a, q(-raise, s * 0.092, s * (alive ? 0.254 : 0.225 + 0.07 * cos(t))), 1);
    // Leave room for the moving hem when a villager swings an arm.
    joint(a + 1, q(-extension, -s * 0.11, s * (alive ? 0.21 : 0.128)), a);
    joint(a + 2, q(-extension + (alive ? 0.035 : 0.44), -s * 0.085, s * (alive ? 0.05 : 0.81)), a + 1);
  }
  return joints;
}
export function bake() {
  let slip = 0;
  const table = [];
  for (let style = 0; style < 5; style++) {
    let old;
    for (let i = 0; i < frames; i++) {
      const p = walk(i / frames, style);
      for (const { p: position, rotation } of p)
        table.push(...position.toArray(), 0, ...rotation.toArray());
      if (old)
        for (const f of [12, 15]) {
          if (p[f].p.y > 0.085 || old[f].p.y > 0.085) continue;
          slip = Math.max(slip, Math.abs(p[f].p.z - old[f].p.z + travels[style] / frames));
        }
      old = p;
    }
  }
  return { slip, table };
}
