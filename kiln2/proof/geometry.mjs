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

// Scope the extra counts to the named subtrees of the two showcase rigs.
export function rollingWheels(g) {
  const corners = ['front_left', 'front_right', 'rear_left', 'rear_right'];
  const roots = new Map();
  function visit(i) {
    const { name, children } = g.nodes[i];
    if (corners.some((c) => name === 'one_' + c)) {
      if (roots.has(name)) throw Error('Duplicate wheel ' + name);
      roots.set(name, i);
    }
    for (const child of children ?? []) visit(child);
  }
  for (const i of g.scenes[g.scene ?? 0].nodes) visit(i);
  return corners.map((c) => {
    const root = roots.get('one_' + c);
    if (root === undefined) throw Error('Missing wheel ' + c);
    return countScene({ ...g, scene: 0, scenes: [{ nodes: [root] }] }).triangles;
  });
}

export function skinCounts(g, file) {
  const bin = file.subarray(28 + file.readUInt32LE(12));
  function channel(id, weight, count) {
    const a = g.accessors[id],
      v = g.bufferViews[a.bufferView];
    if (
      a.type !== 'VEC4' ||
      a.count !== count ||
      a.normalized ||
      a.sparse ||
      v.buffer !== 0 ||
      v.byteStride ||
      (weight ? a.componentType !== 5126 : ![5121, 5123].includes(a.componentType))
    )
      throw Error('Expected four contiguous skin influences');
    const C = weight ? Float32Array : a.componentType === 5121 ? Uint8Array : Uint16Array;
    return new C(bin.buffer, bin.byteOffset + (v.byteOffset ?? 0) + (a.byteOffset ?? 0), count * 4);
  }
  let weighted = 0,
    badSums = 0;
  const used = new Set();
  function visit(i) {
    const n = g.nodes[i];
    if (n.skin !== undefined)
      for (const { attributes: a } of g.meshes[n.mesh].primitives) {
        if (a.WEIGHTS_1 !== undefined || a.JOINTS_1 !== undefined) throw Error('Extra skin influences');
        const count = g.accessors[a.POSITION].count;
        const joints = channel(a.JOINTS_0, false, count),
          values = channel(a.WEIGHTS_0, true, count);
        weighted += count;
        for (let j = 0; j < count * 4; j += 4) {
          let sum = 0;
          for (let k = j; k < j + 4; k++) {
            const id = g.skins[n.skin].joints[joints[k]];
            if (id === undefined || values[k] < 0 || values[k] > 1) throw Error('Bad influence');
            if (values[k] > 0) used.add(id);
            sum += values[k];
          }
          if (sum !== 1) badSums++;
        }
      }
    for (const child of n.children ?? []) visit(child);
  }
  for (const root of g.scenes[g.scene ?? 0].nodes) visit(root);
  const hands = ['', 'right_'].map((prefix) => {
    const palms = [...used].filter((i) => g.nodes[i].name === prefix + 'palm');
    if (palms.length !== 1) return 0;
    const names = new Set();
    function fingers(i) {
      const node = g.nodes[i],
        name = node.name ?? '';
      if (
        used.has(i) &&
        name.startsWith(prefix) &&
        /^(thumb|index|middle|ring|little)_[012]$/.test(name.slice(prefix.length))
      )
        names.add(name);
      for (const child of node.children ?? []) fingers(child);
    }
    fingers(palms[0]);
    return names.size;
  });
  return { weighted, badSums, hands };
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
    if (name === 'Buggy') row.wheels = rollingWheels(g);
    if (name === 'Knight') Object.assign(row, skinCounts(g, file));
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
    const vehicle = budget.match(/^at most ([\d,]+) drawn, ([\d,]+) a wheel$/);
    const hand = budget.match(/^4 weights a point, sum 1; at least (\d+) bones in each hand$/);
    if (what === 'Triangles' && vehicle && stats.wheels) {
      const max = Number(vehicle[2].replaceAll(',', ''));
      measured.set(key, {
        detail,
        pass:
          stats.triangles <= Number(vehicle[1].replaceAll(',', '')) &&
          stats.wheels.length === 4 &&
          stats.wheels.every((t) => t > 0 && t <= max),
      });
    } else if (what === 'Bones' && hand && stats.hands) {
      measured.set(key, {
        detail,
        pass:
          stats.weighted > 0 &&
          stats.badSums === 0 &&
          stats.hands.length === 2 &&
          stats.hands.every((n) => n >= Number(hand[1])),
      });
    } else if (what === 'Cost' && cost) {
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
