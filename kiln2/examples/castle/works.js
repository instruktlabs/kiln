import { bar, box, paint, part, plate, rod } from 'kiln';
export const stone = paint('#a29581'),
  chalk = paint('#cdb995'),
  ash = paint('#736b62'),
  shade = paint('#393436'),
  slate = paint('#415060'),
  sky = paint('#586571'),
  wood = paint('#74503a'),
  oak = paint('#996744'),
  dark = paint('#473328'),
  gold = paint('#d6993d', { metal: 0.43 }),
  rust = paint('#9b2c22'),
  iron = paint('#373338', { metal: 0.6 });
/** @param {import('kiln').Part} p @param {import('kiln').Span} x @param {import('kiln').Span} y @param {import('kiln').Span} z @param {import('kiln').Ink} [m] @param {import('kiln').Where} [o] */
export function block(p, x, y, z, m = stone, o = {}) {
  return p.add(box({ x, y, z }, m), o);
}
/** @param {import('kiln').Part} p @param {import('kiln').Point} a @param {import('kiln').Point} b @param {number} w @param {number} d @param {import('kiln').Ink} m @param {import('kiln').Where} [o] */
export function beam(p, a, b, w, d, m, o = {}) {
  return p.add(bar(a, b, { width: w, depth: d }, m), o);
}
/** @param {number} w @param {number} h */
export function standard(w, h) {
  const p = part();
  /** @type {import('kiln').Span[]} */
  const point = [
    [0, -h],
    [-w / 2, -h + w * 0.45],
    [-w / 2, 0],
    [w / 2, 0],
    [w / 2, -h + w * 0.45],
  ];
  p.add(plate(point, [0, 0.03], rust));
  p.add(rod([-w * 0.68, 0.08, 0.015], [w * 0.68, 0.08, 0.015], 0.08, gold));
  const a = w * 0.31,
    b = h * 0.43;
  p.add(
    plate(
      [
        [0, -b + a * 1.6],
        [-a * 0.23, -b + 0.22 * a],
        [-a, -b],
        [-a * 0.23, -b - 0.22 * a],
        [0, -b - a * 1.6],
        [a * 0.23, -b - 0.22 * a],
        [a, -b],
        [a * 0.23, -b + a * 0.22],
      ],
      [-0.02, 0],
      gold,
    ),
  );
  return p;
}
