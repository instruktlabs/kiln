export function touchDevice(navigator, coarse, small) {
  return coarse || (navigator.maxTouchPoints > 0 && (small || navigator.userAgentData?.mobile === true));
}
export function stickKeys(x, y, car) {
  const out = [];
  if (x < -0.28) out.push('KeyA');
  if (x > 0.28) out.push('KeyD');
  if (!car && y < -0.28) out.push('KeyW');
  if (!car && y > 0.28) out.push('KeyS');
  return out;
}
export function touchControls(send, action) {
  const root = document.createElement('section');
  root.id = 'touch';
  root.innerHTML =
    '<div id="stick" role="group" aria-label="Movement"><i></i></div><div id="actions"></div>';
  document.body.append(root);
  const stick = root.firstChild,
    knob = stick.firstChild,
    actions = root.lastChild;
  const held = new Map();
  let mode = '',
    finger = null;
  const set = (id, list) => {
    for (const old of held.get(id) ?? []) if (!list.includes(old)) send(old, false);
    for (const key of list) if (!held.get(id)?.includes(key)) send(key, true);
    if (list.length) held.set(id, list);
    else held.delete(id);
  };
  function move(e) {
    if (finger !== e.pointerId) return;
    const r = stick.getBoundingClientRect(),
      a = ((e.clientX - r.x) / r.width) * 2 - 1,
      b = ((e.clientY - r.y) / r.height) * 2 - 1;
    const w = Math.max(1, Math.hypot(a, b));
    knob.style.transform = `translate(${(a / w) * 32}px,${(b / w) * 32}px)`;
    set(finger, stickKeys(a / w, b / w, mode === 'drive'));
  }
  stick.onpointerdown = (e) => {
    if (finger === null) {
      finger = e.pointerId;
      stick.setPointerCapture(finger);
      move(e);
    }
  };
  stick.onpointermove = move;
  function release(e) {
    if (e.pointerId === finger) {
      knob.style.transform = '';
      finger = null;
    }
    set(e.pointerId, []);
    e.target.classList?.remove('pressed');
  }
  for (const type of ['lostpointercapture', 'pointercancel', 'pointerup'])
    root.addEventListener(type, release);
  const clear = () => {
    for (const id of held.keys()) set(id, []);
    knob.style.transform = '';
    finger = null;
    for (const b of actions.children) b.classList.remove('pressed');
  };
  window.addEventListener('blur', clear);
  function show(name) {
    if (name === mode) return;
    clear();
    mode = name;
    actions.replaceChildren();
    const controls =
      name === 'fly'
        ? [
            ['Faster', 'ShiftLeft'],
            ['Up', 'KeyE'],
            ['Down', 'KeyQ'],
          ]
        : name === 'drive'
          ? [
              ['Exit', 'use'],
              ['Recover', 'KeyF'],
              ['Reverse', 'KeyS'],
              ['Drift', 'ShiftLeft'],
              ['Brake', 'Space'],
              ['Gas', 'KeyW'],
            ]
          : [
              ['Run', 'ShiftLeft'],
              ['Use', 'use'],
              ['Draw', 'toggle'],
              ['Slash', 'slash'],
              ['Cut', 'cut'],
            ];
    for (const [label, code] of controls) {
      const b = document.createElement('button');
      b.textContent = label;
      b.dataset.control = code;
      b.onpointerdown = (e) => {
        e.preventDefault();
        b.setPointerCapture(e.pointerId);
        b.classList.add('pressed');
        if (/^[A-Z]/.test(code)) set(e.pointerId, [code]);
        else action(code);
      };
      b.onclick = (e) => {
        if (e.detail === 0 && !/^[A-Z]/.test(code)) action(code);
      };
      actions.append(b);
    }
  }
  return {
    clear,
    update(flight, riding, armed, context) {
      show(flight ? 'fly' : riding ? 'drive' : 'foot');
      if (mode === 'foot') {
        const label = armed ? 'Sheathe' : 'Draw';
        if (actions.children[2].textContent !== label) actions.children[2].textContent = label;
        if (actions.children[1].textContent !== context) actions.children[1].textContent = context;
      }
    },
  };
}
