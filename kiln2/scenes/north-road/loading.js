import { Cache, LoadingManager } from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

import { useLevels } from './oak-view.mjs';

// Each age of the oak shares its maps across all requested meshes.
export async function loadModels(report) {
  const base = new URL('./web/', import.meta.url);
  const result = await fetch(new URL('sizes.json', base));
  if (!result.ok) throw Error('Could not load the model list.');
  const params = new URLSearchParams(location.search);
  const levels = useLevels(location.search);
  const items = (await result.json())
    .filter((x) => !/^\d-3\.glb$/.test(x.file))
    .filter((x) => levels || !/^\d-[12]\.glb$/.test(x.file))
    .filter(
      ({ file }) =>
        file === 'knight-full.glb' ||
        (!params.has('field') &&
          ((!params.has('simple') && !params.has('bare')) ||
            (!file.startsWith('oak-') && !/^\d/.test(file)))),
    );
  const total = items.reduce((n, m) => n + m.packed, 0);
  let loaded = 0,
    ready = 0;
  const shared = new Map(),
    models = new Map();
  const url = (f) =>
    f === 'buggy-web.glb' ? new URL(`./buggy/${f}`, import.meta.url) : new URL(f, base);
  const manager = new LoadingManager().setURLModifier((u) => shared.get(u) ?? u);
  const loader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
  Cache.enabled = true;
  const stop = new AbortController();
  async function transfer({ file, packed }) {
    const r = await fetch(url(file), { signal: stop.signal }).catch((cause) => {
      throw Error(`Could not load ${file}`, { cause });
    });
    if (!r.ok) throw Error(`Could not load ${file}`);
    const reader = r.body.getReader(),
      bytes = new Uint8Array(packed);
    let off = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes.set(value, off);
      off += value.length;
      loaded += value.length;
      report(
        `Loading models · ${Math.floor(loaded / 1e6)} / ${Math.ceil(total / 1e6)} MB`,
        5 + (69 * loaded) / total,
      );
    }
    if (off !== packed) throw Error(`Incomplete file ${file}`);
    return bytes;
  }
  const maps = items.filter((x) => x.file.endsWith('.png'));
  const entries = items.filter((x) => x.file.endsWith('.glb'));
  // Queue maps before the dependent models. A single pool caps all transfers.
  const next = [...maps, ...entries].values();
  const pending = new Map();
  for (const item of maps) pending.set(item.file, Promise.withResolvers());
  const images = Promise.all([...pending.values()].map((p) => p.promise));
  stop.signal.addEventListener(
    'abort',
    () => {
      for (const p of pending.values()) p.resolve();
    },
    { once: true },
  );
  async function take() {
    for (const item of next) {
      const data = await transfer(item);
      if (item.file.endsWith('.png')) {
        shared.set(url(item.file).href, URL.createObjectURL(new Blob([data], { type: 'image/png' })));
        pending.get(item.file).resolve();
        continue;
      }
      if (/^\d|^knight-/.test(item.file)) await images;
      stop.signal.throwIfAborted();
      const model = await loader.parseAsync(data.buffer, base.href);
      models.set(item.file, model);
      ready++;
      if (loaded === total)
        report(`Unpacking models · ${ready} / ${entries.length}`, 74 + (8 * ready) / entries.length);
    }
  }
  const workers = [MeshoptDecoder.ready, ...Array.from({ length: 4 }, take)];
  try {
    await Promise.all(workers);
  } catch (err) {
    stop.abort();
    await Promise.allSettled(workers);
    throw err;
  } finally {
    for (const blob of shared.values()) URL.revokeObjectURL(blob);
    Cache.clear();
    Cache.enabled = false;
  }
  performance.mark('modelsReady');
  return {
    size: loaded,
    get(file) {
      const model = models.get(file);
      if (!model) throw Error(`Missing ${file}`);
      models.delete(file);
      return model;
    },
  };
}
