import { createHash } from 'node:crypto';
import { appendFileSync, lstatSync, mkdirSync, readFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ProtocolError, ProtocolErrorCode, Server, type Tool } from '@modelcontextprotocol/server';
import { SKILLS_EXTENSION_ID, SkillsExtension } from '@modelcontextprotocol/server/ext/skills';
import { nodeSkillFiles } from '@modelcontextprotocol/server/ext/skills/node';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { z } from 'zod';
import { list, words } from './library.js';
import type { Job } from './types.js';

const version = '2.0.1';
const program = z.strictObject({
  file: z.string().min(1).describe('Workspace-relative .js entry. With source, the entry filename.'),
  source: z.string().optional().describe('Inline program instead of reading from disk.'),
  files: z.record(z.string(), z.string()).optional().describe('Supporting inline .js modules.'),
  sizes: z.record(z.string(), z.number()).optional(),
});
const registry = [
  {
    name: 'kiln_build',
    description: 'Build a draft GLB with fit report and a PNG preview.',
    schema: program,
  },
  {
    name: 'kiln_save',
    description: 'Check the final program and save a revision if fit is resolved.',
    schema: program,
  },
  {
    name: 'kiln_words',
    description:
      'Find an authoring function signature, read a chapter, or ask about a task. Omit query for names and chapters. Use chapters for the reading list.',
    schema: z.strictObject({ query: z.string().optional() }),
  },
];
function valid(name: string) {
  if (
    !name.endsWith('.js') ||
    isAbsolute(name) ||
    /[\\:\0]/.test(name) ||
    name.split('/').some((s) => !s || s.startsWith('.') || s === 'node_modules')
  )
    throw Error('Choose a workspace-relative .js file.');
}
function jobFor(args: z.infer<typeof program>): Job {
  const { file: entry, source, sizes } = args;
  valid(entry);
  let files: Record<string, string>;
  if (source !== undefined) {
    for (const key of Object.keys(args.files ?? {})) valid(key);
    files = { ...args.files, [entry]: source };
  } else {
    if (args.files) throw Error('Supply source with inline files.');
    let p = resolve('.');
    for (const name of entry.split('/')) {
      p = join(p, name);
      if (lstatSync(p).isSymbolicLink())
        throw Error('Choose a file inside the workspace without links.');
    }
    if (!lstatSync(p).isFile()) throw Error('Expected an asset program.');
    let total = 0;
    files = Object.fromEntries(
      list(dirname(p)).map((path) => {
        total += lstatSync(path).size;
        if (total > 8388608) throw Error('Keep asset programs in a separate folder under 8 MiB.');
        return [relative('.', path).replaceAll('\\', '/'), readFileSync(path, 'utf8')];
      }),
    );
  }
  return { entry, files, ...(sizes ? { sizes } : {}) };
}
function reply(message: string, isError = false, png?: Uint8Array) {
  const text = 'Kiln ' + version + '  ' + process.cwd() + '\n' + message;
  return {
    content: [
      { type: 'text' as const, text },
      ...(png
        ? [{ type: 'image' as const, mimeType: 'image/png', data: Buffer.from(png).toString('base64') }]
        : []),
    ],
    isError,
  };
}
function log(event: object) {
  const dir = '.kiln';
  mkdirSync(dir, { recursive: true });
  if (!lstatSync(dir).isDirectory()) throw Error('Expected a normal .kiln directory.');
  const path = join(dir, 'log.jsonl');
  const st = lstatSync(path, { throwIfNoEntry: false });
  if (st && (!st.isFile() || st.nlink !== 1)) throw Error('Invalid log file.');
  appendFileSync(path, JSON.stringify(event) + '\n');
}
async function invoke(name: string, input: unknown) {
  if (name === 'kiln_words') {
    const query = registry[2].schema.parse(input);
    return reply(words('query' in query ? query.query : undefined));
  }
  const job = jobFor(program.parse(input));
  const { save, writeInspection } = await import('./save.js');
  if (name === 'kiln_save') {
    const item = await save('.', job);
    log({ name, report: item.report });
    return reply(
      (item.reused ? 'Already saved at ' : 'Saved at ') + item.dir + '\n' + item.report.fit.summary,
    );
  }
  const { buildArtifact } = await import('./artifact.js');
  const artifact = await buildArtifact({ ...job, draft: true });
  const dir = writeInspection('.', basename(job.entry, '.js'), artifact);
  const { fit, bytes, renderer } = artifact.report;
  log({ name, report: artifact.report });
  return reply(
    [job.entry, bytes + ' bytes', renderer, dir, fit.summary].join('\n'),
    fit.faults.length > 0,
    artifact.preview,
  );
}
const invalid = (message: string) => new ProtocolError(ProtocolErrorCode.InvalidParams, message);
function registerSkills(server: Server) {
  const root = fileURLToPath(new URL('../../skills/', import.meta.url));
  const catalog = SkillsExtension.load(nodeSkillFiles(root)).then((c) => c.entries);
  server.setRequestHandler(
    'skills/list',
    { params: z.object({ cursor: z.string().optional() }) },
    async (p) => {
      if (p.cursor) throw invalid('All skills are on one page.');
      return { skills: await catalog };
    },
  );
  server.setRequestHandler('skills/get', { params: z.object({ uri: z.string() }) }, async (p) => {
    const skill = (await catalog).find((s) => s.uri === p.uri);
    if (!skill) throw invalid('Unknown skill.');
    return { skill };
  });
  server.setRequestHandler('resources/list', async () => ({
    resources: (await catalog).map((s) => ({
      uri: s.uri,
      name: s.frontmatter.name,
      description: s.frontmatter.description,
      mimeType: 'text/markdown',
    })),
  }));
  server.setRequestHandler('resources/templates/list', () => ({ resourceTemplates: [] }));
  server.setRequestHandler('resources/read', async (req) => {
    const uri = req.params.uri;
    const item = (await catalog)
      .flatMap((s) => (s.resources === 'dynamic' ? [] : s.resources))
      .find((f) => f.uri === uri);
    if (!item) throw invalid('Unknown skill resource.');
    const url = new URL(uri);
    const data = readFileSync(join(root, url.host, decodeURIComponent(url.pathname)));
    if (
      data.length !== item.size ||
      'sha256:' + createHash('sha256').update(data).digest('hex') !== item.digest
    )
      throw invalid('Skill changed. Restart Kiln.');
    return { contents: [{ uri, text: data.toString('utf8'), mimeType: 'text/markdown' }] };
  });
}
export function serve() {
  serveStdio(() => {
    const skills = process.env.KILN_WORKSPACE_SKILLS !== 'local';
    const server = new Server(
      { name: 'kiln', version },
      {
        capabilities: {
          tools: {},
          ...(skills ? { resources: {}, extensions: { [SKILLS_EXTENSION_ID]: {} } } : {}),
        },
        instructions: 'Read kiln-author before creating an asset. Inspect drafts before saving.',
      },
    );
    if (skills) registerSkills(server);
    server.setRequestHandler('tools/list', () => ({
      tools: registry.map(({ name, description, schema }) => ({
        name,
        description,
        inputSchema: z.toJSONSchema(schema) as Tool['inputSchema'],
      })),
    }));
    server.setRequestHandler('tools/call', async (request) => {
      const { name, arguments: args } = request.params;
      if (!registry.some((t) => t.name === name)) throw invalid('Unknown tool ' + name);
      try {
        return await invoke(name, args ?? {});
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        try {
          log({ name, error: message });
        } catch {}
        return reply(message, true);
      }
    });
    return server;
  });
}
