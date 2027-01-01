import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { validateBytes } from 'gltf-validator';
import { MeshoptDecoder } from 'meshoptimizer';
import { Group, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { buildBuggy } from '../scenes/north-road/buggy/build-buggy.mjs';
import { createBuggy } from '../scenes/north-road/buggy/index.js';
import { rig } from '../scenes/north-road/buggy/rig.js';

const [buggy, pedals, destination] = process.argv.slice(2);
assert(destination, 'Supply the two raw program output paths followed by a private destination.');
const components = new Map([
  ['buggy', await readFile(buggy)],
  ['pedals', await readFile(pedals)],
]);
await assert.rejects(buildBuggy(new Map(), destination), /buggy/);
await assert.rejects(buildBuggy(new Map([['buggy', components.get('buggy')]]), destination), /pedals/);
await assert.rejects(
  buildBuggy(
    new Map([
      ['buggy', components.get('pedals')],
      ['pedals', components.get('pedals')],
    ]),
    destination,
  ),
  /buggy/,
);
const read = (f) => readFile(join(destination, f));
const first = await buildBuggy(components, destination);
assert(first.triangles < 300000, 'Packed scene geometry exceeds 300k triangles');
const a = await read('buggy-web.glb'),
  b = await read('pedals.glb');
await buildBuggy(components, destination);
assert(a.equals(await read('buggy-web.glb')));
const header = JSON.parse(a.toString('utf8', 20, 20 + a.readUInt32LE(12)));
assert(
  header.materials.some((m) => m.extensions?.KHR_materials_emissive_strength?.emissiveStrength === 2.5),
  'Lamp intensity must match materials.js',
);
assert(
  header.meshes.length < header.nodes.filter((n) => n.mesh != null).length,
  'Repeated geometry should reuse mesh data',
);
assert(b.equals(await read('pedals.glb')));
for (const bytes of [a, b]) {
  const { issues } = await validateBytes(new Uint8Array(bytes));
  assert.equal(issues.numErrors, 0, JSON.stringify(issues.messages.slice(0, 5)));
}
globalThis.self = globalThis;
globalThis.createImageBitmap = async () => ({
  width: 8,
  height: 8,
  close() {},
});
const parse = (bytes) =>
  new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(Uint8Array.from(bytes).buffer, '');
const model = await parse(a),
  pedalModel = await parse(b);
assert.deepEqual(
  model.animations.map((a) => a.name),
  ['steer', 'bump front right', 'bump front left', 'bump rear right', 'bump rear left', 'roll'],
);
const { scene } = model;
const { apply, wheels, rim } = rig(scene);
assert(rim.position.distanceTo(new Vector3(0.26, 0.83, 0.37)) < 0.0001);
const get = (n) => scene.getObjectByName(n);
assert(get('driver_rails')?.isMesh);
let worst = 0,
  wire = 0,
  travelError = 0;
const v = new Vector3();
for (let i = 0; i <= 32; i++)
  for (let j = 0; j <= 42; j++) {
    const travel = -0.1 + j * 0.005;
    for (const w of wheels) {
      w.travel = travel;
      w.spin = i * 0.754;
    }
    apply(i / 16 - 1);
    scene.updateMatrixWorld(true);
    for (const w of wheels) {
      const s = w.s,
        tag = (w.front ? 'front_' : 'rear_') + (s > 0 ? 'right' : 'left');
      const obj = (n) => get(`${n}_${tag}`);
      const p = (n, ...xyz) => new Vector3(...xyz).applyMatrix4(obj(n).matrixWorld);
      worst = Math.max(
        worst,
        p('upper', s * 0.31, 0.032, -0.142).distanceTo(p('knuckle', -s * 0.03, 0.24, -0.012)),
        p('lower', s * 0.43, 0.017, -0.16).distanceTo(p('knuckle')),
        p('tie', s * 0.367, 0.018, 0).distanceTo(p('knuckle', -s * 0.013, 0.076, -0.128)),
      );
      travelError = Math.max(travelError, Math.abs(p('one').y - 0.36 - travel));
      if (i % 4 || j % 2) continue;
      const spring = obj('spring_damper'),
        eye = p('damper'),
        axis = p('shaft').sub(eye);
      const length = axis.length();
      axis.normalize();
      let min = Infinity,
        max = -Infinity;
      for (let k = 0; k < spring.geometry.attributes.position.count; k++) {
        const along = spring.getVertexPosition(k, v).applyMatrix4(spring.matrixWorld).sub(eye).dot(axis);
        min = Math.min(min, along);
        max = Math.max(max, along);
      }
      wire = Math.max(wire, Math.abs(length - 0.054 - max), Math.abs(min - 0.066));
    }
  }
assert(
  worst < 0.002 && wire < 0.001 && travelError < 0.000011,
  JSON.stringify({ worst, wire, travelError }),
);
const keys = new Set(['KeyW']);
const ctx = { scene: new Group(), keys, ground: () => 0, surface: () => 'mud' };
const car = await createBuggy(ctx, await parse(a), pedalModel);
const gate = car.scene.getObjectByName('driver_gate');
assert(gate?.isMesh && gate.position.distanceTo(new Vector3(0.556, 0.676, -0.36)) < 1e-6);
assert(car.scene.getObjectByName('stiff_assembly')?.isSkinnedMesh);
assert(car.pedals.gas.position.distanceTo(new Vector3(-0.069, 0.023, 0)) < 1e-6);
assert(car.pedals.brake.position.distanceTo(new Vector3(0.162, 0.023, 0)) < 1e-6);
car.pedals.press(0.2, 1, false);
assert(Math.abs(car.pedals.gas.rotation.x + 0.36) < 1e-6);
car.pedals.press(0.2, 1, true);
assert(Math.abs(car.pedals.brake.rotation.x + 0.39) < 1e-6);
car.update(1 / 60);
assert(car.wheels.every((w) => Number.isFinite(w.angle)));
let draws = 0,
  triangles = 0;
car.scene.traverse((o) => {
  if (o.isMesh && o.visible) {
    draws++;
    triangles += o.geometry.index.count / 3;
  }
});
console.log({
  first,
  bytes: [a.length, b.length],
  draws,
  triangles,
  worstLinkMM: worst * 1000,
  wireMM: wire * 1000,
  travelErrorMM: travelError * 1000,
});
