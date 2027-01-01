import { expect, test } from 'bun:test';
import {
  BoxGeometry,
  type BufferGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
} from 'three';
import { stampSemanticMetadataV1 } from '../contracts';
import { inspectStructure } from './architecture';

// Parts that share a role were joined with push(...part.vertices) and push(...part.triangles).
// A call takes about 125,000 arguments in Node and 638,000 in Bun before it throws RangeError.
test('reads a gable roof with more vertices and triangles than a call takes arguments', () => {
  const spanX = 8;
  const spanZ = 6;
  const rise = 2;
  const plane = (segments: number): BufferGeometry =>
    new PlaneGeometry(spanX, Math.hypot(spanZ / 2, rise), segments, segments);
  const scene = new Group();
  for (const [role, side, geometry] of [
    ['roof.slope.positive', 1, plane(600)], // 720,000 triangles
    ['roof.slope.negative', -1, plane(350).toNonIndexed()], // 735,000 vertices
  ] as const) {
    const slope = new Mesh(geometry, new MeshStandardMaterial());
    slope.name = role;
    slope.rotation.x = -Math.PI / 2 + side * Math.atan2(rise, spanZ / 2);
    slope.position.set(0, 3 + rise / 2, (side * spanZ) / 4);
    stampSemanticMetadataV1(slope, { roles: [role] });
    scene.add(slope);
  }
  const floor = new Mesh(new BoxGeometry(spanX, 0.1, spanZ), new MeshStandardMaterial());
  floor.name = 'floor.storey.0';
  stampSemanticMetadataV1(floor, { roles: ['floor.storey.0'] });
  scene.add(floor);
  const findings = inspectStructure({
    scene,
    structure: {
      storeyCount: 1,
      interiorMode: 'none',
      footprint: { spanX, spanZ, units: 'm' },
      roof: { type: 'gable', ridgeAxis: 'x', rise, overhang: 0 },
    },
  });
  // One floor, and slopes that meet at the ridge and cover the footprint: nothing to report.
  expect(findings.filter((finding) => finding.disposition === 'block')).toEqual([]);
});
