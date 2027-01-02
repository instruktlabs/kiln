import { AnimationMixer, MathUtils as M, Quaternion as Q, Vector3 as V } from 'three';
import { orient, reach } from '../buggy/driver.js';

const P = (o) => o.getWorldPosition(new V()),
  R = (o) => o.getWorldQuaternion(new Q());
const sides = ['', 'right_'];
export function bindMotion(body, animations) {
  const nodes = new Map();
  body.traverse((node) => {
    if (node.name && !nodes.has(node.name)) nodes.set(node.name, node);
  });
  const get = (n) => nodes.get(n),
    hips = get('hips'),
    chest = get('chest'),
    blade = get('held_1'),
    skin = get('skin');
  const mixer = new AnimationMixer(body);
  mixer.clipAction(animations.find((a) => a.name === 'guard')).play();
  mixer.update(0);
  body.updateMatrixWorld(true);
  for (const eye of ['eye_left', 'eye_right']) {
    const ball = get(eye + '_ball'),
      glass = get(eye + '_window');
    const m = ball.material.clone();
    ball.material = m;
    m.metalness = 0;
    m.roughness = 0.34;
    m.emissiveMap = m.map;
    m.emissive.setRGB(0.48, 0.45, 0.4);
    // The glass transmission pass samples skin behind the eye at small sizes.
    const clear = glass.material.clone();
    glass.material = clear;
    clear.transmission = 0;
    clear.transparent = true;
    clear.opacity = 0.085;
    clear.depthWrite = false;
  }
  const base = R(chest).invert().multiply(R(blade)),
    edge = new V(0, -1, 0).applyQuaternion(base);
  const hold = sides.map((prefix) => {
    const arm = get(prefix + 'upper'),
      fore = get(prefix + 'fore'),
      hand = get(prefix + 'palm'),
      end = blade.worldToLocal(P(hand)),
      turn = R(blade).invert().multiply(R(hand)),
      bind = [];
    arm.traverse((o) => {
      if (o.isBone) bind.push([o, o.quaternion.clone()]);
    });
    const line = P(hand).sub(P(arm)).normalize();
    const elbow = P(fore).sub(P(arm));
    const restPole = elbow
      .addScaledVector(line, -line.dot(elbow))
      .applyQuaternion(R(chest).invert())
      .normalize();
    return { arm, fore, hand, end, turn, bind, restPole };
  });
  mixer.stopAllAction();
  const grip = new V(0, 0.1, 0);
  const axis = new V(1, 0, 0);
  function halves(prefix, names) {
    for (const k of names) {
      const half = get(prefix + k + '_half');
      if (half) half.quaternion.identity().slerp(get(prefix + k).quaternion, 0.5);
    }
  }
  function plates(prefix) {
    for (const k of [55, 80, 92, 100])
      get(prefix + 'upper_part_' + k)
        .quaternion.identity()
        .slerp(get(prefix + 'upper').quaternion, k / 100);
    halves(prefix, ['upper', 'fore', 'palm']);
  }
  function gripPose(name, t, phase) {
    const point = new V(0.036, -0.038, 0.322),
      dir = edge.clone();
    if (name === 'walk armed') {
      point.set(
        0.012 + 0.014 * Math.sin(phase * 6.283),
        -0.023 + 0.01 * Math.cos(phase * 12.566),
        0.335,
      );
      dir.set(-0.055, 0.57, 0.85).normalize();
    } else if (name === 'run armed') {
      point.set(
        -0.032 + 0.026 * Math.sin(phase * 6.283),
        0.029 + 0.021 * Math.cos(phase * 12.566),
        0.325,
      );
      dir.set(-0.32 + 0.05 * Math.sin(phase * 6.283), 0.78, 0.62).normalize();
    } else if (name === 'cut' || name === 'slash') {
      const cut = name === 'cut';
      const keys = cut
        ? [
            [0, 0.036, -0.038, 0.322, ...edge.toArray()],
            [0.29, -0.075, 0.32, 0.275, -0.32, 0.92, -0.27],
            [0.448, -0.07, 0.307, 0.285, -0.33, 0.95, 0.08],
            [0.679, -0.053, -0.018, 0.416, -0.348, 0.085, 0.933],
            [0.836, 0.015, -0.132, 0.337, 0.07, -0.56, 0.81],
            [1.5, 0.036, -0.038, 0.322, ...edge.toArray()],
          ]
        : [
            [0, 0.036, -0.038, 0.322, ...edge.toArray()],
            [0.325, 0.122, 0.125, 0.329, 0.83, 0.23, 0.54],
            [0.565, 0.042, 0.076, 0.414, 0.16, 0.008, 1],
            [0.82, -0.117, 0.016, 0.32, -0.624, -0.04, 0.783],
            [1.25, 0.036, -0.038, 0.322, ...edge.toArray()],
          ];
      const k = Math.max(
          1,
          keys.findIndex((row) => row[0] >= t),
        ),
        a = keys[k - 1],
        b = keys[k],
        u = M.lerp(
          M.smoothstep(t, a[0], b[0]),
          M.clamp((t - a[0]) / (b[0] - a[0]), 0, 1),
          cut ? 0.56 : 0.62,
        );
      point.fromArray(a, 1).lerp(new V().fromArray(b, 1), u);
      // Rotate at a smooth angular rate even across a wide slash.
      dir.fromArray(a, 4).normalize();
      const sweep = new Q().setFromUnitVectors(dir, new V().fromArray(b, 4).normalize());
      dir.applyQuaternion(new Q().slerp(sweep, u));
    }
    return { point, dir };
  }
  function together(name, t, phase, layers) {
    if (
      !(
        name.endsWith('armed') ||
        name === 'cut' ||
        name === 'slash' ||
        name === 'guard' ||
        (name === 'sheathe' && t < 0.22)
      )
    )
      return;
    // Blend one sword transform in chest space. A separate blend on each
    // wrist would let the hands part as the player accelerates or attacks.
    const point = new V(),
      dir = new V();
    let carried = 0;
    for (const s of layers) {
      if (!s.weight) continue;
      // A stationary guard already coincides with the beginning of a
      // strike. Double-easing it delays the hand, then snaps the wrist.
      const lead = (name === 'slash' || name === 'cut') && !s.name.endsWith('armed');
      const pose = lead ? gripPose(name, t, phase) : gripPose(s.name, s.time, phase);
      if (s.name.endsWith('armed')) carried += s.weight;
      if (s.name === 'cut' || s.name === 'slash')
        carried +=
          s.weight *
          M.smoothstep(s.time, 0, 0.28) *
          (1 - M.smoothstep(s.time, s.name === 'cut' ? 0.95 : 0.88, s.name === 'cut' ? 1.5 : 1.25));
      point.addScaledVector(pose.point, s.weight);
      dir.addScaledVector(pose.dir, s.weight);
    }
    dir.normalize();
    const q = R(chest).multiply(new Q().setFromUnitVectors(edge, dir)).multiply(base);
    const centre = chest.localToWorld(point);
    // The support hand leaves first while putting the sword away. Return
    // to the animated fingers, wrist and elbow as a single chain.
    const release = name === 'sheathe' ? M.smoothstep(t, 0, 0.22) : 0;
    for (const [i, { arm, fore, hand, end, turn, bind, restPole }] of hold.entries()) {
      const sampled = release ? bind.map(([joint]) => joint.quaternion.clone()) : null;
      for (const [joint, rot] of bind) joint.quaternion.copy(rot);
      arm.updateMatrixWorld(true);
      const aim = end.clone().sub(grip).applyQuaternion(q).add(centre);
      const pole = new V(i ? -0.57 : 0.57, -0.96, -0.24)
        .lerp(restPole, 1 - carried)
        .applyQuaternion(R(chest));
      reach(arm, fore, hand, aim, pole);
      orient(hand, q.clone().multiply(turn));
      if (sampled)
        for (let j = 0; j < bind.length; j++) bind[j][0].quaternion.slerp(sampled[j], release);
      plates(sides[i]);
    }
    const f = get('flesh').morphTargetInfluences;
    f[3] = M.lerp(0.9, f[3], release);
    f[7] = M.lerp(0.92, f[7], release);
  }
  function gait(phase, layers) {
    let walk = 0,
      run = 0,
      loose = 0;
    for (const s of layers) {
      if (s.name.startsWith('walk')) walk += s.weight;
      if (s.name.startsWith('run')) run += s.weight;
      if (s.name === 'walk') loose = s.weight;
    }
    const weight = walk + run;
    if (weight < 1e-6) return;
    const mix = (a, b) => M.lerp(a, b, run / weight);
    const turn = R(body);
    const pulse = 0.5 - 0.5 * Math.cos(phase * 4 * Math.PI);
    const goals = sides.map((prefix, i) => {
      const foot = get(prefix + 'foot'),
        toes = get(prefix + 'toes'),
        shin = get(prefix + 'shin'),
        thigh = get(prefix + 'thigh');
      const f = (phase + 0.5 * i) % 1,
        side = i ? -1 : 1;
      // Leave the ground before full knee extension. The toe pivot keeps
      // rolling after takeoff and the foot must stay inside the reach arc.
      const travel = mix(1.431, 2.31),
        contact = mix(0.514, 0.305);
      const start = mix(0.305, 0.295);
      const u = Math.max(0, (f - contact) / (1 - contact)),
        m = M.smoothstep(u, 0, 1);
      const z = start - f * travel + m * travel;
      const rise = mix(0.61, 0.72);
      const back = rise * M.smoothstep(f, mix(0.345, 0.092), contact) * (1 - M.smoothstep(u, 0, 0.78));
      const strike =
        mix(0.107, 0.072) * (1 - M.smoothstep(Math.min(f, 0.08), 0, 0.08) + M.smoothstep(u, 0.69, 1));
      const pitch = back - strike;
      const swing = Math.sin(Math.PI * u);
      const air =
        mix(0.034, 0.103) * swing * swing +
        mix(0.021, 0.022) * swing * (1 - M.smoothstep(u, 0.24, 0.83));
      const pivot = pitch > 0 ? 0.134 : -0.05;
      const ax = new Q().setFromAxisAngle(axis, pitch);
      const offset = new V(0, -0.091, pivot),
        move = offset.clone().sub(offset.applyQuaternion(ax));
      const ankle = body.localToWorld(new V(side * mix(0.079, 0.073), 0.091 + air, z).add(move));
      const toe = turn
        .clone()
        .multiply(new Q().setFromAxisAngle(axis, Math.min(0, pitch) + back * M.smoothstep(u, 0, 0.5)));
      const outward = new Q().setFromAxisAngle(new V(0, 1, 0), side * mix(0.035, 0.015));
      const rot = turn.clone().multiply(outward).multiply(ax);
      toe.multiply(outward);
      if (weight < 0.999999) {
        const animated = P(foot);
        const span = ankle.distanceTo(animated);
        ankle.lerp(animated, 1 - weight);
        // A wide return to the staggered guard needs a short recovery step.
        // A linear blend alone skids the sole backwards along the road.
        const arc = Math.sqrt(Math.sin(Math.PI * weight)) * M.smoothstep(span, 0.11, 0.39);
        ankle.y = Math.max(ankle.y, body.position.y + 0.091 + 0.055 * arc);
        rot.slerp(R(foot), 1 - weight);
        toe.slerp(R(toes), 1 - weight);
      }
      return { foot, shin, thigh, ankle, rot, toe, toes, prefix, i };
    });
    hips.position.y = M.lerp(hips.position.y, mix(0.908 + 0.021 * pulse, 0.883 + 0.037 * pulse), weight);
    hips.position.x *= 1 - 0.24 * walk - 0.18 * run;
    hips.updateMatrixWorld(true);
    for (const { foot, shin, thigh, ankle, rot, toe, toes, prefix, i } of goals) {
      const pole = new V(i ? -0.092 : 0.092, 0, 1).applyQuaternion(R(body));
      reach(thigh, shin, foot, ankle, pole);
      orient(foot, rot);
      orient(toes, toe);
      halves(prefix, ['thigh', 'shin', 'foot', 'toes']);
      if (loose > 0) {
        const arm = get(prefix + 'upper'),
          fore = get(prefix + 'fore'),
          palm = get(prefix + 'palm');
        const q = R(palm),
          goal = body.worldToLocal(P(palm)),
          initial = goal.clone();
        goal.x = M.lerp(goal.x, hips.position.x + (i ? -0.262 : 0.313), 0.82);
        goal.z = hips.position.z + 0.015 + (goal.z - hips.position.z) * 0.78;
        goal.y += 0.012;
        const bend = new V(i ? -0.52 : 0.52, -0.2, -1).applyQuaternion(turn);
        bend.lerp(P(fore).sub(P(arm)).normalize(), 1 - loose);
        reach(arm, fore, palm, body.localToWorld(goal.lerp(initial, 1 - loose)), bend);
        orient(palm, q);
        plates(prefix);
      }
    }
  }
  // A small move near full extension can ask for an enormous knee
  // rotation. Limit angular speed on the skeletal chain, before contact
  // correction, then recompute all the intermediate hinges.
  const limits = sides.flatMap((prefix) =>
    ['thigh', 'shin', 'foot', 'toes', 'upper', 'fore', 'palm'].map((key, i) => ({
      bone: get(prefix + key),
      upper: i > 3,
      last: null,
    })),
  );
  return (name, t, phase, layers = [{ name, time: t, weight: 1 }], dt) => {
    const eyelids = skin.morphTargetInfluences,
      blink = M.clamp((eyelids[0] - 0.24) / 0.76, 0, 1);
    eyelids[0] = blink;
    for (const n of ['lashes', 'brows', 'beard', 'tears_right', 'tears_left']) {
      const part = get(n);
      if (part?.morphTargetInfluences) part.morphTargetInfluences[0] = blink;
    }
    gait(phase, layers);
    together(name, t, phase, layers);
    if (dt > 0) {
      const swinging = name === 'walk' || name === 'run',
        step = M.degToRad(438) * dt;
      let legMoved = false,
        armMoved = false;
      for (const l of limits) {
        const q = l.bone.quaternion;
        if (l.last && (!l.upper || swinging) && l.last.angleTo(q) > step) {
          q.copy(l.last.rotateTowards(q, step));
          if (l.upper) armMoved = true;
          else legMoved = true;
        }
        if (!l.last) l.last = q.clone();
        else l.last.copy(q);
      }
      for (const side of sides) {
        if (legMoved) halves(side, ['thigh', 'shin', 'foot', 'toes']);
        if (armMoved) plates(side);
      }
    }
    body.updateMatrixWorld(true);
  };
}
