import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import test from 'node:test';

async function client(t, local = false) {
  const dir = mkdtempSync(join(tmpdir(), 'kiln-mcp-'));
  const child = spawn(process.execPath, [resolve('dist/host/cli.js'), 'mcp'], {
    cwd: dir,
    windowsHide: true,
    env: { ...process.env, KILN_RENDER: 'cpu', KILN_WORKSPACE_SKILLS: local ? 'local' : '' },
  });
  let errors = '',
    id = 0;
  child.stderr.on('data', (d) => (errors += d));
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  t.after(async () => {
    const exited = new Promise((done) => child.once('close', done));
    child.stdin.end();
    if (child.exitCode === null) await exited;
    rmSync(dir, { recursive: true, force: true });
  });
  async function call(method, params = {}) {
    child.stdin.write(JSON.stringify({ method, params, jsonrpc: '2.0', id: ++id }) + '\n');
    const { value } = await lines.next();
    assert.ok(value, errors);
    const res = JSON.parse(value);
    assert.equal(res.id, id);
    assert.ok(!res.error, JSON.stringify(res.error));
    return res.result;
  }
  const hello = await call('initialize', {
    protocolVersion: '2025-11-25',
    capabilities: {},
    clientInfo: { name: 'kiln-test', version: '1' },
  });
  child.stdin.write(JSON.stringify({ method: 'notifications/initialized', jsonrpc: '2.0' }) + '\n');
  return { dir, hello, call, tool: (name, args) => call('tools/call', { name, arguments: args }) };
}
test('stdio lists three tools, serves skills with hashes and builds the same GLB as the SDK', {
  timeout: 20000,
}, async (t) => {
  const { dir, hello, call, tool } = await client(t);
  assert.equal(hello.serverInfo.version, '2.0.1');
  assert.deepEqual((await call('tools/list')).tools.map((x) => x.name).sort(), [
    'kiln_build',
    'kiln_save',
    'kiln_words',
  ]);
  const { skills } = await call('skills/list');
  assert.equal(skills.length, 8);
  const { resources } = await call('resources/list');
  assert.equal(resources.length, 8);
  const uri = resources.find((s) => s.uri.includes('kiln-author')).uri;
  const { skill } = await call('skills/get', { uri });
  assert.ok(skill.resources.every((x) => x.digest.startsWith('sha256:')));
  assert.match((await call('resources/read', { uri })).contents[0].text, /Build a model/);
  const chapter = skill.resources.find((x) => x.uri.endsWith('/references/portraits.md'));
  assert.ok(chapter);
  const text = (await call('resources/read', { uri: chapter.uri })).contents[0].text;
  assert.match(text, /hairline/);
  assert.ok((await tool('kiln_words', { query: 'portraits' })).content[0].text.endsWith(text));
  assert.match((await tool('kiln_words', {})).content[0].text, /portraits/);
  const word = await tool('kiln_words', { query: 'box' });
  assert.match(word.content[0].text, /box\(bounds/);
  assert.ok(word.content[0].text.split('\n')[0].includes(dir));
  assert.match((await tool('kiln_words', { query: 'solid' })).content[0].text, /box/);
  const source =
    "import {part,box} from 'kiln';export function post(){const p=part();p.add(box([1,1,1]),{bottom:0});return p;}";
  const built = await tool('kiln_build', { source, file: 'post.js' });
  assert.equal(built.content[1]?.mimeType, 'image/png', built.content[0].text);
  const sdk = await import('../dist/host/sdk.js');
  const job = { entry: 'post.js', files: { 'post.js': source } };
  assert.deepEqual(
    readFileSync(join(dir, '.kiln/post/post.glb')),
    Buffer.from((await sdk.build({ ...job, draft: true })).glb),
  );
  writeFileSync(join(dir, 'post.js'), source);
  const saved = await tool('kiln_save', { file: 'post.js' });
  assert.ok(!saved.isError, saved.content[0].text);
  assert.deepEqual(
    readFileSync(join(dir, 'saved/post/1/post.glb')),
    Buffer.from((await sdk.build({ ...job, draft: false })).glb),
  );
  assert.equal((await tool('kiln_build', { file: '../outside.js' })).isError, true);
  assert.equal(
    (
      await tool('kiln_save', {
        source: source.replace('return p;', 'p.add(box([1,1,1]),{bottom:5});return p;'),
        file: 'post.js',
      })
    ).isError,
    true,
  );
});
test('workspace launch does not deliver skills a second time', { timeout: 5000 }, async (t) => {
  const { hello } = await client(t, true);
  assert.ok(!hello.capabilities.extensions?.['io.modelcontextprotocol/skills']);
  assert.ok(!hello.capabilities.resources);
});
