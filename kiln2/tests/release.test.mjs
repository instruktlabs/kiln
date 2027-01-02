import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const manifest = JSON.parse(readFileSync('package.json', 'utf8'));
test('the 2.0 release is stable and 1.x has a versioned install path', async () => {
  assert.equal(manifest.version, '2.0.0');
  assert.equal(manifest.publishConfig.tag, 'latest');
  const { release } = await import('../tools/release.mjs');
  assert.deepEqual(release(manifest), {
    spec: '@instruktlabs/kiln@2.0.0',
    tag: 'latest',
    gitTag: 'v2.0.0',
    legacy: '@instruktlabs/kiln@1',
  });
  for (const changed of [
    { version: '2.0.0-preview.1' },
    { version: '1.10.2' },
    { name: '@example/kiln' },
    { private: true },
    { publishConfig: { ...manifest.publishConfig, tag: 'next' } },
    { publishConfig: { ...manifest.publishConfig, provenance: false } },
  ]) {
    assert.throws(() => release({ ...manifest, ...changed }));
  }
});
test('legacy builds point to recreation in Kiln 2 before giving the pinned 1.x fallback', async () => {
  const { link } = await import('../lib/link/index.js');
  const issues = (body) => link({ 'lamp.kiln.js': body }, 'lamp.kiln.js').issues;
  const [first] = issues("function build(){const base=createRoot('Base');return base;}");
  assert.equal(first.code, 'kiln-1');
  assert.match(first.message, /Kiln 1\.x.*rebuild.*Kiln 2.*@instruktlabs\/kiln@1/i);
  assert.deepEqual(issues('const createRoot=()=>2; export function lamp(){return createRoot()}'), []);
  assert.deepEqual(issues("export const label='createRoot()'"), []);
});
test('the npm introduction leads with 2.0 and covers agent migration and a pinned MCP fallback', () => {
  const doc = readFileSync('README.md', 'utf8');
  assert.match(doc, /Kiln 2\.0/);
  assert.match(
    doc,
    /1\.x[\s\S]+npm install @instruktlabs\/kiln@2[\s\S]+npm install @instruktlabs\/kiln@1/,
  );
  assert.match(doc, /npx -y @instruktlabs\/kiln@1 mcp/);
  assert.match(doc, /agent/i);
});
