// Leaves points out of a finished skin. What stays keeps its place, normal, place in the picture, weights and bent shapes, because nothing is worked out anew.
import { MeshoptSimplifier as M } from 'meshoptimizer';
import { list, only, posed, stand } from './lib.mjs';

await M.ready;
export const areaOf = (P, I) => {
  let s = 0;
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3],
      ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    s += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
  }
  return s;
};
export const flatArea = (U, I) => {
  let s = 0;
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [I[t] * 2, I[t + 1] * 2, I[t + 2] * 2];
    s += Math.abs((U[b] - U[a]) * (U[c + 1] - U[a + 1]) - (U[c] - U[a]) * (U[b + 1] - U[a + 1])) / 2;
  }
  return s;
};
/** poses: lists of places ([x, y, z, ...] of every point), each counts like the place at rest. The library adds up an error of lists by area and one of places not, so a length counts alike when it is divided by the side of the area that one point will stand for. */
export function thin(
  g,
  p,
  want,
  {
    poses = [],
    normal = 0.5,
    slide = 0.3,
    weigh = 0.2,
    bent = 1,
    flags = ['Prune'],
    lock,
    normalsIn = [],
  } = {},
) {
  const n = p.P.length / 3,
    area = areaOf(p.P, p.I),
    side = Math.sqrt((6 * area) / want),
    cols = [],
    w = [];
  const col = (A, k, c, by) => {
    cols.push([A, k, c]);
    w.push(by);
  };
  if (p.N && normal) for (let c = 0; c < 3; c++) col(p.N, 3, c, normal);
  if (p.U && slide) {
    const s = Math.sqrt(flatArea(p.U, p.I) / area);
    for (let c = 0; c < 2; c++) col(p.U, 2, c, slide / (s * side));
  }
  if (p.J && weigh) {
    const S = g.json.skins[p.skin],
      { M: W } = stand(g),
      Q = new Float32Array(n * 3);
    for (let i = 0; i < n; i++)
      for (let k = 0; k < 4; k++) {
        const v = p.V[i * 4 + k],
          m = W[S.joints[p.J[i * 4 + k]]];
        for (let c = 0; c < 3; c++) Q[i * 3 + c] += v * m[12 + c];
      }
    for (let c = 0; c < 3; c++) col(Q, 3, c, weigh / side);
  }
  for (const X of poses) for (let c = 0; c < 3; c++) col(X, 3, c, bent / side);
  for (const X of normalsIn) for (let c = 0; c < 3; c++) col(X, 3, c, normal);
  const k = cols.length;
  if (k > 32) throw new Error('the library takes 32 numbers a point at most');
  const A = new Float32Array(n * k);
  cols.forEach(([B, s, c], j) => {
    for (let i = 0; i < n; i++) A[i * k + j] = B[i * s + c];
  });
  const [I, e] = M.simplifyWithAttributes(
    p.I,
    Float32Array.from(p.P),
    3,
    A,
    k,
    w,
    lock ?? null,
    want * 3,
    1,
    flags,
  );
  return { ...only(p, I), error: e * M.getScale(Float32Array.from(p.P), 3) };
}
