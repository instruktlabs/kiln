import assert from 'node:assert/strict';
import test from 'node:test';
import { validateBytes } from 'gltf-validator';
import { Vector3 } from 'three';
import { glb } from '../lib/file/glb.js';
import { execute } from '../lib/host/node.js';
import { loadModel } from '../lib/picture/cpu.js';

const run = (program) => execute({ files: { 'rig.js': program }, entry: 'rig.js', draft: false });
test('chains export named joints and clips that rotate the attached metal with the second bone', async () => {
  const result = await run(`import {part,box,chain} from 'kiln';
import {brass,steel} from 'kiln/looks';
export function rig(){
const arm=part();
const [a,b]=chain([0,0,0],'+y',[1,.5]);
arm.add(a,{as:'upper'});arm.add(b,{as:'fore'});
arm.add(box([.2,1,.2],steel),{y:.5,with:a,as:'upper armour'});
arm.add(box([.18,.5,.18],brass),{y:1.25,with:b,as:'cuff'});
arm.clip('fold',[[0,b.to(0)],[1,b.to(90)],[2,b.to(0)]],{repeats:true});
return arm;
}`);
  assert.deepEqual(result.issues, []);
  assert.equal(result.value.surfaces.length, 2);
  assert.equal(result.value.surfaces[0].metal, 1);
  const file = await glb(result.value),
    { issues } = await validateBytes(file);
  assert.equal(issues.numErrors + issues.numWarnings, 0, JSON.stringify(issues.messages));
  const root = await loadModel(file, 1);
  const cuff = root.getObjectByName('cuff');
  assert.equal(cuff.parent.name, 'fore');
  assert.equal(cuff.parent.parent.name, 'upper');
  const p = cuff.getWorldPosition(new Vector3());
  assert.ok(Math.abs(p.y - 1) < 1e-5 && Math.abs(p.lengthSq() - 1.0625) < 1e-5, p.toArray().join());
});
test('declared look materials keep the base color and physically distinct finishes', async () => {
  const { issues, value } = await run(`import {box,part} from 'kiln';
import {steel,iron,leather,oak,linen,wool,glass,brass} from 'kiln/looks';
export function rig(){const root=part();for(const ink of [steel,iron,leather,oak,linen,wool,glass,brass])root.add(box([1,1,1],ink));return root;}`);
  assert.deepEqual(issues, []);
  assert.equal(value.surfaces.length, 8);
  assert.ok(value.surfaces[6].seeThrough > 0.5);
  assert.ok(value.surfaces[5].fuzz > 0);
  assert.ok(value.surfaces[4].rough > value.surfaces[2].rough);
});

test('people expose a continuous skinned body with articulated fingers and a movable forearm', async () => {
  const { issues, value } = await execute({
    files: {
      'pose.js': `
import {body} from 'kiln/people';
export function pose(){
const p=body({age:39});
if(p.leftArm.fore.end.x<.7||p.neck.end.y<1.5)throw Error('wrong landmarks');
p.clip('wave',[[0,p.leftArm.fore.to(0)],[1,p.leftArm.fore.to(52)]]);
return p;
}`,
    },
    entry: 'pose.js',
    draft: true,
  });
  assert.deepEqual(issues, []);
  const file = await glb(value),
    check = await validateBytes(file);
  assert.equal(
    check.issues.numErrors + check.issues.numWarnings,
    0,
    JSON.stringify(check.issues.messages.slice(0, 4)),
  );
  const a = await loadModel(file, 0),
    b = await loadModel(file, 1);
  const { picture } = await import('../lib/picture/cpu.js');
  const { readSheet } = await import('../lib/picture/png.js');
  const ink = async (seconds) => {
    const { data } = readSheet(
      (await picture(file, seconds, 640, 400, { from: [0, 0, 1], light: 'flat' })).buffer,
    );
    return data.filter((v, i) => i % 3 === 0 && v < 195).length;
  };
  const before = await ink(0),
    after = await ink(1);
  assert.ok(after < before, 'The forearm should shorten in front projection: ' + [before, after].join());
  const mesh = a.getObjectByName('flesh'),
    other = b.getObjectByName('flesh');
  assert.ok(mesh.isSkinnedMesh);
  assert.ok(mesh.skeleton.bones.length >= 50);
  assert.ok(mesh.skeleton.bones.some((o) => o.name === 'right_palm'));
  const { skinIndex: j, skinWeight: w } = mesh.geometry.attributes;
  const tips = mesh.skeleton.bones.flatMap((bone, id) => (bone.name.endsWith('_2') ? [id] : []));
  assert.equal(tips.length, 10);
  for (const id of tips) {
    let n = 0;
    for (let i = 0; i < j.count; i++) if (j.getX(i) === id && w.getX(i) > 0.5) n++;
    assert.ok(n >= 48, mesh.skeleton.bones[id].name + ' has ' + n + ' dominant vertices');
  }
  const p = new Vector3(),
    q = new Vector3();
  let changed = 0,
    still = 0;
  for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
    mesh.getVertexPosition(i, p);
    other.getVertexPosition(i, q);
    if (p.x > 0.8 && p.distanceTo(q) > 0.15) changed++;
    if (p.x < -0.8 && p.distanceTo(q) < 1e-5) still++;
  }
  assert.ok(changed > 15 && still > 15, [changed, still].join());
});

test('simplifying a skin keeps all vertex channels in lockstep', async () => {
  const { thin } = await import('../lib/file/levels.js');
  const { SphereGeometry } = await import('three');
  const g = new SphereGeometry(0.1, 64, 48);
  const positions = Array.from(g.attributes.position.array),
    normals = Array.from(g.attributes.normal.array);
  const wind = positions.flatMap((x, i) => (i % 3 === 0 ? [x, 0, 0, 1] : []));
  const skin = { bones: [0], joints: wind.map(() => 0), weights: wind.map((_, i) => +(i % 4 === 0)) };
  const result = await thin(
    { positions, normals, indices: Array.from(g.index.array), colors: normals, wind, skin },
    20,
  );
  assert.ok(result.positions.length < positions.length);
  assert.equal(result.skin.joints.length, (result.positions.length * 4) / 3);
  assert.equal(result.skin.weights.length, (result.positions.length * 4) / 3);
  assert.deepEqual(result.colors, result.normals);
  assert.deepEqual(
    result.wind,
    result.positions.flatMap((x, i) => (i % 3 === 0 ? [x, 0, 0, 1] : [])),
  );
});
