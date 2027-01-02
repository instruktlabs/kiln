import assert from 'node:assert/strict';
import test from 'node:test';
import { checkReadback } from '../proof/readback.mjs';

test('every imported count must match an independently measured file in the same build', () => {
  const a = {
    name: 'house',
    sha256: 'a'.repeat(64),
    triangles: 12,
    sheets: 0,
    bones: 0,
    clips: 1,
    bytes: 150,
    largestImage: 0,
  };
  const items = [{ name: 'house', hash: a.sha256, version: '5.2.0 LTS', found: [12, 0, 0, 1] }];
  const rows = [
    {
      scope: 'All assets',
      what: 'File',
      applies: ['House'],
      limit: 'Blender 5.2 shows the same triangles, sheets, bones and clips',
    },
    {
      scope: 'All assets',
      what: 'Sheets and size',
      applies: ['House'],
      limit: 'sides at most 32; GLB at most 1 MB in full',
    },
  ];
  const check = (files = [a], reports = items) => checkReadback(rows, files, reports);
  assert.equal(check().get('All assets/File').pass, true);
  assert.equal(check().get('All assets/Sheets and size').pass, true);
  assert.equal(check([{ ...a, largestImage: 33 }]).get('All assets/Sheets and size').pass, false);
  assert.equal(check([{ ...a, bytes: 1000001 }]).get('All assets/Sheets and size').pass, false);
  assert.equal(check([], []).get('All assets/File').pass, false);
  for (const change of [{ version: '4.3.0' }, { hash: 'b'.repeat(64) }, { found: [12, 0, 0, 0] }]) {
    assert.equal(check([a], [{ ...items[0], ...change }]).get('All assets/File').pass, false);
  }
  assert.equal(check([a], [...items, ...items]).get('All assets/File').pass, false);
});
