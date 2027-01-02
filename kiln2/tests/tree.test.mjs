import assert from 'node:assert/strict';
import test from 'node:test';
import { execute } from '../lib/host/node.js';

const tree = (opts = '', from = '[stem]') =>
  execute({
    entry: 'tree.js',
    files: {
      'tree.js': `
import {branch, egg, strand} from 'kiln';
export function tree(){
 const stem=strand([[[0,0,0],.2],[[0,2,0],.1]]);
 const wood=branch(${from},{fill:egg([0,2,0],[1,1,1]),apart:.32,${opts}});
 return [stem.along(.5).thick,wood.tips.map(p=>[p.x,p.y,p.z,p.face.length()])];
}`,
    },
  });
test('a seeded crown carries oriented tips and follows the supporting strand radius', async () => {
  const a = await tree('seed:12');
  assert.deepEqual(a.issues, []);
  const [thick, tips] = a.value;
  assert.ok(Math.abs(thick - 0.15) < 1e-7);
  assert.ok(tips.length > 20);
  assert.ok(tips.every(([x, y, z, n]) => Math.abs(n - 1) < 1e-6 && Math.hypot(x, y - 2, z) < 1.2));
  assert.deepEqual(a, await tree('seed:12'));
  assert.notDeepEqual(a.value, (await tree('seed:13')).value);
});
test('reject missing supports and unbounded growth before generating twigs', async () => {
  for (const [opts, from, reason] of [
    ['apart:0', '[stem]', /apart/],
    ['apart:.000001', '[stem]', /apart/],
    ['', '[stem,strand([[[2,0,0],.2],[[2,2,0],.1]])]', /strand 2/],
  ]) {
    const { issues } = await tree(opts, from);
    assert.match(issues[0].message, reason);
  }
});

test('large blended forks follow their limbs without a volume grid or a missing root', async () => {
  const result = await execute({
    entry: 'fork.js',
    files: {
      'fork.js': `
import {branch,egg,strand,soft,blend} from 'kiln';
export function fork(){
 const stem=strand([[[0,0,0],.4],[[0,5,0],.12]]);
 const bough=strand([[stem.along(.6),.15],[[2,4,0],.07]],{waver:.05});
 const limb=branch([stem,bough],{fill:egg([1,5,0],[2,2,2]),apart:.5});
 const root=strand([[stem.along(.1),.15],[[-1,0,0],.09],[[-2,-.1,0],.05]]);
 return soft(blend(.15,limb,root),'#776655');
}`,
    },
  });
  assert.deepEqual(result.issues, []);
  const s = result.value.shapes[0];
  assert.ok(s.positions.length > 3000);
  assert.ok(s.positions.some((n, i) => i % 3 === 0 && n < -1.9));
  assert.ok(s.positions.every(Number.isFinite));
  assert.ok(s.indices.every((i) => i >= 0 && i < s.positions.length / 3));
});

test('a repeated bark surface preserves metre UVs, paint, wind, tint and normal detail', async () => {
  const { readFileSync } = await import('node:fs');
  const result = await execute({
    entry: 'fork.js',
    files: {
      'surfaces.js': readFileSync('examples/oak/surfaces.js', 'utf8'),
      'fork.js': `
import {branch,egg,strand,soft} from 'kiln';
import {bark} from './surfaces.js';
export function fork(){
 const stem=strand([[[0,0,0],.4],[[0,4,0],.12]]);
 return soft(branch([stem],{fill:egg([0,4,0],[1,1,1]),apart:.4}),bark);
}`,
    },
    draft: true,
  });
  assert.deepEqual(result.issues, []);
  const s = result.value.shapes[0],
    m = result.value.surfaces[0];
  assert.equal(m.name, 'bark');
  assert.ok(m.sheet.normal.some((v) => v < 120));
  assert.equal(m.sheet.height, 2 * m.sheet.size);
  assert.ok(s.uv.some((v) => v > 1));
  assert.equal(s.wind.length, (4 * s.positions.length) / 3);
  assert.ok(s.colors.some((v) => v < 0.75));
  const { glb } = await import('../lib/file/glb.js');
  const { validateBytes } = await import('gltf-validator');
  const { issues } = await validateBytes(await glb(result.value));
  assert.equal(issues.numErrors + issues.numWarnings, 0, JSON.stringify(issues.messages.slice(0, 3)));
});
test('a final one by two metre bark tile has enough paint samples and cannot exhaust the model loop allowance', async () => {
  const { readFileSync } = await import('node:fs');
  const result = await execute(
    {
      entry: 'sapling.js',
      files: {
        'surfaces.js': readFileSync('examples/oak/surfaces.js', 'utf8'),
        'sapling.js': `
 import {strand,branch,egg,soft} from 'kiln';
 import {bark} from './surfaces.js';
 export function sapling(){const stem=strand([[[0,0,0],.4],[[0,2,0],.2]]);
 return soft(branch([stem],{fill:egg([0,2,0],[1,1,1]),apart:.4}),bark)}`,
      },
      draft: false,
    },
    90000,
  );
  assert.deepEqual(result.issues, []);
  const sheet = result.value.surfaces[0].sheet;
  assert.equal(sheet.size, 512);
  assert.equal(sheet.height, 1024);
});
test('a curved painted leaf becomes an alpha-tested swaying cluster without unused models', async () => {
  const { readFileSync } = await import('node:fs');
  const result = await execute({
    entry: 'leaves.js',
    files: {
      'leaf.js': readFileSync('examples/oak/leaf.js', 'utf8'),
      'leaves.js': `
import {card,scatter,part} from 'kiln';
import {leaf} from './leaf.js';
export function leaves(){const bush=part();bush.add(scatter([card(leaf())],[[0,0,0],[.1,.2,0]]));bush.sway({top:.1,boughs:.03,leaves:.01});return bush;}
`,
    },
    draft: true,
  });
  assert.deepEqual(result.issues, []);
  const r = result.value;
  assert.equal(r.unused.length, 0);
  assert.equal(r.shapes.length, 1);
  assert.equal(r.sway.top, 0.1);
  const { glb } = await import('../lib/file/glb.js');
  const { loadModel } = await import('../lib/picture/cpu.js');
  const { validateBytes } = await import('gltf-validator');
  const bytes = await glb(r);
  const { issues } = await validateBytes(bytes);
  assert.equal(issues.numErrors + issues.numWarnings, 0, JSON.stringify(issues.messages.slice(0, 4)));
  const scene = await loadModel(bytes, 0, true);
  const m = scene.children[0].children[0];
  assert.ok(m.material.alphaTest > 0.1);
  assert.ok(m.geometry.attributes._wind.count > 24);
  const alpha = m.material.map.image.data.filter((_, i) => i % 4 === 3);
  assert.ok(alpha.some((v) => v === 0) && alpha.some((v) => v === 255));
});

test('large sheets keep byte-exact paint data in a compact record', async () => {
  const { packPixels, pixels } = await import('../lib/surface/pixels.js');
  for (const n of [1, 2, 3, 256, 257, 258, 1024 * 1024]) {
    const source = Uint8Array.from({ length: n }, (_, i) => (i * 247 + 17) & 255);
    const packed = packPixels(source);
    assert.ok(packed.length <= 4 * Math.ceil(source.length / 3));
    assert.deepEqual(pixels(packed), source);
  }
});
