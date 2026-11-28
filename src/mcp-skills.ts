/**
 * Skills over MCP: the MCP Skills extension (SEP-2640, `io.modelcontextprotocol/skills`)
 * serving the Agent Skills packaged in `skills/` beside `dist/`.
 *
 * Part of the thin stdio entry, so it imports only the protocol library and Node
 * built-ins, never the engine. The decision to serve is made once at startup from
 * the environment and the workspace record. The catalog is read lazily, on the
 * first skills request, never on import or during the handshake.
 *
 * Why not `SkillsExtension.attach`: it wires an `McpServer`, and Kiln's server is
 * the low-level `Server` on purpose (see `mcp-core.ts`). Attaching would also
 * advertise `resources.listChanged`, which Kiln never sends. The SDK still builds
 * and validates the entries (`SkillsExtension.load`). Kiln answers `skills/list`,
 * `skills/get` and the `skill://` reads itself, and checks every byte it serves
 * against the published digest.
 */
import type { StandardSchemaV1 } from '@modelcontextprotocol/server';
import { type Skill, SkillsExtension } from '@modelcontextprotocol/server/ext/skills';
import { nodeSkillFiles } from '@modelcontextprotocol/server/ext/skills/node';
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { KilnMcpManifestResource, KilnResourceContents } from './mcp-core';
import { localWorkspaceLocation } from './workspace-location';

export type { Skill };

/** `on` serves the packaged skills, `off` serves none; unset, the workspace record decides. */
export const KILN_MCP_SKILLS_ENV = 'KILN_MCP_SKILLS';

/** The packaged skills: `skills/` beside `src/`, `dist/` and `lib/` alike. */
export function packagedSkillsRoot(): string {
  return fileURLToPath(new URL('../skills/', import.meta.url));
}

export interface SkillDelivery {
  serve: boolean;
  /** One line naming what decided it, for stderr and diagnostics. */
  reason: string;
}

/** The two reads the decision needs, injectable for tests. */
export interface SkillDeliveryIo {
  /** The file's text, or undefined when it does not exist. May throw when unreadable. */
  readText(path: string): string | undefined;
  isDirectory(path: string): boolean;
}

const nodeIo: SkillDeliveryIo = {
  readText(path) {
    try {
      return readFileSync(path, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
      throw error;
    }
  },
  isDirectory(path) {
    try {
      return statSync(path).isDirectory();
    } catch {
      return false;
    }
  },
};

/**
 * Whether this server serves its skills. First match wins:
 *
 * 1. `KILN_MCP_SKILLS=on|off`. Any other value is off.
 * 2. A managed workspace, found through `KILN_WORKSPACE` or `KILN_PROGRAM_STORE`
 *    (never the working directory: a plugin's server starts in the plugin root):
 *    its `.kiln/workspace.json` serves skills only when it records
 *    `skillDelivery: "mcp"`. Workspaces made before skill delivery existed keep
 *    their skills on disk, so they never see each skill twice. An unreadable
 *    record serves none.
 * 3. Otherwise on: a server added by hand, where no skills are registered.
 *
 * Nothing is served when the packaged `skills/` folder is missing.
 */
export function resolveSkillDelivery(
  env: Readonly<Record<string, string | undefined>>,
  io: SkillDeliveryIo = nodeIo,
  skillsRoot: string = packagedSkillsRoot(),
): SkillDelivery {
  const decided = decide(env, io);
  if (decided.serve && !io.isDirectory(skillsRoot))
    return { serve: false, reason: 'the packaged skills/ folder is missing' };
  return decided;
}

function decide(
  env: Readonly<Record<string, string | undefined>>,
  io: SkillDeliveryIo,
): SkillDelivery {
  const explicit = env[KILN_MCP_SKILLS_ENV];
  if (explicit === 'on') return { serve: true, reason: `${KILN_MCP_SKILLS_ENV}=on` };
  if (explicit === 'off') return { serve: false, reason: `${KILN_MCP_SKILLS_ENV}=off` };
  if (explicit)
    return {
      serve: false,
      reason: `${KILN_MCP_SKILLS_ENV}=${explicit} is not on or off, so no skills are served`,
    };
  if (!env['KILN_WORKSPACE'] && !env['KILN_PROGRAM_STORE'])
    return { serve: true, reason: 'no Kiln workspace is configured' };
  const record = join(localWorkspaceLocation(env).root, '.kiln', 'workspace.json');
  let text: string | undefined;
  try {
    text = io.readText(record);
  } catch {
    return { serve: false, reason: 'the workspace record could not be read' };
  }
  if (text === undefined) return { serve: true, reason: 'the folder has no Kiln workspace record' };
  let delivery: unknown;
  try {
    delivery = (JSON.parse(text) as { skillDelivery?: unknown }).skillDelivery;
  } catch {
    return { serve: false, reason: 'the workspace record is not valid JSON' };
  }
  return delivery === 'mcp'
    ? { serve: true, reason: 'the workspace chose skills over MCP' }
    : { serve: false, reason: 'the workspace keeps its skills on disk' };
}

/** What the server needs from the catalog. */
export interface KilnSkills {
  /** Every skill entry, sorted by URI. */
  list(): Promise<Skill[]>;
  /** The entry whose `SKILL.md` is at `uri`. */
  get(uri: string): Promise<Skill | undefined>;
  /** A listed file's contents, checked against its digest; undefined when not served. */
  read(uri: string): Promise<KilnResourceContents | undefined>;
  /** One `resources/list` entry per `SKILL.md`, for clients without the extension. */
  resources(): Promise<KilnMcpManifestResource[]>;
  /** Whether `uri` belongs to this catalog's scheme. */
  handles(uri: string): boolean;
}

const SCHEME = 'skill://';

const MIME_TYPES: Record<string, string> = {
  md: 'text/markdown',
  js: 'text/javascript',
  mjs: 'text/javascript',
  json: 'application/json',
  txt: 'text/plain',
};

function canonical(uri: string): string | undefined {
  try {
    return new URL(uri).href;
  } catch {
    return undefined;
  }
}

function sha256(bytes: Uint8Array): string {
  return `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
}

interface CatalogFile {
  path: string;
  digest: string;
  size: number;
}

interface Snapshot {
  skills: Skill[];
  bySkillUri: Map<string, Skill>;
  files: Map<string, CatalogFile>;
}

/**
 * The catalog over a folder of skill folders. The folder is read on the first
 * call, once; a folder that cannot be read serves an empty catalog and reports
 * once through `warn`. Bytes are re-read for every file request and refused when
 * they no longer match the published digest.
 */
export function createKilnSkills(
  root: string,
  warn: (line: string) => void = (line) => console.error(line),
): KilnSkills {
  const files = nodeSkillFiles(root);
  let pending: Promise<Snapshot> | undefined;
  const snapshot = () =>
    (pending ??= SkillsExtension.load(files, {
      onWarning: (warning) => warn(`Kiln skills: ${warning.path}: ${warning.message}`),
    }).then(
      (catalog) => index(catalog.entries),
      (error: unknown) => {
        warn(
          `Kiln skills: none served, the packaged skills could not be read (${error instanceof Error ? error.message : String(error)}).`,
        );
        return index([]);
      },
    ));

  return {
    async list() {
      return (await snapshot()).skills;
    },
    async get(uri) {
      const key = canonical(uri);
      return key === undefined ? undefined : (await snapshot()).bySkillUri.get(key);
    },
    async read(uri) {
      const key = canonical(uri);
      const file = key === undefined ? undefined : (await snapshot()).files.get(key);
      if (!file) return undefined;
      const bytes = await files.read(file.path);
      if (bytes.byteLength !== file.size || sha256(bytes) !== file.digest)
        throw new Error(
          `${uri} changed since the skills were loaded; restart the MCP server to serve the new version.`,
        );
      const extension = file.path.slice(file.path.lastIndexOf('.') + 1).toLowerCase();
      const text = decodeText(bytes);
      const mimeType =
        MIME_TYPES[extension] ?? (text === undefined ? 'application/octet-stream' : 'text/plain');
      return text === undefined
        ? { uri, mimeType, blob: Buffer.from(bytes).toString('base64') }
        : { uri, mimeType, text };
    },
    async resources() {
      return (await snapshot()).skills.map((skill) => ({
        uri: skill.uri,
        name: skill.frontmatter.name,
        mimeType: 'text/markdown',
        description: skill.frontmatter.description,
      }));
    },
    handles(uri) {
      return uri.startsWith(SCHEME);
    },
  };
}

function index(entries: readonly Skill[]): Snapshot {
  const skills = [...entries];
  const bySkillUri = new Map<string, Skill>();
  const fileMap = new Map<string, CatalogFile>();
  for (const skill of skills) {
    bySkillUri.set(canonical(skill.uri)!, skill);
    if (skill.resources === 'dynamic') continue;
    for (const file of skill.resources) {
      const key = canonical(file.uri);
      if (key === undefined) continue;
      const parsed = new URL(key);
      const path = [parsed.host, ...parsed.pathname.split('/').filter(Boolean)]
        .map(decodeURIComponent)
        .join('/');
      fileMap.set(key, { path, digest: file.digest, size: file.size });
    }
  }
  return { skills, bySkillUri, files: fileMap };
}

const strictUtf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

function decodeText(bytes: Uint8Array): string | undefined {
  try {
    return strictUtf8.decode(bytes);
  } catch {
    return undefined;
  }
}

/** Standard Schema validators for the two methods' params; the entry carries no zod. */
function paramsSchema<T>(
  check: (params: Record<string, unknown>) => T | string,
): StandardSchemaV1<Record<string, unknown>, T> {
  return {
    '~standard': {
      version: 1,
      vendor: 'kiln',
      validate(value) {
        if (typeof value !== 'object' || value === null || Array.isArray(value))
          return { issues: [{ message: 'params must be an object' }] };
        const result = check(value as Record<string, unknown>);
        return typeof result === 'string' ? { issues: [{ message: result }] } : { value: result };
      },
    },
  };
}

export const LIST_SKILLS_PARAMS = paramsSchema<{ cursor?: string }>((params) => {
  const cursor = params['cursor'];
  if (cursor !== undefined && typeof cursor !== 'string') return 'cursor must be a string';
  return cursor === undefined ? {} : { cursor };
});

export const GET_SKILL_PARAMS = paramsSchema<{ uri: string }>((params) => {
  const uri = params['uri'];
  return typeof uri === 'string' && uri.length > 0 ? { uri } : 'uri must be a non-empty string';
});
