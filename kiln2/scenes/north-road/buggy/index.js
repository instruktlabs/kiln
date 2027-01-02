import * as T from 'three';
import { driver } from './driver.js';
import { joinFrame, joinMoving } from './join.js';
import { mudKit } from './mud.js';
import { attachPedals } from './pedals.js';

import { rig } from './rig.js';
import { sideForce, traction } from './traction.mjs';

const V = T.Vector3,
  { clamp } = T.MathUtils;
const ground = (ctx, x, z) => ctx.castle?.ground(x, z) ?? ctx.ground(x, z);
const move = (x, target, s) => x + clamp(target - x, -s, s);

export async function createBuggy(ctx, model, pedalModel) {
  const { scene } = model;
  scene.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = !o.material.transparent;
      o.receiveShadow = true;
    }
  });
  joinFrame(scene);
  const mud = mudKit(scene);
  const pedalAsset = pedalModel;
  const pedals = attachPedals(scene, pedalAsset.scene);
  joinMoving(scene);
  const { apply, wheels, rim } = rig(scene);
  const position = scene.position;
  ctx.scene.add(scene);
  const seat = driver(ctx, scene, rim, pedals);
  let yaw = 0,
    speed = 0,
    side = 0,
    drift = 0,
    turn = 0,
    steer = 0,
    pitch = 0,
    roll = 0,
    vy = 0,
    dp = 0,
    dr = 0,
    riding = false,
    recovering = false;
  function recover() {
    speed = drift = side = turn = steer = pitch = roll = vy = dp = dr = yaw = 0;
    position.set(-3.4, ground(ctx, -3.4, 4), 4);
    for (const w of wheels) w.travel = 0;
    scene.rotation.set(0, 0, 0, 'YXZ');
  }
  recover();
  function input(...codes) {
    return riding && !seat.transitioning && codes.some((k) => ctx.keys.has(k)) ? 1 : 0;
  }
  function step(dt) {
    const requested = input('KeyW', 'ArrowUp') - input('KeyS', 'ArrowDown');
    const lock = input('KeyA', 'ArrowLeft') - input('KeyD', 'ArrowRight');
    pedals.press(dt, requested, input('Space'));
    const throttle = pedals.input.throttle;
    const brake = !riding || seat.transitioning ? 1 : pedals.input.braking;
    drift = move(drift, input('ShiftLeft', 'ShiftRight') && !brake ? 1 : 0, dt * 4);
    steer = move(steer, lock / (1 + (0.008 - 0.0045 * drift) * speed * speed), dt * 3);
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    let ay = -9.81,
      ap = 0,
      ar = 0,
      ax = 0,
      az = 0,
      at = 0;
    // Each contact supplies vertical support and a shared budget for both tyre forces.
    for (const w of wheels) {
      const { x, z } = w,
        wx = position.x + c * x + s * z,
        wz = position.z + c * z - s * x;
      const floor = ground(ctx, wx, wz),
        lift = position.y + roll * x - pitch * z;
      const compression = floor - lift;
      w.point.set(wx, floor, wz);
      w.travel = clamp(compression, -0.1, 0.11);
      const rate = vy + dr * x - dp * z;
      const load =
        compression < -0.1
          ? 0
          : clamp(
              (9.81 + 155 * w.travel - 13 * rate + 1000 * Math.max(0, compression - 0.11)) * 0.25,
              0,
              28,
            );
      w.load = load;
      ay += load;
      ap -= load * z;
      ar += load * x;
      w.surface = ctx.surface(wx, wz);
      const surface = w.surface,
        mud = surface === 'mud';
      const grip = load * (mud ? 0.42 : surface === 'grass' ? 0.76 : 1.08);
      const a = w.front ? steer * 0.46 : 0,
        h = Math.cos(a),
        l = Math.sin(a);
      const along = speed - turn * x,
        across = side + turn * z;
      const long = along * h + across * l,
        lat = across * h - along * l;
      w.spin = (w.spin + (dt * long) / 0.36) % (Math.PI * 2);
      const f = traction(long, speed, throttle, brake, mud);
      const g = sideForce(lat, speed, w.front, drift);
      const scale = Math.min(1, grip / Math.max(0.0001, Math.hypot(f, g)));
      const forward = scale * (h * f - l * g),
        lateral = scale * (l * f + h * g);
      az += forward;
      ax += lateral;
      at += lateral * z - forward * x;
    }
    vy += ay * dt;
    position.y += vy * dt;
    dp += (dt * (ap - 0.37 * az - 1.8 * dp)) / 1.16;
    dr += (dt * (ar + 0.37 * ax - 1.8 * dr)) / 0.75;
    pitch = clamp(pitch + dt * dp, -0.48, 0.48);
    roll = clamp(roll + dt * dr, -0.47, 0.47);
    const ahead = speed + (az + side * turn) * dt;
    side += (ax - speed * turn) * dt;
    speed = ahead;
    turn += (at * dt) / 1.42;
    if (drift > 0) turn *= Math.exp(-drift * dt * 1.32);
    yaw += turn * dt;
    const to = new V(
      position.x + (speed * s + side * c) * dt,
      position.y,
      position.z + (speed * c - side * s) * dt,
    );
    const next = ctx.castle?.resolve(position, to.clone(), 1.2, 1.55) ?? to.clone();
    // Swept in <=1/120 s steps. Cover the nose and tail with a capsule.
    if (ctx.trees)
      for (const [x, z, scale] of ctx.trees) {
        const reach = 1.2 + 0.6 * scale;
        if (Math.abs(next.x - x) > reach + 0.51 || Math.abs(next.z - z) > reach + 0.51) continue;
        const along = clamp((x - next.x) * s + (z - next.z) * c, -0.51, 0.51);
        const dx = next.x + along * s - x,
          dz = next.z + along * c - z,
          d = Math.hypot(dx, dz);
        if (d < reach) {
          if (d > 0.000001) {
            next.x += dx * (reach / d - 1);
            next.z += dz * (reach / d - 1);
          } else {
            next.x += reach * c;
            next.z -= reach * s;
          }
        }
      }
    if (Math.hypot(next.x - to.x, next.z - to.z) > 0.0001) {
      speed *= 0.38;
      side *= 0.38;
      turn *= 0.6;
    }
    position.x = next.x;
    position.z = next.z;
    if (position.y < -4 || !Number.isFinite(position.lengthSq())) recover();
  }
  function update(dt) {
    if (input('KeyF') && !recovering) recover();
    recovering = !!input('KeyF');
    const n = Math.max(1, Math.ceil(dt * 120));
    for (let i = 0; i < n; i++) step(dt / n);
    scene.rotation.set(pitch, yaw, roll, 'YXZ');
    // Reconstruct contact after integration, at the actual hub, including tilt.
    const matrix = scene.matrix.makeRotationFromQuaternion(scene.quaternion).elements;
    for (const w of wheels) {
      const x = w.hub.x,
        z = w.hub.z;
      const wx = position.x + matrix[0] * x + matrix[4] * w.hub.y + matrix[8] * z;
      const wz = position.z + matrix[2] * x + matrix[6] * w.hub.y + matrix[10] * z;
      const floor = ground(ctx, wx, wz);
      w.point.set(wx, floor, wz);
      w.travel = clamp(
        (floor + 0.36 - position.y - matrix[1] * x - matrix[9] * z) / matrix[5] - 0.36,
        -0.1,
        0.11,
      );
    }
    apply(steer);
    scene.updateMatrixWorld(true);
    mud.update(dt, wheels, speed);
  }
  update(0);
  return {
    position,
    wheels,
    mud,
    pedals,
    scene,
    update,
    recover,
    cloth: seat.cloth,
    get folds() {
      return seat.folds;
    },
    get yaw() {
      return yaw;
    },
    get drift() {
      return drift;
    },
    get slip() {
      return side;
    },
    get speed() {
      return speed;
    },
    get riding() {
      return riding;
    },
    get transitioning() {
      return seat.transitioning;
    },
    enter() {
      if (!riding) {
        riding = true;
        seat.begin(true);
      }
    },
    exit() {
      riding = false;
      seat.begin(false);
      return seat.outside.clone();
    },
    slow(fraction) {
      speed *= 1 - clamp(fraction, 0, 1);
    },
    pose(body, dt) {
      seat.pose(body, dt);
    },
  };
}
