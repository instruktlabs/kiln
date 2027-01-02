import * as T from 'three';
import {
  attribute,
  clamp,
  cross,
  Fn,
  instanceIndex,
  mix,
  normalLocal,
  positionLocal,
  select,
  sin,
  storage,
  texture,
  uint,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { CAPACITY } from './capacity.js';
import { BODY_VECTORS, drawableLimbs } from './limbs.js';

const colour = (s) => new T.Color(`#${s}`).toArray();
export function looks(count, shades, traits) {
  const data = [];
  const coat = [
    '7a352a',
    '4e6257',
    'bb9563',
    '2b444a',
    '703d3a',
    '756240',
    '949270',
    '3f495c',
    '9b6945',
    'b89b84',
    '717559',
    '583837',
  ];
  for (let i = 0; i < count; i++) {
    const { female, face, town, style, cut } = traits(i);
    const { hair, skin } = shades[face];
    const flesh = new T.Color(...skin.map((x) => x / 255)).convertSRGBToLinear().toArray();
    const grey = flesh[0] * 0.32 + flesh[1] * 0.5 + flesh[2] * 0.18;
    const cloth = colour(coat[cut]).map((k) => k * (town ? 1.65 : 0.94));
    data.push(
      ...(town ? flesh : [grey * 0.83, grey * 0.94, grey * 0.72]),
      face + (town ? 16 : 0),
      ...cloth,
      (cut % 8) + (town ? 8 : 0),
      ...colour(hair),
      style,
      ...colour(['403331', '433e33', '292f32', '5c463b', '52463e'][i % 5]),
      female ? 1 : 0,
      ...colour(['392b23', '312421', '4a3222'][i % 3]),
      town ? 0 : i % 13 === 5 ? 1 : i % 17 === 7 ? -1 : 0,
    );
  }
  return new T.StorageBufferAttribute(new Float32Array(data), 4);
}
export function outfit({ level, bodies, order, wardrobe, faces, clothes }) {
  const ids = storage(order, 'uint', order.count).toReadOnly();
  const id = ids.element(instanceIndex.add(uint(level * CAPACITY)));
  const joints = storage(bodies, 'vec4', bodies.count).toReadOnly();
  const looks = storage(wardrobe, 'vec4', wardrobe.count).toReadOnly();
  const take = (j) => looks.element(id.mul(5).add(j));
  const ink = attribute('ink', 'vec4'),
    skin = attribute('bones', 'vec4');
  const head = take(0),
    wool = take(1),
    hair = take(2),
    legs = take(3),
    leather = take(4);
  const spin = (q, p) => p.add(cross(q.xyz, cross(q.xyz, p).add(p.mul(q.w))).mul(2));
  const dye = ink.w;
  const tint = varying(
    select(
      dye.lessThan(0.5),
      head.rgb,
      select(
        dye.lessThan(1.5),
        wool.rgb,
        select(
          dye.lessThan(2.5),
          legs.rgb,
          select(
            dye.lessThan(3.5),
            leather.rgb,
            select(dye.lessThan(4.5), hair.rgb, vec3(0.38, 0.215, 0.06)),
          ),
        ),
      ),
    ),
  );
  const map = (slot, height) =>
    varying(
      vec4(slot.mod(4), slot.div(4).floor(), 0, 0)
        .xy.add(clamp(ink.xy, 0.013, 0.987))
        .div(vec4(4, height, 1, 1).xy),
    );
  const mat = new T.MeshStandardNodeMaterial({ roughness: 0.86 });
  mat.positionNode = Fn(() => {
    const a = id.mul(BODY_VECTORS).add(uint(skin.x).mul(2)),
      b = id.mul(BODY_VECTORS).add(uint(skin.y).mul(2));
    const pa = joints.element(a),
      qa = joints.element(a.add(1)),
      pb = joints.element(b),
      qb = joints.element(b.add(1));
    const n = normalLocal.toVar();
    const p = positionLocal
      .add(attribute('build', 'vec3').mul(legs.w))
      .add(attribute('cut', 'vec3').mul(hair.w));
    const first = pa.xyz.add(spin(qa, p.sub(attribute('pivotA', 'vec3'))).mul(pa.w));
    const second = pb.xyz.add(spin(qb, p.sub(attribute('pivotB', 'vec3'))).mul(pb.w));
    // Once split, neither side may blend across the released joint.
    const root = joints.element(id.mul(BODY_VECTORS).add(48)).w;
    const lower = skin.w.abs().equal(1).or(skin.w.abs().equal(4)).or(skin.w.equal(6));
    const crossA = skin.x.equal(root).and(skin.y.equal(root.sub(1)));
    const crossB = skin.y.equal(root).and(skin.x.equal(root.sub(1)));
    const weight = select(crossA, select(lower, 0, 1), select(crossB, select(lower, 1, 0), skin.z));
    normalLocal.assign(mix(spin(qa, n), spin(qb, n), weight).normalize());
    const missing = skin.w.abs().equal(1).and(skin.w.equal(leather.w));
    const place = mix(first, second, weight);
    const capClosed = skin.w.greaterThan(4).and(skin.x.notEqual(root));
    const hide = skin.w
      .equal(3)
      .and(hair.w.lessThan(0.69))
      .or(skin.w.equal(2).and(hair.w.lessThan(0.014)));
    const pivot = joints.element(
      id.mul(BODY_VECTORS).add(select(skin.w.lessThan(0), uint(10), uint(16))),
    ).xyz;
    return select(missing, pivot, select(hide.or(capClosed), pa.xyz, place));
  })();
  const face = texture(faces, map(head.w, 8)),
    coat = texture(clothes, map(wool.w, 4));
  const a = varying(ink.z);
  const u = varying(ink.xy);
  const ripple = sin(u.x.mul(141).add(sin(u.y.mul(7)).mul(3)));
  const fine = sin(u.x.mul(537).add(sin(u.y.mul(11)).mul(2)));
  const textured = tint.mul(
    select(varying(dye).equal(4), ripple.mul(0.18).add(fine.mul(0.115)).add(0.84), 1),
  );
  mat.colorNode = mix(
    textured.mul(mix(1, coat.r.mul(2), clamp(a.negate(), 0, 1))),
    face.rgb,
    clamp(a, 0, 1).mul(face.w),
  );
  return mat;
}
export function model({ lod, bind }, data, level) {
  const geo = new T.BufferGeometry();
  const input = Object.fromEntries(
    Object.entries(lod[level]).map(([name, [offset, length]]) => [
      name,
      new Float32Array(data, offset * 4, length),
    ]),
  );
  const ready = drawableLimbs(input);
  const read = (name) => Float32Array.from(ready[name]);
  const w = read('weights');
  geo.setIndex(Array.from(read('triangles')));
  for (const [k, n, s] of [
    ['position', 'positions', 3],
    ['normal', 'normals', 3],
    ['bones', 'weights', 4],
    ['ink', 'ink', 4],
    ['build', 'build', 3],
    ['cut', 'cut', 3],
  ])
    geo.setAttribute(k, new T.BufferAttribute(read(n), s));
  for (const [q, k] of ['pivotA', 'pivotB'].entries()) {
    const b = [];
    for (let i = 0; i < w.length; i += 4) b.push(...bind[w[i + q]]);
    geo.setAttribute(k, new T.Float32BufferAttribute(b, 3));
  }
  return geo;
}

export function billboard({ order, bodies, wardrobe, cards }) {
  const ids = storage(order, 'uint', order.count).toReadOnly();
  const id = ids.element(instanceIndex.add(uint(3 * CAPACITY)));
  const joints = storage(bodies, 'vec4', bodies.count).toReadOnly();
  const colours = storage(wardrobe, 'vec4', wardrobe.count).toReadOnly();
  const origin = joints.element(id.mul(BODY_VECTORS).add(32)),
    axis = joints.element(id.mul(BODY_VECTORS).add(33));
  const take = (j) => colours.element(id.mul(5).add(j));
  const mat = new T.MeshBasicNodeMaterial();
  mat.positionNode = origin.xyz
    .add(axis.xyz.mul(positionLocal.x).mul(axis.w))
    .add(vec3(0, positionLocal.y.add(0.965).mul(axis.w), 0));
  const dye = varying(vec2(origin.w.mod(8).add(take(3).w.mul(8)), origin.w.div(8).floor()));
  const uv = attribute('uv', 'vec2');
  const atlas = texture(
    cards,
    vec2(dye.x.add(uv.x).div(16), dye.y.oneMinus().add(30).add(uv.y).div(32)),
  );
  const material = atlas.g;
  const colour = select(
    material.lessThan(0.09),
    varying(take(0).rgb),
    select(
      material.lessThan(0.263),
      varying(take(1).rgb),
      select(
        material.lessThan(0.44),
        varying(take(3).rgb),
        select(material.lessThan(0.62), varying(take(4).rgb), varying(take(2).rgb)),
      ),
    ),
  );
  mat.colorNode = colour.mul(atlas.r).mul(1.31);
  mat.opacityNode = atlas.a;
  mat.alphaTest = 0.41;
  return mat;
}
