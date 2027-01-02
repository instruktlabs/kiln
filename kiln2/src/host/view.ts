import { fork } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createReadStream, lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { createServer } from 'node:http';
import { basename, join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Kiln · Model library</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
*{box-sizing:border-box}body{margin:0;background:#f3efe8;color:#302b24;font:16px/1.4 system-ui,sans-serif;display:grid;grid-template-columns:minmax(17rem,26vw) 1fr;height:100dvh}
aside{padding:20px;overflow:auto}h1{font-size:24px;margin:0 0 18px}button,input,select{padding:10px;font:inherit;color:inherit;border:1px solid #bdb5a8;background:#faf7ef;border-radius:5px;max-width:100%}input,nav button{width:100%}nav button{display:block;background:transparent;border:0;text-align:left;overflow-wrap:anywhere;margin-top:6px}
button{cursor:pointer}nav button[aria-current=true]{background:#392d24;color:#fff}
main{min-height:0;min-width:0;position:relative}canvas{width:100%;height:100%;display:block}footer{position:absolute;bottom:16px;left:16px;right:16px;display:flex;align-items:center;gap:8px;flex-wrap:wrap}output{padding:6px;background:#faf7ef;border-radius:4px}
@media(max-width:700px){body{grid-template-columns:1fr;grid-template-rows:32dvh 1fr}aside{padding:12px}h1{margin-bottom:8px}}
</style></head><body><aside><h1>Kiln 2.0</h1><input type="search" placeholder="Find a model or revision" aria-label="Find a model or revision"><nav></nav></aside>
<main><canvas aria-label="Drag to orbit the model and scroll to zoom"></canvas><footer><button>Reset view</button><select aria-label="Animation" hidden></select><output>Choose a GLB</output></footer></main>
<script src="viewer.js" type="module"></script></body></html>`;
function models(root: string) {
  const result = new Map<string, { name: string; href: string; changed: number; path: string }>();
  function scan(path: string, name: string) {
    const st = lstatSync(path, { throwIfNoEntry: false });
    if (!st || st.isSymbolicLink()) return;
    if (st.isDirectory()) {
      for (const entry of readdirSync(path)) {
        if (entry === 'node_modules' || (entry.startsWith('.') && entry !== '.kiln')) continue;
        scan(join(path, entry), name ? name + '/' + entry : entry);
      }
    } else if (st.isFile() && name.toLowerCase().endsWith('.glb')) {
      const href = 'file/' + encodeURIComponent(name);
      result.set(href, { name, href, changed: st.mtimeMs, path });
    }
  }
  scan(root, lstatSync(root).isDirectory() ? '' : basename(root));
  return result;
}

export async function openView(input: string, idle = 300000) {
  const root = realpathSync(resolve(input));
  if (!lstatSync(root).isDirectory() && !root.toLowerCase().endsWith('.glb'))
    throw Error('Choose a folder or GLB.');
  let index = models(root),
    url = '',
    timer: ReturnType<typeof setTimeout>;
  const base = '/' + randomUUID() + '/';
  const server = createServer((req, res) => {
    const fail = (status: number) => {
      res.writeHead(status);
      res.end();
    };
    const origin = new URL(url).origin;
    if (
      req.headers.host !== new URL(url).host ||
      (req.headers.origin && req.headers.origin !== origin) ||
      req.method !== 'GET'
    )
      return fail(403);
    if (!req.url?.startsWith(base)) return fail(404);
    timer.refresh();
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' blob: data:; frame-ancestors 'none'",
    );
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const name = req.url.slice(base.length);
    try {
      if (!name) {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.end(html);
      }
      if (name === 'viewer.js') {
        res.setHeader('Content-Type', 'text/javascript');
        return res.end(readFileSync(new URL('../viewer.js', import.meta.url)));
      }
      if (name === 'models') {
        index = models(root);
        res.setHeader('Content-Type', 'application/json');
        return res.end(
          JSON.stringify(
            Array.from(index.values(), ({ name, href, changed }) => ({ name, href, changed })),
          ),
        );
      }
      const item = index.get(name);
      if (!item || !lstatSync(item.path).isFile() || realpathSync(item.path) !== item.path)
        return fail(404);
      res.setHeader('Content-Type', 'model/gltf-binary');
      void pipeline(createReadStream(item.path), res).catch(() => res.destroy());
    } catch {
      return fail(404);
    }
  });
  const stop = () => {
    clearTimeout(timer);
    server.close();
    server.closeAllConnections();
  };
  await new Promise<void>((done, fail) => {
    server.once('error', fail);
    server.listen(0, '127.0.0.1', done);
  });
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw Error('Viewer failed to start.');
  url = 'http://127.0.0.1:' + addr.port + base;
  timer = setTimeout(stop, idle);
  return { url, stop };
}

export async function launchView(input: string) {
  const child = fork(fileURLToPath(new URL('./viewer-child.js', import.meta.url)), [resolve(input)], {
    windowsHide: true,
    detached: true,
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
  });
  const result = await new Promise<{ url?: string; error?: string }>((ok, fail) => {
    child.once('error', fail);
    child.once('exit', () => fail(Error('Viewer exited during startup.')));
    child.once('message', ok);
  });
  if (child.connected) child.disconnect();
  child.unref();
  if (!result.url) throw Error(result.error ?? 'Viewer failed to start.');
  return result.url;
}
