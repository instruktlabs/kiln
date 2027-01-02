import { MathUtils, Vector3 } from 'three';
// Independent input set so that leaving the wheel never passes throttle to the camera.
export function explorer(camera, ground) {
  const keys = new Set(),
    forward = new Vector3(),
    side = new Vector3(),
    delta = new Vector3();
  let active = false,
    yaw = 0,
    pitch = 0,
    speed = 8;
  const look = () => {
    const cp = Math.cos(pitch);
    forward.set(Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp);
    side.set(-Math.cos(yaw), 0, Math.sin(yaw));
    camera.lookAt(delta.copy(camera.position).add(forward));
    camera.updateMatrixWorld();
  };
  return {
    get active() {
      return active;
    },
    get speed() {
      return speed;
    },
    enter() {
      keys.clear();
      active = true;
      camera.getWorldDirection(forward);
      yaw = Math.atan2(forward.x, forward.z);
      pitch = Math.asin(MathUtils.clamp(forward.y, -1, 1));
      camera.fov = 55;
      camera.updateProjectionMatrix();
      look();
    },
    leave() {
      active = false;
      keys.clear();
    },
    clear() {
      keys.clear();
    },
    key(code, held) {
      if (held) keys.add(code);
      else keys.delete(code);
    },
    drag(dx, dy) {
      yaw -= dx * 0.004;
      pitch = MathUtils.clamp(pitch - dy * 0.004, -1.54, 1.54);
      look();
    },
    wheel(dy) {
      speed = MathUtils.clamp(speed * Math.exp(-dy * 0.0016), 0.5, 36);
    },
    step(dt) {
      const pressed = (a, b) => Number(keys.has(a) || keys.has(b));
      const x = pressed('KeyD', 'ArrowRight') - pressed('KeyA', 'ArrowLeft');
      const z = pressed('KeyW', 'ArrowUp') - pressed('KeyS', 'ArrowDown');
      delta.copy(forward).multiplyScalar(z).addScaledVector(side, x);
      delta.y += pressed('KeyE', 'Space') - pressed('KeyQ', 'ControlLeft');
      const p = camera.position;
      p.addScaledVector(
        delta.normalize(),
        Math.min(0.1, dt) * speed * (pressed('ShiftLeft', 'ShiftRight') ? 3 : 1),
      );
      p.x = MathUtils.clamp(p.x, -114, 114);
      p.z = MathUtils.clamp(p.z, -88, 145);
      p.y = MathUtils.clamp(p.y, Math.max(-0.35, ground(p.x, p.z)) + 0.3, 72);
      camera.updateMatrixWorld();
    },
  };
}
