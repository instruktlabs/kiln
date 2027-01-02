// Some desktop browsers accept pointer lock, but do not support raw deltas.
// Never retry permission refusals. The change event confirms actual ownership.
export async function capture(canvas) {
  if (typeof canvas.requestPointerLock !== 'function') return false;
  try {
    await canvas.requestPointerLock({ unadjustedMovement: true });
    return true;
  } catch (e) {
    if (e.name !== 'NotSupportedError') return false;
    try {
      await canvas.requestPointerLock();
      return true;
    } catch {
      return false;
    }
  }
}
export function mouseLook(canvas, button, look, strike, clear) {
  const doc = canvas.ownerDocument;
  const locked = () => doc.pointerLockElement === canvas;
  let drag = null,
    pending = false;
  const label = () => {
    button.textContent = locked() ? 'Esc · Release mouse' : 'Capture mouse';
    button.setAttribute('aria-pressed', String(locked()));
    button.disabled = false;
  };
  function reset(clearHeld = true) {
    drag = null;
    pending = false;
    if (clearHeld) clear();
    label();
  }
  function failed() {
    pending = false;
    if (!locked()) button.textContent = 'Retry capture · drag to look';
  }
  async function request() {
    if (pending || locked()) return;
    pending = true;
    if (!(await capture(canvas))) failed();
  }
  button.addEventListener('click', () => {
    button.blur();
    if (locked()) doc.exitPointerLock();
    else request();
  });
  // Acquiring capture does not generate a new keydown for a held W.
  doc.addEventListener('pointerlockchange', () => reset(!locked()));
  doc.addEventListener('pointerlockerror', failed);
  doc.addEventListener('mousemove', (e) => {
    if (locked() && (e.movementX || e.movementY)) look(e.movementX, e.movementY);
  });
  canvas.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    if (locked()) {
      strike();
      return;
    }
    canvas.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
  });
  canvas.addEventListener('pointermove', (e) => {
    if (locked() || drag?.id !== e.pointerId) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (!drag.moved && dx * dx + dy * dy < 16) return;
    drag.moved = true;
    drag.x = e.clientX;
    drag.y = e.clientY;
    look(dx, dy);
  });
  canvas.addEventListener('pointerup', (e) => {
    if (drag?.id !== e.pointerId) return;
    const tap = !drag.moved;
    drag = null;
    if (!tap) return;
    if (e.pointerType === 'mouse') request();
    else strike();
  });
  for (const event of ['lostpointercapture', 'pointercancel'])
    canvas.addEventListener(event, (e) => {
      if (e.pointerId === drag?.id) drag = null;
    });
  function blur() {
    if (locked()) doc.exitPointerLock();
    reset();
  }
  window.addEventListener('blur', blur);
  doc.addEventListener('visibilitychange', () => {
    if (doc.hidden) blur();
  });
  return {
    locked,
    cancel() {
      drag = null;
    },
    get aiming() {
      return locked() || !!drag;
    },
  };
}
