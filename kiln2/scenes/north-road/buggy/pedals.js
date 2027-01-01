import * as T from 'three';
import { joinMoving } from './join.js';
export function attachPedals(car, rack) {
  const gas = rack.getObjectByName('rack_gas_turns'),
    brake = rack.getObjectByName('rack_brake_turns');
  const skin = joinMoving(rack, true);
  skin.name = 'pedal_box';
  rack.position.set(0.133, 0.208, 0.632);
  car.add(rack);
  const input = { throttle: 0, braking: 0 };
  function press(dt, throttle, stop) {
    const move = (v, t) => v + T.MathUtils.clamp(t - v, -8 * dt, 8 * dt);
    input.throttle = move(input.throttle, stop ? 0 : throttle);
    input.braking = move(input.braking, +stop);
    gas.rotation.x = -0.64 + 0.28 * Math.abs(input.throttle);
    brake.rotation.x = -0.64 + 0.25 * input.braking;
  }
  function foot(s) {
    const pin = s > 0 ? brake : gas;
    const ankle = pin.localToWorld(new T.Vector3(0.069 - s * 0.01, 0.11, 0));
    const q = pin.getWorldQuaternion(new T.Quaternion());
    return { pin, ankle, q };
  }
  return { gas, brake, press, input, foot };
}
