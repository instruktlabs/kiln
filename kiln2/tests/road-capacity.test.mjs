import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('the crowd control and four GPU draw lists support 5000 zombies plus the town', async () => {
  const html = readFileSync('scenes/north-road/index.html', 'utf8');
  assert.match(html.match(/<input aria-label="Zombies"[^>]*>/)[0], /max="5000".*value="500"/);
  const { LIMIT, CAPACITY, TOWN, spawnRow } = await import('../scenes/north-road/crowd/capacity.js');
  const { physics } = await import('../scenes/north-road/crowd/physics.js');
  assert.equal(LIMIT, 5000);
  assert.equal(TOWN, 36);
  assert(CAPACITY >= LIMIT + TOWN);
  assert(physics.includes('order[level*' + CAPACITY + 'u+k]'));
  const seen = new Set();
  for (let n = 0; n < LIMIT; n++) {
    const [x, z] = spawnRow(n);
    assert(Math.abs(x) < 92 && Math.abs(z) < 90 && z < 22);
    seen.add([x, z].join(','));
  }
  assert.equal(seen.size, LIMIT);
});
