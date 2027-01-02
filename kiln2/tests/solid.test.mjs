import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild-wasm';
import { Raycaster, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { glb } from '../lib/file/glb.js';
import { execute } from '../lib/host/node.js';
import { measure } from '../proof/measure.mjs';
import { inChrome } from './helpers/chrome.mjs';

const job = {
  draft: false,
  entry: 'lock.js',
  files: {
    'lock.js': `import {part,box,rod,turned} from 'kiln';
export function lock(){
 const p=part();
 const block=p.add(box([.3,.06,.22],'#922'));
 block.cut(rod([.04,-.05,0],[.04,.05,0],.04,'#777',{sides:8}));
 block.round(.004);
 p.add(turned([[0,0],[.015,0],[.012,.02],[0,.02]],'#888',{sides:24}),{x:-.08,bottom:block.top});
 return p;
}`,
  },
};
test('an offset through cut survives rounding, readback and a second build in Chrome', {
  timeout: 45000,
}, async () => {
  const res = await execute(job);
  assert.deepEqual(res.issues, []);
  assert.equal(res.value.shapes.length, 2);
  assert.equal(res.value.unused.length, 0);
  const bytes = await glb(res.value);
  const m = await measure(Buffer.from(bytes), Buffer.from(JSON.stringify(res.value)));
  assert.ok(m.triangles > 110);
  const model = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, '');
  model.scene.updateMatrixWorld(true);
  const hits = (x) =>
    new Raycaster(new Vector3(x, 0.1, 0), new Vector3(0, -1, 0)).intersectObject(model.scene, true);
  assert.equal(hits(0.04).length, 0);
  assert.ok(hits(-0.03).length);
  const packet = await build({
    entryPoints: ['lib/host/page.js'],
    bundle: true,
    platform: 'browser',
    format: 'iife',
    globalName: 'host',
    write: false,
  });
  const other = await inChrome(packet.outputFiles[0].text, `host.execute(${JSON.stringify(job)})`);
  assert.deepEqual(other.issues, []);
  assert.equal(JSON.stringify(other.value) === JSON.stringify(res.value), true);
});
