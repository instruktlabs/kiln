// Admitted GLB bytes -> three scene. Kiln's three.js delivery compresses geometry with Meshopt, and
// three ships the decoder. glb-input.mjs has checked every range and the decoded size by now, so
// only the compressed data itself can still be damaged.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { selfContainedResourceUrl } from './glb-input.mjs';

const decoder = {
  supported: MeshoptDecoder.supported,
  async decodeGltfBufferAsync(...view) {
    try {
      return await MeshoptDecoder.decodeGltfBufferAsync(...view);
    } catch (error) {
      // 400: the sender's file, not a failure of this service.
      const message = `GLB: cannot decode malformed EXT_meshopt_compression data: ${error.message}`;
      throw Object.assign(new Error(message), { status: 400 });
    }
  },
};

export function createGlbLoader() {
  const loader = new GLTFLoader().setMeshoptDecoder(decoder);
  loader.manager.setURLModifier(selfContainedResourceUrl);
  return loader;
}

export function parseGlb(loader, bytes) {
  return loader.parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    '',
  );
}
