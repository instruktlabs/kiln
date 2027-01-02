import assert from 'node:assert/strict';
import test from 'node:test';
import { glb } from '../lib/file/glb.js';
import { execute } from '../lib/host/node.js';
import { catalog } from '../lib/link/catalog.js';
import { measure } from '../proof/measure.mjs';

function run(body, imports = '') {
  return execute({
    entry: 'piece.js',
    draft: false,
    files: {
      'piece.js': `import {mesh,part,random} from 'kiln'
${imports}
export function piece(){
${body}
}`,
    },
  });
}
test('mesh accepts grouped points, computes normals, and keeps the flat material double sided', async () => {
  const { value, issues } = await run(
    "return mesh({positions:[[0,0,0],[1,0,0],[0,1,0]],triangles:[[0,1,2]]},'#abc',{flat:true})",
  );
  assert.deepEqual(issues, []);
  assert.deepEqual(value.shapes[0].normals, [0, 0, 1, 0, 0, 1, 0, 0, 1]);
  const file = Buffer.from(await glb(value));
  assert.equal(JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12))).materials[0].doubleSided, true);
  assert.equal((await measure(file, Buffer.from(JSON.stringify(value)))).triangles, 1);
});
test('mesh refuses out of range indices, missing coordinates and zero area triangles before export', async () => {
  for (const [indices, points] of [
    ['0,1,3', '0,0,0,1,0,0,0,1,0'],
    ['0,1,2', '0,0,0,1,0,0,0,1'],
    ['0,1,2', '0,0,0,1,0,0,2,0,0'],
  ]) {
    const { issues } = await run(`return mesh({positions:[${points}],triangles:[${indices}]})`);
    assert.match(issues[0].message, /triangle|points|index/i);
    assert.equal(issues[0].line, 4);
  }
});
test('every listed Three geometry export is present in an isolated build', async () => {
  const { value, issues } = await run(
    `return [${catalog.three.map((k) => `T.${k}?${JSON.stringify(k)}:null`).join(',')}].sort()`,
    "import * as T from 'three'",
  );
  assert.deepEqual(issues, []);
  assert.deepEqual(value, [...catalog.three].sort());
});
test('authored Three geometry is copied, including a non-indexed mesh', async () => {
  const { value, issues } = await run(
    'const shape=new PlaneGeometry(2,1).toNonIndexed();const p=mesh(shape);shape.translate(2,0,0);return p',
    "import {PlaneGeometry} from 'three'",
  );
  assert.deepEqual(issues, []);
  assert.equal(value.shapes[0].indices.length, 6);
  assert.equal(Math.min(...value.shapes[0].positions), -1);
});
test('seeded streams are independent and support ranges', async () => {
  const { value, issues } = await run(
    "const a=random('ash'),b=random('ash'),c=random(27);return [a(),b(),c(),a(-4,-3),b(-4,-3)]",
  );
  assert.deepEqual(issues, []);
  assert.equal(value[0], value[1]);
  assert.notEqual(value[0], value[2]);
  assert.equal(value[3], value[4]);
  assert(value[0] >= 0 && value[0] < 1 && value[3] >= -4 && value[3] < -3);
});
