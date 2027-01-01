import { afterAll, beforeAll, describe, expect, spyOn, test } from 'bun:test';
import * as THREE from 'three';
import { unsupportedFeatures } from '../material-export';
import { MemoryProgramStore } from '../program-store';
import { renderSceneToGLB } from '../render';
import { createKilnProgramToolRegistry } from '../tools/registry';

/**
 * A GLB writer that leaves something out says so: which material, on which part, and what. The
 * table reads each setting back from the written file, so it also fails when a writer starts to
 * keep a setting, or stops.
 */

type Writer = 'legacy' | 'three';
type Settings = Record<string, unknown>;

const texture = (colorSpace: THREE.ColorSpace = THREE.NoColorSpace, change?: Settings) => {
  const data = new Uint8Array(8 * 8 * 4);
  // A flat normal map's colours, so that one picture serves every slot.
  for (let i = 0; i < 64; i++) data.set([128, 120 + (i % 16), 250, 255], i * 4);
  const map = new THREE.DataTexture(data, 8, 8);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = colorSpace;
  Object.assign(map, change);
  map.needsUpdate = true;
  return map;
};
const albedo = (change?: Settings) => texture(THREE.SRGBColorSpace, change);
const red = new THREE.Color(1, 0, 0);
const physical = (settings: Settings = {}) =>
  new THREE.MeshPhysicalMaterial({ roughness: 0.5, ...settings });
const standard = (settings: Settings = {}) =>
  new THREE.MeshStandardMaterial({ roughness: 0.5, ...settings });
const lambert = (settings: Settings = {}) => new THREE.MeshLambertMaterial(settings);
const phong = (settings: Settings = {}) => new THREE.MeshPhongMaterial(settings);
const toon = (settings: Settings = {}) => new THREE.MeshToonMaterial(settings);

/** A setting, the name a result must give it, and a material without and with it. */
const SETTINGS: Array<[name: string, without: THREE.Material, withIt: THREE.Material]> = [
  ['clearcoat', physical(), physical({ clearcoat: 1 })],
  ['sheen', physical(), physical({ sheen: 1, sheenColor: red })],
  ['transmission', physical(), physical({ transmission: 1 })],
  ['thickness', physical({ transmission: 1 }), physical({ transmission: 1, thickness: 0.2 })],
  [
    'dispersion',
    physical({ transmission: 1, thickness: 1 }),
    physical({ transmission: 1, thickness: 1, dispersion: 1 }),
  ],
  ['ior', physical(), physical({ ior: 1.33 })],
  ['anisotropy', physical(), physical({ anisotropy: 0.8 })],
  ['iridescence', physical(), physical({ iridescence: 1 })],
  ['specularIntensity', physical(), physical({ specularIntensity: 0.2 })],
  ['specularColor', physical(), physical({ specularColor: red })],
  [
    'normalScale',
    standard({ normalMap: texture() }),
    standard({ normalMap: texture(), normalScale: new THREE.Vector2(0.3, 0.3) }),
  ],
  [
    'normalScale',
    standard({ normalMap: texture() }),
    standard({ normalMap: texture(), normalScale: new THREE.Vector2(1, 0.3) }),
  ],
  ['bumpMap', standard(), standard({ bumpMap: texture() })],
  ['bumpMap', lambert(), lambert({ bumpMap: texture() })],
  ['wireframe', standard(), standard({ wireframe: true })],
  ...(
    [
      { repeat: new THREE.Vector2(3, 3) },
      { offset: new THREE.Vector2(0.25, 0.5) },
      { rotation: 0.7 },
    ] as Settings[]
  ).map((moved): [string, THREE.Material, THREE.Material] => [
    'map repeat/offset/rotation',
    standard({ map: albedo() }),
    standard({ map: albedo(moved) }),
  ]),
  [
    'aoMap repeat/offset/rotation',
    standard({ aoMap: texture() }),
    standard({ aoMap: texture(THREE.NoColorSpace, { repeat: new THREE.Vector2(2, 2) }) }),
  ],
  ['map flipY', standard({ map: albedo() }), standard({ map: albedo({ flipY: true }) })],
  ['normalMap', lambert(), lambert({ normalMap: texture() })],
  ['aoMap', lambert(), lambert({ aoMap: texture() })],
  ['emissiveMap', lambert({ emissive: red }), lambert({ emissive: red, emissiveMap: albedo() })],
  [
    'emissiveIntensity',
    lambert({ emissive: red }),
    lambert({ emissive: red, emissiveIntensity: 4 }),
  ],
  ['unlit shading', lambert({ color: red }), new THREE.MeshBasicMaterial({ color: red })],
  ['MeshPhongMaterial colour and shading', phong(), phong({ color: red })],
  ['MeshPhongMaterial colour and shading', phong(), phong({ emissive: red })],
  ['specular highlight', phong(), phong({ specular: red, shininess: 90 })],
  ['MeshToonMaterial colour and shading', toon(), toon({ color: red })],
  ['toon shading', toon(), toon({ gradientMap: texture() })],
  ['matcap', new THREE.MeshMatcapMaterial(), new THREE.MeshMatcapMaterial({ matcap: albedo() })],
  ['alphaMap', standard({ alphaTest: 0.5 }), standard({ alphaTest: 0.5, alphaMap: texture() })],
  ['displacementMap', standard(), standard({ displacementMap: texture() })],
  ['lightMap', standard(), standard({ lightMap: texture() })],
  ['envMap', standard(), standard({ envMap: albedo() })],
  [
    'blending',
    standard({ transparent: true }),
    standard({ transparent: true, blending: THREE.AdditiveBlending }),
  ],
  ['visible=false', standard(), standard({ visible: false })],
];

/** Settings both writers keep: nothing is named. */
const KEPT: Array<[name: string, without: THREE.Material, withIt: THREE.Material]> = [
  ['color', standard(), standard({ color: red })],
  ['roughness and metalness', standard(), standard({ roughness: 0.1, metalness: 1 })],
  ['opacity', standard(), standard({ transparent: true, opacity: 0.4 })],
  ['alphaTest', standard(), standard({ alphaTest: 0.5 })],
  ['side', standard(), standard({ side: THREE.DoubleSide })],
  ['emissive', standard(), standard({ emissive: red, emissiveIntensity: 4 })],
  ['map', standard(), standard({ map: albedo() })],
  ['map channel', standard({ map: albedo() }), standard({ map: albedo({ channel: 1 }) })],
  ['normalMap', standard(), standard({ normalMap: texture() })],
  ['emissiveMap', standard({ emissive: red }), standard({ emissive: red, emissiveMap: albedo() })],
  ['aoMap', standard(), standard({ aoMap: texture(), aoMapIntensity: 0.3 })],
  ['lambert color', lambert(), lambert({ color: red, map: albedo() })],
  ['physical color', physical(), physical({ color: red })],
  ...[texture()].map((packed): [string, THREE.Material, THREE.Material] => [
    'packed maps',
    standard(),
    standard({ roughnessMap: packed, metalnessMap: packed }),
  ]),
];

function pairs(table: typeof SETTINGS) {
  const root = new THREE.Group();
  root.name = 'Root';
  const add = (name: string, material: THREE.Material, x: number, z: number) => {
    const geometry = new THREE.BoxGeometry(0.1, 0.1, 0.1);
    geometry.setAttribute('uv1', geometry.getAttribute('uv').clone());
    geometry.computeTangents();
    material.name = name;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `${name}_Box`;
    mesh.position.set(x, 0, z);
    root.add(mesh);
  };
  table.forEach(([, without, withIt], i) => {
    add(`Without${i}`, without, i * 0.2, 0);
    add(`With${i}`, withIt, i * 0.2, 0.2);
  });
  return root;
}

/** What the file says of each material, with textures as the pictures they point at. */
function writtenMaterials(glb: Uint8Array): Map<string, string> {
  const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  const jsonLength = view.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + jsonLength)));
  const bin = glb.subarray(20 + jsonLength + 8);
  const picture = (index: number) => {
    const { source, sampler, extensions } = json.textures[index];
    const at = json.bufferViews[json.images[source].bufferView];
    const start = at.byteOffset ?? 0;
    const bytes = bin.subarray(start, start + at.byteLength);
    return [String(Bun.hash(bytes)), json.samplers?.[sampler] ?? null, extensions ?? null];
  };
  const resolve = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(resolve);
    if (typeof value !== 'object' || value === null) return value;
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) =>
        key === 'index' ? [key, picture(entry as number)] : [key, resolve(entry)],
      ),
    );
  };
  // Wireframe is a property of the primitive: lines instead of triangles.
  const modes = new Map<number, number>();
  for (const mesh of json.meshes)
    for (const primitive of mesh.primitives) modes.set(primitive.material, primitive.mode ?? 4);
  return new Map(
    json.materials.map(({ name, ...rest }: { name: string }, i: number) => [
      name,
      JSON.stringify([resolve(rest), modes.get(i)]),
    ]),
  );
}

/** Every material a result names, and what it says the file leaves out of it. */
function namedLosses(warnings: readonly string[]): Map<string, string[]> {
  const named = new Map<string, string[]>();
  for (const warning of warnings) {
    if (!warning.startsWith('EXPORT_FEATURE_UNSUPPORTED ')) continue;
    for (const entry of warning.slice(warning.indexOf(': ') + 2).split('; ')) {
      const [who, what] = entry.replace(/\.$/, '').split(': ') as [string, string];
      for (const [, name] of who.matchAll(/(\w+) \(\w+_Box\)/g))
        named.set(name!, [...(named.get(name!) ?? []), ...what.split(', ')]);
    }
  }
  return named;
}

/** Exported quietly: three's writer prints whole scene objects it skips to the console. */
async function exported(root: THREE.Object3D, gltfExporter: Writer) {
  const quiet = spyOn(console, 'warn').mockImplementation(() => {});
  try {
    return await renderSceneToGLB(root, {
      gltfExporter,
      dedup: false,
      optimize: 'off',
      instance: 'off',
    });
  } finally {
    quiet.mockRestore();
  }
}

describe.each(['legacy', 'three'] as const)('the %s GLB writer', (writer) => {
  test('names every material setting it leaves out, and none it keeps', async () => {
    const { bytes, warnings } = await exported(pairs(SETTINGS), writer);
    const written = writtenMaterials(bytes);
    const named = namedLosses(warnings);
    const wrong = SETTINGS.flatMap(([name], i) => {
      const lost = written.get(`Without${i}`) === written.get(`With${i}`);
      const says = named.get(`With${i}`)?.includes(name) ?? false;
      return says === lost ? [] : [`${name} (${i}): ${lost ? 'lost' : 'kept'}, named: ${says}`];
    });
    expect(wrong).toEqual([]);
  });

  test('names nothing when it keeps every setting', async () => {
    const { bytes, warnings } = await exported(pairs(KEPT), writer);
    const written = writtenMaterials(bytes);
    for (const [i, [name]] of KEPT.entries())
      expect([name, written.get(`With${i}`)]).not.toEqual([name, written.get(`Without${i}`)]);
    expect(warnings.filter((warning) => warning.startsWith('EXPORT_'))).toEqual([]);
  });

  test('names scene objects it cannot write', async () => {
    const root = pairs([['color', standard(), standard({ color: red })]]);
    const copies = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), standard(), 2);
    copies.setMatrixAt(0, new THREE.Matrix4().makeTranslation(0, 1, 0));
    copies.setMatrixAt(1, new THREE.Matrix4().makeTranslation(0, 2, 0));
    const objects: Record<string, THREE.Object3D> = {
      Lamp: new THREE.PointLight(),
      Sky: new THREE.HemisphereLight(),
      Eye: new THREE.PerspectiveCamera(),
      Copies: copies,
    };
    if (writer === 'legacy') {
      const points = [new THREE.Vector3(), new THREE.Vector3(1, 1, 1)];
      objects.Wire = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points));
      objects.Dust = new THREE.Points(new THREE.BufferGeometry().setFromPoints(points));
    }
    for (const [name, object] of Object.entries(objects)) root.add(Object.assign(object, { name }));
    const { warnings } = await exported(root, writer);
    expect(warnings.filter((warning) => warning.startsWith('EXPORT_'))).toEqual(
      writer === 'legacy'
        ? [
            'EXPORT_FEATURE_UNSUPPORTED The legacy GLB writer leaves these out; the three writer keeps them (host setting KILN_GLTF_EXPORTER=three, experimental): Lamp: PointLight; Eye: PerspectiveCamera; Copies: instances.',
            'EXPORT_FEATURE_UNSUPPORTED No GLB writer keeps these: Sky: HemisphereLight; Wire: LineSegments; Dust: Points.',
          ]
        : ['EXPORT_FEATURE_UNSUPPORTED No GLB writer keeps these: Sky: HemisphereLight.'],
    );
  });
});

test('parts that each have their own material of one name share one entry', () => {
  const root = new THREE.Group();
  const add = (name: string, object: THREE.Object3D) => root.add(Object.assign(object, { name }));
  const box = new THREE.BoxGeometry(0.1, 0.1, 0.1);
  for (let i = 0; i < 40; i++) add(`Rung${i}`, new THREE.Mesh(box, physical({ clearcoat: 1 })));
  for (let i = 0; i < 2; i++)
    add(`Pane${i}`, new THREE.Mesh(box, physical({ name: 'Glass', transmission: 1 })));
  add('Lens', new THREE.Mesh(box, physical({ name: 'Glass', ior: 1.33 })));
  for (let i = 0; i < 40; i++) add('', new THREE.PointLight());
  expect(unsupportedFeatures(root, 'legacy')).toEqual([
    'EXPORT_FEATURE_UNSUPPORTED The legacy GLB writer leaves these out; the three writer keeps them (host setting KILN_GLTF_EXPORTER=three, experimental): <unnamed material> (Rung0, Rung1, Rung2, +37 more): clearcoat; Glass (Pane0, Pane1): transmission; Glass (Lens): ior; <unnamed object> x40: PointLight.',
  ]);
});

test('a setting of the wrong type is left to the checks that report it', async () => {
  const root = new THREE.Group();
  const odd = Object.assign(lambert(), { name: 'Odd', emissive: 0xff0000, map: {} });
  root.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), odd as unknown as THREE.Material));
  for (const writer of ['legacy', 'three'] as const)
    expect(() => unsupportedFeatures(root, writer)).not.toThrow();
});

test('skins and morph targets that the default writer drops share one line', async () => {
  const root = new THREE.Group();
  const skinned = (name: string) => {
    const geometry = new THREE.BoxGeometry(0.1, 0.1, 0.1);
    const { count } = geometry.getAttribute('position');
    geometry.setAttribute(
      'skinIndex',
      new THREE.Uint16BufferAttribute(new Array(count * 4).fill(0), 4),
    );
    const weights = Array.from({ length: count * 4 }, (_, i) => (i % 4 === 0 ? 1 : 0));
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
    const mesh = new THREE.SkinnedMesh(geometry, standard());
    const bone = new THREE.Bone();
    bone.name = `${name}_Bone`;
    root.add(bone);
    mesh.bind(new THREE.Skeleton([bone]));
    return Object.assign(mesh, { name });
  };
  const morphed = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), standard());
  morphed.name = 'Face';
  morphed.geometry.morphAttributes.position = [morphed.geometry.getAttribute('position').clone()];
  root.add(skinned('Arm'), morphed, skinned('Leg'));
  const { warnings } = await exported(root, 'legacy');
  expect(warnings.filter((warning) => warning.startsWith('EXPORT_'))).toEqual([
    'EXPORT_ATTRIBUTE_UNSUPPORTED Arm, Leg: skinIndex, skinWeight, skinning; Face: morph position are not preserved by the GLB bridge. The three writer keeps skins and morph targets (host setting KILN_GLTF_EXPORTER=three, experimental).',
  ]);
});

describe('kiln_render with the default writer', () => {
  const previous = process.env['KILN_GLTF_EXPORTER'];
  beforeAll(() => {
    process.env['KILN_GLTF_EXPORTER'] = 'legacy';
  });
  afterAll(() => {
    if (previous === undefined) delete process.env['KILN_GLTF_EXPORTER'];
    else process.env['KILN_GLTF_EXPORTER'] = previous;
  });

  const code = `
const meta = { name: 'Counter', category: 'prop' };
function build() {
  const root = createRoot('Counter');
  const box = (name, material, x) => createPart(name, boxGeo(0.4, 0.4, 0.4), material, { parent: root, position: [x, 0.2, 0] });
  const coat = new THREE.MeshPhysicalMaterial({ name: 'Lacquer', color: 0x3355aa, clearcoat: 1 });
  const glass = new THREE.MeshPhysicalMaterial({ name: 'Glass', transmission: 1, ior: 1.33 });
  for (let i = 0; i < 5; i++) box('Door' + i, coat, i * 0.5);
  box('Pane', glass, 2.5);
  const bone = new THREE.Bone(); bone.name = 'Hinge'; root.add(bone);
  const arm = boxGeo(0.4, 0.4, 0.4);
  const n = arm.getAttribute('position').count;
  createSkinnedPart('Arm', arm, gameMaterial(0x888888), { parent: root, bones: [bone], indices: new Array(n * 4).fill(0), weights: Array.from({ length: n * 4 }, (_, i) => i % 4 ? 0 : 1), position: [3, 0.2, 0] });
  // Other notes, which must not push the losses out of a short result.
  for (const name of ['Joint_A', 'Joint_B']) createPivot(name, [0, 0, 0], root);
  createPart('Joint_C', boxGeo(0.1, 0.1, 0.1), gameMaterial(0x888888), { parent: root, position: [9, 5, 0] });
  return root;
}`;

  test.each(['compact', 'lean'])('a %s result says what the GLB leaves out', async (detail) => {
    const programStore = new MemoryProgramStore();
    const render = createKilnProgramToolRegistry({ programStore }).find(
      (def) => def.name === 'kiln_render',
    )!;
    const result = (await render.run({ code, image: false, detail })) as {
      ok: boolean;
      warnings: string[];
    };
    expect(result.ok).toBe(true);
    expect(result.warnings.slice(0, 2)).toEqual([
      'EXPORT_FEATURE_UNSUPPORTED The legacy GLB writer leaves these out; the three writer keeps them (host setting KILN_GLTF_EXPORTER=three, experimental): Lacquer (Mesh_Door0, Mesh_Door1, Mesh_Door2, +2 more): clearcoat; Glass (Mesh_Pane): transmission, ior.',
      expect.stringMatching(
        /^EXPORT_ATTRIBUTE_UNSUPPORTED Mesh_Arm: skinIndex, skinWeight, skinning are/,
      ),
    ]);
  });
});
