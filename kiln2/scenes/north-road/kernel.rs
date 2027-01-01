// Fixed-size scene kernel. All lengths and offsets are prepared by kernels.js.
use std::ops::{Add, Mul, Sub};
#[no_mangle]
pub extern "C" fn reserve(n: usize) -> *mut f64 {
    vec![0.; n].leak().as_mut_ptr()
}
#[derive(Clone, Copy, Default)]
#[repr(C)]
struct V(f64, f64, f64);
impl Add for V {
    type Output = V;
    fn add(self, p: V) -> V {
        V(self.0 + p.0, self.1 + p.1, self.2 + p.2)
    }
}
impl Sub for V {
    type Output = V;
    fn sub(self, p: V) -> V {
        V(self.0 - p.0, self.1 - p.1, self.2 - p.2)
    }
}
impl Mul<f64> for V {
    type Output = V;
    fn mul(self, s: f64) -> V {
        V(self.0 * s, self.1 * s, self.2 * s)
    }
}
impl V {
    fn dot(self, v: V) -> f64 {
        self.0 * v.0 + self.1 * v.1 + self.2 * v.2
    }
    fn len(self) -> f64 {
        self.dot(self).sqrt()
    }
    fn mix(self, v: V, s: f64) -> V {
        self + (v - self) * s
    }
    fn normal(self) -> V {
        let d = self.len();
        if d > 0. {
            self * (1. / d)
        } else {
            self
        }
    }
    fn cross(self, v: V) -> V {
        V(
            self.1 * v.2 - self.2 * v.1,
            self.2 * v.0 - self.0 * v.2,
            self.0 * v.1 - self.1 * v.0,
        )
    }
    fn map(self, m: &[f64; 16]) -> V {
        let V(x, y, z) = self;
        V(
            m[0] * x + m[4] * y + m[8] * z + m[12],
            m[1] * x + m[5] * y + m[9] * z + m[13],
            m[2] * x + m[6] * y + m[10] * z + m[14],
        )
    }
}
fn smooth(x: f64, a: f64, b: f64) -> f64 {
    let t = ((x - a) / (b - a)).clamp(0., 1.);
    t * t * (3. - 2. * t)
}
fn mix(a: f64, b: f64, t: f64) -> f64 {
    (1. - t) * a + t * b
}
unsafe fn slice<'a, T>(addr: usize, n: usize) -> &'a mut [T] {
    std::slice::from_raw_parts_mut(addr as *mut T, n)
}
#[no_mangle]
pub unsafe extern "C" fn pose(
    n: usize,
    src: usize,
    skin: usize,
    bones: usize,
    nb: usize,
    morph: usize,
    nm: usize,
    dst: usize,
) {
    let pos = slice::<V>(src, n * (nm + 1));
    let w = slice::<f64>(morph, nm);
    let weights = slice::<[f64; 8]>(skin, n);
    let transforms = slice::<[f64; 16]>(bones, nb + 2);
    let out = slice::<V>(dst, n);
    for i in 0..n {
        let mut d = V::default();
        for j in 0..nm {
            if w[j] != 0. {
                d = d + pos[(j + 1) * n + i] * w[j];
            }
        }
        let q = (pos[i] + d).map(&transforms[nb]);
        let mut p = V::default();
        let s = weights[i];
        for k in 0..4 {
            if s[k + 4] != 0. {
                p = p + q.map(&transforms[s[k] as usize]) * s[k + 4];
            }
        }
        out[i] = p.map(&transforms[nb + 1])
    }
}
#[derive(Clone, Copy)]
#[repr(C)]
struct Cap {
    a: V,
    d: V,
    r: f64,
    len: f64,
    lo: V,
    hi: V,
}
fn project(mut p: V, caps: &[Cap]) -> V {
    for c in &caps[..14] {
        if p.1 < c.lo.1
            || p.1 > c.hi.1
            || p.0 < c.lo.0
            || p.0 > c.hi.0
            || p.2 < c.lo.2
            || p.2 > c.hi.2
        {
            continue;
        }
        let w = p - c.a;
        let u = w - c.d * (w.dot(c.d) / c.len).clamp(0., 1.);
        let d = u.dot(u);
        if d < c.r * c.r {
            p = p + u * (c.r / d.max(1e-10).sqrt() - 1.)
        }
    }
    // A scabbard can swing through the rear panel between two frames. Support
    // the fabric on the back side throughout the sweep, including below the tip.
    let s = caps[14];
    if s.d.2 < -0.2 && p.1 < s.a.1 + 0.18 {
        let tip = s.a + s.d;
        let low = (tip.1 - p.1).max(0.);
        let dx = p.0 - s.a.0;
        let dy = p.1 + low - s.a.1;
        let u =
            ((dx * s.d.0 + dy * s.d.1) / (s.d.0 * s.d.0 + s.d.1 * s.d.1).max(0.0001)).clamp(0., 1.);
        let x = dx - u * s.d.0;
        let y = dy - u * s.d.1;
        let back = s.a.2 + s.d.2 * u - 0.109
            + 1.14 * ((x * x + y * y + 0.16 * low * low + 0.01).sqrt() - 0.1);
        let d = p.2 - back;
        if d > -0.05 {
            p.2 -= if d >= 0.05 {
                d
            } else {
                (d + 0.05) * (d + 0.05) * 5.
            };
        }
    }
    p
}
#[no_mangle]
pub unsafe extern "C" fn hem(n: usize, pos: usize, base: usize, joints: usize, colliders: usize) {
    let out = slice::<V>(pos, n);
    let rest = slice::<V>(base, n);
    let j = slice::<V>(joints, 5);
    let caps = slice::<Cap>(colliders, 15);
    let q = j[3];
    let qw = j[4].0;
    let hip = j[0];
    for i in 0..n {
        let b = rest[i];
        if b.1 >= 0.99 {
            continue;
        }
        let p = out[i];
        let v = V(b.0 * 0.71, 0., b.2 + 0.013).normal();
        let t = q.cross(v) * 2.;
        let normal = V(
            v.0 + qw * t.0 + q.1 * t.2 - q.2 * t.1,
            0.,
            v.2 + qw * t.2 + q.0 * t.1 - q.1 * t.0,
        )
        .normal();
        let mut gap = (0.19 + normal.0 * (hip.0 - p.0) + normal.2 * (hip.2 - p.2)).max(0.);
        for c in [caps[3], caps[9]] {
            let u = ((p.1 - c.a.1) / if c.d.1 == 0. { -0.001 } else { c.d.1 }).clamp(0., 1.);
            let ctr = c.a + c.d * u;
            let r = 0.153 - 0.019 * u + (c.d.2.abs() * 0.15).min(0.06);
            gap = gap.max(r + normal.0 * (ctr.0 - p.0) + normal.2 * (ctr.2 - p.2));
        }
        out[i] = p + normal * (gap * smooth(0.99 - b.1, 0., 0.062));
    }
}
#[derive(Clone, Copy)]
#[repr(C)]
struct Node {
    p: V,
    last: V,
    goal: V,
    index: f64,
    v: f64,
}
const X: usize = 25;
#[no_mangle]
pub unsafe extern "C" fn drape(
    n: usize,
    pos: usize,
    grid: usize,
    links: usize,
    nlinks: usize,
    uv: usize,
    joints: usize,
    colliders: usize,
    init: bool,
    ticks: usize,
    speed: f64,
) {
    let out = slice::<V>(pos, n);
    let nodes = slice::<Node>(grid, 775);
    let edges = slice::<[f64; 4]>(links, nlinks);
    let weights = slice::<[f64; 6]>(uv, n);
    let j = slice::<V>(joints, 6);
    let caps = slice::<Cap>(colliders, 15);
    let hip = j[0];
    for a in nodes.iter_mut() {
        a.goal = out[a.index as usize];
        let t = smooth(a.v, 0.055, 0.4);
        a.goal.2 = mix(a.goal.2, a.goal.2.min(hip.2 - 0.285 - 0.08 * a.v), t);
        if init {
            a.p = a.goal;
            a.last = a.goal
        } else {
            a.p = a.p + j[5];
            a.last = a.last + j[5]
        }
    }
    let settle = if init { 14 } else { 0 };
    for it in 0..ticks + settle {
        for a in nodes.iter_mut() {
            if a.v == 0. {
                a.p = a.goal;
                a.last = a.goal;
                continue;
            }
            let v = (a.p - a.last) * 0.937;
            let len = v.len();
            a.last = a.p;
            a.p = a.p + v * (if len == 0. { 1. } else { 1. / len }) * len.min(0.045);
            a.p.1 -= 0.00272;
            if it >= settle {
                a.p.2 -= 0.0013 * speed * a.v
            }
            a.p = a.p.mix(a.goal, 0.03 + 0.36 * (1. - smooth(a.v, 0., 0.28)))
        }
        for _ in 0..4 {
            for &[s, e, len, k] in edges.iter() {
                let (s, e) = (s as usize, e as usize);
                let d = nodes[s].p - nodes[e].p;
                let shift = d * ((1. - len / d.len().max(0.0001)) * k);
                if s >= X {
                    nodes[s].p = nodes[s].p - shift
                }
                if e >= X {
                    nodes[e].p = nodes[e].p + shift
                }
            }
            for a in &mut nodes[X..] {
                a.p = project(a.p, caps);
                a.p.1 = a.p.1.max(0.02)
            }
        }
    }
    for i in 0..n {
        let [k, x, y, dx, dy, dz] = weights[i];
        let k = k as usize;
        let mut p = nodes[k]
            .p
            .mix(nodes[k + 1].p, x)
            .mix(nodes[k + X].p.mix(nodes[k + X + 1].p, x), y)
            + V(dx, dy, dz);
        if k >= X {
            p = project(p, caps)
        }
        if k < X {
            p = out[i]
        } else if k < 4 * X {
            p = project(p.mix(out[i], (1. - k as f64 / 100.) * 0.26), caps)
        }
        if k >= 4 * X {
            let h = hip.1 - p.1;
            let reach = |d: V| d.2 * (h / (-d.1).max(0.15)).clamp(0., 1.);
            let rear = hip.2 - 0.261
                + reach(caps[3].d).min(reach(caps[9].d)).min(0.) * smooth(h, -0.04, 0.25);
            p.2 = mix(p.2, p.2.min(rear), smooth(k as f64 / 25., 4., 11.))
        }
        if k >= X && k < 9 * X {
            for &u in &j[1..3] {
                let d = 0.157 * 0.157 - (p.0 - u.0).powi(2) - (p.2 - u.2).powi(2);
                if d > 0. && p.1 > u.1 - 0.032 {
                    p.1 = p.1.max(u.1 + d.sqrt())
                }
            }
        }
        out[i] = p
    }
}
#[no_mangle]
pub unsafe extern "C" fn normals(n: usize, points: usize, idx: usize, count: usize, normal: usize) {
    let p = slice::<V>(points, n);
    let ids = slice::<u32>(idx, count);
    let a = slice::<V>(normal, n);
    a.fill(V::default());
    for face in ids.chunks_exact(3) {
        let i = face[0] as usize;
        let j = face[1] as usize;
        let k = face[2] as usize;
        let v = (p[k] - p[j]).cross(p[i] - p[j]);
        a[i] = a[i] + v;
        a[j] = a[j] + v;
        a[k] = a[k] + v;
    }
    for x in a {
        *x = x.normal()
    }
}
