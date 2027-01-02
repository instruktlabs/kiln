import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inChrome } from './helpers/chrome.mjs';

test('Gate editor builds in the site sandbox, edits all files and invalidates stale downloads', async () => {
  const { editorPage } = await import('../tools/editor.mjs');
  const page = await editorPage();
  assert.ok(page.includes("connect-src 'none'"));
  assert.ok(page.includes('worker-src blob:'));
  assert.ok(!/<script[^>]*\bsrc=/i.test(page));
  assert.ok(Buffer.byteLength(page) < 25 * 1024 * 1024);
  assert.ok(!/file:\x2f\/\/|\\uFFFD/.test(page));
  assert.ok(!page.includes('<a id="download" download'));
  const check = async () => {
    const get = (id) => document.getElementById(id);
    const status = () => get('diagnostics').textContent;
    const waitFor = async (test) => {
      for (let i = 0; i < 160; i++) {
        if (test()) return;
        await new Promise((ok) => setTimeout(ok, 50));
      }
      throw Error(`Editor did not settle. ${status()}`);
    };
    const ready = () =>
      waitFor(() => !get('build').disabled && get('diagnostics').dataset.state !== 'busy');
    const edit = (code) => {
      get('code').value = code;
      get('code').dispatchEvent(new Event('input', { bubbles: true }));
    };
    const compile = async () => {
      get('build').click();
      await ready();
    };
    const enabled = () => get('download').hasAttribute('href');
    const image = () => urls.get(get('preview').src);
    const file = () => urls.get(get('download').href);
    const bytes = async (blob) => Array.from(new Uint8Array(await blob.arrayBuffer()));
    const differs = async (a, b) => JSON.stringify(await bytes(a)) !== JSON.stringify(await bytes(b));
    const { urls } = window;
    const assert = (ok, what) => {
      if (!ok) throw Error(`${what} / ${status()}`);
    };
    await ready();
    assert(enabled() && get('download').download === 'gate.glb', 'Missing first download');
    const initial = file(),
      first = image(),
      original = get('code').value;
    assert((await bytes(initial)).slice(0, 4).join() === '103,108,84,70', 'GLB header');
    assert((await bytes(first)).slice(1, 4).join() === '80,78,71', 'PNG header');
    edit(original.replace('width = 3.2', 'width = 1.6'));
    assert(!enabled(), 'Stale file after edit');
    await compile();
    assert(
      enabled() && (await differs(initial, file())) && (await differs(first, image())),
      'Unchanged output',
    );
    const closed = image();
    get('pose').value = '100';
    get('pose').dispatchEvent(new Event('change'));
    await waitFor(() => image() && image() !== closed);
    assert(await differs(closed, image()), 'Hinge did not open');
    get('file').value = 'post.js';
    get('file').dispatchEvent(new Event('change'));
    assert(get('code').value.includes('function post'), 'File selection');
    edit('export function post( {');
    await compile();
    assert(!enabled() && status().includes('post.js:'), 'Missing syntax diagnostic');
    get('file').value = 'gate.js';
    get('file').dispatchEvent(new Event('change'));
    assert(get('code').value.includes('width = 1.6'), 'Lost first edit');
    get('reset').click();
    await ready();
    assert(enabled() && !(await differs(initial, file())), 'Reset did not recover original model');
    edit(original.replace('gate.clear(leaf, latchPost, 0.02)', 'gate.clear(leaf, latchPost, 0.5)'));
    await compile();
    assert(!enabled() && image() && status().includes('clear'), 'Missing fit diagnostic');
    return 'ok';
  };
  // Observe the real object URLs without enabling network requests in the frame.
  const probe =
    '<script>window.urls=new Map();const create=URL.createObjectURL.bind(URL);URL.createObjectURL=b=>{const u=create(b);urls.set(u,b);return u}</script>';
  const instrumented = page
    .replace('<body>', `<body>${probe}`)
    .replace(
      '</body>',
      '<script>addEventListener("load",()=>(' +
        check +
        ')().then(v=>parent.postMessage(v,"*"),e=>parent.postMessage(e.message,"*")))</script></body>',
    );
  const result = await inChrome(
    '',
    'new Promise(done=>{const frame=document.createElement("iframe");frame.sandbox="allow-scripts allow-downloads";addEventListener("message",e=>{if(e.source===frame.contentWindow)done(e.data)});frame.srcdoc=' +
      JSON.stringify(instrumented) +
      ';document.body.append(frame)})',
  );
  assert.equal(result, 'ok');
});

test('the seven editable projects keep separate sources with all their local imports', async () => {
  const { projects } = await import('../tools/editor.mjs');
  const choices = await projects();
  assert.match(choices.knight.label, /study/i);
  assert.match(choices.knight.hint, /North Road/);
  assert.deepEqual(Object.keys(choices), ['gate', 'chest', 'pony', 'house', 'knight', 'buggy', 'oak']);
  for (const [name, { files }] of Object.entries(choices)) {
    assert.ok(files[name + '.js']);
    for (const source of Object.values(files)) {
      for (const [, file] of source.matchAll(/from ['"]\.\/([^'"]+)['"]/g)) assert.ok(files[file], file);
    }
  }
});
