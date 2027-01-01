import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { inspectFit } from '../lib/check/fit.js';
import { glb } from '../lib/file/glb.js';
import { execute } from '../lib/host/node.js';
import { measure } from '../proof/measure.mjs';

const read = (name) => readFileSync(`skills/kiln-author/${name}`, 'utf8');
test('author chapters build checked models from their complete listings', async () => {
  const page = read('SKILL.md');
  assert(Buffer.byteLength(page) <= 8000);
  let count = 0;
  for (const name of ['solid', 'soft', 'moving', 'looking', 'sizes', 'surfaces']) {
    const path = `references/${name}.md`;
    assert(page.includes(`(${path})`));
    const text = read(path);
    assert(text.split('\n').length <= 150);
    for (const [, tag, source] of text.matchAll(/\x60{3}([^\r\n]*)\r?\n([\s\S]*?)\x60{3}/g)) {
      const match = /^js (\w+\.js)$/.exec(tag);
      assert(match, tag);
      const entry = match[1];
      const { issues, value } = await execute({ entry, files: { [entry]: source }, draft: false });
      assert.deepEqual(issues, [], `${entry} ${JSON.stringify(issues)}`);
      assert.deepEqual(inspectFit(value).faults, [], entry);
      const file = await glb(value);
      const stats = await measure(Buffer.from(file), Buffer.from(JSON.stringify(value)));
      assert(stats.triangles > 0);
      count++;
    }
  }
  assert(count >= 4);
});
