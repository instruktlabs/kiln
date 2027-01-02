import { lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { validateBytes } from 'gltf-validator';
import { inspectFit } from '../check/fit.js';
import { glb } from '../file/glb.js';
import { levels, thin } from '../file/levels.js';
import { compress } from '../file/pack.js';
import type { RecordData } from '../record/data.js';

export async function deliver(file: string, args: string[], record?: RecordData) {
  let close = record?.use?.close ?? 1.5,
    count = 1,
    small = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--small') small = true;
    else if (record && args[i] === '--levels') count = Number(args[++i]);
    else if (record && args[i] === '--close') close = Number(args[++i]);
    else
      throw Error('Use export model.js [--close 2] [--levels 4] [--small] or export model.glb --small.');
  }
  if (!Number.isFinite(close) || close <= 0 || ![1, 4].includes(count))
    throw Error('Choose a positive distance and either 1 or 4 levels.');
  const stem = basename(file, record ? '.js' : '.glb');
  if (!stem || stem === '.' || stem === '..') throw Error('Name the export.');
  const outputs = new Map<string, Buffer>();
  async function add(name: string, data: Buffer) {
    const validation = await validateBytes(data, {
      maxIssues: 5,
      externalResourceFunction: async () => {
        throw Error('Use a self-contained GLB.');
      },
    });
    if (validation.issues.numErrors)
      throw Error(validation.issues.messages.map((m) => m.message).join('\n'));
    const json = JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12)));
    if (json.images?.some((i: { uri?: string }) => i.uri && !i.uri.startsWith('data:')))
      throw Error('Embed the images before exporting.');
    if (record) outputs.set(name, data);
    if (small) outputs.set(name.replace(/\.glb$/, '-small.glb'), await compress(data));
  }
  if (record) {
    if (record.draft || record.stated.length) throw Error('Resolve the final fit before export.');
    const full = { ...record, use: { ...record.use, close } };
    const variants =
      count === 4
        ? await levels(full, stem)
        : [
            {
              name: stem + '.glb',
              record: {
                ...full,
                shapes: await Promise.all(full.shapes.map((shape) => thin(shape, close))),
              },
            },
          ];
    for (const item of variants) {
      const check = inspectFit(item.record);
      if (check.faults.length) throw Error(item.name + ' ' + check.summary);
      await add(item.name, Buffer.from(await glb(item.record)));
    }
  } else {
    if (!small) throw Error('Use export model.glb --small for a packed copy.');
    await add(stem + '.glb', readFileSync(file));
  }
  mkdirSync('export', { recursive: true });
  if (!lstatSync('export').isDirectory()) throw Error('Choose a regular export directory.');
  for (const [name, bytes] of outputs) {
    const path = join('export', name),
      stat = lstatSync(path, { throwIfNoEntry: false });
    if (stat && (!stat.isFile() || !readFileSync(path).equals(bytes)))
      throw Error('An existing export differs. Move it first: ' + path);
  }
  for (const [name, bytes] of outputs) {
    const path = join('export', name);
    if (!lstatSync(path, { throwIfNoEntry: false })) writeFileSync(path, bytes, { flag: 'wx' });
    console.log(path + ' ' + bytes.length + ' bytes');
  }
  if (small) console.log('Use a viewer with EXT_meshopt_compression support for packed copies.');
}
