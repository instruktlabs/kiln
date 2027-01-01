export type Point = { x: number; y: number; z: number; light: number };
type Pixel = (i: number, a: number, b: number, c: number) => void;
export function triangle(a: Point, b: Point, c: Point, w: number, h: number, pixel: Pixel) {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    ex = c.x - a.x,
    ey = c.y - a.y;
  const area = dx * ey - dy * ex;
  if (Math.abs(area) < 1e-8) return;
  const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x))),
    x1 = Math.min(w - 1, Math.ceil(Math.max(a.x, b.x, c.x)));
  const y0 = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y))),
    y1 = Math.min(h - 1, Math.ceil(Math.max(a.y, b.y, c.y)));
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const u = ((x - a.x) * ey - (y - a.y) * ex) / area,
        v = (dx * (y - a.y) - dy * (x - a.x)) / area;
      if (u >= 0 && v >= 0 && u + v <= 1.000001) pixel(y * w + x, 1 - u - v, u, v);
    }
}
