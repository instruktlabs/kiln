import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

test('the generated author folder checks JavaScript and refuses unknown options and words', async (t) => {
  const { authorConfig } = await import('../tools/author-config.mjs');
  const root = mkdtempSync(join(tmpdir(), 'kiln-author-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  cpSync('src/words', join(root, 'node_modules/@instruktlabs/kiln/lib/words'), { recursive: true });
  writeFileSync(join(root, 'jsconfig.json'), JSON.stringify(authorConfig()));
  const check = () =>
    spawnSync(
      process.execPath,
      [resolve('node_modules/typescript/bin/tsc'), '-p', 'jsconfig.json', '--pretty', 'false'],
      { cwd: root, encoding: 'utf8' },
    );
  const path = join(root, 'gate.js');
  const good = `import {Vector3,BoxGeometry} from "three"
import {mesh,random} from "kiln"
import {createNoise3D} from "simplex-noise"
import FastNoiseLite from "fastnoise-lite"
const v=new Vector3(0,1,0).normalize().multiplyScalar(2)
const f=new FastNoiseLite(3)
const n=createNoise3D(random(19))
mesh(new BoxGeometry(v.length(),n(1,2,3),f.GetNoise(4,5)))
import {part,box,paint} from 'kiln'
import {body,head} from 'kiln/people'
const house=part(),p=house.add(box([1,2,3],paint('#ffaaff')),{ground:true})
const man=house.add(body({age:25}))
house.add(head({nose:{bridge:0.01}}),{at:man.neck.end})
house.hinge(p,{on:man.neck,opens:45})
`;
  writeFileSync(path, good);
  const valid = check();
  assert.equal(valid.status, 0, valid.stdout + valid.stderr);
  writeFileSync(
    path,
    good
      .replace('Vector3,BoxGeometry', 'Vector3,WebGLRenderer,BoxGeometry')
      .replace('random(19)', '')
      .replace('part,box', 'part,squaer,box')
      .replace('opens:', 'opnes:')
      .replace('bridge:', 'brdige:'),
  );
  const bad = check();
  assert.notEqual(bad.status, 0);
  for (const word of ['WebGLRenderer', 'Expected 1 arguments', 'opnes', 'squaer', 'brdige'])
    assert.ok(bad.stdout.includes(word), bad.stdout);
});
test('the build-order programs pass an author check', async (t) => {
  const { authorConfig } = await import('../tools/author-config.mjs');
  const root = mkdtempSync(join(tmpdir(), 'kiln-types-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  cpSync('src/words', join(root, 'node_modules/@instruktlabs/kiln/lib/words'), { recursive: true });
  for (const asset of ['knight', 'gate', 'oak', 'buggy', 'castle', 'zombies'])
    cpSync(`examples/${asset}`, join(root, asset), { recursive: true });
  writeFileSync(join(root, 'jsconfig.json'), JSON.stringify(authorConfig()));
  for (const asset of ['knight', 'gate', 'oak', 'buggy', 'castle', 'zombies'])
    assert.ok(
      (await import('node:fs')).existsSync(
        join(
          root,
          asset,
          asset === 'castle' ? 'gatehouse.js' : asset === 'zombies' ? 'zombie.js' : `${asset}.js`,
        ),
      ),
      `${asset} entry is missing`,
    );
  const run = spawnSync(
    process.execPath,
    [resolve('node_modules/typescript/bin/tsc'), '-p', 'jsconfig.json', '--pretty', 'false'],
    { cwd: root, encoding: 'utf8' },
  );
  assert.equal(run.status, 0, run.stdout + run.stderr);
});

test('advertised noise packages execute in the isolated engine and repeat from a seed', async () => {
  const { execute } = await import('../lib/host/node.js');
  const run = () =>
    execute({
      entry: 'stone.js',
      files: {
        'stone.js': `import {createNoise2D, createNoise3D, createNoise4D} from 'simplex-noise'
import FastNoiseLite from 'fastnoise-lite'
import {part,box,random} from 'kiln'
export function stone(){
 const r=random(19), f=new FastNoiseLite(3), p=part()
 const x=createNoise2D(r)(.3,.4),y=createNoise3D(r)(.1,.2,.3),z=createNoise4D(r)(.2,.3,.4,.5)
 p.add(box([2+x,2+y,3+z+f.GetNoise(4,5)]),{bottom:0});return p
}`,
      },
    });
  const a = await run();
  assert.deepEqual(a.issues, []);
  assert.ok(a.value.shapes.length);
  assert.deepEqual(await run(), a);
});
