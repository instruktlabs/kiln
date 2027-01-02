import { expect, test } from 'bun:test';
import { readFileSync, mkdirSync, mkdtempSync, writeFileSync, rmSync, truncateSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { browseGallery } from '../src/lib/gallery-browse';
const source = (path: string) => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8');

test('Both shelves keep their featured order and generation intersects with category, pack and search', () => {
  const base = { category: 'Vehicles', addedOn: '', tags: ['wheel'] };
  const old = { ...base, packs: ['vehicles'], name: 'Car', href: '/gallery/sedan/', verified: true };
  const modern = ['Knight', 'Buggy', 'Oak', 'Castle', 'Zombies'].map((name) => ({
    ...base, packs: ['north-road'], name, href: '/gallery/kiln-2/' + name.toLowerCase() + '/', generation: '2',
    category: name === 'Buggy' ? 'Vehicles' : 'Other',
  }));
  const all = [old, ...modern];
  expect(browseGallery(all)).toEqual([...modern, old]);
  expect(browseGallery(all, { made: '1', query: 'wheel' })).toEqual([old]);
  expect(browseGallery(all, { made: '2', category: 'Vehicles' })).toEqual([modern[1]]);
  expect(browseGallery(all, { made: '1', pack: 'north-road' })).toEqual([]);
  expect(browseGallery(all, { made: '2', sort: 'az' })[0]?.name).toBe('Buggy');
});

test('Legacy instructions pin package and MCP launchers without corrupting imports or existing pins', async () => {
  const { legacyCommands } = await import('../src/lib/kiln-versions');
  expect(legacyCommands('npm install @instruktlabs/kiln\nnpm install -g @instruktlabs/kiln\nnpx @instruktlabs/kiln mcp')).toBe(
    'npm install @instruktlabs/kiln@1\nnpm install -g @instruktlabs/kiln@1\nnpx -y @instruktlabs/kiln@1 mcp',
  );
  const preserve = 'npm install @instruktlabs/kiln@1\nimport "@instruktlabs/kiln/mcp"';
  expect(legacyCommands(preserve)).toBe(preserve);
});

test('Source is available even with no media, and a missing program or oversized GLB cannot masquerade as ready', async () => {
  const { readExample, northRoad } = await import('../src/lib/north-road');
  expect(northRoad.map((m) => m.slug)).toEqual(['knight', 'buggy', 'oak', 'castle', 'zombies']);
  const example = readExample(northRoad[0]!, new URL('../fixtures-missing/', import.meta.url).pathname);
  expect(example.files).toEqual([]);
  expect(example.glb).toBeUndefined();
  expect(example.poster).toBeUndefined();
  expect(example.issues).toEqual(expect.arrayContaining(['knight.js', 'knight.webp', 'knight.glb']));
});

test('Only North Road permits required Meshopt with an explicit importer note', async () => {
  const { isAssetPageRoute, engineNoteErrors } = await import('./engine-note.mjs');
  const path = '/gallery/kiln-2/knight/';
  expect(isAssetPageRoute(path)).toBe(true);
  expect(isAssetPageRoute('/gallery/kiln-2/')).toBe(false);
  const note = 'glTF 2.0 PBR metallic-roughness Review Neutral ACES Linear';
  const check = (route: string, text: string, extension = 'EXT_meshopt_compression') =>
    engineNoteErrors({
      pages: new Map([[route, { engineNotes: [text] }]]),
      facts: new Map([[route, { version: '2.0', extensionsUsed: [extension], extensionsRequired: [extension] }]]),
    });
  const declared = note + ' Requires EXT_meshopt_compression.';
  expect(check(path, declared)).toEqual([]);
  expect(check(path, note + ' Optional EXT_meshopt_compression.').length).toBeGreaterThan(0);
  expect(check('/gallery/sedan/', declared).length).toBeGreaterThan(0);
  expect(check(path, declared, 'unavailable').length).toBeGreaterThan(0);
});

test('Stable onboarding introduces compatibility first and links the original route', () => {
  const start = source('pages/docs/kiln-2.astro');
  expect(start.indexOf('<Compatibility')).toBeGreaterThan(0);
  expect(start.indexOf('<Compatibility')).toBeLessThan(start.indexOf('<Content'));
  expect(source('layouts/BaseLayout.astro')).toContain('href="/docs/kiln-2/"');
  expect(source('pages/gallery/kiln-2/[slug].astro')).toContain('<AssetViewer');
  expect(source('pages/gallery/index.astro')).toContain('id="made-filter"');
  expect(source('pages/index.astro')).toContain('<NorthRoad');
});

test('The editor is an isolated document and the launch page checks its own canonical URL', async () => {
  const { isEmbeddedDocument, isGameDocument, gameDocumentErrors, inspectHtml } = await import('./static-validation-core.mjs');
  expect(isEmbeddedDocument('/north-road/editor.html')).toBe(true);
  expect(isGameDocument('/north-road/')).toBe(true);
  const html = '<html lang="en"><title>North Road</title><meta name="description" content="Play"><meta name="robots" content="noindex, nofollow"><link rel="canonical" href="https://kilnstudio.tools/north-road/"></html>';
  expect(gameDocumentErrors(inspectHtml(html), '/north-road/')).toEqual([]);
  expect(gameDocumentErrors(inspectHtml(html), '/play/h-7/')).toHaveLength(1);
});

test('An offline model retains all its program files, reports missing imports and refuses oversize downloads', async () => {
  const { readExample, northRoad } = await import('../src/lib/north-road');
  const root = mkdtempSync(join(tmpdir(), 'kiln-two-site-'));
  try {
    const site = join(root, 'site');
    const dir = join(site, 'public/north-road');
    const program = join(root,'kiln2/scenes/north-road/rider/patterns/knight/whole-d/knight');
    mkdirSync(dir,{recursive:true});
    mkdirSync(program,{recursive:true});
    writeFileSync(join(program,'knight.js'),"import { walk } from './walk.js';");
    writeFileSync(join(program,'arm.js'),'export function arm() {}');
    const item = readExample(northRoad[0]!, site);
    expect(item.files.map(f => f.name)).toEqual(['knight.js','arm.js']);
    expect(item.issues).toContain('walk.js');
    const model = join(dir,'knight.glb');
    writeFileSync(model,'');
    truncateSync(model,15_000_001);
    expect(() => readExample(northRoad[0]!, site)).toThrow('15 MB');
  } finally {
    rmSync(root, {recursive:true, force:true});
  }
});

test('A production build regenerates the scene and refuses incomplete media before replacing the last build', async () => {
  const { inspectRoad } = await import('./stage-road.mjs');
  const root = mkdtempSync(join(tmpdir(), 'kiln-stage-'));
  try {
    expect(() => inspectRoad(root)).toThrow('index.html');
    for (const name of ['index.html', 'editor.html', 'road.webp', 'road-poster.webp', 'road.js', 'pose.wasm', 'licenses.txt', 'controls.css']) writeFileSync(join(root,name),name);
    for (const slug of ['knight','buggy','oak','castle','zombies']) {
      writeFileSync(join(root,slug+'.glb'),'glTF');
      writeFileSync(join(root,slug+'.webp'),'card');
    }
    const entries = inspectRoad(root);
    expect(entries.find((file: {path: string}) => file.path === 'castle.glb')?.sha256).toHaveLength(64);
    truncateSync(join(root,'oak.glb'), 15_000_001);
    expect(() => inspectRoad(root)).toThrow('oak.glb');
    expect(JSON.parse(readFileSync('package.json','utf8')).scripts.build).toContain('stage-road.mjs');
  } finally {
    rmSync(root, {recursive:true, force:true});
  }
});

test('North Road opens at a real pose while archive viewers start at rest',async()=>{const {openingClip}=await import('../src/components/viewer-draws');for(const name of ['knight','buggy','zombies'])expect(openingClip('/north-road/'+name+'.glb')).toBe(0);for(const url of ['/north-road/oak.glb','/north-road/castle.glb','/archive/knight.glb'])expect(openingClip(url)).toBe(-1);});

test('Source HTML is readable without running its development imports',async()=>{
  const path = '/asset-demos/cabin-woods-psx-horror/scene-source/game.html';
  const headers = readFileSync('public/_headers','utf8').replaceAll('\r\n','\n');
  expect(headers).toContain(path+'\n  Content-Type: text/plain; charset=utf-8\n  X-Robots-Tag: noindex');
  const { sourceDocument } = await import('./source-document.mjs');
  expect(sourceDocument(path+'?raw')).toBe(path);
  for (const other of [path.replace('scene-source','web'),path+'/../../x', '/game.html'])expect(sourceDocument(other)).toBeUndefined();
  expect(JSON.parse(readFileSync('package.json','utf8')).scripts.preview).toContain('scripts/preview.mjs');
});

test('Card links use their visible words and downloads have a section heading',()=>{
  for(const page of ['packs','scenes'])expect(source('pages/'+page+'/index.astro')).not.toMatch(/<a [^>]*aria-label=/);
  expect(source('pages/gallery/foundry-floor/[slug].astro')).toMatch(/<h2[^>]*>Download the assets<\/h2>\s*<AssetDownloads/);
});

test('Migration guide offers one-click copying of just the agent prompt', () => {
  const guide = source('layouts/DocsLayout.astro');
  expect(guide.includes('#bring-an-asset-to-kiln-2 + p + blockquote')).toBe(true);
  expect(guide.includes('Copy rebuild prompt')).toBe(true);
  expect(guide.includes('code.textContent?.trim()')).toBe(true);
});

test('Archive pages stay tied to the recorded 1.x release when latest changes', async () => {
  const config = await import('../src/lib/config');
  expect(config.ARCHIVE_VERSION).toMatch(/^1\.\d+\.\d+$/);
  expect(config.ARCHIVE_RELEASE_URL).toBe(config.REPO + '/releases/tag/v' + config.ARCHIVE_VERSION);
  for (const page of ['layouts/BaseLayout.astro','pages/docs/[slug].astro','pages/docs/index.astro','pages/text-to-3d.astro']) {
    expect(source(page)).toContain('ARCHIVE_VERSION');
    expect(source(page)).not.toMatch(/\bVERSION\b/);
  }
});

test('the compatibility prompt keeps a word separator when Astro collapses tag whitespace', () => {
  expect(source('components/Compatibility.astro')).toContain("</strong>{' '}");
});

test('the live game examples distinguish the two Kiln browser games from Ski Sim', () => {
  const games = source('pages/index.astro').split('<section id="live-games"')[1]!.split('</section>')[0]!;
  expect(games.match(/<article\b/g)).toHaveLength(2);
  expect(games).toContain('Sheepdog Sim');
  expect(games).toContain('OBJEKT-62');
  expect(games).toMatch(/Ski Sim<\/a> now uses .*Greenware/);
});
