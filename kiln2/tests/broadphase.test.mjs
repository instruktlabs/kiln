import assert from 'node:assert/strict';
import test from 'node:test';
import { MeshBVH } from 'three-mesh-bvh';
import { inspectFit } from '../lib/check/fit.js';
import { execute } from '../lib/host/node.js';

test('fixed groups report their exact nearest pair without triangle tests for distant candidates', async (t) => {
  const { value, issues } = await execute({
    draft: false,
    entry: 'row.js',
    files: {
      'row.js':
        "import {part,box} from 'kiln';export function row(){const p=part(),a=p.add(part()),b=p.add(part());for(let i=0;i<15;i++){a.add(box([1,1,1]),{x:-i*2});b.add(box([1,1,1]),{x:1.125+i*2})}p.clear(a,b,.11);return p}",
    },
  });
  assert.deepEqual(issues, []);
  const count = t.mock.method(MeshBVH.prototype, 'closestPointToGeometry');
  const result = inspectFit(value);
  assert.equal(result.distances[0].mm, 125);
  assert.deepEqual(result.faults, []);
  assert(
    count.mock.callCount() < 10,
    'fixed broad phase did not prune ' + count.mock.callCount() + ' queries',
  );
});

test('a support contact query can stop at the first triangle within tolerance', async (t) => {
  const { value } = await execute({
    entry: 'load.js',
    files: {
      'load.js':
        "import {part,rod} from 'kiln';export function load(){const p=part();p.add(rod([0,0,0],[0,1,0],.2));p.add(rod([0,1,0],[0,2,0],.18));return p}",
    },
  });
  const count = t.mock.method(MeshBVH.prototype, 'closestPointToGeometry');
  const result = inspectFit(value);
  assert.deepEqual(result.faults, []);
  assert(count.mock.calls.some((c) => c.arguments[4] > 0 && c.arguments[4] <= 1e-6));
});
