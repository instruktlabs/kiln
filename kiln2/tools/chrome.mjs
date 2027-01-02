import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// Only the isolated loopback build uses software adapters on GPU-less runners.
export function renderFlags(env) {
  return env.KILN_CHROME_SOFTWARE === '1'
    ? [
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
        '--use-vulkan=swiftshader',
        '--enable-features=Vulkan',
        '--disable-vulkan-surface',
        '--enable-unsafe-webgpu',
      ]
    : [];
}

// The CPU renderer took 14 s for the oak sheets and 26 s for one scene frame
// on a desktop. Budget for the smaller runner only when baking static images.
export function bakeTimeout(ms, env = process.env) {
  return env.KILN_CHROME_SOFTWARE === '1' ? 120000 : ms;
}

export async function inChrome(
  code,
  expression,
  { serve, width, height, route = '/', timeout = 20000 } = {},
) {
  const profile = mkdtempSync(join(tmpdir(), 'kiln-check-'));
  const browser = spawn(
    process.env.KILN_CHROME ??
      (process.platform === 'win32'
        ? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
        : 'google-chrome'),
    [
      '--headless=new',
      ...renderFlags(process.env),
      '--remote-debugging-port=0',
      '--no-first-run',
      '--disable-sync',
      '--disable-extensions',
      '--disable-background-networking',
      '--disable-component-update',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
      `--user-data-dir=${profile}`,
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true },
  );
  let id = 0;
  const pending = new Map();
  const stop = (e) => {
    for (const p of pending.values()) p.fail(e);
  };
  browser.on('error', stop);
  browser.on('exit', () => stop(new Error('Chrome closed during a test.')));
  const url = await new Promise((ok, fail) => {
    let log = '';
    browser.once('error', fail);
    browser.once('exit', () => fail(Error(log.slice(0, 400))));
    browser.stderr.on('data', (d) => {
      log += d;
      const match = /ws:\/\/\S+/.exec(log);
      if (match) ok(match[0]);
    });
  });
  const socket = new WebSocket(url);
  await new Promise((ok, fail) => {
    socket.onopen = ok;
    socket.onerror = fail;
  });
  socket.onmessage = ({ data }) => {
    const msg = JSON.parse(data),
      p = pending.get(msg.id);
    if (p) msg.error ? p.fail(Error(msg.error.message)) : p.ok(msg.result);
  };
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const n = ++id;
      const timer = setTimeout(() => fail(Error(`${method} timed out`)), timeout);
      function finish() {
        clearTimeout(timer);
        pending.delete(n);
      }
      function fail(e) {
        finish();
        reject(e);
      }
      pending.set(n, {
        ok: (r) => {
          finish();
          resolve(r);
        },
        fail,
      });
      socket.send(JSON.stringify({ id: n, method, params, sessionId }));
    });
  const server = createServer(
    serve ??
      ((_, res) => {
        res.setHeader('Content-Type', 'text/html');
        res.end('<!doctype html><body>test</body>');
      }),
  );
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  try {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    if (width && height)
      await send(
        'Emulation.setDeviceMetricsOverride',
        { width, height, deviceScaleFactor: 1, mobile: false },
        sessionId,
      );
    await send('Page.navigate', { url: 'http://127.0.0.1:' + server.address().port + route }, sessionId);
    for (let i = 0; i < 60; i++) {
      const ready = await send(
        'Runtime.evaluate',
        {
          expression: "location.protocol==='http:'&&document.readyState==='complete'",
          returnByValue: true,
        },
        sessionId,
      );
      if (ready.result.value) break;
      if (i === 59) throw Error('Loopback page did not load.');
      await new Promise((ok) => setTimeout(ok, 50));
    }
    const reply = await send(
      'Runtime.evaluate',
      { expression: `${code}\n;${expression}`, returnByValue: true, awaitPromise: true },
      sessionId,
    );
    if (reply.exceptionDetails)
      throw Error(reply.exceptionDetails.exception?.description ?? reply.exceptionDetails.text);
    return reply.result.value;
  } finally {
    server.close();
    if (browser.exitCode === null) await send('Browser.close').catch(() => browser.kill());
    socket.close();
    if (browser.exitCode === null)
      await Promise.race([
        new Promise((r) => browser.once('exit', r)),
        new Promise((r) => setTimeout(r, 2000)),
      ]);
    if (browser.exitCode !== null)
      try {
        rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
      } catch {
        /* Chrome can still hold a lock on Windows. */
      }
  }
}
// SwiftShader may expose a working device without a compositor that can copy
// its swap chain into a 2D canvas. Read that same frame before presentation.
async function readFrame(renderer) {
  const { device, context } = renderer.backend;
  const texture = context.getCurrentTexture();
  const { width, height, format } = texture;
  if (!['rgba8unorm', 'bgra8unorm'].includes(format)) throw Error('Unexpected canvas format ' + format);
  const stride = Math.ceil((width * 4) / 256) * 256;
  const buffer = device.createBuffer({
    size: stride * height,
    usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
  });
  try {
    const enc = device.createCommandEncoder();
    enc.copyTextureToBuffer({ texture }, { buffer, bytesPerRow: stride }, [width, height]);
    device.queue.submit([enc.finish()]);
    await buffer.mapAsync(GPUMapMode.READ);
    const raw = new Uint8Array(buffer.getMappedRange());
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const image = ctx.createImageData(width, height);
    const swap = format === 'bgra8unorm' ? 2 : 0;
    const opaque = context.getConfiguration?.()?.alphaMode === 'opaque';
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * stride + x * 4,
          j = (y * width + x) * 4;
        const a = opaque ? 255 : raw[i + 3],
          f = a ? 255 / a : 0;
        image.data[j] = raw[i + swap] * f;
        image.data[j + 1] = raw[i + 1] * f;
        image.data[j + 2] = raw[i + 2 - swap] * f;
        image.data[j + 3] = a;
      }
    }
    ctx.putImageData(image, 0, 0);
    return canvas;
  } finally {
    buffer.destroy();
  }
}

export function captureCode(env) {
  return env.KILN_CHROME_SOFTWARE === '1'
    ? 'const snapshot = ' + readFrame.toString() + ';\n'
    : 'const snapshot = renderer => renderer.domElement;\n';
}
