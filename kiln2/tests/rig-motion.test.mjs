import assert from 'node:assert/strict';
import test from 'node:test';
import { validateBytes } from 'gltf-validator';
import { glb } from '../lib/file/glb.js';

function garment() {
  const shape = {
    positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
    indices: [0, 1, 2],
    normals: [0, 0, 1, 0, 0, 1, 0, 0, 1],
    targets: { fold: [0, 0, 0, 0, 0, 0, 0, 0, 0.2] },
    normalTargets: { fold: [0, 0, 0, 0, 0, 0, 0, -0.2, -0.02] },
  };
  const record = {
    draft: false,
    moves: [],
    things: [
      {
        parent: -1,
        name: 'fabric',
        matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
        shape: 0,
        surface: 0,
      },
    ],
    shapes: [shape],
    surfaces: [{ color: '#ffffff', flat: true }],
    clips: [
      {
        name: 'step',
        times: [0, 1],
        tracks: [],
        options: {},
        samples: [
          { id: 0, path: 'weights', times: [0, 0.45, 1], values: [0, 1, 0] },
          { id: 0, path: 'translation', times: [0, 1], values: [0, 0, 0, 0, 1, 0] },
        ],
      },
    ],
  };
  return record;
}
test('cloth can have its own key times, animated normals and a visible lining', async () => {
  const bytes = await glb(garment());
  const doc = JSON.parse(
    new TextDecoder().decode(bytes.slice(20, 20 + new DataView(bytes.buffer).getUint32(12, true))),
  );
  const clip = doc.animations[0];
  assert.deepEqual(
    clip.channels.map((c) => c.target.path),
    ['weights', 'translation'],
  );
  assert.deepEqual(
    clip.samplers.map((s) => doc.accessors[s.input].count),
    [3, 2],
  );
  assert.equal(doc.materials[0].doubleSided, true);
  assert(Number.isInteger(doc.meshes[0].primitives[0].targets[0].NORMAL));
  const { issues } = await validateBytes(bytes);
  assert.equal(issues.numErrors + issues.numWarnings, 0, JSON.stringify(issues.messages));
});
test('one animated weight per named shape for every sample', async () => {
  const bad = garment();
  bad.clips[0].samples[0].values.pop();
  await assert.rejects(glb(bad), /weight/i);
  const wrong = garment();
  wrong.shapes[0].normalTargets.fold.pop();
  await assert.rejects(glb(wrong), /normal/i);
});
test('SDK compiles a native animated surface through the same Kiln record, fit and glTF checks', async () => {
  const { buildRig } = await import('../lib/host/sdk.js');
  const job = garment();
  Object.assign(job, { unused: [], stated: [], joins: [], intos: [], clears: [] });
  job.things[0].source = { file: 'tailor.js', line: 1 };
  const a = await buildRig(job, 'tailor.js');
  assert.equal(a.report.entry, 'tailor.js');
  assert.equal(a.report.issues.numErrors, 0);
  assert.equal(a.report.fit.faults.length, 0);
  assert(a.glb.byteLength > 120);
  const b = garment();
  await assert.rejects(
    buildRig({ ...job, things: [{ ...b.things[0], parent: 0 }] }, 'loop.js'),
    /parent/,
  );
});
