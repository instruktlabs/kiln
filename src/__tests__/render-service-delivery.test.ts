/** The render service draws the GLBs Kiln's own delivery writes, or says what to send instead. */
import { expect, test } from 'bun:test';
import * as THREE from 'three';
import { validateSelfContainedGlb } from '../../render-service/src/glb-input.mjs';
import { createGlbLoader, parseGlb } from '../../render-service/src/load-glb.mjs';
import { deliverThreeRuntimeGlb } from '../asset-export';
import { repeatInstances } from '../delivery';
import { KTX2_IDENTIFIER } from '../runtime-textures';
import { renderSceneToGLB } from '../render';

/** A wall with an optional picture and eight posts that the delivery turns into GPU instances. */
async function fence(map?: THREE.Texture): Promise<Uint8Array> {
  const root = new THREE.Group();
  const wall = new THREE.Mesh(
    new THREE.BoxGeometry(4, 1, 0.1, 8, 4, 1),
    new THREE.MeshStandardMaterial({ name: 'Wall', color: 0x884422, map: map ?? null }),
  );
  wall.name = 'Wall';
  const posts = repeatInstances(new THREE.Group());
  posts.name = 'Posts';
  const geometry = new THREE.CylinderGeometry(0.06, 0.06, 1.4, 12);
  const material = new THREE.MeshStandardMaterial({ name: 'Post', color: 0x334455 });
  for (let index = 0; index < 8; index++) {
    const post = new THREE.Mesh(geometry, material);
    post.name = `Post${index}`;
    post.position.set(index * 0.5 - 1.75, 0.2, 0.15);
    posts.add(post);
  }
  root.add(wall, posts);
  return (await renderSceneToGLB(root)).bytes;
}

function picture(): THREE.Texture {
  const pixels = Uint8Array.from({ length: 64 * 4 }, (_, at) => (at % 4 === 3 ? 255 : at % 251));
  const map = new THREE.DataTexture(pixels, 8, 8);
  map.colorSpace = THREE.SRGBColorSpace;
  map.needsUpdate = true;
  return map;
}

async function drawn(bytes: Uint8Array) {
  const { scene } = await parseGlb(createGlbLoader(), Buffer.from(bytes));
  scene.updateMatrixWorld(true);
  const bounds = new THREE.Box3();
  let triangles = 0;
  scene.traverse((object: THREE.Object3D) => {
    const mesh = object as THREE.InstancedMesh;
    if (!mesh.isMesh) return;
    const copies = mesh.isInstancedMesh ? mesh.count : 1;
    triangles += (mesh.geometry.index!.count / 3) * copies;
    bounds.expandByObject(mesh, true);
  });
  return { triangles, size: bounds.getSize(new THREE.Vector3()).toArray() };
}

test('the service admits a textured Kiln delivery, compressed or not', async () => {
  const saved = await fence(picture());
  const { imagePixels } = validateSelfContainedGlb(Buffer.from(saved));
  expect(imagePixels).toBe(64);
  for (const compression of ['meshopt', 'none'] as const) {
    const { glb } = await deliverThreeRuntimeGlb(saved, { compression });
    expect(validateSelfContainedGlb(Buffer.from(glb)).imagePixels).toBe(64);
  }
});

test('the service decodes a compressed delivery to the geometry of the saved asset', async () => {
  const saved = await fence();
  const expected = await drawn(saved);
  const { glb, delivery } = await deliverThreeRuntimeGlb(saved);
  expect(delivery.compression).toEqual({
    extension: 'EXT_meshopt_compression',
    method: 'quantize',
  });
  const actual = await drawn(glb);
  expect(actual.triangles).toBe(expected.triangles);
  actual.size.forEach((length, axis) => {
    expect(length).toBeCloseTo(expected.size[axis]!, 2);
  });
});

test('a delivery with KTX2 textures is refused with the file to send instead', async () => {
  const encoded = Uint8Array.from([...KTX2_IDENTIFIER, ...new Uint8Array(68)]);
  const { glb } = await deliverThreeRuntimeGlb(await fence(picture()), {
    ktx2Encoder: async () => encoded,
  });
  expect(() => validateSelfContainedGlb(Buffer.from(glb))).toThrow(
    /KHR_texture_basisu.*send the saved asset\.glb.*without KTX2/,
  );
});
