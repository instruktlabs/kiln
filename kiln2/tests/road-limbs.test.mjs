import assert from 'node:assert/strict';
import test from 'node:test';
import { shape } from '../examples/zombies/body.js';
import { cut } from '../examples/zombies/builds.js';

test('forearms and shins are capped islands with no faces stretching back to the torso', async () => {
  const { prepareLimbs } = await import('../scenes/north-road/crowd/limbs.js');
  for (let level = 0; level < 3; level++) {
    const g = prepareLimbs(cut(shape(level)));
    for (const side of [-1, 1, -4, 4]) {
      const tag = (i) => g.weights[i * 4 + 3] === side;
      const edges = new Map();
      for (let i = 0; i < g.triangles.length; i += 3) {
        const t = g.triangles.slice(i, i + 3);
        if (!t.some(tag)) continue;
        assert(t.every(tag), 'tether across joint ' + level + ' ' + side);
        t.forEach((a, j) => {
          const b = t[(j + 1) % 3],
            key = Math.min(a, b) + ':' + Math.max(a, b);
          edges.set(key, (edges.get(key) || 0) + 1);
        });
      }
      assert(edges.size > 20);
      for (const n of edges.values()) assert.equal(n, 2, 'open cut or doubled triangles');
    }
    const count = g.positions.length / 3;
    for (const k of ['build', 'cut', 'normals']) assert.equal(g[k].length, count * 3);
    for (const k of ['ink', 'weights']) assert.equal(g[k].length, count * 4);
  }
});

import { bind } from '../examples/zombies/body.js';
import { fall } from '../scenes/north-road/crowd/fall.js';
import { BODY_VECTORS } from '../scenes/north-road/crowd/limbs.js';
import { physics } from '../scenes/north-road/crowd/physics.js';
import { inChrome } from '../tools/chrome.mjs';

test('actual GPU contact chooses a side, carries detached joints, preserves town and keeps nonfatal hits intact', {
  skip: !process.env.KILN_TEST_GPU,
}, async () => {
  async function exercise(code, bind, stride) {
    const adapter = await navigator.gpu.requestAdapter(),
      d = await adapter.requestDevice();
    const m = d.createShaderModule({ code });
    const errors = (await m.getCompilationInfo()).messages.filter((m) => m.type === 'error');
    if (errors.length) throw Error(errors.map((m) => m.lineNum + ' ' + m.message).join('/'));
    const n = 10;
    const people = new Float32Array(20 * n),
      body = new Float32Array(stride * 4 * n),
      params = new Float32Array(64);
    for (let i = 0; i < n; i++) {
      people.set([0, 0, 0, 0, 1, 2, 0, 0, 1, 1, 0, +(i === 4)], 20 * i);
      for (let j = 0; j < 16; j++) body.set([...bind[j], 1, 0, 0, 0, 1], 4 * stride * i + 8 * j);
    }
    const buf = (data, usage = GPUBufferUsage.STORAGE) => {
      const b = d.createBuffer({
        size: data.byteLength,
        usage: usage | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
      });
      d.queue.writeBuffer(b, 0, data);
      return b;
    };
    const list = [
      params,
      people,
      new Float32Array(8),
      body,
      new Uint32Array(4),
      new Uint32Array(24),
      new Uint32Array(2),
      new Float32Array(513 * 513),
      new Float32Array(4),
    ].map((a, i) => buf(a, i ? GPUBufferUsage.STORAGE : GPUBufferUsage.UNIFORM));
    const layout = d.createBindGroupLayout({
      entries: list.map((_, binding) => ({
        binding,
        visibility: GPUShaderStage.COMPUTE,
        buffer: {
          type: !binding ? 'uniform' : binding === 2 || binding > 6 ? 'read-only-storage' : 'storage',
        },
      })),
    });
    const group = d.createBindGroup({
      layout,
      entries: list.map((buffer, binding) => ({ binding, resource: { buffer } })),
    });
    const compile = (entryPoint) =>
      d.createComputePipelineAsync({
        layout: d.createPipelineLayout({ bindGroupLayouts: [layout] }),
        compute: { module: m, entryPoint },
      });
    const walk = await compile('walk'),
      tumble = await compile('tumble');
    const out = [];
    for (const [x, y, car, damage] of [
      [-0.207, 0.93, 0, 2],
      [0.207, 0.93, 0, 2],
      [-0.104, 0.23, 0, 2],
      [0.104, 0.23, 0, 2],
      [-0.207, 0.93, 0, 2],
      [0, 1.17, 0, 2],
      [-0.207, 0.93, 0, 1],
      [-0.207, 0.93, 14, 2],
      [0.207, 0.93, 14, 2],
      [-0.104, 0.23, 2, 2],
    ]) {
      const i = out.length;
      params.set([
        0.016,
        0.016,
        i + 1,
        0,
        0,
        0,
        1,
        0,
        x,
        y,
        -0.09,
        car ? 0 : 1,
        x,
        y,
        0.09,
        damage,
        x,
        y,
        -0.09,
        0,
        x,
        y,
        0.09,
        0,
        car ? Math.sign(x) * 0.94 : 90,
        -1.5,
        0,
        car,
        0,
        -1.7,
        0,
        0,
      ]);
      d.queue.writeBuffer(list[0], 0, params);
      const enc = d.createCommandEncoder(),
        pass = enc.beginComputePass();
      pass.setBindGroup(0, group);
      pass.setPipeline(walk);
      pass.dispatchWorkgroups(1);
      pass.setPipeline(tumble);
      for (let frame = 0; frame < 40; frame++) pass.dispatchWorkgroups(1);
      pass.end();
      const copy = d.createBuffer({
        size: stride * 16 + 80,
        usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
      });
      enc.copyBufferToBuffer(list[3], i * stride * 16, copy, 0, stride * 16);
      enc.copyBufferToBuffer(list[1], i * 80, copy, stride * 16, 80);
      d.queue.submit([enc.finish()]);
      await copy.mapAsync(GPUMapMode.READ);
      const a = new Float32Array(copy.getMappedRange()),
        j = a[48 * 4 + 3];
      if (j) {
        const offset = (j - 1) * 8;
        const [qx, qy, qz, qw] = a.slice(offset + 4, offset + 8);
        const down = [2 * (qw * qz - qx * qy), 2 * (qx * qx + qz * qz) - 1, -2 * (qw * qx + qy * qz)];
        const delta = down.map((_, s) => a[48 * 4 + s] - a[offset + s]);
        if (down.reduce((sum, v, s) => sum + v * delta[s], 0) < 0.95 * Math.hypot(...delta))
          throw Error('upper limb points away from socket at ' + j);
      }
      out.push([
        j,
        a[stride * 4 + 5],
        j ? Math.hypot(...[0, 1, 2].map((s) => a[48 * 4 + s] - a[j * 8 + s])) : 0,
        Array.from(a).every(Number.isFinite),
      ]);
      copy.unmap();
      copy.destroy();
    }
    d.destroy();
    return out;
  }
  const samples = await inChrome(
    '',
    '(' +
      exercise.toString() +
      ')(' +
      [physics + fall, bind, BODY_VECTORS].map((x) => JSON.stringify(x)).join(',') +
      ')',
  );
  assert.deepEqual(
    samples.map((s) => s[0]),
    [5, 8, 11, 14, 0, 0, 0, 11, 14, 0],
    JSON.stringify(samples),
  );
  assert.deepEqual(
    samples.map((s) => s[1]),
    [0, 0, 0, 0, 2, 0, 1, 0, 0, 0],
  );
  for (const [joint, , gap, finite] of samples) {
    assert(finite);
    if (joint) assert(gap > 0.15);
  }
});

test('the unbroken skin matches the authored triangles, vertex weights and body variations', async () => {
  const { drawableLimbs } = await import('../scenes/north-road/crowd/limbs.js');
  for (let level = 0; level < 3; level++) {
    const a = cut(shape(level)),
      b = drawableLimbs(a);
    for (const [i, j] of a.triangles.entries()) {
      const copy = b.triangles[i];
      for (const k of ['positions', 'normals', 'cut', 'build', 'weights', 'ink']) {
        const n = ['weights', 'ink'].includes(k) ? 4 : 3;
        for (let c = 0; c < (k === 'weights' ? 3 : n); c++)
          assert.equal(b[k][copy * n + c], a[k][j * n + c]);
      }
    }
    for (let i = a.triangles.length; i < b.triangles.length; i += 3) {
      const ids = b.triangles.slice(i, i + 3),
        joint = b.weights[ids[0] * 4];
      assert([11, 14].includes(joint));
      assert(ids.every((j) => b.weights[4 * j] === joint && b.weights[4 * j + 3] > 4));
    }
  }
});
