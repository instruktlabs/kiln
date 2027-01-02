import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { inspectFit } from '../lib/check/fit.js';
import { execute } from '../lib/host/node.js';

async function make(body) {
  const { issues, value } = await execute({
    entry: 'pair.js',
    files: {
      'pair.js': `import {another,mirrored,part,box,mesh,rod,limb,soft} from 'kiln'
 export function pair(){
 ${body}
 }`,
    },
  });
  assert.deepEqual(issues, []);
  return value;
}
test('mirroring preserves front faces and reflects normals for custom geometry', async () => {
  const r =
    await make(`const p=part(),v=p.add(mesh({positions:[.4,0,0,.4,1,0,.7,0,.4],triangles:[0,1,2]},'#eee',{flat:true}))
 p.add(mirrored(v));return p`);
  const [a, b] = r.shapes;
  assert.equal(a.positions[0], -b.positions[0]);
  assert.equal(a.normals[0], -b.normals[0]);
  const [x, y, z] = b.indices.map((i) => new Vector3().fromArray(b.positions, 3 * i));
  assert(y.sub(x).cross(z.sub(x)).normalize().dot(new Vector3().fromArray(b.normals)) > 0.999);
});
test('mirroring remaps hinge pins and clearance targets while preserving named references', async () => {
  const r = await make(`const p=part(),side=p.add(part())
 const pin=side.add(rod([1,0,0],[1,1,0],.02))
 const leaf=side.add(box([.8,.6,.03]),{x:1.4,y:.4,into:pin})
 const stop=side.add(box([.05,.7,.05]),{x:1.95,y:.35})
 side.hinge(leaf,{on:pin,toward:'+z',opens:72})
 side.clear(leaf,stop,.01)
 side.offer({pin,leaf})
 const left=p.add(mirrored(side))
 if(left.pin.start.x!==-1||left.pin.along(.5).y!==.5||left.leaf.mid.x>0)throw Error('copy kept source references')
 return p`);
  assert.equal(r.moves.length, 2);
  assert.equal(r.moves[1].degrees, -r.moves[0].degrees);
  assert.equal(r.moves[1].pivot[0], -1);
  assert.notEqual(r.moves[1].pins[0], r.moves[0].pins[0]);
  assert.equal(r.clears[1].a[0], r.moves[1].id);
  assert.equal(r.intos[1].targets[0], r.moves[1].pins[0]);
  assert.deepEqual(inspectFit(r).faults, []);
});
test('moving a duplicate leaves the first piece alone and shares the output shape', async () => {
  const r = await make(`const p=part(),a=p.add(box([1,1,1]),{x:1})
 p.add(another(a),{x:2})
 return p`);
  assert.equal(r.shapes.length, 1);
  assert.deepEqual(
    r.things.slice(1).map((t) => t.matrix[12]),
    [1, 3],
  );
});
test('a mirrored soft limb keeps its stations and reflects the sampling field', async () => {
  const m = await make(`const a=limb([.2,0,0],[.6,0,0],.15)
 const b=mirrored(a)
 if(Math.abs(b.along(.5).x+.4)>1e-6)throw Error('station')
 return soft(b,'#fac',{detail:.035})`);
  assert(Math.max(...m.shapes[0].positions.filter((_, i) => i % 3 === 0)) < 0);
});

test('a template is used by its placed copies but an unrelated unused original still counts', async () => {
  const v = await make(
    'const p=part(),template=box([1,1,1]),lost=box([2,2,2]);p.add(another(template));return p',
  );
  assert.deepEqual(
    v.unused.map((u) => u.name),
    ['lost'],
  );
});
