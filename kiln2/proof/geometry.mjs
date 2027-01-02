import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { validateBytes } from 'gltf-validator';
import { sha } from './measure.mjs';

export function countScene(g) {
  const materials = new Set();
  let draws = 0,
    triangles = 0,
    points = 0,
    largest = 0;
  function visit(id) {
    const n = g.nodes[id];
    if (n.mesh !== undefined) {
      const attributes = n.extensions?.EXT_mesh_gpu_instancing?.attributes;
      const instances = attributes ? g.accessors[Object.values(attributes)[0]].count : 1;
      let size = 0;
      for (const p of g.meshes[n.mesh].primitives) {
        const vertices = g.accessors[p.attributes.POSITION].count;
        const indices = g.accessors[p.indices ?? p.attributes.POSITION].count;
        if ((p.mode ?? 4) !== 4 || indices % 3 || !vertices || !indices)
          throw Error('Expected indexed or unindexed triangles');
        draws++;
        materials.add(p.material);
        points += vertices * instances;
        size += vertices;
        triangles += (instances * indices) / 3;
      }
      largest = Math.max(largest, size);
    }
    for (const child of n.children ?? []) visit(child);
  }
  for (const root of g.scenes[g.scene ?? 0].nodes) visit(root);
  if (!triangles) throw Error('Empty gallery GLB');
  return { draws, materials: materials.size, triangles, points, largest };
}

export function embedded(g) {
  return (
    g.buffers.length > 0 &&
    g.buffers.every(
      (b, i) =>
        b.uri === undefined && (i === 0 || b.extensions?.EXT_meshopt_compression?.fallback === true),
    ) &&
    !g.images?.some((i) => i.uri !== undefined)
  );
}

export async function galleryFacts(dir) {
  const result = new Map();
  for (const name of ['Knight', 'Buggy', 'Oak', 'Castle', 'Zombies']) {
    const file = readFileSync(join(dir, name.toLowerCase() + '.glb'));
    const { issues } = await validateBytes(file, { maxIssues: 10 });
    if (issues.numErrors || issues.numWarnings)
      throw Error(name + ' ' + JSON.stringify(issues.messages.slice(0, 2)));
    const g = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)));
    if (!embedded(g)) throw Error('Non-embedded gallery resource');
    const row = { ...countScene(g), bytes: file.length, sha256: sha(file) };
    console.log(name, JSON.stringify(row));
    result.set(name, row);
  }
  return result;
}

// Apply only complete, recognised single-level limits from the private review.
// A count for a full model says nothing about an absent lower level.
export function geometryEvidence(rows, facts) {
  const measured = new Map();
  for (const { scope, what, limit } of rows) {
    const stats = facts.get(scope);
    if (!stats) continue;
    const budget = limit.replace(/\s+\(.*\)$/, '');
    const cost = budget.match(/^at most (\d+) materials(?:, (\d+) draws)?$/);
    const count = budget.match(/^at most ([\d,]+)$/);
    const detail = JSON.stringify(stats);
    const key = scope + '/' + what;
    if (what === 'Cost' && cost) {
      measured.set(key, {
        detail,
        pass: stats.materials <= Number(cost[1]) && (!cost[2] || stats.draws <= Number(cost[2])),
      });
    } else if (/^Triangles(?:, hair included|, nearest level)?$/.test(what) && count) {
      measured.set(key, { detail, pass: stats.triangles <= Number(count[1].replaceAll(',', '')) });
    }
  }
  return measured;
}
