// The finished scene as a GLB and back, in Node: three.js's own writer with a tiny stand-in for the canvas, and its own loader.
import sharp from 'sharp';

globalThis.ImageData ??= class {
  constructor(data, width, height) {
    Object.assign(this, { data, width, height });
  }
};
globalThis.OffscreenCanvas ??= class {
  constructor(w, h) {
    this.width = w;
    this.height = h;
  }
  getContext() {
    return {
      putImageData: (i) => {
        this.i = i;
      },
      translate() {
        throw new Error('a flipped picture');
      },
      scale() {},
    };
  }
  async convertToBlob() {
    return new Blob(
      [
        await sharp(Buffer.from(this.i.data.buffer), {
          raw: { width: this.i.width, height: this.i.height, channels: 4 },
        })
          .removeAlpha()
          .png({ compressionLevel: 6 })
          .toBuffer(),
      ],
      { type: 'image/png' },
    );
  }
};
globalThis.FileReader ??= class {
  readAsArrayBuffer(b) {
    b.arrayBuffer().then((r) => {
      this.result = r;
      this.onloadend();
    });
  }
  readAsDataURL() {
    throw new Error('no data url');
  }
};
globalThis.createImageBitmap = async (blob) => {
  const { data, info } = await sharp(Buffer.from(await blob.arrayBuffer()))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8Array(data), close() {} };
};
const THREE = await import('three/webgpu');
const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
const MIKK = await import('three/examples/jsm/libs/mikktspace.module.js');
const { computeMikkTSpaceTangents, mergeVertices } = await import(
  'three/examples/jsm/utils/BufferGeometryUtils.js'
);
const validator = (await import('gltf-validator')).default;
export async function tangents(root) {
  await MIKK.ready;
  root.traverse((m) => {
    if (m.isMesh) {
      const g = computeMikkTSpaceTangents(m.geometry.clone(), MIKK, true);
      m.geometry = mergeVertices(g, 1e-6);
    }
  });
}
export async function write(root, animations = []) {
  const t = performance.now();
  const b = new Uint8Array(
    await new GLTFExporter().parseAsync(root, { binary: true, onlyVisible: false, animations }),
  );
  console.log(`glb ${(b.length / 1e6).toFixed(2)} MB in ${(performance.now() - t).toFixed(0)} ms`);
  return b;
}
export async function valid(bytes) {
  const r = await validator.validateBytes(bytes, { maxIssues: 2000 });
  const n = {};
  for (const m of r.issues.messages)
    n[`${m.severity}:${m.code}`] = (n[`${m.severity}:${m.code}`] ?? 0) + 1;
  return { errors: r.issues.numErrors, warnings: r.issues.numWarnings, infos: r.issues.numInfos, n };
}
export async function read(bytes) {
  const g = await new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    '',
  );
  const seen = new Map();
  g.scene.traverse((m) => {
    if (!m.isMesh) return;
    for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap']) {
      const t = m.material[k];
      if (!t || t.isDataTexture) continue;
      if (!seen.has(t)) {
        const i = t.image,
          d = new THREE.DataTexture(i.data, i.width, i.height, THREE.RGBAFormat, THREE.UnsignedByteType);
        d.colorSpace = t.colorSpace;
        d.wrapS = t.wrapS;
        d.wrapT = t.wrapT;
        d.magFilter = THREE.LinearFilter;
        d.minFilter = THREE.LinearMipmapLinearFilter;
        d.generateMipmaps = true;
        d.anisotropy = 8;
        d.channel = t.channel;
        d.needsUpdate = true;
        seen.set(t, d);
      }
      m.material[k] = seen.get(t);
    }
  });
  return g;
}
export async function differ(a, b, out) {
  const [x, y] = await Promise.all(
    [a, b].map((f) => sharp(f).removeAlpha().raw().toBuffer({ resolveWithObject: true })),
  );
  let most = 0,
    sum = 0,
    over = 0;
  const d = Buffer.alloc(x.data.length);
  for (let i = 0; i < x.data.length; i++) {
    const v = Math.abs(x.data[i] - y.data[i]);
    d[i] = Math.min(255, v * 8);
    most = Math.max(most, v);
    sum += v;
    if (v > 8) over++;
  }
  if (out)
    await sharp(d, { raw: { width: x.info.width, height: x.info.height, channels: 3 } })
      .png()
      .toFile(out);
  return {
    most,
    mean: +(sum / x.data.length).toFixed(3),
    'over 8 %': +((100 * over) / x.data.length).toFixed(3),
  };
}
