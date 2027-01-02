import { AnimationMixer, MathUtils as M, Matrix4, Vector3 } from 'three';
import { footing } from './feet.js';
import { carrier } from './garments.js';

// Travel follows the view even while the visual pose catches up. Read the
// projected forward axis, since dismounts can leave a pitched quaternion.
export function travelDirection(out, body, x, z, yaw, dt) {
  out.set(0, 0, 1).applyQuaternion(body.quaternion);
  const facing = Math.atan2(out.x, out.z);
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  out.set(x * c + z * s, 0, z * c - x * s).normalize();
  const turn = Math.atan2(out.x, out.z) - facing;
  body.rotation.set(0, facing + M.clamp(Math.atan2(Math.sin(turn), Math.cos(turn)), -8 * dt, 8 * dt), 0);
}

// Both strides use the same contact phase. Their authored clocks include
// retiming. Interpolate the clocks at the phase actually reached on the road.
export function motion(body, animations, clocks, bladePoints) {
  const mixer = new AnimationMixer(body),
    hips = body.getObjectByName('hips');
  const feet = footing(body, animations),
    fit = carrier(body);
  const layers = animations.map((clip) => {
    const { name, duration } = clip;
    const stride = name.startsWith('walk') ? 1.431 : name.startsWith('run') ? 2.31 : 0;
    const loop = name === 'stand' || name === 'guard';
    return {
      name,
      duration,
      stride,
      loop,
      clock: clocks[name].seconds,
      action: mixer.clipAction(clip),
      origin: 0,
      weight: name === 'stand' ? 1 : 0,
      time: 0,
    };
  });
  const byName = new Map(layers.map((s) => [s.name, s]));
  function activate(s) {
    const a = s.action;
    a.reset().setEffectiveWeight(s.weight).play();
    a.paused = true;
    a.time = Math.min(s.time, s.duration - 1e-6);
  }
  function bind(name, anchor, time) {
    const a = byName.get(name).action;
    mixer.stopAllAction();
    a.reset().setEffectiveWeight(1).play();
    a.paused = true;
    a.time = time;
    mixer.update(0);
    body.updateMatrixWorld(true);
    return anchor.matrixWorld.clone().invert().multiply(blade.matrixWorld);
  }
  const blade = body.getObjectByName('held_1'),
    hook = body.getObjectByName('hook'),
    palm = body.getObjectByName('right_palm');
  const stowed = bind('stand', hook, 0),
    held = bind('to arms', palm, 1.1);
  const endpoints = bladePoints?.(body, blade, palm),
    local = new Matrix4();
  const dest = new Vector3(),
    direction = new Vector3();
  function constrain(inHand) {
    local
      .copy(blade.parent.matrixWorld)
      .invert()
      .multiply((inHand ? palm : hook).matrixWorld)
      .multiply(inHand ? held : stowed);
    local.decompose(blade.position, blade.quaternion, blade.scale);
    blade.updateMatrixWorld(true);
  }
  let last = 'stand',
    phase = 0,
    elapsed = 1,
    blend = 0.22;
  function step(dt, name, travel, ride, restart = false, intent) {
    const current = byName.get(name);
    if (last !== name || restart) {
      for (const s of layers) s.origin = s.weight;
      current.time = 0;
      elapsed = 0;
      blend = current.stride ? 0.25 : 0.22;
      if (current.stride && !layers.some((s) => s.stride && s.weight > 0.01)) phase = 0.115;
      last = name;
    }
    elapsed += dt;
    const w = M.smoothstep(elapsed, 0, blend);
    let stride = 0,
      speed = 0;
    for (const s of layers) {
      s.weight = M.lerp(s.origin, s === current ? 1 : 0, w);
      if (!s.weight) continue;
      stride += s.weight * s.stride;
      speed += (s.weight * s.stride) / s.duration;
      if (!s.stride) s.time = s.loop ? (s.time + dt) % s.duration : Math.min(s.duration, s.time + dt);
    }
    let actual = 0;
    if (stride > 0 && dt > 0 && !ride) {
      if (intent) direction.copy(intent);
      else if (intent === undefined || !direction.lengthSq())
        direction.set(0, 0, 1).applyQuaternion(body.quaternion);
      const to = travel(body.position, dest.copy(body.position).addScaledVector(direction, speed * dt));
      actual = Math.hypot(to.x - body.position.x, to.z - body.position.z);
      phase = (phase + Math.min(actual, speed * dt) / stride) % 1;
      body.position.copy(to);
    }
    // Rebind even a stationary pose before IK. Otherwise Three can skip
    // replaying an unchanged channel and accumulate the last frame's offset.
    feet.reset();
    mixer.stopAllAction();
    for (const s of layers) {
      if (!s.weight) continue;
      if (s.stride) {
        const i = phase * (s.clock.length - 1),
          k = Math.floor(i);
        s.time = M.lerp(s.clock[k], s.clock[k + 1], i - k);
      }
      activate(s);
    }
    mixer.update(0);
    hips.position.z -= phase * stride;
    body.updateMatrixWorld(true);
    const time = current.time;
    if (ride) ride(body, dt);
    else {
      // Keep the belt hand attached through the start and end of its swing.
      const still = byName.get('stand').weight;
      if (still > 0 && current.stride) fit('stand', 0, still);
      else fit(name, time, current.name === 'stand' ? still + byName.get('sheathe').weight : 1);
      feet.fix(dt || 1 / 60, name, time, phase, layers);
    }
    constrain(
      name === 'to arms'
        ? time >= 1.1
        : name === 'sheathe'
          ? time < 1.9
          : name === 'guard' || name.endsWith('armed') || name === 'cut' || name === 'slash',
    );
    return { time, phase, actual, speed: dt ? actual / dt : 0 };
  }
  step.endpoints = endpoints;
  return step;
}
