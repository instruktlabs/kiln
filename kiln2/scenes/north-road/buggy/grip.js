import { Euler, Matrix4, Quaternion, Vector3 } from 'three';

// The palm's +Y is the back of the hand and +Z points to the thumb.
// Build this frame in wheel space. The hands rotate with the wheel at nine and three.
const forward = new Vector3(0, -0.27, 0.37).normalize();
const tangent = new Vector3(0, 0.37, 0.27).normalize();
const Z = new Vector3(0, 0, 1),
  Y = new Vector3(0, 1, 0);

// Fractions of the closed sword grip for a 29 mm wheel section. The little
// finger curls less as the rim curves away. Oppose the thumb separately.
const curl = {
  index: [0.812, 0.457, 0.969],
  middle: [0.637, 0.706, 0.748],
  ring: [0.526, 0.685, 0.7],
  little: [0.329, 0.435, 0.905],
  thumb: [0.9, 1.32, 0.15],
};
export function gripWheel(ctx, s) {
  const prefix = s > 0 ? '' : 'right_';
  const local = new Quaternion()
    .setFromRotationMatrix(
      new Matrix4().makeBasis(forward.clone().multiplyScalar(s), new Vector3(s, 0, 0), tangent),
    )
    .multiply(new Quaternion().setFromAxisAngle(Y, -s * 0.072))
    .multiply(new Quaternion().setFromAxisAngle(Z, -s * 0.042));
  // Local offset from wrist to the centreline of the rim, fitted against the skin.
  const wrist = new Vector3(0.070523 * s, -0.034186, 0).applyQuaternion(local).negate();
  wrist.x += s * 0.165;
  const flesh = ctx.body?.getObjectByName('flesh');
  const joints = [];
  let fist;
  if (flesh) {
    const guard = ctx.animations.find((clip) => clip.name === 'guard');
    const tracks = new Map(guard.tracks.map((track) => [track.name, track.values]));
    fist = flesh.morphTargetDictionary[prefix + 'fist'];
    // The original sword clip closes the right hand slightly more than the left.
    const strength = tracks.get('flesh.morphTargetInfluences')[fist];
    for (const [name, amounts] of Object.entries(curl)) {
      for (const [i, segment] of ['near', 'mid', 'tip'].entries()) {
        const id = prefix + name + '_' + segment;
        const joint = ctx.body.getObjectByName(id);
        const half = ctx.body.getObjectByName(id + '_half');
        const source = new Quaternion().fromArray(tracks.get(id + '.quaternion')).normalize();
        const q = new Quaternion().slerp(source, (0.9 * amounts[i]) / strength);
        if (name === 'thumb' && i === 0)
          q.premultiply(new Quaternion().setFromEuler(new Euler(0.186, -s * 0.714, -s * 0.169)));
        const open = name === 'thumb' ? q.clone() : new Quaternion().slerp(q, 0.12);
        if (name === 'thumb' && i === 0)
          open.premultiply(new Quaternion().setFromAxisAngle(Z, -s * 0.68));
        joints.push({ joint, half, q, open });
      }
    }
  }
  const target = new Vector3(),
    rotation = new Quaternion(),
    finger = new Quaternion();
  return {
    target,
    rotation,
    place(rim, brace, amount, clearance) {
      target.copy(wrist);
      target.x += s * 0.046 * (1 - amount);
      target.addScaledVector(forward, -clearance);
      rim.localToWorld(target);
      rim.getWorldQuaternion(rotation).multiply(local);
      for (const { joint, half, q, open } of joints) {
        joint.quaternion.slerp(finger.copy(open).slerp(q, amount), brace);
        if (half) half.quaternion.identity().slerp(joint.quaternion, 0.5);
      }
      if (flesh) {
        const weights = flesh.morphTargetInfluences;
        weights[fist] += (0.76 - weights[fist]) * brace;
      }
    },
  };
}
