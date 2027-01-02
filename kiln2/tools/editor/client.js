// The page SDK owns linking, execution isolation, fit checks and rendering.
export function mount(engine, originals) {
  const element = (id) => document.getElementById(id);
  const code = element('code');
  const file = element('file');
  const build = element('build');
  const reset = element('reset');
  const view = element('view');
  const pose = element('pose');
  const diagnostics = element('diagnostics');
  const placeholder = element('download');
  const download = document.createElement('a');
  download.id = placeholder.id;
  download.textContent = placeholder.textContent;
  download.setAttribute('aria-disabled', 'true');
  placeholder.replaceWith(download);
  const preview = document.createElement('img');
  preview.id = 'preview';
  preview.alt = 'The gate rendered from your JavaScript';
  element('placeholder').before(preview);
  const directions = {
    perspective: [0.4, 0.3, 1],
    front: [0, 0, 1],
    overhead: [0, 1, 0],
  };
  const files = { ...originals };
  let revision = 0;
  let drawing = 0;
  let current;

  function tell(state, text) {
    diagnostics.dataset.state = state;
    diagnostics.textContent = text;
  }

  function release(node, attribute) {
    const url = node.getAttribute(attribute);
    if (url) URL.revokeObjectURL(url);
    node.removeAttribute(attribute);
  }

  function invalidate(message) {
    revision++;
    drawing++;
    current = undefined;
    release(download, 'href');
    download.removeAttribute('download');
    release(preview, 'src');
    download.setAttribute('aria-disabled', 'true');
    view.disabled = pose.disabled = true;
    element('placeholder').textContent = message;
  }

  function showPosition() {
    element('amount').value = `${pose.value}%`;
  }

  async function draw() {
    if (!current) return;
    const request = ++drawing;
    const { glb, report } = current;
    try {
      const png = await engine.look(glb, { from: directions[view.value] }, Number(pose.value) / 100);
      if (request !== drawing) return;
      release(preview, 'src');
      preview.src = URL.createObjectURL(new Blob([png], { type: 'image/png' }));
      const faults = report.fit.faults;
      if (faults.length) tell('error', report.fit.summary);
      else tell('ok', 'Built locally. No fit problems found.');
    } catch (error) {
      if (request !== drawing) return;
      release(preview, 'src');
      element('placeholder').textContent = 'Preview unavailable';
      tell('error', error.message);
    }
  }

  async function compile() {
    if (build.disabled) return;
    invalidate('Building the gate…');
    const request = revision;
    build.disabled = reset.disabled = true;
    tell('busy', 'Building locally…');
    try {
      const result = await engine.build({
        entry: 'gate.js',
        files: { ...files },
        draft: false,
      });
      if (revision !== request) return;
      current = result;
      await draw();
      if (revision !== request) return;
      view.disabled = pose.disabled = false;
      if (!result.report.fit.faults.length) {
        const blob = new Blob([result.glb], { type: 'model/gltf-binary' });
        download.href = URL.createObjectURL(blob);
        download.download = 'gate.glb';
        download.removeAttribute('aria-disabled');
      }
    } catch (error) {
      if (revision !== request) return;
      invalidate('Edit the source and rebuild');
      tell('error', error.message);
    } finally {
      build.disabled = reset.disabled = false;
    }
  }

  function selectFile() {
    code.value = files[file.value];
    code.setAttribute('aria-label', `JavaScript source for ${file.value}`);
    code.scrollTop = 0;
  }

  function restart() {
    Object.assign(files, originals);
    file.value = 'gate.js';
    selectFile();
    view.value = 'perspective';
    pose.value = '0';
    showPosition();
    compile();
  }

  for (const name of Object.keys(files)) file.add(new Option(name, name));
  file.addEventListener('change', selectFile);
  code.addEventListener('input', () => {
    files[file.value] = code.value;
    invalidate('Build to see changes');
    tell('edited', 'Source changed. Choose Build or press Ctrl + Enter.');
  });
  code.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      compile();
    }
  });
  reset.addEventListener('click', restart);
  build.addEventListener('click', compile);
  view.addEventListener('change', draw);
  pose.addEventListener('input', showPosition);
  pose.addEventListener('change', () => {
    showPosition();
    draw();
  });
  restart();
}
