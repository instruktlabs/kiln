import assert from 'node:assert/strict';
import { impactLoss } from '../scenes/north-road/buggy/traction.mjs';

export function handling(ctx, car) {
  const { keys } = ctx;
  function run(n, ...codes) {
    keys.clear();
    for (const key of codes) keys.add(key);
    for (let j = 0; j < n; j++) car.update(1 / 60);
  }
  function reset() {
    car.recover();
    run(30);
  }
  ctx.surface = () => 'trail';
  function turn(key) {
    reset();
    run(120, 'KeyW');
    const initial = car.speed;
    run(45, 'KeyW', 'KeyA', ...key);
    const slip = car.slip;
    const yaw = car.yaw;
    const drift = car.drift;
    run(20, 'Space');
    assert.equal(car.drift, 0);
    return { initial, slip, yaw, drift };
  }
  const corner = turn([]),
    slide = turn(['ShiftLeft']),
    other = turn(['ShiftRight']);
  assert.deepEqual(other, slide);
  assert.equal(slide.drift, 1);
  assert.equal(corner.drift, 0);
  assert(Math.abs(slide.slip) > Math.abs(corner.slip));
  reset();
  run(480, 'KeyW');
  const peak = car.speed;
  car.slow(impactLoss(20));
  const retained = car.speed / peak;
  assert(peak > 20 && retained > 0.8);
  reset();
  ctx.ground = (x, z) => (x > -3.4 && z > 5 ? 0.075 : 0);
  run(1);
  const travel = car.wheels.map((w) => w.travel);
  assert(travel[0] > 0.05 && travel.slice(1).every((value) => Math.abs(value) < 0.015));
  return { corner, slide, peak, retained, travel };
}
