// An eye in three pieces: the ball with its iris set back behind it, the clear window in front, and the line of tears on the lower lid.
import * as THREE from 'three';
import { bell, clamp, mix, step } from './field.mjs';
import { EYE, PANE } from './head.mjs';
import { noise } from './sheet.mjs';
import { hex } from './skinpaint.mjs';

/** Turned round z: [[radius, z], ...] from the front backwards. uv: straight from the front, so the picture is a round eye. */
function turned(profile, seg, reach) {
  const p = [],
    uv = [],
    I = [];
  for (const [r, z] of profile)
    for (let k = 0; k < seg; k++) {
      const a = (k / seg) * 2 * Math.PI;
      p.push(r * Math.cos(a), r * Math.sin(a), z);
    }
  const R = profile.map(([r, z], i) => {
    let s = 0;
    for (let j = 1; j <= i; j++)
      s += Math.hypot(profile[j][0] - profile[j - 1][0], profile[j][1] - profile[j - 1][1]);
    return s + profile[0][0];
  });
  R.forEach((s) => {
    for (let k = 0; k < seg; k++) {
      const a = (k / seg) * 2 * Math.PI,
        q = Math.min(0.495, (s / reach) * 0.495);
      uv.push(0.5 + q * Math.cos(a), 0.5 + q * Math.sin(a));
    }
  });
  for (let i = 0; i < profile.length - 1; i++)
    for (let k = 0; k < seg; k++) {
      const a = i * seg + k,
        b = i * seg + ((k + 1) % seg),
        c = a + seg,
        d = b + seg;
      I.push(a, c, b, b, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(I);
  g.computeVertexNormals();
  return { g, R };
}
export function eyeShapes({ seg = 64, pupil = 2 } = {}) {
  const r = EYE.r,
    q = EYE.iris,
    zi = Math.sqrt(r * r - q * q),
    iris = Array.from({ length: 7 }, (_, i) => {
      const t = i / 6,
        s = mix(pupil, q - 0.15, t);
      return [s, zi - 0.35 - 0.75 * (1 - t)];
    }),
    rim = [[q + 0.05, zi - 0.02]],
    ball = Array.from({ length: 13 }, (_, i) => {
      const a = Math.asin(q / r) + 0.03 + (i / 12) * 1.55;
      return [r * Math.sin(a), r * Math.cos(a)];
    });
  const eye = turned([[0.02, zi - 2.2], [pupil * 0.98, zi - 1.6], ...iris, ...rim, ...ball], seg, 24);
  const top = Math.asin((q + 0.35) / PANE.r),
    pane = turned(
      Array.from({ length: 9 }, (_, i) => {
        const a = (i / 8) * top;
        return [Math.max(0.01, PANE.r * Math.sin(a)), PANE.out + PANE.r * Math.cos(a)];
      }),
      48,
      8,
    );
  return { eye, pane };
}
/** The picture of the eye: white with fine veins, a soft dark ring, and an iris made of fibres. Side -1 and 1 differ a little. */
export function eyePicture(
  size,
  side,
  { lids, iris = '#3d4340', ring = '#101313', near = '#533f24', pupil = 2, reach = 24, R },
) {
  const color = new Uint8Array(size * size * 4),
    orm = new Uint8Array(size * size * 4),
    enc = (v) =>
      Math.round(
        255 * (v <= 0.0031308 ? 12.92 * Math.max(0, v) : 1.055 * Math.min(1, v) ** (1 / 2.4) - 0.055),
      ),
    A = hex(iris),
    B = hex(ring),
    D = hex(near),
    W = hex('#bdb0a5'),
    P = hex('#b98373'),
    V = hex('#a8453c'),
    to = (a, b, t) => a.map((v, i) => v + (b[i] - v) * clamp(t, 0, 1));
  const start = R[2],
    end = R[8]; // along the profile: where the iris starts and ends
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size - 0.5,
        v = (y + 0.5) / size - 0.5,
        s = (Math.hypot(u, v) / 0.495) * reach,
        a = Math.atan2(v, u),
        o = (y * size + x) * 4,
        ca = Math.cos(a),
        sa = Math.sin(a);
      let c,
        rough = 1,
        open = 1,
        metal = 0;
      if (s < end + 0.1) {
        const t = (s - start) / (end - start),
          n = (f, k) => noise(ca * f + side * 7, sa * f + 11, t * k + side),
          warp = 0.9 * n(2.5, 2),
          fib = n(17, 1.2 + warp),
          fib2 = n(38, 2.5),
          wave = bell(t - 0.33 - 0.07 * n(6, 0), 0.13);
        c = to(A, D, 0.75 * (1 - step(0.18, 0.55, t + 0.25 * (fib - 0.5))));
        c = c.map((q) => q * (0.5 + 0.75 * fib + 0.45 * fib2 - 0.1));
        c = to(
          c,
          c.map((q) => q * 1.35),
          0.6 * wave,
        );
        const pit = step(0.68, 0.82, n(9, 3.2)) * step(0.3, 0.45, t) * step(0.95, 0.7, t);
        c = to(c, B, 0.6 * pit);
        c = to(c, B, 0.84 * step(0.6, 1.04, t));
        metal = 1 - step(-0.05, 0.05, t);
        c = to(c, [0.004, 0.004, 0.004], metal); /* black metal: nothing comes back out of a pupil */
        c = c.map(
          (q) =>
            q *
            (0.55 + 0.45 * step(0, 0.35, t)) *
            (1 - 0.45 * step(-0.1, 0.95, sa * (0.4 + 0.6 * t))) *
            (1 + 0.3 * Math.max(0, -sa) * t),
        );
      } else {
        const d = s - end,
          n = noise(ca * 5 + side * 3, sa * 5, s * 0.22),
          line =
            1 -
            Math.abs(
              2 * noise(ca * (7 + s * 0.35) + side * 5 + 0.25 * n, sa * (7 + s * 0.35), s * 0.16 + 2) -
                1,
            );
        c = to(W, P, step(2.5, 11, d) * (0.4 + 0.5 * Math.abs(ca)));
        c = to(c, V, step(0.94, 0.995, line) * step(1.2, 7, d) * 0.7);
        c = to(c, hex('#4f5455'), (1 - step(-0.3, 1.9, d)) * 0.82);
        c = c.map((q) => q * (0.94 + 0.08 * n));
        rough = 0.16;
      }
      if (lids) {
        const gx = side * s * ca * 0.97,
          gy = s * sa * 0.97,
          up = lids.upperLid(gx) - gy,
          low = gy - lids.lowerLid(gx);
        open =
          Math.min(1, 0.22 + 0.78 * step(-1, 5, up)) *
          (0.55 + 0.45 * step(-1, 2, low)) *
          (1 - 0.3 * step(8, 14, Math.abs(gx)));
        c = [c[0] * (0.44 + 0.56 * open), c[1] * (0.37 + 0.63 * open), c[2] * (0.35 + 0.65 * open)];
        open = 0.5 + 0.5 * open;
      } // the lids' own shadow falls on it too, and the skin around throws light back: painted shade stays light
      color.set([enc(c[0]), enc(c[1]), enc(c[2]), 255], o);
      orm.set([255 * open, 255 * rough, 255 * metal, 255], o);
    }
  return { color, orm, size };
}
/** A thin bead of tears along the edge of the lower lid, as a strip of little half-rounds. */
export function tearLine(head, side) {
  const P = [],
    I = [],
    N = 40,
    K = 5;
  const at = (gx, v) => {
    const w = Math.sqrt(Math.max(1, 12.15 ** 2 - gx * gx - v * v));
    return [gx, v, w];
  };
  for (let i = 0; i <= N; i++) {
    const gx = mix(-11.4, 11.4, i / N),
      v = head.lowerLid(gx) * 0.94,
      [a, b, w] = at(gx, v),
      thick = 0.44 * step(0, 0.15, i / N) * step(1, 0.85, i / N) + 0.02,
      out = [a / 12.15, b / 12.15, w / 12.15];
    for (let k = 0; k <= K; k++) {
      const t = (k / K) * Math.PI,
        up = Math.cos(t) * thick,
        off = Math.sin(t) * thick * 0.8;
      const q = [
        EYE.at[0] + a + out[0] * off,
        EYE.at[1] + b + up + out[1] * off,
        EYE.at[2] + w + out[2] * off - 0.05,
      ];
      const s = head.straight([q[0] * side, q[1], q[2]]);
      P.push(...s);
    }
  }
  for (let i = 0; i < N; i++)
    for (let k = 0; k < K; k++) {
      const a = i * (K + 1) + k,
        b = a + K + 1;
      if (side > 0) I.push(a, a + 1, b, a + 1, b + 1, b);
      else I.push(a, b, a + 1, a + 1, b, b + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setIndex(I);
  g.computeVertexNormals();
  return g;
}
