export function meter(renderer, env) {
  const info = renderer.info;
  info.autoReset = false;
  const tag = document.createElement('div');
  tag.id = 'meter';
  tag.style =
    'position:fixed;right:2vw;color:#fff8dd;background:#191c17ba;padding:6px 10px;border-radius:3px;font:12px monospace;pointer-events:none';
  document.body.appendChild(tag);
  let show = true;
  addEventListener('keydown', (e) => {
    if (e.code === 'KeyP' && !e.repeat) {
      show = !show;
      tag.hidden = !show;
    }
  });
  let last = 0,
    ms = 0,
    n = 0,
    values = {},
    list = [];
  const adapter = renderer.backend.device?.adapterInfo;
  function tick(at, physics, submit) {
    const elapsed = at - last;
    last = at;
    if (!(elapsed > 0 && elapsed < 1000)) return;
    list.push([elapsed, physics, submit]);
    if (list.length > 1800) list.shift();
    ms += elapsed;
    n++;
    if (ms < 650) return;
    const crowd = env.crowd?.stats(),
      levels = crowd?.levels;
    const indirect = crowd
      ? crowd.triangles + levels[0] * (env.crowd.meshes[0].geometry.index.count / 3)
      : 0;
    const raw =
      env.crowd?.resources.reduce((n, b, i) => n + ([3, 4, 5].includes(i) ? 0 : b.size), 0) ?? 0;
    values = {
      fps: (1000 * n) / ms,
      ms: ms / n,
      draws: info.render.drawCalls + (crowd ? 5 : 0),
      triangles: info.render.triangles + indirect,
      rendererMiB: (info.memory.total + raw) / 1048576,
      wood: env.ctx.wood?.stats(),
      crowd,
      vendor: adapter?.vendor,
      architecture: adapter?.architecture,
    };
    tag.textContent = `${values.fps.toFixed(1)} fps  ${values.ms.toFixed(1)} ms   ${values.draws} draws   ${(values.triangles / 1000000).toFixed(2)}M tri   ${Math.round(values.rendererMiB)} MiB`;
    ms = n = 0;
  }
  function read(reset = false) {
    const a = list.map((t) => t[0]).sort((a, b) => a - b);
    const avg = (i) => list.reduce((s, t) => s + t[i], 0) / list.length;
    const result = {
      ...values,
      frames: a.length,
      meanFPS: 1000 / avg(0),
      p50: a[a.length >> 1],
      p95: a[Math.floor(0.95 * a.length)],
      physics: avg(1),
      submit: avg(2),
    };
    if (reset) list = [];
    return result;
  }
  return { read, tick };
}
