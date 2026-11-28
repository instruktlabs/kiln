/**
 * Skills over MCP (SEP-2640): which installs serve the packaged skills, and what
 * the catalog serves. The wire contract over stdio is proved in
 * `mcp-skills-conformance.test.ts`; this file drives the module directly.
 */
import { describe, expect, it } from 'bun:test';
import { SKILL_LIMITS, SkillsExtension } from '@modelcontextprotocol/server/ext/skills';
import { nodeSkillFiles } from '@modelcontextprotocol/server/ext/skills/node';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

import {
  createKilnSkills,
  KILN_MCP_SKILLS_ENV,
  packagedSkillsRoot,
  resolveSkillDelivery,
  type SkillDeliveryIo,
} from '../mcp-skills';

const ROOT = resolve(import.meta.dir, '..', '..');
const SKILLS = join(ROOT, 'skills');
const SKILL_NAMES = readdirSync(SKILLS)
  .filter((name) => statSync(join(SKILLS, name)).isDirectory())
  .sort();

/** A fake filesystem: workspace records by path, and which skills folders exist. */
function io(
  records: Record<string, string> = {},
  folders: string[] = ['/pkg/skills'],
): SkillDeliveryIo {
  return {
    readText: (path) => {
      const key = path.replaceAll('\\', '/');
      for (const [recorded, text] of Object.entries(records))
        if (key.endsWith(recorded)) return text;
      return undefined;
    },
    isDirectory: (path) => folders.includes(path),
  };
}
const MCP_RECORD = JSON.stringify({ schemaVersion: 1, harness: 'claude', skillDelivery: 'mcp' });
const FILES_RECORD = JSON.stringify({ schemaVersion: 1, harness: 'claude' });
const RECORD = 'ws/.kiln/workspace.json';

describe('which installs serve skills', () => {
  const cases: [string, Record<string, string | undefined>, Record<string, string>, boolean][] = [
    ['a hand-added server with no workspace', {}, {}, true],
    ['KILN_MCP_SKILLS=off', { [KILN_MCP_SKILLS_ENV]: 'off' }, {}, false],
    [
      'KILN_MCP_SKILLS=on in a workspace-skills workspace',
      { [KILN_MCP_SKILLS_ENV]: 'on', KILN_WORKSPACE: '/ws' },
      { [RECORD]: FILES_RECORD },
      true,
    ],
    ['an unknown KILN_MCP_SKILLS value', { [KILN_MCP_SKILLS_ENV]: 'yes' }, {}, false],
    [
      'a workspace that recorded skillDelivery mcp',
      { KILN_WORKSPACE: '/ws' },
      { [RECORD]: MCP_RECORD },
      true,
    ],
    [
      'a workspace made before skill delivery existed',
      { KILN_WORKSPACE: '/ws' },
      { [RECORD]: FILES_RECORD },
      false,
    ],
    [
      'a workspace found through its program store',
      { KILN_PROGRAM_STORE: '/ws/.kiln/programs' },
      { [RECORD]: FILES_RECORD },
      false,
    ],
    ['an unreadable workspace record', { KILN_WORKSPACE: '/ws' }, { [RECORD]: '{not json' }, false],
    [
      'a workspace folder with no record',
      { KILN_WORKSPACE: '/elsewhere' },
      { [RECORD]: MCP_RECORD },
      true,
    ],
  ];
  for (const [label, env, records, serve] of cases)
    it(label, () => {
      const delivery = resolveSkillDelivery(env, io(records), '/pkg/skills');
      expect(delivery.serve).toBe(serve);
      expect(delivery.reason.length).toBeGreaterThan(0);
    });

  it('never reads the working directory as a workspace', () => {
    const seen: string[] = [];
    const tracking: SkillDeliveryIo = {
      readText: (path) => {
        seen.push(path);
        return MCP_RECORD;
      },
      isDirectory: () => true,
    };
    expect(resolveSkillDelivery({}, tracking, '/pkg/skills').serve).toBe(true);
    expect(seen).toEqual([]);
  });

  it('serves nothing when the packaged skills folder is missing, even when asked', () => {
    const delivery = resolveSkillDelivery(
      { [KILN_MCP_SKILLS_ENV]: 'on' },
      io({}, []),
      '/pkg/skills',
    );
    expect(delivery.serve).toBe(false);
  });

  it('finds the packaged skills beside the source tree', () => {
    expect(resolve(packagedSkillsRoot())).toBe(SKILLS);
  });
});

describe('the packaged skills as a catalog', () => {
  it('loads every skill under the strict SDK rules with no warnings', async () => {
    const warnings: unknown[] = [];
    const catalog = await SkillsExtension.load(nodeSkillFiles(SKILLS), {
      strict: true,
      onWarning: (warning) => warnings.push(warning),
    });
    expect(warnings).toEqual([]);
    expect(catalog.entries.map((entry) => entry.frontmatter.name)).toEqual(SKILL_NAMES);
  });

  it('stays inside the limits Claude Code and the extension set', async () => {
    const skills = await createKilnSkills(SKILLS).list();
    // Claude Code shows up to 100 skills per server and loads 100 KB per text
    // file and 400 KB per skill; SKILL_LIMITS is the extension's interoperable floor.
    expect(skills.length).toBeLessThanOrEqual(100);
    for (const skill of skills) {
      const files = skill.resources as { uri: string; size: number }[];
      const total = files.reduce((sum, file) => sum + file.size, 0);
      expect(total, skill.uri).toBeLessThanOrEqual(400_000);
      expect(total, skill.uri).toBeLessThanOrEqual(SKILL_LIMITS.bytes);
      expect(files.length, skill.uri).toBeLessThanOrEqual(SKILL_LIMITS.files);
      for (const file of files) expect(file.size, file.uri).toBeLessThanOrEqual(100_000);
    }
  });
});

describe('createKilnSkills', () => {
  const skills = createKilnSkills(SKILLS);

  it('lists one entry per skill, with digests of the bytes on disk', async () => {
    const entries = await skills.list();
    expect(entries.map((entry) => entry.uri)).toEqual(
      SKILL_NAMES.map((name) => `skill://${name}/SKILL.md`),
    );
    for (const entry of entries) {
      const name = entry.frontmatter.name;
      for (const file of entry.resources as { uri: string; digest: string; size: number }[]) {
        const relative = decodeURIComponent(file.uri.slice(`skill://${name}/`.length));
        const bytes = readFileSync(join(SKILLS, name, relative));
        expect(file.size, file.uri).toBe(bytes.byteLength);
        expect(file.digest, file.uri).toBe(
          `sha256:${createHash('sha256').update(bytes).digest('hex')}`,
        );
      }
    }
  });

  it('gets a skill by its SKILL.md URI and nothing else', async () => {
    const [first] = await skills.list();
    expect(await skills.get(first!.uri)).toEqual(first!);
    expect(await skills.get('skill://kiln-no-such-skill/SKILL.md')).toBeUndefined();
    expect(
      await skills.get(`skill://${first!.frontmatter.name}/references/missing.md`),
    ).toBeUndefined();
  });

  it('reads SKILL.md as markdown text and a JavaScript reference as JavaScript', async () => {
    const skill = await skills.read('skill://kiln-author-asset/SKILL.md');
    expect(skill).toEqual({
      uri: 'skill://kiln-author-asset/SKILL.md',
      mimeType: 'text/markdown',
      text: readFileSync(join(SKILLS, 'kiln-author-asset', 'SKILL.md'), 'utf8'),
    });
    const frame = await skills.read('skill://kiln-author-asset/references/reusable-frame.kiln.js');
    expect(frame?.mimeType).toBe('text/javascript');
    expect(await skills.read('skill://kiln-author-asset/references/missing.md')).toBeUndefined();
    expect(await skills.read('skill://kiln-author-asset/../package.json')).toBeUndefined();
  });

  it('lists each SKILL.md as a plain resource for clients without the extension', async () => {
    const resources = await skills.resources();
    expect(resources.map((resource) => resource.uri)).toEqual(
      SKILL_NAMES.map((name) => `skill://${name}/SKILL.md`),
    );
    for (const resource of resources) {
      expect(resource.mimeType).toBe('text/markdown');
      expect(resource.description.length).toBeGreaterThan(0);
      expect(resource.name).toBe(resource.uri.slice('skill://'.length, -'/SKILL.md'.length));
    }
  });

  it('recognises only skill URIs', () => {
    expect(skills.handles('skill://kiln-author-asset/SKILL.md')).toBe(true);
    expect(skills.handles('kiln://assets/project/a/1/asset.glb')).toBe(false);
  });

  it('serves an empty catalog, with one warning, when the folder is missing', async () => {
    const warnings: string[] = [];
    const missing = createKilnSkills(join(ROOT, 'tmp', 'no-skills-here'), (line) =>
      warnings.push(line),
    );
    expect(await missing.list()).toEqual([]);
    expect(await missing.resources()).toEqual([]);
    expect(warnings).toHaveLength(1);
  });
});
