/**
 * Parameters a save left `NOT_CLASSIFIED` (its build budget was spent) are classified by the
 * runtime export from the saved source, so the delivered file carries every colour a sweep
 * reports as `factor`. An export that cannot build the source refuses by name instead of
 * dropping them, and the save receipt says which parameters it did not classify.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { exportAssetGlb } from '../../asset-export';
import { readAssetResource } from '../../assets-resources';
import { FileAssetLibrary } from '../../assets-node';
import { createPackagedLocalToolContext } from '../../local-runtime';
import { createKilnToolHost } from '../../mcp-engine';
import { validateParamBindings } from '../../param-bindings';
import { decodeProjectBundle } from '../../project-bundle';
import { exportWorkspaceProjectBundle } from '../../project-bundle-node';
import { MemoryProgramStore } from '../../program-store';
import { renderGLBInProcess } from '../../render';
import { localVariantBuilder } from '../../variant-build';
import { FileWorkspace } from '../../workspace-node';

// `form` spends 14 of the save's 16 classification builds, `roof` and `wall` the last two:
// `trim` and `joinery` are left NOT_CLASSIFIED although each is one material's base colour.
const FORMS = Array.from({ length: 15 }, (_, i) => `f${i}`);
const CODE = `const meta = { name: 'Roof kit' };
const P = defineParams({
  form: { type: 'choice', default: 'f0', options: ${JSON.stringify(FORMS)} },
  roof: { type: 'color', default: '#8a3b2a' },
  wall: { type: 'color', default: '#d8cbb0' },
  trim: { type: 'color', default: '#f2efe6' },
  joinery: { type: 'color', default: '#4a3526' },
});
function build() {
  const root = createRoot('Roof kit');
  const grey = gameMaterial(0x808080);
  grey.name = 'grey';
  ${JSON.stringify(FORMS)}.forEach((form, i) => {
    const part = createPart('Form' + i, boxGeo(0.2, 0.2, 0.2), grey, { parent: root, position: [i * 0.3, 0.1, 0] });
    part.visible = P.form === form;
  });
  ['roof', 'wall', 'trim', 'joinery'].forEach((name, i) => {
    const material = gameMaterial(P[name]);
    material.name = name;
    createPart(name, boxGeo(0.5, 0.5, 0.5), material, { parent: root, position: [i * 0.6, 0.25, 1] });
  });
  return root;
}`;

const COLORS = ['roof', 'wall', 'trim', 'joinery'];
const decode = (bytes: Uint8Array) => JSON.parse(new TextDecoder().decode(bytes));
const jsonOf = (bytes: Uint8Array) =>
  decode(bytes.subarray(20, 20 + new DataView(bytes.buffer, bytes.byteOffset).getUint32(12, true)));

let base: string;
let library: FileAssetLibrary;
let programStore: MemoryProgramStore;
let saved: { assetId: string; revisionId: string };
let receipt: { asset: { build?: { warnings: string[] } } };
const host = () => createKilnToolHost({ assetLibrary: library, programStore });
const HOST_ENV = { KILN_RENDER: 'cpu', KILN_EVALUATOR_MODE: 'in-process', KILN_LIVE_REVIEW: 'off' };
const cliEnv = () => ({
  ...process.env,
  ...HOST_ENV,
  KILN_PROGRAM_STORE: join(base, '.kiln', 'programs'),
  KILN_COLLECTIONS: JSON.stringify({ project: join(base, 'collection') }),
});
const tool = (name: string) => host().defs.find((def) => def.name === name)!;

/** Budget: one save that spends 16 classification builds, measured at about 3 s on Windows. */
beforeAll(async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), 'kiln-export-unclassified-')));
  library = new FileAssetLibrary({ project: join(base, 'collection') });
  programStore = new MemoryProgramStore();
  receipt = (await tool('kiln_save').run({
    programRef: await programStore.put(CODE),
    name: 'Roof kit',
    collection: 'project',
  })) as typeof receipt & { asset: { assetId: string; revisionId: string } };
  saved = (receipt as unknown as { asset: { assetId: string; revisionId: string } }).asset;
}, 120_000);
afterAll(() => rm(base, { recursive: true, force: true }));

describe('parameters a save did not classify', () => {
  test('the save records them as NOT_CLASSIFIED and its receipt names them', async () => {
    const record = await library.read('project', saved.assetId, saved.revisionId);
    const bindings = validateParamBindings(record.manifest.build?.paramBindings);
    expect(bindings?.colors.roof?.mode).toBe('factor');
    expect(bindings?.colors.wall?.mode).toBe('factor');
    expect(bindings?.colors.trim).toMatchObject({ mode: 'rebuild', reason: 'NOT_CLASSIFIED' });
    expect(bindings?.colors.joinery).toMatchObject({ mode: 'rebuild', reason: 'NOT_CLASSIFIED' });
    const warning = receipt.asset.build?.warnings.find((text) => text.includes('not classified'));
    expect(warning).toContain('trim, joinery');
    expect(warning).toMatch(/runtime export/);
  });

  test('a runtime export that cannot build the source refuses by name', async () => {
    const record = await library.read('project', saved.assetId, saved.revisionId);
    await expect(exportAssetGlb(record, { profile: 'runtime' })).rejects.toThrow(
      /trim, joinery.*NOT_CLASSIFIED/s,
    );
  });

  test('a build of the source that is not the saved GLB is refused, not compared', async () => {
    const record = await library.read('project', saved.assetId, saved.revisionId);
    const other = (await renderGLBInProcess(CODE, { params: { values: { form: 'f3' } } })).glb;
    await expect(
      exportAssetGlb(record, { profile: 'runtime', classifyBuilds: async () => other }),
    ).rejects.toThrow(/other bytes than the saved GLB/);
  }, 60_000);

  test('the export classifies them from the saved source and carries every colour', async () => {
    const record = await library.read('project', saved.assetId, saved.revisionId);
    const output = await exportAssetGlb(record, {
      profile: 'runtime',
      classifyBuilds: async (values) =>
        (await renderGLBInProcess(CODE, { params: { values } })).glb,
    });
    if (output.profile !== 'runtime') throw new Error('Expected a runtime export');
    const colors = decode(output.metadata.bytes).params.colors as Record<string, unknown[]>;
    expect(Object.keys(colors).sort()).toEqual([...COLORS].sort());
    const materials = jsonOf(output.glb).materials as { name: string; extras?: unknown }[];
    for (const name of COLORS)
      expect(materials.find((material) => material.name === name)?.extras).toEqual({
        kilnParamV1: { name, type: 'color' },
      });
    // The canonical revision still records what its save classified.
    const again = await library.read('project', saved.assetId, saved.revisionId);
    expect(again.manifest).toEqual(record.manifest);
  }, 60_000);

  test('kiln_export and its resource reads serve the export that carries every colour', async () => {
    const result = (await tool('kiln_export').run({
      collection: 'project',
      ...saved,
      profile: 'runtime',
    })) as { ok: boolean; resources: { name: string; uri: string; size: number }[] };
    expect(result.ok).toBe(true);
    const link = result.resources.find((entry) => entry.name === 'runtime.kiln-metadata.json')!;
    const contents = (await host().readResource(link.uri)) as { text?: string };
    expect(contents.text!.length).toBe(link.size);
    expect(Object.keys(JSON.parse(contents.text!).params.colors).sort()).toEqual(
      [...COLORS].sort(),
    );
  }, 120_000);

  test('kiln export --profile runtime writes every colour', async () => {
    const out = join(base, 'cli', 'runtime.glb');
    const cli = spawnSync(
      process.execPath,
      [
        resolve(import.meta.dir, '../../cli.ts'),
        'export',
        saved.assetId,
        saved.revisionId,
        '--profile',
        'runtime',
        '--format',
        'glb',
        '--out',
        out,
      ],
      { cwd: base, env: cliEnv(), encoding: 'utf8', windowsHide: true },
    );
    expect(cli.stderr).toBe('');
    expect(cli.status).toBe(0);
    const metadata = decode(
      new Uint8Array(await readFile(join(base, 'cli', 'runtime.kiln-metadata.json'))),
    );
    expect(Object.keys(metadata.params.colors).sort()).toEqual([...COLORS].sort());
  }, 120_000);

  // A project runtime bundle exports each pinned revision the same way: saving the source again
  // spends the same budget, so a refusal here would leave such a revision undeliverable.
  test('a project runtime bundle classifies them where the host builds source', async () => {
    const workspace = new FileWorkspace(base);
    await workspace.projects.create({
      projectId: 'roofs',
      name: 'Roofs',
      inventory: [
        {
          id: 'roof',
          name: 'Roof',
          asset: { collectionId: 'project', assetId: saved.assetId, revisionId: saved.revisionId },
        },
      ],
    });
    await expect(
      exportWorkspaceProjectBundle(workspace, library, 'roofs', { profile: 'runtime' }),
    ).rejects.toThrow(/trim, joinery/);
    const carried = async (bytes: Uint8Array) => {
      const [asset] = (await decodeProjectBundle(bytes)).runtimeAssets;
      return Object.keys((asset!.metadata as { params: { colors: object } }).params.colors).sort();
    };
    const bundle = await exportWorkspaceProjectBundle(workspace, library, 'roofs', {
      profile: 'runtime',
      variants: localVariantBuilder(library, { ...process.env, ...HOST_ENV }),
    });
    expect(await carried(bundle)).toEqual([...COLORS].sort());

    // The MCP host's project package builds with its own context.
    const context = await createPackagedLocalToolContext(
      { assetLibrary: library, programStore },
      { ...process.env, ...HOST_ENV, KILN_WORKSPACE: base },
    );
    const project = await workspace.projects.read('roofs');
    const read = await context.projectBundleReader!('roofs', project.revisionId, 'runtime');
    expect(await carried(read)).toEqual([...COLORS].sort());

    // So does `kiln project export --profile runtime`.
    const out = join(base, 'cli', 'roofs-runtime.zip');
    const cli = spawnSync(
      process.execPath,
      [
        resolve(import.meta.dir, '../../cli.ts'),
        'project',
        'export',
        'roofs',
        '--profile',
        'runtime',
        '--out',
        out,
      ],
      { cwd: base, env: cliEnv(), encoding: 'utf8', windowsHide: true },
    );
    expect(cli.stderr).toBe('');
    expect(cli.status).toBe(0);
    expect(await carried(new Uint8Array(await readFile(out)))).toEqual([...COLORS].sort());
  }, 180_000);

  test("the Library viewer's runtime files classify them with the viewer's variant builds", async () => {
    const uri = `kiln://assets/project/${saved.assetId}/${saved.revisionId}/runtime.kiln-metadata.json`;
    await expect(readAssetResource(library, uri)).rejects.toThrow(/trim, joinery/);
    const file = await readAssetResource(library, uri, {
      variants: localVariantBuilder(library, { ...process.env, ...HOST_ENV }),
    });
    expect(Object.keys(decode(file.bytes).params.colors).sort()).toEqual([...COLORS].sort());
  }, 120_000);
});
