import assert from 'node:assert/strict';
import test from 'node:test';
import { validateBytes } from 'gltf-validator';
import { build } from '../dist/host/sdk.js';
import { packKnight } from '../tools/knight-gallery.mjs';

const parse = (b) => JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)));
test('gallery batches preserve animated rigid fittings and reference the original build', async () => {
  const source = Buffer.from(
    (
      await build({
        files: {
          'person.js': `
import {part,box} from 'kiln';
import {body} from 'kiln/people';
export function person(){
 const p=part(),man=p.add(body({age:39}));
 for(const [i,color] of ['#333','#456','#995'].entries()){
 p.add(box([.05,.05,.05],color),{at:[i*.1,1.5,.24],with:man.chest});
 }
 p.clip('breathe',[[0,man.chest.to({turn:2})],[1,man.chest.to({turn:6})]]);
 return p;
}`,
        },
        entry: 'person.js',
        draft: false,
      })
    ).glb,
  );
  const file = await packKnight(source);
  const base = parse(source),
    out = parse(file);
  const count = (g) =>
    g.nodes
      .filter((n) => n.mesh !== undefined)
      .reduce(
        (sum, n) =>
          sum + g.meshes[n.mesh].primitives.reduce((s, p) => s + g.accessors[p.indices].count, 0),
        0,
      );
  assert.equal(count(base), count(out));
  assert.deepEqual(
    out.animations.map((a) => a.channels),
    base.animations.map((a) => a.channels),
  );
  assert.equal(out.skins.length, base.skins.length);
  assert.equal(out.asset.extras.sourceRecordSHA256, base.asset.extras.recordSHA256);
  assert.equal(out.asset.extras.recordSHA256, undefined);
  assert.ok(out.materials.length < base.materials.length);
  assert.ok(out.meshes.length < base.meshes.length);
  const { issues } = await validateBytes(file);
  assert.equal(issues.numErrors + issues.numWarnings, 0, JSON.stringify(issues.messages.slice(0, 3)));
});
