/**
 * Skill delivery per workspace: `--skill-delivery workspace` (the default) copies and
 * registers the skills on disk, as every earlier version did; `--skill-delivery mcp`
 * leaves registration to the kiln_workspace server (Skills over MCP) and keeps an
 * unregistered `skills/` copy for `claude -p` and the Agent SDK, which cannot load MCP
 * skills. The choice is recorded in `.kiln/workspace.json`, never in the server
 * config, so a workspace made before this option keeps its config bytes and serves no
 * skills over MCP.
 */
import { expect, it } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

import { modernMeta, startStdioServer } from './stdio-mcp';

const repo = resolve(import.meta.dir, '../..');
const setup = join(repo, 'scripts/create-workspace.mjs');
const run = (args: string[], cwd: string) =>
  spawnSync('node', [setup, ...args], { cwd, encoding: 'utf8' });
const exists = (path: string) =>
  stat(path).then(
    () => true,
    () => false,
  );
/**
 * Each test spawns several setup runs (and one or two servers): measured 1.8 to 4.2 s
 * on Windows on 2026-11-28, so 30 s leaves room for a loaded host's cold starts.
 */
const SETUP_TEST_MS = 30_000;
const manifestOf = async (root: string) =>
  JSON.parse(await readFile(join(root, '.kiln/workspace.json'), 'utf8'));

/** Starts the server the workspace's own `.mcp.json` names, with its environment. */
async function workspaceServer(root: string) {
  const config = JSON.parse(await readFile(join(root, '.mcp.json'), 'utf8'));
  const entry = config.mcpServers.kiln_workspace;
  return startStdioServer({
    cwd: root,
    bundle: entry.args[0],
    env: { ...entry.env, KILN_MCP_SKILLS: '' },
  });
}

it(
  'serves skills over MCP in a Claude workspace that chose it, with a copy for headless runs',
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'kiln-skill-delivery-'));
    try {
      const files = join(root, 'files');
      const mcp = join(root, 'mcp');
      expect(run([files, '--harness', 'claude'], root).status).toBe(0);
      const created = run([mcp, '--harness', 'claude', '--skill-delivery', 'mcp'], root);
      expect(created.status, created.stderr).toBe(0);

      // The default is unchanged: registered on disk, nothing recorded.
      expect(await exists(join(files, '.claude/skills/kiln-author-asset/SKILL.md'))).toBe(true);
      expect(await manifestOf(files)).not.toHaveProperty('skillDelivery');

      // MCP mode: recorded, no registry, the unregistered copy kept.
      expect((await manifestOf(mcp)).skillDelivery).toBe('mcp');
      expect(await exists(join(mcp, '.claude/skills'))).toBe(false);
      expect(await exists(join(mcp, '.agents/skills'))).toBe(false);
      expect((await readdir(join(mcp, 'skills'))).sort()).toEqual(
        ['kiln-author-asset', 'kiln-qa-asset', 'kiln-refine-asset'].sort(),
      );
      expect(
        Object.keys((await manifestOf(mcp)).managedHashes).some((name) =>
          name.startsWith('.claude/'),
        ),
      ).toBe(false);

      // The server config is the same bytes in both modes, apart from the root. Setup
      // records the resolved root, which can differ in spelling from tmpdir(): the
      // Windows runners' TEMP is an 8.3 short path (C:\Users\RUNNER~1\...).
      const config = async (dir: string) => {
        const text = await readFile(join(dir, '.mcp.json'), 'utf8');
        const recorded: string = JSON.parse(text).mcpServers.kiln_workspace.env.KILN_WORKSPACE;
        expect(await realpath(recorded)).toBe(await realpath(dir));
        return text.replaceAll(JSON.stringify(recorded).slice(1, -1), 'ROOT');
      };
      expect(await config(mcp)).toBe(await config(files));

      const guide = await readFile(join(mcp, 'AGENTS.md'), 'utf8');
      expect(guide).toContain('kiln_workspace:kiln-author-asset');
      expect(guide).toContain('claude -p');
      // Measured 2026-11-28: told to load the MCP skill "where available", Sonnet 5.5 in
      // claude -p tried it, failed, then read skills/. Its own skill list is the test.
      expect(guide).toMatch(/If your skill list includes kiln_workspace:kiln-author-asset/u);
      expect(guide).toContain('skills/');
      expect(guide.length).toBeLessThanOrEqual(5_000);
      const start = await readFile(join(mcp, 'START.md'), 'utf8');
      expect(start).toContain('Skills over MCP');
      expect(start).toContain('--skill-delivery workspace');
      expect(await readFile(join(files, 'AGENTS.md'), 'utf8')).not.toContain('kiln_workspace:');
      // Measured 2026-11-28: asked to have the skills come from the server, Sonnet 5.5 in a
      // workspace-mode Claude workspace found no way to switch. Both files now name it.
      expect(await readFile(join(files, 'AGENTS.md'), 'utf8')).toContain(
        '--upgrade --skill-delivery mcp',
      );
      expect(await readFile(join(files, 'START.md'), 'utf8')).toMatch(
        /create-workspace\.mjs \S+ --upgrade --skill-delivery mcp/u,
      );

      // Check and repair keep the choice.
      const check = run([mcp, '--check'], root);
      expect(check.status, check.stdout + check.stderr).toBe(0);
      expect(JSON.parse(check.stdout).status).toBe('current');
      expect(run([mcp, '--repair'], root).status).toBe(0);
      expect((await manifestOf(mcp)).skillDelivery).toBe('mcp');
      expect(run([mcp, '--repair', '--skill-delivery', 'workspace'], root).status).toBe(1);

      // The workspace's own server serves skills only in the workspace that chose them.
      const served = await workspaceServer(mcp);
      const list = await served.request('skills/list', { _meta: modernMeta() });
      expect(list.error, served.stderr()).toBeUndefined();
      expect((list.result!['skills'] as unknown[]).length).toBeGreaterThan(0);
      await served.close();
      const plain = await workspaceServer(files);
      expect((await plain.request('skills/list', { _meta: modernMeta() })).error?.code).toBe(
        -32601,
      );
      await plain.close();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
  SETUP_TEST_MS,
);

it(
  'offers skills over MCP only to harnesses that load them',
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'kiln-skill-delivery-refused-'));
    try {
      for (const harness of ['codex', 'opencode', 'agy', 'copilot', 'cursor-agent', 'hermes']) {
        const task = join(root, harness);
        const refused = run([task, '--harness', harness, '--skill-delivery', 'mcp'], root);
        expect(refused.status, harness).toBe(1);
        expect(refused.stderr).toContain('--skill-delivery workspace');
        expect(await exists(task)).toBe(false);
      }
      const unknown = run([join(root, 'x'), '--skill-delivery', 'both'], root);
      expect(unknown.status).toBe(1);
      expect(unknown.stderr).toContain('--skill-delivery');
      const explicit = join(root, 'explicit');
      expect(
        run([explicit, '--harness', 'codex', '--skill-delivery', 'workspace'], root).status,
      ).toBe(0);
      expect(await manifestOf(explicit)).not.toHaveProperty('skillDelivery');
      // A harness that cannot use the option is not told about it.
      for (const name of ['AGENTS.md', 'START.md'])
        expect(await readFile(join(explicit, name), 'utf8')).not.toContain('--skill-delivery');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
  SETUP_TEST_MS,
);

it(
  'switches delivery with --upgrade, both ways, and stops on an edited copy',
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'kiln-skill-delivery-switch-'));
    try {
      const task = join(root, 'task');
      expect(run([task, '--harness', 'claude'], root).status).toBe(0);
      const files = await readFile(join(task, 'AGENTS.md'), 'utf8');
      // The author's own skill shares the registry folder and must survive the switch.
      const own = join(task, '.claude/skills/my-skill/SKILL.md');
      await mkdir(dirname(own), { recursive: true });
      await writeFile(own, '---\nname: my-skill\ndescription: Mine.\n---\n');

      const toMcp = run([task, '--upgrade', '--skill-delivery', 'mcp'], root);
      expect(toMcp.status, toMcp.stderr).toBe(0);
      expect((await manifestOf(task)).skillDelivery).toBe('mcp');
      // Retiring the copies leaves no empty Kiln skill folders behind.
      for (const skill of ['kiln-author-asset', 'kiln-refine-asset', 'kiln-qa-asset'])
        expect(await exists(join(task, '.claude/skills', skill))).toBe(false);
      expect(await readFile(own, 'utf8')).toContain('name: my-skill');
      expect(await exists(join(task, 'skills/kiln-author-asset/SKILL.md'))).toBe(true);
      expect(JSON.parse(run([task, '--check'], root).stdout).status).toBe('current');

      const back = run([task, '--upgrade', '--skill-delivery', 'workspace'], root);
      expect(back.status, back.stderr).toBe(0);
      expect(await manifestOf(task)).not.toHaveProperty('skillDelivery');
      expect(await exists(join(task, '.claude/skills/kiln-author-asset/SKILL.md'))).toBe(true);
      expect(await readFile(join(task, 'AGENTS.md'), 'utf8')).toBe(files);

      // An edited registered copy is the author's; switching never deletes it.
      const edited = join(task, '.claude/skills/kiln-qa-asset/SKILL.md');
      await writeFile(edited, `${await readFile(edited, 'utf8')}\nMy note.\n`);
      const blocked = run([task, '--upgrade', '--skill-delivery', 'mcp'], root);
      expect(blocked.status).toBe(1);
      expect(blocked.stderr).toContain('.claude/skills/kiln-qa-asset/SKILL.md');
      expect(await readFile(edited, 'utf8')).toContain('My note.');
      expect(await manifestOf(task)).not.toHaveProperty('skillDelivery');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
  SETUP_TEST_MS,
);

it(
  'records the choice for an adopted project too',
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'kiln-skill-delivery-adopt-'));
    try {
      const project = join(root, 'project');
      const adopted = run(
        [project, '--adopt', '--harness', 'claude', '--skill-delivery', 'mcp'],
        root,
      );
      expect(adopted.status, adopted.stderr).toBe(0);
      const manifest = await manifestOf(project);
      expect(manifest.schemaVersion).toBe(2);
      expect(manifest.skillDelivery).toBe('mcp');
      expect(await exists(join(project, '.claude/skills'))).toBe(false);
      expect(await exists(join(project, 'skills/kiln-author-asset/SKILL.md'))).toBe(true);
      expect(JSON.parse(run([project, '--check'], root).stdout).status).toBe('current');

      // Switching an adopted project to MCP removes the emptied registry folders too.
      const switched = join(root, 'switched');
      expect(run([switched, '--adopt', '--harness', 'claude'], root).status).toBe(0);
      expect(await exists(join(switched, '.claude/skills/kiln-author-asset/SKILL.md'))).toBe(true);
      const toMcp = run([switched, '--upgrade', '--skill-delivery', 'mcp'], root);
      expect(toMcp.status, toMcp.stderr).toBe(0);
      expect((await manifestOf(switched)).skillDelivery).toBe('mcp');
      expect(await exists(join(switched, '.claude/skills'))).toBe(false);
      const codexOnly = run(
        [join(root, 'codex'), '--adopt', '--harness', 'codex', '--skill-delivery', 'mcp'],
        root,
      );
      expect(codexOnly.status).toBe(1);
      expect(codexOnly.stderr).toContain('--skill-delivery workspace');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
  SETUP_TEST_MS,
);
