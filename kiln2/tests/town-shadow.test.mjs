import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as T from 'three';
import { cacheTown } from '../scenes/north-road/castle/shadows.js';

test('castle, drawbridge and passing actors cast into separate maps in one sun direction', () => {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera();
  const sun = new T.DirectionalLight(),
    direction = new T.Vector3(0.46, 0.74, -0.55).normalize();
  const root = new T.Group(),
    bridge = new T.Group(),
    deck = new T.Mesh(),
    links = new T.Mesh();
  const wall = new T.Mesh(new T.BoxGeometry(50, 16, 64)),
    actor = new T.Mesh();
  wall.position.set(0, 8, 67);
  scene.add(sun, sun.target, root, actor);
  bridge.add(deck);
  root.add(wall, bridge, links);
  for (const o of [wall, deck, links, actor]) o.castShadow = true;
  const maps = cacheTown({ scene, camera, sun, direction }, root, bridge, links);
  assert.ok(sun.shadow.shadowNode);
  assert.equal(scene.children.filter((o) => o.isLight).length, 1);
  for (const [node, casters] of [
    [maps.town, [wall]],
    [maps.bridge, [deck, links]],
    [sun, [actor]],
  ]) {
    const light = node.shadow;
    for (const mesh of [wall, deck, links, actor]) {
      assert.ok(camera.layers.test(mesh.layers));
      assert.equal(light.camera.layers.test(mesh.layers), casters.includes(mesh));
    }
    if (node === sun) continue;
    assert.equal(
      node.position.clone().sub(node.target.position).normalize().distanceTo(direction) < 1e-8,
      true,
    );
    assert.equal(light.autoUpdate, false);
    assert.equal(light.needsUpdate, true);
    light.needsUpdate = false;
  }
  maps.moveBridge();
  assert.equal(maps.bridge.shadow.needsUpdate, true);
  assert.equal(maps.town.shadow.needsUpdate, false);
  const town = maps.town;
  town.shadow.updateMatrices(town);
  for (const x of [-25, 25])
    for (const y of [0, 16])
      for (const z of [35, 99]) {
        const point = new T.Vector3(x, y, z).project(town.shadow.camera);
        assert.ok(point.toArray().every((axis) => Math.abs(axis) < 1));
      }
});
