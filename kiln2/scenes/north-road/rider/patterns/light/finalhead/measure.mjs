// node measure.mjs body|head fine.glb NAME=coarse.glb ... : what a thinner skin lost against the fine one, at rest and in every pose. Millimetres.
import { readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { groups, list, load, pieces, posed, stand, weld } from './lib.mjs';
export const POSES = {
  body: [['rest'], ['stand', 1], ['raise', 2], ['step', 3], ['grip', 4]],
  head: [
    ['rest', 0, {}],
    ['blink', 0, { blink: 1 }],
    ['smile', 0, { smile: 1 }],
    ['both', 0, { blink: 1, smile: 1 }],
    ['stern', 0, { stern: 1 }],
  ],
};
export const tree = (P, I) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(P), 3));
  g.setIndex(new THREE.BufferAttribute(Uint32Array.from(I), 1));
  return new MeshBVH(g, { indirect: true });
};
const q = new THREE.Vector3(),
  hit = { point: new THREE.Vector3() };
const away = (T, X) => {
  const d = new Float64Array(X.length / 3);
  for (let i = 0; i < d.length; i++) {
    q.set(X[i * 3], X[i * 3 + 1], X[i * 3 + 2]);
    T.closestPointToPoint(q, hit);
    d[i] = hit.distance * 1000;
  }
  return d;
};
/** How far the light would see the skin turned: the angle between the normals of both at the nearest place, in degrees. */
const turned = (T, Y, I, X) => {
  const d = new Float64Array(X.P.length / 3),
    a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3(),
    w = new THREE.Vector3();
  for (let i = 0; i < d.length; i++) {
    q.set(X.P[i * 3], X.P[i * 3 + 1], X.P[i * 3 + 2]);
    T.closestPointToPoint(q, hit);
    const v = [0, 1, 2].map((k) => I[hit.faceIndex * 3 + k] * 3);
    a.fromArray(Y.P, v[0]);
    b.fromArray(Y.P, v[1]);
    c.fromArray(Y.P, v[2]);
    THREE.Triangle.getBarycoord(hit.point, a, b, c, w);
    const n = [0, 1, 2].map((k) => Y.N[v[0] + k] * w.x + Y.N[v[1] + k] * w.y + Y.N[v[2] + k] * w.z),
      l = Math.hypot(...n) || 1;
    d[i] =
      (Math.acos(
        Math.max(
          -1,
          Math.min(1, (n[0] * X.N[i * 3] + n[1] * X.N[i * 3 + 1] + n[2] * X.N[i * 3 + 2]) / l),
        ),
      ) *
        180) /
      Math.PI;
  }
  return d;
};
const at = (d, s) => {
  const o = Float64Array.from(d).sort();
  return o[Math.min(o.length - 1, Math.floor(s * o.length))];
};
const r2 = (v) => +v.toFixed(2),
  r3 = (v) => +v.toFixed(3);
/** The middle of every triangle and of every side: where a wide triangle lies furthest from a round form. */
const middles = (P, I) => {
  const o = [];
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3];
    for (let k = 0; k < 3; k++) o.push((P[a + k] + P[b + k] + P[c + k]) / 3);
    if (I[t] < I[t + 1]) for (let k = 0; k < 3; k++) o.push((P[a + k] + P[b + k]) / 2);
    if (I[t + 1] < I[t + 2]) for (let k = 0; k < 3; k++) o.push((P[b + k] + P[c + k]) / 2);
    if (I[t + 2] < I[t]) for (let k = 0; k < 3; k++) o.push((P[c + k] + P[a + k]) / 2);
  }
  return o;
};
/** Sides of triangles that go through another triangle of the same shell. */
export function crossings(P, I, id, shell, T = tree(P, I)) {
  const seen = new Set(),
    ray = new THREE.Ray(),
    places = [];
  let n = 0;
  const N = P.length / 3;
  for (let t = 0; t < I.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = id[I[t + k]],
        b = id[I[t + ((k + 1) % 3)]],
        key = a < b ? a * N + b : b * N + a;
      if (seen.has(key)) continue;
      seen.add(key);
      const dx = P[b * 3] - P[a * 3],
        dy = P[b * 3 + 1] - P[a * 3 + 1],
        dz = P[b * 3 + 2] - P[a * 3 + 2],
        l = Math.hypot(dx, dy, dz);
      if (l < 1e-9) continue;
      ray.origin.set(P[a * 3], P[a * 3 + 1], P[a * 3 + 2]);
      ray.direction.set(dx / l, dy / l, dz / l);
      for (const h of T.raycast(ray, THREE.DoubleSide, 0, l)) {
        const f = h.faceIndex * 3,
          v = [id[I[f]], id[I[f + 1]], id[I[f + 2]]];
        if (v.includes(a) || v.includes(b) || shell[h.faceIndex] !== shell[t / 3]) continue;
        n++;
        places.push(P[a * 3], P[a * 3 + 1], P[a * 3 + 2]);
        break;
      }
    }
  return { n, places };
}
const against = (X, I) => {
  let n = 0;
  const { P, N } = X;
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3],
      ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2],
      n1 = uy * vz - uz * vy,
      n2 = uz * vx - ux * vz,
      n3 = ux * vy - uy * vx;
    if (
      n1 * (N[a] + N[b] + N[c]) +
        n2 * (N[a + 1] + N[b + 1] + N[c + 1]) +
        n3 * (N[a + 2] + N[b + 2] + N[c + 2]) <
      0
    )
      n++;
  }
  return n;
};
/** Flesh inside a ball round a joint, in cm3, by parallel rays 3 mm apart. Flesh that lies in flesh counts once. */
function flesh(T, P, I, c, r, step = 0.003) {
  const ray = new THREE.Ray();
  ray.direction.set(0.0123, 1, 0.0071).normalize();
  let sum = 0;
  for (let x = -r; x <= r; x += step)
    for (let z = -r; z <= r; z += step) {
      const h2 = r * r - x * x - z * z;
      if (h2 <= 0) continue;
      const h = Math.sqrt(h2);
      ray.origin.set(
        c[0] + x - ray.direction.x * 3,
        c[1] - ray.direction.y * 3,
        c[2] + z - ray.direction.z * 3,
      );
      const hits = T.raycast(ray, THREE.DoubleSide)
        .map((o) => {
          const f = o.faceIndex * 3,
            [a, b, d] = [I[f] * 3, I[f + 1] * 3, I[f + 2] * 3],
            ux = P[b] - P[a],
            uy = P[b + 1] - P[a + 1],
            uz = P[b + 2] - P[a + 2],
            vx = P[d] - P[a],
            vy = P[d + 1] - P[a + 1],
            vz = P[d + 2] - P[a + 2],
            ny = uz * vx - ux * vz,
            s =
              (uy * vz - uz * vy) * ray.direction.x +
              ny * ray.direction.y +
              (ux * vy - uy * vx) * ray.direction.z;
          return [o.distance, s < 0 ? 1 : -1];
        })
        .sort((a, b) => a[0] - b[0]);
      let w = 0;
      for (let i = 0; i < hits.length - 1; i++) {
        w += hits[i][1];
        if (w > 0) {
          const lo = Math.max(hits[i][0], 3 - h),
            hi = Math.min(hits[i + 1][0], 3 + h);
          if (hi > lo) sum += hi - lo;
        }
      }
    }
  return sum * step * step * 1e6;
}
const JOINTS = [
  ['knee', /^(right_)?shin$/, 0.11],
  ['elbow', /^(right_)?fore$/, 0.08],
  ['shoulder', /^(right_)?upper$/, 0.12],
];
/** What of an eyeball shows through a shut lid, in mm2: parallel rays from in front, from 25 degrees above and below. */
function gap(skin, g, all, state) {
  const ray = new THREE.Ray(),
    out = {};
  for (const side of ['right', 'left']) {
    const ball = all.find((p) => p.name === `eye ${side} ball`),
      X = posed(g, ball, state),
      T = tree(X.P, ball.I),
      box = new THREE.Box3().setFromArray(X.P),
      c = box.getCenter(new THREE.Vector3());
    let n = 0;
    const step = 0.0002;
    for (const tilt of [-25, 0, 25]) {
      const a = (tilt * Math.PI) / 180;
      ray.direction.set(0, Math.sin(a), -Math.cos(a));
      for (let x = -0.017; x <= 0.017; x += step)
        for (let y = -0.011; y <= 0.011; y += step) {
          ray.origin.set(
            c.x + x,
            c.y + y * Math.cos(a) - Math.sin(a) * 0.1,
            c.z + 0.1 * Math.cos(a) + y * Math.sin(a),
          );
          const e = T.raycastFirst(ray, THREE.DoubleSide);
          if (!e) continue;
          const s = skin.raycastFirst(ray, THREE.DoubleSide);
          if (!s || s.distance > e.distance) n++;
        }
    }
    out[side] = r2((n * step * step * 1e6) / 3);
  }
  return out;
}
async function picture(g, p) {
  const m = g.json.materials[p.raw.material],
    i = m.pbrMetallicRoughness.baseColorTexture.index,
    im = g.json.images[g.json.textures[i].source],
    v = g.json.bufferViews[im.bufferView],
    { data, info } = await sharp(g.bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength))
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
  const W = info.width,
    H = info.height;
  return {
    W,
    H,
    at: (u, v, o) => {
      const x = (u - Math.floor(u)) * W - 0.5,
        y = (v - Math.floor(v)) * H - 0.5,
        i = Math.floor(x),
        j = Math.floor(y),
        a = x - i,
        b = y - j;
      for (let c = 0; c < 3; c++) {
        const s = (k, l) => data[(((l + H) % H) * W + ((k + W) % W)) * 3 + c];
        o[c] =
          (s(i, j) * (1 - a) + s(i + 1, j) * a) * (1 - b) +
          (s(i, j + 1) * (1 - a) + s(i + 1, j + 1) * a) * b;
      }
      return o;
    },
  };
}
/** The sides along which the picture jumps to another patch: how far the colours of both sides lie apart there (0 to 255). */
function seams(p, id, pic) {
  const edge = new Map(),
    N = p.P.length / 3,
    d = [],
    a = [0, 0, 0],
    b = [0, 0, 0];
  let open = 0;
  for (let t = 0; t < p.I.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const i = p.I[t + k],
        j = p.I[t + ((k + 1) % 3)],
        u = id[i],
        v = id[j],
        key = u < v ? u * N + v : v * N + u,
        was = edge.get(key);
      if (!was) {
        edge.set(key, u < v ? [i, j] : [j, i]);
        continue;
      }
      const [x, y] = u < v ? [i, j] : [j, i];
      was.twice = true;
      if (was[0] === x && was[1] === y) continue;
      for (const f of [0.1, 0.3, 0.5, 0.7, 0.9]) {
        const at = (r, s, c) => p.U[r * 2 + c] * (1 - f) + p.U[s * 2 + c] * f;
        pic.at(at(was[0], was[1], 0), at(was[0], was[1], 1), a);
        pic.at(at(x, y, 0), at(x, y, 1), b);
        d.push((Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])) / 3);
      }
    }
  for (const e of edge.values()) if (!e.twice) open++;
  return {
    sides: d.length / 5,
    'step mean': d.length ? r2(d.reduce((x, y) => x + y, 0) / d.length) : 0,
    'step p95': d.length ? r2(at(d, 0.95)) : 0,
    open,
  };
}
const main = (p) => {
  const id = weld(p.P),
    g = groups(p.I, id),
    n = new Map();
  for (const s of g.of) n.set(s, (n.get(s) ?? 0) + 1);
  return { id, shell: g.of, shells: g.count };
};
if (process.argv[1].endsWith('measure.mjs')) {
  const [kind, fineFile, ...files] = process.argv.slice(2),
    part = kind === 'body' ? 'flesh' : 'skin',
    poses = POSES[kind],
    fine = load(fineFile),
    fp = pieces(fine).find((p) => p.name === part),
    F = [],
    fm = main(fp),
    pic = await picture(fine, fp),
    out = {};
  const stern = false;
  const sternOf = (p) => {
    const A = new Float32Array(p.P.length),
      B = new Float32Array(p.P.length);
    let lost = 0;
    for (let i = 0; i < A.length; i += 3) {
      const d = stern.get(`${p.P[i]},${p.P[i + 1]},${p.P[i + 2]}`);
      if (!d) {
        lost++;
        continue;
      }
      for (let k = 0; k < 3; k++) {
        A[i + k] = d[k];
        B[i + k] = d[3 + k];
      }
    }
    return { name: 'stern', P: A, N: B, lost };
  };
  const poseOf = (g, p, [, time, looks]) =>
      posed(g, p, stand(g, kind === 'body' ? time : undefined), looks),
    withStern = (g, p) => {
      if (!stern) return p;
      const s = g.stern ?? sternOf(p);
      if (s.lost) console.log('  stern: points without a partner', s.lost);
      return { ...p, targets: [...p.targets, s] };
    };
  const list0 = poses.filter(([n]) => !process.env.ONLY || process.env.ONLY.split(',').includes(n)),
    fq = withStern(fine, fp);
  const centres = (g, M) =>
    JOINTS.flatMap(([name, re, r]) =>
      g.json.nodes.flatMap((n, i) =>
        re.test(n.name ?? '')
          ? [[`${/^right/.test(n.name) ? 'right ' : ''}${name}`, [M[i][12], M[i][13], M[i][14]], r]]
          : [],
      ),
    );
  const fineAll = pieces(fine);
  for (const pose of list0) {
    const X = poseOf(fine, fq, pose),
      T = tree(X.P, fq.I),
      c = crossings(X.P, fq.I, fm.id, fm.shell, T),
      o = { crossing: c.n, against: against(X, fq.I) };
    if (kind === 'body') {
      const s = stand(fine, pose[1]);
      o.flesh = centres(fine, s.M).map(([n, p, r]) => [n, flesh(T, X.P, fq.I, p, r)]);
    } else if (/blink|both/.test(pose[0])) o.gap = gap(T, fine, fineAll, stand(fine));
    F.push({ X, T, ...o });
    out[`fine ${pose[0]}`] = {
      crossing: o.crossing,
      against: o.against,
      ...(o.gap ? { gap: o.gap } : {}),
      ...(o.flesh ? { flesh: Object.fromEntries(o.flesh.map(([a, b]) => [a, r2(b)])) } : {}),
    };
  }
  console.log(
    'fine',
    fq.I.length / 3,
    JSON.stringify(seams(fq, fm.id, pic)),
    list0
      .map(
        (p, i) =>
          `${p[0]}: cross ${F[i].crossing} against ${F[i].against}${F[i].gap ? ` gap ${JSON.stringify(F[i].gap)}` : ''}`,
      )
      .join(' | '),
  );
  // one place on the fine skin, and what the picture says there on both
  for (const f of files) {
    const [name, file] = f.split('='),
      t0 = performance.now(),
      g = load(file),
      p = pieces(g).find((x) => x.name === part);
    if (stern && process.env.SUB !== 'no') {
      /* points that were only left out keep their partner */
    }
    const p2 = withStern(g, p),
      m = main(p2),
      row = {
        triangles: p.I.length / 3,
        points: p.P.length / 3,
        MB: r2(g.bin.length / 1e6),
        seams: seams(p, m.id, pic),
        poses: {},
      };
    const T0 = tree(p.P, p.I),
      a = [0, 0, 0],
      b = [0, 0, 0],
      col = [],
      w = new THREE.Vector3(),
      tr = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (let i = 0; i < fp.P.length / 3; i++) {
      q.set(fp.P[i * 3], fp.P[i * 3 + 1], fp.P[i * 3 + 2]);
      T0.closestPointToPoint(q, hit);
      const v = [0, 1, 2].map((k) => p.I[hit.faceIndex * 3 + k]);
      v.forEach((x, k) => {
        tr[k].fromArray(p.P, x * 3);
      });
      THREE.Triangle.getBarycoord(hit.point, ...tr, w);
      const u = (c) => p.U[v[0] * 2 + c] * w.x + p.U[v[1] * 2 + c] * w.y + p.U[v[2] * 2 + c] * w.z;
      pic.at(u(0), u(1), a);
      pic.at(fp.U[i * 2], fp.U[i * 2 + 1], b);
      col.push((Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])) / 3);
    }
    row.picture = {
      mean: r2(col.reduce((x, y) => x + y, 0) / col.length),
      p95: r2(at(col, 0.95)),
      p99: r2(at(col, 0.99)),
    };
    list0.forEach((pose, k) => {
      const X = poseOf(g, p2, pose),
        T = tree(X.P, p.I),
        d1 = away(T, F[k].X.P),
        d2 = away(F[k].T, middles(X.P, p.I)),
        c = crossings(X.P, p.I, m.id, m.shell, T),
        o = {
          most: r2(Math.max(at(d1, 1), at(d2, 1))),
          p95: r3(Math.max(at(d1, 0.95), at(d2, 0.95))),
          mean: r3(d1.reduce((x, y) => x + y, 0) / d1.length),
          crossing: c.n,
          against: against(X, p.I),
        };
      const tu = turned(T, X, p.I, F[k].X);
      o.turn = [r2(tu.reduce((x, y) => x + y, 0) / tu.length), r2(at(tu, 0.95))];
      const e = d1.indexOf(Math.max(...[0], at(d1, 1)));
      o.where = e >= 0 ? [0, 1, 2].map((c2) => r3(F[k].X.P[e * 3 + c2])).join() : '';
      let crack = 0;
      for (let i = 0; i < m.id.length; i++)
        if (m.id[i] !== i) {
          const j = m.id[i];
          crack = Math.max(
            crack,
            Math.hypot(
              X.P[i * 3] - X.P[j * 3],
              X.P[i * 3 + 1] - X.P[j * 3 + 1],
              X.P[i * 3 + 2] - X.P[j * 3 + 2],
            ),
          );
        }
      o.crack = r3(crack * 1000);
      if (F[k].flesh) {
        const s = stand(g, pose[1]);
        o.flesh = Object.fromEntries(
          centres(g, s.M).map(([n, c2, r], i) => [
            n,
            r2((100 * flesh(T, X.P, p.I, c2, r)) / F[k].flesh[i][1]),
          ]),
        );
      }
      if (F[k].gap) o.gap = gap(T, g, fineAll, stand(g));
      row.poses[pose[0]] = o;
    });
    out[name] = row;
    console.log(
      `${name.padEnd(14)} ${row.triangles} tri  seams ${JSON.stringify(row.seams)} picture ${JSON.stringify(row.picture)} ${Math.round(performance.now() - t0)} ms`,
    );
    for (const [k, o] of Object.entries(row.poses))
      console.log(
        `   ${k.padEnd(6)} most ${o.most} p95 ${o.p95} mean ${o.mean} turn ${o.turn.join('/')} cross ${o.crossing} against ${o.against} crack ${o.crack} at ${o.where}${
          o.flesh
            ? ` flesh ${Object.entries(o.flesh)
                .map(([a, b]) => `${a} ${b}`)
                .join(', ')}`
            : ''
        }${o.gap ? ` gap ${JSON.stringify(o.gap)}` : ''}`,
      );
  }
  if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(out, null, 1));
}
