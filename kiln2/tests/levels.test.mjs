import assert from 'node:assert/strict';
import test from 'node:test';
import { glb } from '../lib/file/glb.js';
import { execute } from '../lib/host/node.js';
import { measure } from '../proof/measure.mjs';

async function sample() {
  const { value, issues } = await execute({
    entry: 'stone.js',
    draft: false,
    files: {
      'stone.js': `
import {mesh,part,box} from 'kiln'
import {SphereGeometry} from 'three'
export function stone(){
 const stone=part().use({close:1.25})
 const ball=stone.add(mesh(new SphereGeometry(.45,128,80),'#b85'))
 stone.add(box([1,.1,1],'#774'),{top:ball.bottom})
 return stone
}`,
    },
  });
  assert.deepEqual(issues, []);
  return value;
}
test('levels are measured from full detail, keep the stand and name the four files', async () => {
  const record = await sample();
  const { levels, thin } = await import('../lib/file/levels.js');
  const original = JSON.stringify(record);
  const versions = await levels(record, 'stone');
  assert.equal(JSON.stringify(record), original);
  assert.deepEqual(
    versions.map((v) => v.distance),
    [1.25, 5, 15, 50],
  );
  const totals = [];
  for (const { record: copy, distance, name } of versions) {
    const file = Buffer.from(await glb(copy));
    const m = await measure(file, Buffer.from(JSON.stringify(copy)));
    totals.push(m.triangles);
    assert.equal(m.draws, 2);
    assert.deepEqual(copy.shapes[1], record.shapes[1]);
    assert.deepEqual(copy.shapes[0], await thin(record.shapes[0], distance));
    const table = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12))).asset.extras.levels;
    assert.deepEqual(
      table,
      versions.map(({ name, distance }) => ({ name, distance })),
    );
    assert.match(name, /^stone.*\.glb$/);
  }
  assert.equal(new Set(versions.map((v) => v.name)).size, 4);
  assert(totals[0] > totals[1] && totals[1] > totals[2] && totals[2] > totals[3], String(totals));
  assert(totals[3] <= totals[0] * 0.2, String(totals));
});
test('draft and empty measurements cannot produce a level set', async () => {
  const { levels } = await import('../lib/file/levels.js');
  await assert.rejects(levels({ draft: true }, 'stone'), /final/);
  await assert.rejects(levels({ draft: false, shapes: [] }, 'stone'), /empty/);
});

test('a thinned band still covers the skin along its full sweep', async () => {
  const { levels } = await import('../lib/file/levels.js');
  const { BufferGeometry, Float32BufferAttribute, Ray, Vector3, DoubleSide } = await import('three');
  const { MeshBVH } = await import('three-mesh-bvh');
  const { value, issues } = await execute({
    entry: 'band.js',
    draft: false,
    files: {
      'band.js': `import {part,limb,soft,wrap} from 'kiln'
 export function band(){
  const root=part(),skin=root.add(soft(limb([0,0,-.3],[0,0,.3],.2,.2),'#985',{detail:.018}))
  root.add(wrap(skin,{along:[[0,0,-.15],[0,0,.15]],thick:.008,off:-.002},'#811'))
  return root
 }`,
    },
  });
  assert.deepEqual(issues, []);
  for (const { record, distance } of await levels(value, 'band')) {
    const [skin, strap] = record.shapes.map(
      (s) =>
        new MeshBVH(
          new BufferGeometry()
            .setAttribute('position', new Float32BufferAttribute(s.positions, 3))
            .setIndex(s.indices),
        ),
    );
    let failed = 0;
    for (let i = 0; i < 240; i++)
      for (let j = -6; j <= 6; j++) {
        const a = (i * Math.PI) / 120;
        const d = new Vector3(Math.sin(a), Math.cos(a), 0);
        const ray = new Ray(d.clone().setZ(j * 0.02), d.negate());
        const under = skin.raycastFirst(ray, DoubleSide);
        const over = strap.raycastFirst(ray, DoubleSide);
        if (!under || !over || over.distance >= under.distance) failed++;
      }
    assert.equal(failed, 0, failed + ' missing samples at ' + distance + ' m');
  }
});

test('silhouette checks use the same scale and centre for both reloaded files', async () => {
  const { outlines } = await import('../lib/check/outline.js');
  const { value } = await execute({
    entry: 'block.js',
    draft: false,
    files: { 'block.js': "import {box} from 'kiln';export function block(){return box([1,1,1])}" },
  });
  const before = await glb(value);
  const same = await outlines(before, before, 10);
  assert.equal(same.views.length, 14);
  assert.equal(same.maxPixels, 0);
  value.things[0].matrix[12] += 0.1;
  const other = await glb(value);
  const shifted = await outlines(before, other, 10);
  assert(shifted.maxPixels >= 12 && shifted.maxPixels < 15, JSON.stringify(shifted));
  assert(shifted.views.some((v) => v.changed === 0));
  const back = await outlines(other, before, 10);
  assert.equal(back.maxPixels, shifted.maxPixels);
  await assert.rejects(outlines(other, before, 0), /distance/);
});

test('a small round detail does not fold back on itself at the last switch', async () => {
  const { normals } = await import('../lib/check/bare.js');
  const { levels } = await import('../lib/file/levels.js');
  const { value } = await execute({
    entry: 'bead.js',
    draft: false,
    files: {
      'bead.js': "import {ball} from 'kiln';export function bead(){return ball([0,0,0],.01,'#553')}",
    },
  });
  const far = (await levels(value, 'bead')).at(-1).record;
  const checked = await normals(await glb(far));
  assert.equal(checked.reversed, 0);
  assert(checked.triangles < value.shapes[0].indices.length / 3);
});
