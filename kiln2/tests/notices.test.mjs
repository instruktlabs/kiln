import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('the shipped notices cover every package in the host, browser and embedded kernel', () => {
  const licenses = readFileSync('THIRD_PARTY_NOTICES.md', 'utf8').replaceAll('\r', '');
  const inputs = JSON.parse(readFileSync('dist/dependencies.json', 'utf8'));
  for (const name of [
    'manifold-3d',
    'three',
    'gltf-validator',
    'meshoptimizer',
    '@modelcontextprotocol/server',
    'zod',
  ])
    assert.ok(
      inputs.some((p) => p.name === name),
      name,
    );
  for (const { name, version, files } of inputs) {
    assert.ok(licenses.includes('## ' + name + ' ' + version + '\n'), name);
    assert.ok(files.length > 0, name);
    for (const file of files) {
      let body = readFileSync('node_modules/' + name + '/' + file, 'utf8')
        .replaceAll('\r', '')
        .trim();
      if (file === 'FastNoiseLite.js') body = body.split('\n').slice(0, 22).join('\n');
      if (file.endsWith('.module.js')) body = body.slice(0, body.indexOf('*/') + 2);
      assert.ok(body.length > 30 && licenses.includes(body.replace(/[ \t]+$/gm, '')), name + '/' + file);
    }
  }
  assert.ok(inputs.find((p) => p.name === 'gltf-validator').files.includes('NOTICES'));
});
