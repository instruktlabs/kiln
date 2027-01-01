import assert from 'node:assert/strict';
import test from 'node:test';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import { change, faceSamples } from '../lib/check/layers.js';

test('each material uses the centre of its largest connected flat face in world units', () => {
  const g = new Group();
  const mat = new MeshStandardMaterial({ name: 'wood' });
  for (const [x, w] of [
    [1, 1],
    [10, 2],
    [-1, 1],
  ]) {
    const m = new Mesh(new BoxGeometry(w, 1, 0.2), mat);
    m.position.set(x, 2, 3);
    g.add(m);
  }
  g.updateMatrixWorld();
  const [spot] = faceSamples(g);
  assert.equal(spot.name, 'wood');
  assert(Math.abs(spot.area - 2) < 1e-6);
  assert(Math.abs(spot.center.x - 10) < 1e-6 && Math.abs(spot.center.y - 2) < 1e-6);
  assert(Math.abs(Math.abs(spot.center.z - 3) - 0.1) < 1e-5);
  assert.deepEqual(spot.maps, []);
  assert.throws(() => faceSamples(new Group()), /surface/);
});
test('compare all pixels with a strict per-channel threshold and no rounding', () => {
  const before = new Uint8Array(12),
    after = new Uint8Array([0, 6, 6, 0, 0, 7, 255, 255, 255, 0, 0, 0]);
  assert.deepEqual(change(before, after), { pixels: 4, changed: 2, share: 0.5 });
  assert.throws(() => change(before, before.slice(3)), /size/);
  assert.throws(() => change(new Uint8Array(), new Uint8Array()), /size/);
});

if (process.env.KILN_TEST_GPU === '1') {
  test('relief changes the close-up under low light while a plain second surface is named', async () => {
    const { execute } = await import('../lib/host/node.js');
    const { glb } = await import('../lib/file/glb.js');
    const { layerReport } = await import('../lib/picture/layer-report.js');
    const { value, issues } = await execute({
      entry: 'tile.js',
      files: {
        'tile.js':
          "import {box,part,paint} from 'kiln';export function tile(){const p=part();p.add(box([.38,.35,.04],paint(({x})=>({color:'#bfa384',height:.003*Math.sin(137*x),rough:.5+.37*Math.sin(110*x)}))));p.add(box([.1,.1,.1],'#543'),{x:1});return p}",
      },
    });
    assert.deepEqual(issues, []);
    const results = await layerReport(await glb(value));
    assert.equal(results.length, 2);
    assert.equal(results[0].height.pixels, 256 * 256);
    assert(results[0].height.changed > 0 && results[0].roughness.changed > 0);
    assert.deepEqual(results[1].maps, []);
    assert.equal(results[1].name, '#543');
  });
}
