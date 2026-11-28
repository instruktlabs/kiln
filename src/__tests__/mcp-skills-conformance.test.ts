/**
 * Skills over MCP on the wire (SEP-2640, `io.modelcontextprotocol/skills`): the
 * built `dist/mcp-server.mjs`, driven over stdio in both eras with hand-written
 * JSON-RPC, then by the SDK's own `SkillsClient`, which verifies every digest
 * independently of Kiln's code.
 *
 * Claude Code 2.1.332 opens a stdio server with `server/discover` and lists
 * skills only on a 2026-07-28 session (measured 2026-11-28); 2025 sessions must
 * still answer, without the cache fields that revision added.
 */
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { Client } from '@modelcontextprotocol/client';
import { SkillsClient } from '@modelcontextprotocol/client/ext/skills';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { KILN_ASSET_WIDGET_URI } from '../tools/registry';
import {
  LEGACY_REVISIONS,
  modernMeta,
  REPO_ROOT,
  SERVER_BUNDLE,
  startStdioServer,
  type JsonRpcMessage,
  type StdioServer,
} from './stdio-mcp';

const SKILLS_EXTENSION = 'io.modelcontextprotocol/skills';
const SKILLS = join(REPO_ROOT, 'skills');

let root: string;
let skillNames: string[];
const servers: StdioServer[] = [];
const start = async (env: Record<string, string> = {}, cwd = root): Promise<StdioServer> => {
  const server = await startStdioServer({ cwd, env });
  servers.push(server);
  return server;
};

beforeAll(async () => {
  await mkdir(join(REPO_ROOT, 'tmp'), { recursive: true });
  root = await mkdtemp(join(REPO_ROOT, 'tmp', 'mcp-skills-'));
  const names: string[] = [];
  for (const name of await readdir(SKILLS))
    if ((await stat(join(SKILLS, name))).isDirectory()) names.push(name);
  skillNames = names.sort();
});
afterAll(async () => {
  for (const server of servers) server.kill();
  await rm(root, { recursive: true, force: true });
});

const ok = (message: JsonRpcMessage, server: StdioServer) => {
  expect(message.error, `${JSON.stringify(message.error)} ${server.stderr()}`).toBeUndefined();
  return message.result!;
};

type Entry = {
  uri: string;
  frontmatter: { name: string; description: string };
  resources: { uri: string; digest: string; size: number }[];
};

async function expectDigestsOfDisk(entries: Entry[]) {
  for (const entry of entries)
    for (const file of entry.resources) {
      const relative = decodeURIComponent(
        file.uri.slice(`skill://${entry.frontmatter.name}/`.length),
      );
      const bytes = await readFile(join(SKILLS, entry.frontmatter.name, relative));
      expect(file.size, file.uri).toBe(bytes.byteLength);
      expect(file.digest, file.uri).toBe(
        `sha256:${createHash('sha256').update(bytes).digest('hex')}`,
      );
    }
}

describe('a 2026-07-28 session', () => {
  it('declares the extension and serves every packaged skill, with cache fields', async () => {
    const server = await start();
    const discover = ok(await server.request('server/discover', { _meta: modernMeta() }), server);
    const capabilities = discover['capabilities'] as Record<string, Record<string, unknown>>;
    expect(capabilities['extensions']).toEqual(expect.objectContaining({ [SKILLS_EXTENSION]: {} }));
    expect(capabilities['resources']!['listChanged']).not.toBe(true);
    expect(discover['instructions'] as string).toContain('skill://');

    const list = ok(await server.request('skills/list', { _meta: modernMeta() }), server);
    expect(list['resultType']).toBe('complete');
    expect(list['cacheScope']).toBe('public');
    expect(list['ttlMs'] as number).toBeGreaterThan(0);
    expect(list['nextCursor']).toBeUndefined();
    const entries = list['skills'] as Entry[];
    expect(entries.map((entry) => entry.frontmatter.name)).toEqual(skillNames);
    await expectDigestsOfDisk(entries);

    for (const entry of entries) {
      const got = ok(
        await server.request('skills/get', { _meta: modernMeta(), uri: entry.uri }),
        server,
      );
      expect(got['skill']).toEqual(entry);
      expect(got['resultType']).toBe('complete');
      expect(got['cacheScope']).toBe('public');
    }

    const read = ok(
      await server.request('resources/read', {
        _meta: modernMeta(),
        uri: 'skill://kiln-author-asset/references/geometry-recipes.md',
      }),
      server,
    );
    const [contents] = read['contents'] as { uri: string; mimeType: string; text: string }[];
    expect(contents!.mimeType).toBe('text/markdown');
    expect(contents!.text).toBe(
      await readFile(
        join(SKILLS, 'kiln-author-asset', 'references', 'geometry-recipes.md'),
        'utf8',
      ),
    );
    expect(read['cacheScope']).toBe('public');

    const resources = ok(await server.request('resources/list', { _meta: modernMeta() }), server);
    expect((resources['resources'] as { uri: string }[]).map((resource) => resource.uri)).toEqual([
      KILN_ASSET_WIDGET_URI,
      ...skillNames.map((name) => `skill://${name}/SKILL.md`),
    ]);
    await server.close();
  });

  it('answers unknown skills and files with invalid params', async () => {
    const server = await start();
    const unknown = await server.request('skills/get', {
      _meta: modernMeta(),
      uri: 'skill://kiln-no-such-skill/SKILL.md',
    });
    expect(unknown.error?.code).toBe(-32602);
    const missing = await server.request('resources/read', {
      _meta: modernMeta(),
      uri: 'skill://kiln-author-asset/references/missing.md',
    });
    expect(missing.error?.code).toBe(-32602);
    const paged = await server.request('skills/list', { _meta: modernMeta(), cursor: 'page-2' });
    expect(paged.error?.code).toBe(-32602);
    const noUri = await server.request('skills/get', { _meta: modernMeta() });
    expect(noUri.error?.code).toBe(-32602);
    await server.close();
  });
});

describe('a 2025 session', () => {
  for (const revision of LEGACY_REVISIONS)
    it(`at ${revision} lists the skills without the 2026-07-28 cache fields`, async () => {
      const server = await start();
      const init = ok(
        await server.request('initialize', {
          protocolVersion: revision,
          capabilities: {},
          clientInfo: { name: 'kiln-contract-tests', version: '0' },
        }),
        server,
      );
      expect(
        (init['capabilities'] as Record<string, Record<string, unknown>>)['extensions'],
      ).toEqual(expect.objectContaining({ [SKILLS_EXTENSION]: {} }));
      server.notify('notifications/initialized');
      const list = ok(await server.request('skills/list', {}), server);
      expect((list['skills'] as Entry[]).map((entry) => entry.frontmatter.name)).toEqual(
        skillNames,
      );
      expect(list['ttlMs']).toBeUndefined();
      expect(list['cacheScope']).toBeUndefined();
      await server.close();
    });
});

describe('installs that keep their skills on disk', () => {
  const expectNoSkills = async (server: StdioServer) => {
    const discover = ok(await server.request('server/discover', { _meta: modernMeta() }), server);
    const capabilities = discover['capabilities'] as Record<string, Record<string, unknown>>;
    expect(capabilities['extensions']![SKILLS_EXTENSION]).toBeUndefined();
    expect(discover['instructions'] as string).not.toContain('skill://');
    const list = await server.request('skills/list', { _meta: modernMeta() });
    expect(list.error?.code).toBe(-32601);
    const resources = ok(await server.request('resources/list', { _meta: modernMeta() }), server);
    expect((resources['resources'] as { uri: string }[]).map((resource) => resource.uri)).toEqual([
      KILN_ASSET_WIDGET_URI,
    ]);
    const read = await server.request('resources/read', {
      _meta: modernMeta(),
      uri: 'skill://kiln-author-asset/SKILL.md',
    });
    expect(read.error?.code).toBe(-32602);
    await server.close();
  };

  it('serves none with KILN_MCP_SKILLS=off (the plugins)', async () => {
    await expectNoSkills(await start({ KILN_MCP_SKILLS: 'off' }));
  });

  it('serves none in a workspace made before skill delivery existed', async () => {
    const workspace = await mkdtemp(join(root, 'workspace-'));
    await mkdir(join(workspace, '.kiln'), { recursive: true });
    await writeFile(
      join(workspace, '.kiln', 'workspace.json'),
      JSON.stringify({ schemaVersion: 1, harness: 'claude' }),
    );
    await expectNoSkills(await start({ KILN_WORKSPACE: workspace }, workspace));
  });

  it('serves them in a workspace that chose skills over MCP', async () => {
    const workspace = await mkdtemp(join(root, 'workspace-'));
    await mkdir(join(workspace, '.kiln'), { recursive: true });
    await writeFile(
      join(workspace, '.kiln', 'workspace.json'),
      JSON.stringify({ schemaVersion: 1, harness: 'claude', skillDelivery: 'mcp' }),
    );
    const server = await start({ KILN_WORKSPACE: workspace }, workspace);
    const list = ok(await server.request('skills/list', { _meta: modernMeta() }), server);
    expect((list['skills'] as Entry[]).length).toBe(skillNames.length);
    await server.close();
  });
});

describe('the SDK SkillsClient', () => {
  it('lists, gets and reads every file with its own verification', async () => {
    const client = new Client({ name: 'kiln-skills-test', version: '0' });
    const transport = new StdioClientTransport({
      command: 'node',
      args: [SERVER_BUNDLE],
      cwd: root,
      env: {
        ...(process.env as Record<string, string>),
        KILN_RENDER: 'cpu',
        KILN_WORKSPACE: '',
        KILN_PROGRAM_STORE: '',
        KILN_MCP_SKILLS: '',
      },
      stderr: 'pipe',
    });
    let errors = '';
    transport.stderr?.on('data', (chunk) => {
      errors += chunk.toString();
    });
    try {
      await client.connect(transport);
      const skills = new SkillsClient(client);
      expect(skills.supported).toBe(true);
      const listing = await skills.list();
      expect(listing.invalid).toEqual([]);
      expect(listing.skills.map((skill) => skill.frontmatter.name)).toEqual(skillNames);
      for (const skill of listing.skills) {
        const { skill: got } = await skills.get(skill.uri);
        expect(got).toEqual(skill);
        for (const file of skill.resources as { uri: string }[]) {
          const read = await skills.read(skill, file.uri);
          expect(read.verified, file.uri).toBe(true);
        }
      }
    } catch (error) {
      throw new Error(`SkillsClient check failed: ${errors}`, { cause: error });
    } finally {
      await client.close();
    }
  });
});
