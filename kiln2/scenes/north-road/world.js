import * as T from 'three';
import { createBuggy } from './buggy/index.js';
import { createCastle } from './castle/index.js';
import { groves, height, inMoat, surface } from './layout.mjs';

export function bladeOnRig(body, blade, palm) {
  const mesh = body.getObjectByName('armour'),
    a = mesh.geometry.attributes,
    points = [];
  for (let i = 0; i < a.position.count; i++) {
    if (mesh.skeleton.bones[a.skinIndex.getX(i)] === blade && a.skinWeight.getX(i) > 0.9)
      points.push(mesh.getVertexPosition(i, new T.Vector3()).applyMatrix4(mesh.matrixWorld));
  }
  if (!points.length) throw Error('Blade geometry missing');
  const hand = palm.getWorldPosition(new T.Vector3()),
    tip = points.reduce((a, b) => (a.distanceToSquared(hand) > b.distanceToSquared(hand) ? a : b));
  const dir = tip.clone().sub(hand).normalize();
  const base = tip.clone().addScaledVector(dir, -0.76);
  const bind = [blade.worldToLocal(base), blade.worldToLocal(tip)],
    out = bind.map((v) => v.clone());
  return () => out.map((v, i) => v.copy(bind[i]).applyMatrix4(blade.matrixWorld));
}
export function bladePoints(blade) {
  const steel = blade.getObjectByName('blade');
  if (!steel?.geometry) throw Error('Blade geometry missing');
  steel.geometry.computeBoundingBox();
  const { min, max } = steel.geometry.boundingBox;
  const bind = [new T.Vector3(0, min.y, 0), new T.Vector3(0, max.y, 0)];
  const out = bind.map((v) => v.clone());
  return () => out.map((v, i) => v.copy(bind[i]).applyMatrix4(steel.matrixWorld));
}
export async function world(ctx, field) {
  const { body } = ctx;
  const params = new URLSearchParams(location.search);
  const none = params.has('field');
  const full = !none && !params.has('simple');
  const ground = full ? height : (x, z) => (!none && inMoat(x, z) ? -2 : 0);
  Object.assign(ctx, { ground, surface, trees: full && !params.has('bare') ? groves() : [] });
  if (!none) {
    if (!full) {
      // Keep a hole in the temporary field for the moat.
      const geo = new T.PlaneGeometry(300, 300, 300, 300).rotateX(-Math.PI / 2),
        a = geo.attributes.position;
      for (let i = 0; i < a.count; i++) a.setY(i, ground(a.getX(i), a.getZ(i)));
      const ix = geo.index.array,
        keep = [];
      for (let i = 0; i < ix.length; i += 3) {
        const x = (a.getX(ix[i]) + a.getX(ix[i + 1]) + a.getX(ix[i + 2])) / 3,
          z = (a.getZ(ix[i]) + a.getZ(ix[i + 1]) + a.getZ(ix[i + 2])) / 3;
        if (Math.abs(x) > 24 || z < 36 || z > 98) keep.push(ix[i], ix[i + 1], ix[i + 2]);
      }
      geo.setIndex(keep);
      geo.computeVertexNormals();
      field.children[0].geometry.dispose();
      field.children[0].geometry = geo;
    }
    ctx.castle = await createCastle(ctx);
    ctx.buggy = await createBuggy(ctx, ctx.models?.get('buggy-web.glb'), ctx.models?.get('pedals.glb'));
    if (!params.has('solo')) ctx.crowd = await (await import('./crowd/index.js')).createCrowd(ctx);
    if (full) ctx.terrain = await (await import('./terrain.js')).terrain(ctx, field);
    if (ctx.trees.length) ctx.wood = await (await import('./wood.js')).forest(ctx);
  }
  const { castle, buggy, crowd } = ctx;
  function travel(from, to) {
    if (!castle) return to;
    const p = castle.resolve(from, to, 0.34, 1.86);
    if (inMoat(p.x, p.z) && !(castle.bridgeOpen && Math.abs(p.x) < 2.76 && p.z <= 36))
      return from.clone();
    const local = buggy.scene.worldToLocal(p.clone());
    if (Math.abs(local.x) < 1.21 && Math.abs(local.z) < 1.94) {
      if (1.21 - Math.abs(local.x) < 1.94 - Math.abs(local.z)) local.x = 1.21 * Math.sign(local.x || 1);
      else local.z = 1.94 * Math.sign(local.z || 1);
      p.copy(buggy.scene.localToWorld(local));
    }
    for (const [x, z, size] of ctx.trees) {
      const dx = p.x - x,
        dz = p.z - z,
        r = 0.6 * size + 0.34;
      if (dx * dx + dz * dz < r * r) {
        const d = Math.hypot(dx, dz) || 1;
        p.x = x + (r * dx) / d;
        p.z = z + (r * dz) / d;
      }
    }
    if (p.z < 26 || p.z > 108 || Math.abs(p.x) > 34) p.y = ground(p.x, p.z);
    return p;
  }
  const near = () => buggy && body.position.distanceTo(buggy.position) < 3.1;
  const crossing = () =>
    Math.abs(body.position.x) < 4 &&
    ((body.position.z > 22 && body.position.z < 25.7) ||
      (body.position.z > 36.3 && body.position.z < 42));
  const ray = new T.Ray();
  function shorten(a, b) {
    if (!castle || a.z < 25) return;
    ray.origin.copy(a);
    ray.direction.subVectors(b, a).normalize();
    const hits = castle.bvh.raycast(ray, T.DoubleSide, 0.05, a.distanceTo(b) + 0.18);
    let d = Infinity;
    for (const { distance, point: p } of hits) {
      if (p.z <= 36 || p.z >= 98 || Math.abs(p.x) >= 24 || p.y < a.y - 0.85) continue;
      d = Math.min(d, distance);
    }
    if (d < Infinity) ray.at(Math.max(0.23, d - 0.19), b);
  }
  return { shorten, ctx, castle, buggy, crowd, travel, near, crossing };
}
