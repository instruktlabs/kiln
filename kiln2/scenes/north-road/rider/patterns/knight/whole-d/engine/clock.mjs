// Cost the rotation of each segment before writing. All tracks (including
// eyelids, armour, cloth, hand props and root travel) share the same clock.
// Hold the exact handoff times. Unused time is redistributed within each span.
import { turnOf } from './stance.mjs';
export function clockFor(act, joints, when, fps = 30) {
  const n = Math.round(act.long * fps),
    dt = act.long / n;
  const keys = Array.from({ length: n + 1 }, (_, i) => when(act.from + i * dt));
  const need = Array(n).fill(0);
  for (const joint of joints) {
    if (joint.parent >= 0 && !joint.moves.length) continue;
    let prev;
    for (let i = 0; i <= n; i++) {
      const q = turnOf(joint, keys[i]);
      if (i) {
        const angle =
          (360 / Math.PI) * Math.acos(Math.min(1, Math.abs(q.reduce((s, v, k) => s + v * prev[k], 0))));
        need[i - 1] = Math.max(need[i - 1], angle / 430);
      }
      prev = q;
    }
  }
  const anchors = [
    0,
    ...act.takes.map((a) => Math.round((a.t - act.from) / dt)).filter((i) => i > 0 && i < n),
    n,
  ];
  const out = [0];
  for (let a = 1; a < anchors.length; a++) {
    const start = anchors[a - 1],
      end = anchors[a],
      span = (end - start) * dt;
    const cost = need
      .slice(start, end)
      .map((c, i, v) => Math.max(c, (v[i - 1] || 0) * 0.68, (v[i + 1] || 0) * 0.68));
    const sum = (x) => cost.reduce((s, c) => s + Math.max(c, x), 0);
    let lo = 0.36 * dt,
      hi = dt;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (sum(mid) > span) hi = mid;
      else lo = mid;
    }
    for (const c of cost) out.push(out.at(-1) + Math.max(c, lo));
    if (a < anchors.length - 1 && Math.abs(out.at(-1) - end * dt) > 1e-5)
      throw Error('handoff needs more time in ' + act.name);
  }
  const map = (t) => {
    const x = Math.min(n, Math.max(0, t / dt)),
      i = Math.min(n - 1, Math.floor(x));
    return out[i] + (x - i) * (out[i + 1] - out[i]);
  };
  const length = out.at(-1);
  return {
    map,
    length,
    source: keys.map((_, i) => i * dt),
    seconds: out,
    marks: Object.fromEntries(Object.entries(act.plan.marks).map(([k, v]) => [k, v.map(map)])),
  };
}
