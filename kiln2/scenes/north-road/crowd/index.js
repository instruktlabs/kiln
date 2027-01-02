import * as T from 'three';
import { impactLoss } from '../buggy/traction.mjs';
import { billboard, looks, model, outfit } from './draw.js';
import { fall } from './fall.js';
import { BODY_VECTORS } from './limbs.js';
import { physics } from './physics.js';

const url = (n) => new URL(`./crowd/${n}`, import.meta.url);
const json = async (n) => (await fetch(url(n))).json();

import { LIMIT, CAPACITY as MAX, spawnRow, TOWN } from './capacity.js';

const fract = (x) => x - Math.floor(x);
const rand = (i, j) => fract(Math.sin(i * 17.153 + j * 47.31 + 8.881) * 12741.327);
function traits(i) {
  const town = i < TOWN,
    face = (i * 7 + Math.floor(i / 16) * 5) % 16,
    female = face >= 8;
  return {
    town,
    face,
    female,
    style: female ? [0.21, 0.57, 0.8, 1][face % 4] : [0.28, 0.14, 0, 0.32, 0.09, 0.24, 0.54, 0.44][face],
    cut: (i + Math.floor(i / 12) * 5) % 12,
  };
}
export async function createCrowd(ctx) {
  const { scene, camera, renderer } = ctx,
    { backend } = renderer;
  if (!backend.isWebGPUBackend) throw Error('North Road crowd needs WebGPU');
  const device = backend.device,
    queue = device.queue;
  const [rig, bin, shades, faces, clothes, cards] = await Promise.all([
    json('rig.json'),
    fetch(url('rig.bin')).then((r) => r.arrayBuffer()),
    json('pictures/shades.json'),
    ...['portraits', 'tunics', 'cards'].map((n) =>
      new T.TextureLoader().loadAsync(url(`pictures/${n}.png`).href),
    ),
  ]);
  faces.colorSpace = T.SRGBColorSpace;
  function buffer(data, usage = GPUBufferUsage.STORAGE) {
    const b = device.createBuffer({
      size: data.byteLength,
      usage: usage | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
    });
    queue.writeBuffer(b, 0, data);
    return b;
  }
  const bodies = new T.StorageBufferAttribute(MAX * BODY_VECTORS, 4),
    order = new T.StorageBufferAttribute(MAX * 4, 1, Uint32Array),
    wardrobe = looks(MAX, shades, traits);
  const indirect = new T.IndirectStorageBufferAttribute(24, 1);
  const meshes = [];
  for (let level = 0; level < 4; level++) {
    const geo = level === 3 ? new T.PlaneGeometry(80 / 57, 116 / 57) : model(rig, bin, level);
    indirect.array[5 * level] = geo.index.count;
    geo.setIndirect(indirect, level * 20);
    const mat =
      level === 3
        ? billboard({ order, bodies, wardrobe, cards })
        : outfit({ geo, level, bodies, order, wardrobe, faces, clothes, bind: rig.bind });
    const mesh = new T.Mesh(geo, mat);
    mesh.name = `road_crowd_${level}`;
    mesh.frustumCulled = false;
    mesh.castShadow = level === 0;
    mesh.receiveShadow = level < 2;
    meshes.push(mesh);
    scene.add(mesh);
  }
  backend.createStorageAttribute(bodies);
  backend.createStorageAttribute(order);
  backend.createIndirectStorageAttribute(indirect);
  const records = new Float32Array(MAX * 20);
  function spawn(i, x, z, yaw) {
    const { female, town } = traits(i);
    const side = i % 2 === 0 ? 1 : -1;
    const n = i - TOWN,
      stall = town && i >= 24;
    if (x === undefined) {
      if (town) {
        x = side * (4.7 + 1.38 * (Math.floor(i / 2) % 2));
        z = 47 + Math.floor(i / 4) * 6.16;
        yaw = rand(i, 5) * 6;
        if (stall) {
          x = side * (7.73 + rand(i, 8) * 0.38);
          z = 51 + 6 * Math.floor((i - 24) / 4) + (i % 4 < 2 ? -0.63 : 0.64);
          yaw = side * (i % 4 < 2 ? 1.06 : 2.15);
        }
      } else {
        [x, z] = spawnRow(n);
        x += side * rand(i, 3) * 0.33;
        z += rand(i, 4) * 0.46;
        yaw = Math.atan2(-x, -z);
      }
    }
    const gait = town ? 3 : Math.floor(rand(i, 7) * 3),
      h = (female ? 0.897 : 0.954) + rand(i, 8) * 0.112;
    records.set(
      [
        x,
        z,
        yaw,
        stall ? 0 : rand(i, 11),
        town ? 0.9 + rand(i, 6) * 0.32 : 0.551 + 0.514 * rand(i, 6),
        2,
        0,
        0,
        h,
        rig.travels[gait],
        gait,
        +town,
        x,
        z,
        x,
        z,
        !town ? 0 : stall ? x : side * 5.53,
        !town ? 0 : stall ? z : Math.min(76, Math.max(50, z)),
        rand(i, 9) * 6.28,
        +stall,
      ],
      20 * i,
    );
  }
  for (let i = 0; i < MAX; i++) spawn(i);
  const field = new Float32Array(513 * 513);
  for (let j = 0; j < 513; j++)
    for (let i = 0; i < 513; i++) field[j * 513 + i] = ctx.ground?.((i - 256) / 2, (j - 192) / 2) ?? 0;
  const args = new Float32Array(64);
  const resources = [
    buffer(args, GPUBufferUsage.UNIFORM),
    buffer(records),
    buffer(new Float32Array(bin, 4 * rig.offset)),
    ...[bodies, order, indirect].map((a) => backend.get(a).buffer),
    buffer(new Uint32Array(16384 + MAX)),
    buffer(field),
    buffer(new Float32Array((ctx.trees?.length ? ctx.trees : [[0, 0, 0, 0]]).flat())),
  ];
  const layout = device.createBindGroupLayout({
    entries: resources.map((_, binding) => ({
      binding,
      visibility: GPUShaderStage.COMPUTE,
      buffer: {
        type:
          binding === 0 ? 'uniform' : binding === 2 || binding >= 7 ? 'read-only-storage' : 'storage',
      },
    })),
  });
  const group = device.createBindGroup({
    layout,
    entries: resources.map((buffer, binding) => ({ binding, resource: { buffer } })),
  });
  const module = device.createShaderModule({ code: physics + fall });
  const faults = (await module.getCompilationInfo()).messages.filter((m) => m.type === 'error');
  if (faults.length) throw Error(faults.map((m) => `${m.lineNum} ${m.message}`).join(' / '));
  const pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [layout] });
  const pipes = {};
  await Promise.all(
    ['walk', 'bin', 'space', 'apply', 'spacing', 'pose', 'tumble', 'cull'].map(
      async (entryPoint) =>
        (pipes[entryPoint] = await device.createComputePipelineAsync({
          layout: pipelineLayout,
          compute: { module, entryPoint },
        })),
    ),
  );
  const frustum = new T.Frustum(),
    pv = new T.Matrix4();
  let count = 500,
    seconds = 0,
    prevBlade = null,
    swing = 0,
    active = false,
    tick = 0,
    pending = false,
    impact = 0,
    summary = new Uint32Array(24);
  let lastCar = null;
  async function read(source, Type, size = source.size) {
    const target = device.createBuffer({
      size,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    });
    const enc = device.createCommandEncoder();
    enc.copyBufferToBuffer(source, 0, target, 0, size);
    queue.submit([enc.finish()]);
    await target.mapAsync(GPUMapMode.READ);
    const a = new Type(target.getMappedRange().slice(0));
    target.unmap();
    target.destroy();
    return a;
  }
  function update(dt, frame = {}) {
    const { position = new T.Vector3(), blade, hit, buggy = ctx.buggy } = frame;
    const car = buggy?.position ?? new T.Vector3(1000, 0, 1000);
    if (impact) {
      buggy?.slow?.(impactLoss(impact));
      impact = 0;
    }
    dt = Math.max(0, Math.min(0.1, dt));
    seconds += dt;
    args.set([
      dt,
      seconds,
      count + TOWN,
      +(ctx.castle?.bridgeOpen ?? false),
      position.x,
      position.y,
      position.z,
      0,
    ]);
    const use = !!(hit && blade?.length === 2 && !frame.riding);
    if (use && !active) swing++;
    active = use;
    if (blade?.length === 2) {
      const prev = prevBlade ?? blade;
      args.set(
        [
          ...prev[0].toArray(),
          use ? swing : 0,
          ...prev[1].toArray(),
          frame.clip === 'slash' ? 2 : 1,
          ...blade[0].toArray(),
          0,
          ...blade[1].toArray(),
          0,
        ],
        8,
      );
      prevBlade = blade.map((p) => p.clone());
    } else args[11] = 0;
    camera.updateMatrixWorld(true);
    args.set(
      [
        car.x,
        car.z,
        buggy?.yaw ?? 0,
        buggy?.speed ?? 0,
        lastCar?.x ?? car.x,
        lastCar?.z ?? car.z,
        car.y,
        0,
        ...camera.position.toArray(),
        renderer.domElement.height * 0.9 * camera.projectionMatrix.elements[5],
      ],
      24,
    );
    lastCar = car.clone();
    frustum.setFromProjectionMatrix(
      pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      camera.coordinateSystem,
    );
    frustum.planes.forEach((p, j) => {
      args.set([...p.normal.toArray(), p.constant], 36 + 4 * j);
    });
    args.set([239, 84, 32, ctx.trees?.length ?? 0], 60);
    queue.writeBuffer(resources[0], 0, args);
    const enc = device.createCommandEncoder();
    const run = (...names) => {
      const pass = enc.beginComputePass();
      pass.setBindGroup(0, group);
      for (const name of names) {
        pass.setPipeline(pipes[name]);
        pass.dispatchWorkgroups(Math.ceil((count + TOWN) / 64));
      }
      pass.end();
    };
    for (let i = 0; i < 4; i++) enc.clearBuffer(resources[5], i * 20 + 4, 4);
    run('walk');
    for (let j = 0; j < 3; j++) {
      enc.clearBuffer(resources[6], 0, 65536);
      run('bin', 'space', 'apply');
    }
    run('spacing', 'pose', 'tumble', 'cull');
    queue.submit([enc.finish()]);
    if (!pending && ++tick % 4 === 0) {
      pending = true;
      read(resources[5], Uint32Array).then((a) => {
        impact += Math.max(0, a[22] - summary[22]);
        summary = a;
        pending = false;
      });
    }
  }
  function stats() {
    const levels = [1, 6, 11, 16].map((i) => summary[i]);
    return {
      count,
      town: TOWN,
      hits: summary[20],
      kills: summary[21],
      runOver: summary[22],
      moat: summary[23],
      levels,
      triangles: levels.reduce((n, c, j) => n + (c * indirect.array[j * 5]) / 3, 0),
    };
  }
  function put(i, x, z, yaw = 0) {
    spawn(i, x, z, yaw);
    queue.writeBuffer(resources[1], 80 * i, records.subarray(20 * i, 20 * i + 20));
  }
  update(0);
  return {
    update,
    stats,
    setCount(n) {
      count = Math.max(0, Math.min(LIMIT, Math.floor(n)));
    },
    place(id, x, z, yaw = 0) {
      if (id < 0 || id >= LIMIT) throw Error('invalid index');
      put(id + TOWN, x, z, yaw);
    },
    placeTown(id, x, z, yaw = 0) {
      if (id < 0 || id >= TOWN) throw Error('invalid index');
      put(id, x, z, yaw);
    },
    async inspect() {
      const state = await read(resources[1], Float32Array, (count + TOWN) * 80);
      const totals = await read(resources[5], Uint32Array);
      const people = Array.from({ length: count + TOWN }, (_, i) => {
        const [x, z, yaw, phase, speed, health, timer, attack, size, stride, gait, town] =
          state.subarray(i * 20, i * 20 + 12);
        return {
          id: i < TOWN ? i : i - TOWN,
          x,
          z,
          yaw,
          phase,
          speed,
          health,
          timer,
          attack,
          size,
          stride,
          gait,
          town,
        };
      });
      return {
        people,
        hits: totals[20],
        kills: totals[21],
        runOver: totals[22],
        moat: totals[23],
        levels: [1, 6, 11, 16].map((i) => totals[i]),
      };
    },
    meshes,
    resources,
  };
}
