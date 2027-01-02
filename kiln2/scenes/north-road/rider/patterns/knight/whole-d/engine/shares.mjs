// How much each point of his skin goes with which joint. The shares for the bones were worked out with the skin; here they are dealt out to the joints that this program asks for.
import { share } from './rig.mjs';
export function shares({ bones, rigged, twinJoint, half: h, mesh: m, weights: W }) {
  const n = h.P.length / 3,
    { J, V, keep: k } = share(h.P, W.bone, { ...rigged, bones }),
    N = m.P.length / 3,
    full = { J: new Uint16Array(N * k), V: new Float32Array(N * k), keep: k };
  for (let i = 0; i < n; i++)
    for (const [o, t] of [
      [i, false],
      [m.twin[i], true],
    ])
      if (!t || o !== i)
        for (let q = 0; q < k; q++) {
          full.J[o * k + q] = t ? twinJoint[J[i * k + q]] : J[i * k + q];
          full.V[o * k + q] = V[i * k + q];
        }
  // The sole goes with the foot alone: the joint that keeps the ankle round by turning half as far would lift the heel off the ground whenever the ankle bends.
  const id = (name) => rigged.joints.findIndex((j) => j.name === name),
    swap = new Map([
      [id('foot half'), id('foot')],
      [id('right foot half'), id('right foot')],
    ]);
  for (let i = 0; i < N; i++) {
    const y = m.P[i * 3 + 1];
    if (y > 0.06) continue;
    const u = Math.min(1, Math.max(0, (y - 0.025) / 0.035)),
      much = 1 - u * u * (3 - 2 * u);
    for (let q = 0; q < k; q++) {
      const to = swap.get(full.J[i * k + q]);
      if (to === undefined || !full.V[i * k + q]) continue;
      const give = full.V[i * k + q] * much;
      let slot = -1;
      for (let e = 0; e < k; e++) if (full.J[i * k + e] === to) slot = e;
      if (slot < 0) for (let e = 0; e < k; e++) if (!full.V[i * k + e]) slot = e;
      if (slot < 0) {
        if (much > 0.5) full.J[i * k + q] = to;
        continue;
      }
      full.J[i * k + slot] = to;
      full.V[i * k + slot] += give;
      full.V[i * k + q] -= give;
    }
  }
  for (let q = 0; q < full.J.length; q++) if (!full.V[q]) full.J[q] = 0;
  return full;
}
