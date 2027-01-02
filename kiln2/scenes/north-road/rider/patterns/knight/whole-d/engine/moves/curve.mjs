// A curve through the rows of a clip. Keys are { t, v: [numbers], how }. It passes a row without a halt where a number goes on the
// same way, rests where it turns back or is held, and never goes beyond what was written.
/** Speed at a row between two stretches with the average speeds a and b that last h and k seconds: 0 at a turning point, else their weighted harmonic mean. */
const through = (a, b, h, k) => (a * b <= 0 ? 0 : (3 * (h + k)) / ((2 * k + h) / a + (k + 2 * h) / b));
const FAST = 2; // a blow arrives with twice the average speed of its way: that is an even push from rest
const RUNS = 3; // and runs out over the next row with at most three times the average speed there: faster, and it would swing beyond it

/** With which speed it goes through a row that it only passes: as said, or twice its average speed so far, and along the line from the row before to the one after. */
const pass = (k, p, q) => {
  if (Array.isArray(k.speed)) return k.speed;
  const n = Math.min(3, k.v.length),
    from = p ?? k,
    to = q ?? k,
    way = Array.from({ length: n }, (_, c) => to.v[c] - from.v[c]),
    l = Math.hypot(...way) || 1,
    fast =
      k.speed ??
      (p ? (FAST * Math.hypot(...k.v.slice(0, n).map((x, c) => x - p.v[c]))) / (k.t - p.t) : 0);
  return way.map((x) => (x / l) * fast);
};

/** Directions go along the arc between two of them, and as fast as a place would: turned number by number they rush through the middle. */
const ROOM = Math.PI / 180,
  dir = (v, g) => {
    const d = v.slice(g, g + 3),
      l = Math.hypot(...d);
    return l < 1e-9 ? undefined : d.map((x) => x / l);
  };
const arc = (a, b) => Math.acos(Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
const toward = (a, b) => {
  const c = a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    t = b.map((x, i) => x - c * a[i]),
    l = Math.hypot(...t) || 1;
  return t.map((x) => x / l);
};
const onArc = (a, b, p) => {
  const w = arc(a, b);
  if (w < 1e-4) return b;
  const s = Math.sin(w);
  return a.map((x, i) => (Math.sin((1 - p) * w) * x + Math.sin(p * w) * b[i]) / s);
};

/** `round`: { long, adds } for a clip that repeats: how many seconds one round takes, and what each number gains in it. `ways`: where among the numbers a direction begins. */
export function curve(keys, round, ways = []) {
  const K = [...keys].sort((a, b) => a.t - b.t),
    n = K.length,
    size = K[0].v.length;
  if (n === 1 && !round) return () => K[0].v;
  const next = (i) =>
    i < n - 1
      ? K[i + 1]
      : round && {
          t: K[0].t + round.long,
          v: K[0].v.map((v, c) => v + (round.adds?.[c] ?? 0)),
          how: K[0].how,
        };
  const before = (i) =>
    i
      ? K[i - 1]
      : round && { t: K[n - 1].t - round.long, v: K[n - 1].v.map((v, c) => v - (round.adds?.[c] ?? 0)) };
  // the speed with which each number comes into a row, and with which it leaves it
  const speeds = K.map((k, i) => {
    const p = before(i),
      q = next(i),
      into = new Array(size).fill(0),
      out = new Array(size).fill(0);
    for (let c = 0; c < size; c++) {
      const a = p && (k.v[c] - p.v[c]) / (k.t - p.t),
        b = q && (q.v[c] - k.v[c]) / (q.t - k.t);
      if (p && q) into[c] = out[c] = through(a, b, k.t - p.t, q.t - k.t);
      if (k.how === 'passes') {
        const s = pass(k, p, q);
        if (c < s.length) {
          into[c] = out[c] = s[c];
          continue;
        }
        if (p) {
          into[c] = FAST * a;
          out[c] = q && a * b > 0 ? Math.sign(a) * Math.min(FAST * Math.abs(a), RUNS * Math.abs(b)) : 0;
        }
      }
      if (k.how === 'hits' && p) {
        into[c] = FAST * a;
        out[c] = q && a * b > 0 ? Math.sign(a) * Math.min(FAST * Math.abs(a), RUNS * Math.abs(b)) : 0;
      }
      if (c === 1 && k.lands && p) into[c] = FAST * a;
      if (c === 1 && k.leaves && q) out[c] = FAST * b;
      if (c === 1 && q?.lands && Math.abs(out[c]) > Math.abs(b)) out[c] = b;
      if (c === 1 && p?.leaves && Math.abs(into[c]) > Math.abs(a)) into[c] = a;
      if (q?.how === 'hits' && Math.abs(out[c]) > Math.abs(b)) out[c] = b; // then the two speeds together still do not pass the row
      if (q?.how === 'flung') {
        out[c] = FAST * b;
        if (k.how !== 'hits') into[c] = 0;
      }
    }
    return { into, out };
  });
  const turning = ways.map((g) =>
    K.map((k, i) => {
      const p = before(i),
        q = next(i),
        me = dir(k.v, g),
        A = me && p && dir(p.v, g),
        B = me && q && dir(q.v, g),
        a = A ? arc(A, me) / (k.t - p.t) : 0,
        b = B ? arc(me, B) / (q.t - k.t) : 0;
      const same =
          A && B && a > ROOM && b > ROOM
            ? Math.max(0, -toward(me, A).reduce((t, x, c) => t + x * toward(me, B)[c], 0))
            : 0,
        go = same && through(a, b, k.t - p.t, q.t - k.t) * same;
      const on =
        A && B && b > ROOM
          ? Math.max(0, -toward(me, A).reduce((t, x, c) => t + x * toward(me, B)[c], 0))
          : 0; // how far it goes on the same way after a blow
      return {
        into: k.how === 'hits' || k.how === 'passes' ? FAST * a : q?.how === 'flung' ? 0 : go,
        out:
          q?.how === 'flung'
            ? FAST * b
            : k.how === 'hits' || k.how === 'passes'
              ? Math.min(FAST * a * on, RUNS * b)
              : q?.how === 'hits'
                ? Math.min(go, b)
                : go,
      };
    }),
  );
  return (time) => {
    let t = time,
      lap = 0;
    if (round) {
      lap = Math.floor((time - K[0].t) / round.long);
      t = time - lap * round.long;
    }
    const more = (v) => (lap ? v.map((x, c) => x + lap * (round.adds?.[c] ?? 0)) : v);
    if (t <= K[0].t) return more(K[0].v);
    if (!round && t >= K[n - 1].t) return K[n - 1].v;
    let i = 0;
    while (i < n - 1 && t >= K[i + 1].t) i++;
    const a = K[i],
      b = next(i),
      s = b.t - a.t,
      u = (t - a.t) / s,
      u2 = u * u,
      u3 = u2 * u,
      go = speeds[i].out,
      come = speeds[(i + 1) % n].into;
    const v = a.v.map(
      (v, c) =>
        (2 * u3 - 3 * u2 + 1) * v +
        (u3 - 2 * u2 + u) * s * go[c] +
        (3 * u2 - 2 * u3) * b.v[c] +
        (u3 - u2) * s * come[c],
    );
    ways.forEach((g, w) => {
      const A = dir(a.v, g),
        B = dir(b.v, g),
        W = A && B && arc(A, B),
        d = !A
          ? B
          : !B
            ? A
            : W < 1e-4
              ? B
              : onArc(
                  A,
                  B,
                  (u3 - 2 * u2 + u) * s * (turning[w][i].out / W) +
                    (3 * u2 - 2 * u3) +
                    (u3 - u2) * s * (turning[w][(i + 1) % n].into / W),
                );
      if (d) for (let c = 0; c < 3; c++) v[g + c] = d[c];
    });
    return more(v);
  };
}
