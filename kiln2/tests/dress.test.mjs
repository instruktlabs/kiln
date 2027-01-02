import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { validateBytes } from 'gltf-validator';
import { glb } from '../lib/file/glb.js';
import { execute } from '../lib/host/node.js';
import { loadModel } from '../lib/picture/cpu.js';

const source = readFileSync('examples/knight/knight.js', 'utf8');
const run = async (program) => {
  const result = await execute({ entry: 'model.js', files: { 'model.js': program }, draft: true });
  assert.deepEqual(result.issues, []);
  const file = await glb(result.value);
  const { issues } = await validateBytes(file);
  assert.equal(issues.numErrors + issues.numWarnings, 0, JSON.stringify(issues.messages.slice(0, 5)));
  return loadModel(file, 0);
};
test('tapered blade and elliptical sheath keep both cross sections', async () => {
  const scene = await run(`import {bar,ring,part} from 'kiln';
 export function model(){const p=part();
 p.add(bar([0,0,0],[0,1,0],{width:[.06,.003],depth:[.02,.001]}),{as:'blade'});
 p.add(ring([0,0,0],[0,1,0],{inner:[.04,.012],outer:[.044,.016]}),{as:'shell'});
 return p;}`);
  const blade = scene.getObjectByName('blade').geometry.attributes.position;
  for (let i = 0; i < blade.count; i++)
    assert.ok(Math.abs(Math.abs(blade.getX(i)) - (blade.getY(i) > 0 ? 0.0015 : 0.03)) < 1e-6);
  const shell = scene.getObjectByName('shell').geometry;
  shell.computeBoundingBox();
  assert.ok(
    Math.abs(shell.boundingBox.max.z - 0.016) < 1e-6 && Math.abs(shell.boundingBox.max.x - 0.044) < 1e-6,
  );
});
test('clothing fits the body field, can be wrapped and follows the skeleton', async () => {
  const scene = await run(
    source
      .replace(/import .*from '.\/motion.js';/, '')
      .replace('export function knight', 'export function model')
      .replace(/ {2}const face =[\s\S]*? {2}const waist/, '  const waist')
      .replace(/ {2}const tilt =[\s\S]*? {2}const line/, '  const line')
      .split('  actions(')[0] + 'return knight;}',
  );
  for (const name of ['flesh', 'coat', 'cloak'])
    assert.ok(scene.getObjectByName(name)?.isSkinnedMesh, name);
  assert.equal(scene.getObjectByName('armour').parent.name, 'chest');
  const belt = scene.getObjectByName('belt').geometry;
  belt.computeBoundingBox();
  assert.ok(belt.boundingBox.max.x > 0.1 && belt.boundingBox.max.x < 0.22);
});

test('an exterior pick lands on the near wall of a hollow fitting', async () => {
  const scene = await run(`import {part,ring,box} from 'kiln';export function model(){
 const p=part(),belt=p.add(ring([0,0,0],[0,1,0],{inner:.1,outer:.104}));
 p.add(box([.02,.04,.01]),{as:'hook',at:belt.surface([.5,.5,0],'-x').move([.01,0,0])});return p;}`);
  assert.ok(Math.abs(scene.getObjectByName('hook').position.x - 0.114) < 1e-6);
});
