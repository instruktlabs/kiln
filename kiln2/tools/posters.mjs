import { createReadStream, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild-wasm';
import { bakeTimeout, captureCode, inChrome } from './chrome.mjs';
import { packKnight } from './knight-gallery.mjs';

const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.glb': 'model/gltf-binary',
  '.json': 'application/json',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.wasm': 'application/wasm',
  '.bin': 'application/octet-stream',
};
export function servedFile(url) {
  let path;
  try {
    path = decodeURIComponent(url.split('?')[0]);
  } catch {
    return null;
  }
  if (path === '/') return 'index.html';
  if (!/^\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.[a-z]+$/.test(path) || !types[extname(path)])
    return null;
  return path.slice(1);
}
// Only the loopback capture page uses this hook. The normal page starts its
// animation loop in the same task as it exposes game. Stop at the microtask
// boundary, before Chrome can advance the scene by a timing-dependent frame.
export function freezeAtStart(target) {
  Object.defineProperty(target, 'game', {
    configurable: true,
    set(game) {
      Object.defineProperty(target, 'game', { value: game, writable: true, configurable: true });
      target.readyForPoster = Promise.resolve().then(() => game.renderer.setAnimationLoop(null));
    },
  });
}

function serve(page) {
  return (req, res) => {
    const file = servedFile(req.url);
    if (file === 'index.html') {
      const html = readFileSync(join(page, file), 'utf8');
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(
        html.replace('</head>', '<script>(' + freezeAtStart.toString() + ')(window)</script></head>'),
      );
      return;
    }
    if (file === 'stage.html') {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end('<!doctype html><body>');
      return;
    }
    if (file === 'road-poster.webp' && !statSync(join(page, file), { throwIfNoEntry: false })) {
      res.writeHead(204);
      res.end();
      return;
    }
    const path = file && join(page, file);
    if (!path || !statSync(path, { throwIfNoEntry: false })?.isFile()) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.setHeader('Content-Type', types[extname(path)]);
    createReadStream(path).pipe(res);
  };
}
function keep(page, name, url) {
  if (!url?.startsWith('data:image/webp;base64,')) throw Error('Missing WebP for ' + name);
  const bytes = Buffer.from(url.split(',')[1], 'base64');
  if (bytes.length < 2048) throw Error('Empty picture of ' + name);
  writeFileSync(join(page, name + '.webp'), bytes);
}
export async function posters(page) {
  const timeout = bakeTimeout(55000);
  const data = await inChrome(
    captureCode(process.env),
    `(async()=>{
 for(let i=0;i<${(timeout - 15000) / 100}&&!window.game;i++)await new Promise(done=>setTimeout(done,100));
 if(!window.game)throw Error(document.body.innerText.slice(-300));
 if(!window.readyForPoster)throw Error('Missing capture hook');
 await window.readyForPoster;
 const {renderer,draw,step,view}=game;
 view(.095,.1,7.6);
 for(let i=0;i<12;i++)step(1/60);
 draw();
 return (await snapshot(renderer)).toDataURL('image/webp',.89);
 })()`,
    { serve: serve(page), width: 1600, height: 900, timeout },
  );
  keep(page, 'road', data);
  keep(page, 'road-poster', data);
}

export async function gallery(media, page, meshes) {
  const { company } = await import('./company.mjs');
  const subjects = ['knight', 'oak', 'castle', 'buggy', 'zombies'];
  const files = ['knight-full.glb', 'oaks/0-0.glb', 'castle/rookhaven.glb', 'buggy/buggy-web.glb'];
  for (const [i, subject] of subjects.entries()) {
    let bytes = i < files.length ? readFileSync(join(media, files[i])) : await company(media, meshes[0]);
    if (subject === 'knight') bytes = await packKnight(bytes);
    if (!bytes.length || bytes.length > 15000000) throw Error('Gallery size limit for ' + subject);
    writeFileSync(join(page, subject + '.glb'), bytes);
  }
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL('showcase.js', import.meta.url))],
    bundle: true,
    minify: true,
    format: 'iife',
    globalName: 'showcase',
    write: false,
    platform: 'browser',
  });
  const photos = await inChrome(
    outputFiles[0].text,
    'showcase.photos(' + JSON.stringify(subjects) + ')',
    { serve: serve(page), route: '/stage.html', timeout: bakeTimeout(60000) },
  );
  for (const name of subjects) keep(page, name, photos[name]);
}
