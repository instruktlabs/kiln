// Android can expand innerWidth to the width of an unstyled canvas.
// Capture the actual visible rectangle before touching the drawing buffer.
export function visibleBox(root, view) {
  const width = Math.max(1, Math.floor(Math.min(root.clientWidth, view?.width ?? Infinity)));
  const height = Math.max(1, Math.floor(Math.min(root.clientHeight, view?.height ?? Infinity)));
  return {
    width,
    height,
    left: Math.floor(view?.offsetLeft ?? 0),
    top: Math.floor(view?.offsetTop ?? 0),
  };
}

export function screenToggle(doc, button, fit) {
  if (!doc.fullscreenEnabled || !doc.documentElement.requestFullscreen) {
    button.hidden = true;
    return;
  }
  const sync = () => {
    const active = !!doc.fullscreenElement;
    button.title = active ? 'Exit full screen' : 'Full screen';
    button.setAttribute('aria-label', button.title);
    button.setAttribute('aria-pressed', String(active));
    fit();
  };
  doc.addEventListener('fullscreenchange', sync);
  button.onclick = async () => {
    button.blur();
    try {
      if (doc.fullscreenElement) await doc.exitFullscreen();
      else await doc.documentElement.requestFullscreen();
    } catch {
      sync();
      button.title = 'Full screen unavailable. Try opening this scene in its own tab.';
    }
  };
  sync();
}
export function sizeScene(renderer, camera, quality) {
  const fit = () => {
    const { width, height, left, top } = visibleBox(document.documentElement, window.visualViewport);
    Object.assign(document.body.style, {
      width: `${width}px`,
      height: `${height}px`,
      left: `${left}px`,
      top: `${top}px`,
    });
    renderer.setPixelRatio(quality.scale(width, height, devicePixelRatio));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  fit();
  window.visualViewport?.addEventListener('resize', fit);
  window.visualViewport?.addEventListener('scroll', fit);
  window.addEventListener('resize', fit);
  screenToggle(document, document.getElementById('fullscreen'), fit);
}
