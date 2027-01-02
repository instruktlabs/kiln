import assert from 'node:assert/strict';
import { BufferAttribute, BufferGeometry, Matrix4, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';

// Take the original wheel before batching. Distances use the loaded, posed skin
// triangles and the generated rim and spokes, independently of the IK target.
export function wheelContact(body, scene) {
  const rim = scene.getObjectByName('wheel_front_right');
  const wheel = scene.getObjectByName('wheel_front_right_wheels');
  rim.updateWorldMatrix(true, true);
  const local = new Matrix4().copy(rim.matrixWorld).invert().multiply(wheel.matrixWorld);
  const fixed = new MeshBVH(wheel.geometry.clone().applyMatrix4(local));
  const skin = body.getObjectByName('flesh'),
    g = skin.geometry;
  const bones = skin.skeleton.bones;
  const p = new Vector3(),
    inv = new Matrix4(),
    same = new Matrix4();
  const tangent = new Vector3(0, 0.37, 0.27).normalize();
  const axis = new Vector3(0, 0.27, -0.37).normalize();
  const fingers = ['index', 'middle', 'ring', 'little', 'thumb'];
  const sides = ['', 'right_'].map((prefix) => {
    const ids = [],
      indices = [],
      digits = [],
      used = new Map();
    const names = Array.from({ length: g.attributes.position.count }, (_, i) => {
      const name = bones[g.attributes.skinIndex.getX(i)].name;
      return name.startsWith(prefix) ? name.slice(prefix.length).split('_')[0] : '';
    });
    const ix = g.index.array;
    for (let k = 0; k < ix.length; k += 3) {
      const tri = [ix[k], ix[k + 1], ix[k + 2]];
      if (!tri.some((j) => names[j] === 'palm' || fingers.includes(names[j]))) continue;
      for (const id of tri) {
        if (!used.has(id)) {
          used.set(id, ids.length);
          ids.push(id);
          digits.push(fingers.indexOf(names[id]));
        }
        indices.push(used.get(id));
      }
    }
    assert(fingers.every((_, j) => digits.includes(j)));
    const posed = new BufferGeometry();
    posed.setIndex(indices);
    const position = new BufferAttribute(new Float32Array(ids.length * 3), 3);
    posed.setAttribute('position', position);
    return { posed, position, ids, digits, prefix };
  });
  const results = {
    frames: 0,
    grips: 0,
    nearestDigitMM: Infinity,
    farthestDigitMM: 0,
    triangleGapMM: {},
  };
  function sample(seated) {
    results.frames++;
    inv.copy(rim.matrixWorld).invert().multiply(skin.matrixWorld);
    for (const { posed, position, ids, digits, prefix } of sides) {
      const near = fingers.map(() => Infinity),
        far = near.slice();
      for (const [i, id] of ids.entries()) {
        skin.getVertexPosition(id, p).applyMatrix4(inv);
        position.setXYZ(i, p.x, p.y, p.z);
        const j = digits[i];
        if (j === -1) continue;
        const radial = Math.hypot(p.x, p.dot(tangent)) - 0.165;
        const d = Math.hypot(radial, p.dot(axis)) - 0.0145;
        near[j] = Math.min(near[j], d);
        far[j] = Math.min(far[j], radial);
      }
      posed.computeBoundingBox();
      if (!posed.boundsTree) posed.boundsTree = new MeshBVH(posed);
      else posed.boundsTree.refit();
      const hand = prefix ? 'right' : 'left';
      assert(
        !fixed.intersectsGeometry(posed, same),
        hand + ' hand intersects wheel at frame ' + results.frames,
      );
      if (!seated) continue;
      results.grips++;
      for (const [i, name] of fingers.entries()) {
        assert(near[i] > 0 && near[i] < 0.002, hand + ' ' + name + ' misses the rim');
        assert(far[i] < -0.0145, hand + ' ' + name + ' fails to wrap');
        results.nearestDigitMM = Math.min(results.nearestDigitMM, near[i] * 1000);
        results.farthestDigitMM = Math.max(results.farthestDigitMM, near[i] * 1000);
      }
      // The wheel rotates around the inclined column. The z component reaches
      // ±0.329 at full lock. Record exact triangle gaps at both locks and centre.
      const angle = rim.quaternion.z;
      const lock = Math.abs(angle) > 0.32 ? Math.sign(angle) : Math.abs(angle) < 1e-5 ? 0 : null;
      const key = hand + '/' + lock;
      if (lock !== null && results.triangleGapMM[key] === undefined) {
        const { distance } = fixed.closestPointToGeometry(posed, same);
        assert(distance > 0 && distance < 0.002);
        results.triangleGapMM[key] = distance * 1000;
      }
    }
  }
  return { sample, results };
}
