import * as T from 'three';
import {
  attribute,
  Fn,
  float,
  mix,
  normalLocal,
  positionGeometry,
  positionLocal,
  positionWorld,
  sin,
  smoothstep,
  texture,
  transformNormalToView,
  uniform,
  varying,
  vec2,
  vec3,
} from 'three/tsl';
import { elevation, height, pathDistance, wet } from './layout.mjs';
import { createTracks } from './tracks.js';

const axis = (lo, hi) => {
  const a = [];
  for (let i = lo; i <= hi; i += i < -64 || i >= 112 ? 2 : i < -32 || i >= 28 ? 0.75 : 0.25) a.push(i);
  return [...new Set(a.concat([-64, -34, -32, -24, 24, 26, 28, 34, 36, 98, 108, 112]))].sort(
    (a, b) => a - b,
  );
};
function topography() {
  const far = [154, 162, 178, 202, 238, 286, 346],
    rim = [...far].reverse().map((q) => -q),
    xs = [...rim, ...axis(-150, 150), ...far],
    zs = xs,
    w = xs.length;
  const g = new T.BufferGeometry(),
    p = [],
    field = [],
    ix = [];
  for (const z of zs)
    for (const x of xs) {
      const road = pathDistance(x, z),
        m = wet(x, z),
        y = elevation(x, z, road, m);
      p.push(x, Math.abs(x) <= 24 && z >= 36 && z <= 98 ? -2 : y, z);
      field.push(
        road,
        m,
        Math.min(
          1,
          Math.max(0, Math.sin(z * 0.36 + x * 0.29) * 0.25 + Math.cos(x * 0.67 - z * 0.13) * 0.18 + 0.5),
        ),
      );
    }
  for (let j = 0; j < zs.length - 1; j++)
    for (let i = 0; i < w - 1; i++) {
      const k = j * w + i;
      if (xs[i] >= -24 && xs[i + 1] <= 24 && zs[j] >= 36 && zs[j + 1] <= 98) continue;
      ix.push(k, k + w, k + 1, k + 1, k + w, k + w + 1);
    }
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
  g.setAttribute('field', new T.Float32BufferAttribute(field, 3));
  g.setIndex(ix);
  g.computeVertexNormals();
  return g;
}
function soil(base, { trace, shade }) {
  const mat = new T.MeshStandardNodeMaterial();
  const f = varying(attribute('field', 'vec3')),
    uv = positionWorld.xz;
  const dirt = texture(base.map, uv.mul(0.299)),
    detail = texture(base.normalMap, uv.mul(0.389)).xyz.sub(0.5);
  const broad = texture(base.map, uv.mul(0.038)).rgb;
  const ragged = dirt.r.sub(0.255).mul(1.48).add(broad.r.sub(0.2).mul(1.32));
  const road = smoothstep(-0.45, 0.28, f.x.add(ragged)).oneMinus();
  const m = smoothstep(-0.015, 0.22, f.y.add(ragged.mul(0.26))).mul(road.oneMinus());
  const puddle = smoothstep(0.31, 0.53, f.y.add(ragged.mul(0.41))).mul(m);
  const softened = Fn(([point]) => {
    const st = point.mul(16),
      q = st.fract(),
      b = st.floor().add(0.5).div(16);
    return mix(
      mix(trace(b, float(102)), trace(b.add(vec2(0.0625, 0)), float(102)), q.x),
      mix(
        trace(b.add(vec2(0, 0.0625)), float(102)),
        trace(b.add(vec2(0.0625, 0.0625)), float(102)),
        q.x,
      ),
      q.y,
    );
  });
  const imprint = softened(uv.sub(0.03125));
  const grit = dirt.r.mul(2.45).add(0.24).mul(broad.g.mul(2.3).add(0.55));
  const green = mix(vec3(0.053, 0.081, 0.022), vec3(0.24, 0.23, 0.063), f.z);
  const earth = mix(
    mix(green, vec3(0.36, 0.23, 0.124), road),
    mix(vec3(0.103, 0.055, 0.026), vec3(0.067, 0.039, 0.02), puddle),
    m,
  );
  mat.colorNode = earth
    .mul(grit)
    .mul(shade(positionWorld))
    .mul(imprint.mul(m.mul(0.57).add(0.18)).oneMinus());
  mat.roughnessNode = mix(float(0.97), mix(float(0.45), float(0.165), puddle), m)
    .add(imprint.mul(m).mul(0.24))
    .min(1);
  mat.positionNode = Fn(() => {
    const r = trace(positionLocal.xz, float(102));
    return positionLocal.sub(
      vec3(0, r.mul(0.043).mul(smoothstep(0.01, 0.24, attribute('field', 'vec3').y)), 0),
    );
  })();
  mat.normalNode = Fn(() => {
    const x = softened(uv.sub(0.03125).add(vec2(0.0625, 0))).sub(
      softened(uv.sub(0.03125).sub(vec2(0.0625, 0))),
    );
    const z = softened(uv.sub(0.03125).add(vec2(0, 0.0625))).sub(
      softened(uv.sub(0.03125).sub(vec2(0, 0.0625))),
    );
    const strength = puddle.mul(0.92).oneMinus().mul(0.57);
    return transformNormalToView(
      normalLocal
        .add(vec3(detail.x.mul(strength), 0, detail.y.mul(strength)))
        .add(vec3(x, 0, z).mul(m.mul(0.35).add(0.08)))
        .normalize(),
    );
  })();
  return mat;
}
export const breeze = (clock, point) =>
  sin(clock.mul(1.8).add(point.x.mul(0.53)).add(point.z.mul(0.25)))
    .mul(0.28)
    .add(0.74);
function pasture(ctx, { trace, clock, shade }) {
  const tiles = [],
    edge = 8;
  let seed = 81273;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const mat = new T.MeshBasicNodeMaterial({ side: T.DoubleSide });
  const root = attribute('seed', 'vec4'),
    tip = positionGeometry.y; // Remain in blade space after vertex displacement, even below sea level.
  const eye = uniform(new T.Vector3());
  mat.positionNode = Fn(() => {
    const p = root.xyz;
    const flat = trace(p.xz, float(7));
    const fade = smoothstep(13, 22, p.sub(eye).length()).oneMinus();
    const h = tip.mul(root.w).mul(fade);
    const gust = breeze(clock, p);
    return p.add(
      vec3(
        positionLocal.x.add(h.mul(gust.mul(0.37).add(flat.mul(0.69)))),
        h.mul(flat.mul(0.89).oneMinus()),
        positionLocal.z.add(h.mul(0.12)),
      ),
    );
  })();
  mat.colorNode = shade(root.xyz).mul(
    varying(mix(vec3(0.035, 0.053, 0.008), vec3(0.29, 0.33, 0.065), tip).mul(root.w.mul(2).add(0.6))),
  );
  const base = new T.BufferGeometry(),
    v = [];
  for (let j = 0; j < 5; j++) {
    const a = rnd() * 6.28,
      s = Math.sin(a),
      c = Math.cos(a),
      x = (rnd() - 0.5) * 0.23,
      z = (rnd() - 0.5) * 0.23;
    v.push(
      x - s * 0.018,
      0,
      z + c * 0.018,
      x + s * 0.018,
      0,
      z - c * 0.018,
      x + 0.088 * c,
      0.68 + 0.32 * rnd(),
      z + 0.088 * s,
    );
  }
  base.setAttribute('position', new T.Float32BufferAttribute(v, 3));
  base.setAttribute(
    'normal',
    new T.Float32BufferAttribute(
      v.map((_, i) => +(i % 3 === 1)),
      3,
    ),
  );
  const group = new T.Group();
  group.name = 'pasture';
  ctx.scene.add(group);
  const cache = new Map();
  function tile(x, z) {
    const key = `${x},${z}`;
    if (cache.has(key)) return cache.get(key);
    seed = (((x + 550) * 29741 + (z + 660) * 11677) % 2147483646) + 1;
    const points = [];
    for (let i = 0; i < 1370; i++) {
      const a = x + edge * rnd(),
        b = z + edge * rnd();
      if ((Math.abs(a) < 34.15 && b > 25.85 && b < 108.15) || pathDistance(a, b) < 0.13 || wet(a, b) > 0)
        continue;
      const y = height(a, b);
      points.push(
        a,
        y - 0.014,
        b,
        (0.084 + rnd() * 0.21) * (0.83 + 0.27 * Math.sin(a * 1.82 + b * 0.94)),
      );
    }
    if (!points.length) {
      cache.set(key, null);
      return null;
    }
    const g = new T.InstancedBufferGeometry().copy(base);
    g.setAttribute('seed', new T.InstancedBufferAttribute(new Float32Array(points), 4));
    g.instanceCount = points.length / 4;
    g.boundingSphere = new T.Sphere(new T.Vector3(x + 4, 0, z + 4), 8);
    const t = new T.Mesh(g, mat);
    t.receiveShadow = true;
    group.add(t);
    cache.set(key, t);
    tiles.push(t);
    return t;
  }
  let last = '';
  function update() {
    const pos = ctx.exploring ? ctx.camera.position : ctx.body.position;
    eye.value.copy(pos);
    const a = Math.floor(pos.x / 4) * 4,
      b = Math.floor(pos.z / 4) * 4,
      key = `${a},${b}`;
    if (key === last) return;
    last = key;
    for (const t of tiles) t.visible = false;
    for (let x = Math.floor(a / edge) * edge - 32; x <= a + 28; x += edge)
      for (let z = Math.floor(b / edge) * edge - 32; z <= b + 28; z += edge) {
        if ((x + 4 - a) ** 2 + (z + 4 - b) ** 2 < 30 ** 2) {
          const t = tile(x, z);
          if (t) t.visible = true;
        }
      }
  }
  update();
  return update;
}
export async function terrain(ctx, field) {
  const tracks = await createTracks(ctx);
  const shadow = ctx.oakMaps?.[3];
  tracks.shade = shadow
    ? (p) => {
        const q = p.xz
          .sub(vec2(0.46 / 0.74, -0.55 / 0.74).mul(p.y))
          .sub(vec2(0, 23))
          .div(212)
          .add(0.5);
        return texture(shadow, vec2(q.x, q.y.oneMinus())).r.mul(0.58).add(0.42);
      }
    : () => float(1);
  const mesh = field.children[0];
  mesh.geometry.dispose();
  mesh.geometry = topography();
  mesh.material = soil(mesh.material, tracks);
  const grass = pasture(ctx, tracks);
  return {
    ...tracks,
    update(dt, frame) {
      tracks.update(dt, frame);
      grass();
    },
  };
}
