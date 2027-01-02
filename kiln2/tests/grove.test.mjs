import assert from 'node:assert/strict';
import test from 'node:test';
import { validateBytes } from 'gltf-validator';
import { glb } from '../lib/file/glb.js';
import { execute } from '../lib/host/node.js';
import { packOak } from '../tools/scene-pack.mjs';

test('each oak distance reuses all six paintings, preserves the wind and reduces both meshes', async () => {
  const { oakLevels } = await import('../scenes/north-road/oaks/levels.mjs');
  const { issues, value } = await execute(
    {
      entry: 'tree.js',
      files: {
        'tree.js': `
 import {strand,branch,egg,soft,part,paint,card,sheet,scatter} from 'kiln';
 export function tree(){
 const tree=part(),stem=strand([[[0,0,0],.4],[[0,4,0],.12]]);
 const limb=branch([stem],{fill:egg([0,4,0],[1,1,1]),apart:.3});
 const bark=paint(at=>({color:'#453',rough:.6,height:at.noise(.05)*.02}),{every:[1,2]});
 tree.add(soft(limb,bark));
 tree.add(scatter([card(sheet([[.01,0],[.05,.1],[.01,.2]],'#69a530'))],limb.tips));
 return tree;
 }`,
      },
      draft: false,
    },
    90000,
  );
  assert.deepEqual(issues, []);
  const levels = await oakLevels(value);
  assert.equal(levels.length, 3);
  const shoots = value.shapes[1].positions.length / 54;
  assert.equal(
    levels[0].shapes[1].indices.length / 3,
    shoots * 8,
    'each bent shoot has four triangles on each side',
  );
  assert.ok(levels[0].shapes[0].indices.length < value.shapes[0].indices.length);
  const images = new Set();
  let counts = [Infinity, Infinity];
  for (const level of levels) {
    const next = level.shapes.map((s) => s.indices.length);
    assert.ok(
      next.every((n, i) => n > 0 && n < counts[i]),
      JSON.stringify(next),
    );
    counts = next;
    for (const s of level.shapes) {
      assert.equal(s.positions.length, s.colors.length);
      assert.equal(s.positions.length * 4, s.wind.length * 3);
    }
    const b = Buffer.from(await glb(level)),
      check = await validateBytes(b);
    assert.equal(
      check.issues.numErrors + check.issues.numWarnings,
      0,
      JSON.stringify(check.issues.messages.slice(0, 3)),
    );
    const { maps } = await packOak(b);
    for (const name of maps.keys()) images.add(name);
  }
  assert.equal(images.size, 6);
});
test('a grove rebuild fails before capture if a tree is missing, even with a stale atlas', async (t) => {
  const { bakeGrove } = await import('../tools/grove.mjs');
  const { mkdtempSync, rmSync, writeFileSync, readFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'grove-'));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  writeFileSync(join(dir, 'oct-0.webp'), 'old');
  await assert.rejects(bakeGrove(dir), /0-1.glb/);
  assert.equal(readFileSync(join(dir, 'oct-0.webp'), 'utf8'), 'old');
});
