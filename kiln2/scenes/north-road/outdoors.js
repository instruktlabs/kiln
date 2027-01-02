// Sun, sky, ground and far hills, reckoned here: no pictures to load. Used by the page and by tools/picture.mjs, so both show him in the same light.
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)),
  step = (a, b, v) => {
    const t = clamp((v - a) / (b - a));
    return t * t * (3 - 2 * t);
  },
  mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
function noiseOf(seed) {
  const r = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    },
    layers = [4, 9, 21, 47, 101, 211, 430].map((k) => ({
      k,
      a: Float32Array.from({ length: k * k }, r),
    }));
  const one = ({ k, a }, x, y) => {
    const u = x * k,
      v = y * k,
      i = Math.floor(u),
      j = Math.floor(v),
      s = (t) => t * t * (3 - 2 * t),
      fx = s(u - i),
      fy = s(v - j),
      q = (p, o) => a[(((o % k) + k) % k) * k + (((p % k) + k) % k)];
    return (
      (q(i, j) * (1 - fx) + q(i + 1, j) * fx) * (1 - fy) +
      (q(i, j + 1) * (1 - fx) + q(i + 1, j + 1) * fx) * fy
    );
  };
  return (x, y, from, to, fall = 0.62) => {
    let s = 0,
      w = 0;
    for (let o = from; o < to; o++) {
      const g = fall ** (o - from);
      s += g * one(layers[o], x, y);
      w += g;
    }
    return s / w;
  };
}
/** The sky as a picture all the way round, with the ground below it as steel sees it. Light, not colours: 1 is a white wall in the shade. */
export function skyPicture(THREE, sun, W = 1024, H = 512) {
  const n = noiseOf(31),
    d = new Float32Array(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const a = ((x + 0.5) / W - 0.5) * 2 * Math.PI,
        e = ((y + 0.5) / H - 0.5) * Math.PI,
        p = [Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)],
        s = Math.max(0, p[0] * sun.x + p[1] * sun.y + p[2] * sun.z);
      let c;
      if (p[1] < 0) {
        const k = 0.05 / (0.06 - p[1]),
          g = step(0.44, 0.58, n(p[0] * k * 2.2 + 0.5, p[2] * k * 2.2 + 0.5, 1, 5)),
          b = 0.6 + 0.9 * n(p[0] * k * 3 + 0.2, p[2] * k * 3 + 0.7, 2, 6);
        c = mix(
          [0.5, 0.49, 0.43],
          mix([0.33, 0.25, 0.16], [0.19, 0.21, 0.08], g).map((v) => v * b),
          step(0, -0.14, p[1]),
        );
      } else {
        c = mix([0.86, 0.9, 0.93], [0.17, 0.33, 0.66], step(-0.25, 0.85, Math.sqrt(p[1])));
        const k = 1 / (p[1] + 0.14),
          v = n(p[0] * k * 0.09 + 0.5, p[2] * k * 0.09 + 0.5, 1, 6, 0.55),
          cloud = step(0.5, 0.68, v) * step(0.0, 0.16, p[1]) * 0.85;
        c = mix(c, mix([1.08, 1.05, 1.0], [0.66, 0.69, 0.74], step(0.62, 0.8, v)), cloud);
      }
      c = c.map((v, i) => v + [1.5, 1.2, 0.8][i] * (0.28 * s ** 8 + 0.5 * s ** 60));
      d.set([...c, 1], (y * W + x) * 4);
    }
  const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat, THREE.FloatType);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.LinearSRGBColorSpace;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.wrapS = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}
/** Trodden earth with grass in it, and three rows of hills in the haze. */
export function land(THREE, N = 1024) {
  const n = noiseOf(7),
    h = new Float32Array(N * N),
    C = new Uint8Array(N * N * 4),
    B = new Uint8Array(N * N * 4),
    out = new THREE.Group();
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const u = x / N,
        v = y / N,
        f = n(u, v, 3, 7),
        g = step(0.46, 0.6, n(u, v, 0, 4)) * 0.8,
        s = Math.max(0, n(u, v, 4, 7) - 0.57) * 5;
      h[y * N + x] = f * 0.7 + s * 0.5 + g * 0.5 * f;
      const k = 0.5 + 0.85 * f + 0.25 * s;
      C.set(
        [...mix([150, 122, 86], [104, 112, 54], g).map((c) => Math.min(255, c * k)), 255],
        (y * N + x) * 4,
      );
    }
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const q = (i, j) => h[((j + N) % N) * N + ((i + N) % N)],
        dx = (q(x - 1, y) - q(x + 1, y)) * 2.6,
        dy = (q(x, y - 1) - q(x, y + 1)) * 2.6,
        l = Math.hypot(dx, dy, 1);
      B.set([(dx / l) * 127 + 128, (dy / l) * 127 + 128, (1 / l) * 127 + 128, 255], (y * N + x) * 4);
    }
  const map = (d, color) => {
    const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(70, 70);
    t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = 16;
    t.needsUpdate = true;
    return t;
  };
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(300, 300).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: map(C, true), normalMap: map(B), roughness: 1 }),
  );
  ground.receiveShadow = true;
  out.add(ground);
  for (const [r, high, color, at] of [
    [75, 1.5, '#9da88f', 0.1],
    [110, 4.2, '#aebbb9', 0.4],
    [148, 9, '#bcc7cf', 0.7],
  ]) {
    const P = [],
      I = [],
      M = 1440;
    for (let i = 0; i <= M; i++) {
      const a = (i / M) * 2 * Math.PI,
        u = i / M,
        y = high * (0.25 + 1.1 * n(u, at, 1, 4)) + (at < 0.2 ? 0.9 * n(u * 6, at, 3, 6) : 0);
      P.push(r * Math.cos(a), -1, r * Math.sin(a), r * Math.cos(a), y, r * Math.sin(a));
      if (i < M) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setIndex(I);
    const m = new THREE.Mesh(
      g,
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, fog: false }),
    );
    m.name = 'hills';
    out.add(m);
  }
  return out;
}
/** The sun as a lamp with a soft shadow round him. */
export function sunLamp(THREE) {
  const l = new THREE.DirectionalLight('#ffe2b8', 4.6);
  l.castShadow = true;
  Object.assign(l.shadow.camera, { left: -1.7, right: 1.7, top: 1.7, bottom: -1.7, near: 0.5, far: 14 });
  l.shadow.mapSize.set(4096, 4096);
  l.shadow.radius = 5;
  l.shadow.normalBias = 0.008;
  l.shadow.bias = -0.0004;
  l.target.position.set(0, 0.9, 0);
  return l;
}
export const ENV = 0.62,
  EXPOSURE = 1,
  HAZE = ['#c3ccd2', 16, 170];
