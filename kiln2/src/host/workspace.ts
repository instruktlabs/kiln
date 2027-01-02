import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const json = (v: unknown) => JSON.stringify(v, null, 2) + '\n';
const hash = (text: string) => createHash('sha256').update(text).digest('hex');
const info = (file: string) => lstatSync(file, { throwIfNoEntry: false });
const read = (file: string) => readFileSync(file, 'utf8');

export function skills() {
  const files = new Map<string, string>();
  function scan(folder: string) {
    for (const item of readdirSync(join(root, 'skills', folder), { withFileTypes: true })) {
      const file = folder + item.name;
      if (item.isDirectory()) scan(file + '/');
      else if (item.isFile() && file.endsWith('.md')) files.set(file, read(join(root, 'skills', file)));
    }
  }
  scan('');
  return files;
}

function safe(folder: string, name: string) {
  let current = folder;
  for (const segment of name.split('/')) {
    current = join(current, segment);
    const st = info(current);
    if (st && (st.isSymbolicLink() || (!st.isDirectory() && current !== join(folder, name))))
      throw Error('Unsafe workspace path ' + current);
  }
  return current;
}

export function setup(target: string, args: string[]) {
  const folder = resolve(target);
  const agents = new Set(['codex', 'claude']);
  let check = false,
    tools = false,
    refresh = false;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--agent') {
      agents.clear();
      for (const name of (args[++i] ?? '').split(',')) {
        if (name !== 'claude' && name !== 'codex') throw Error('Choose --agent claude,codex');
        agents.add(name);
      }
    } else if (arg === '--check') check = true;
    else if (arg === '--tools') tools = true;
    else if (arg === '--skills') refresh = true;
    else throw Error('Unknown setup option ' + arg);
  }
  if (info(folder) && !info(folder)?.isDirectory()) throw Error('Choose a regular directory.');
  const manifest = safe(folder, 'package.json');
  const installed = existsSync(manifest) ? JSON.parse(read(manifest)) : {};
  const name = pkg.name;
  const version =
    installed.dependencies?.[name] ??
    installed.devDependencies?.[name] ??
    installed.optionalDependencies?.[name];
  if (
    (version && !/^[~^]?2(?:\.|$)/.test(version)) ||
    (existsSync(safe(folder, 'kiln.mjs')) && !read(join(folder, 'kiln.mjs')).startsWith('// Kiln 2')) ||
    existsSync(join(folder, '.kiln-workspace.json'))
  ) {
    return 'This may be an earlier Kiln workspace. Rebuild the asset in a separate folder. No files changed.';
  }
  const out = new Map<string, string>();
  out.set(
    'package.json',
    json({
      private: true,
      type: 'module',
      dependencies: { [name]: pkg.version },
      optionalDependencies: { webgpu: pkg.peerDependencies.webgpu },
    }),
  );
  out.set(
    'kiln.mjs',
    `// Kiln 2 workspace
process.env.KILN_WORKSPACE_SKILLS='local';
await import('./node_modules/@instruktlabs/kiln/dist/host/cli.js');
`,
  );
  const paths = Object.fromEntries(
    ['kiln', 'kiln/looks', 'kiln/people', 'three', 'simplex-noise', 'fastnoise-lite'].map((k) => [
      k,
      [
        './node_modules/' +
          name +
          '/dist/words/' +
          (k === 'kiln' ? 'index' : k.replace('kiln/', '')) +
          '.d.ts',
      ],
    ]),
  );
  out.set(
    'jsconfig.json',
    json({
      compilerOptions: {
        checkJs: true,
        module: 'ESNext',
        moduleResolution: 'Bundler',
        target: 'ES2023',
        lib: ['ES2023'],
        types: [],
        paths,
      },
      include: ['**/*.js'],
      exclude: ['node_modules', 'saved', '.kiln', 'export'],
    }),
  );
  const docs = skills();
  const managed = new Map<string, string>();
  for (const agent of agents) {
    const codex = agent === 'codex',
      base = codex ? '.agents' : '.claude';
    out.set(
      codex ? 'AGENTS.md' : 'CLAUDE.md',
      `# Kiln 2 workspace

Read ${base}/skills/kiln-author/SKILL.md before creating an asset. Work in one folder per asset. Run node kiln.mjs words to check names and node kiln.mjs build model.js for a draft. Inspect the GLB, picture and fit report in .kiln/ before node kiln.mjs save model.js. Preserve 1.x originals when rebuilding a model.
`,
    );
    if (tools)
      out.set(
        codex ? '.codex/config.toml' : '.mcp.json',
        codex
          ? '[mcp_servers.kiln]\ncommand = "node"\nargs = ["kiln.mjs", "mcp"]\n'
          : json({ mcpServers: { kiln: { command: 'node', args: ['kiln.mjs', 'mcp'] } } }),
      );
    for (const [key, body] of docs) {
      const dest = base + '/skills/' + key;
      out.set(dest, body);
      managed.set(dest, hash(body));
    }
  }
  const receipt = safe(folder, '.kiln/skills.json');
  const old: Record<string, string> = existsSync(receipt) ? JSON.parse(read(receipt)) : {};
  const next = { ...old };
  const messages = [folder];
  for (const [key, body] of out) {
    const file = safe(folder, key);
    const existing = info(file);
    if (existing && !existing.isFile()) throw Error('Expected a regular file ' + file);
    const prior = existing ? read(file) : undefined;
    if (prior === body) continue;
    const replacing = prior !== undefined;
    if (
      replacing &&
      !(refresh && managed.has(key) && old[key] === hash(prior) && existing?.nlink === 1)
    ) {
      messages.push('Keep ' + key);
      continue;
    }
    messages.push((replacing ? 'Refresh ' : 'Create ') + key);
    if (managed.has(key)) next[key] = hash(body);
    if (!check) {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, body, { flag: replacing ? 'w' : 'wx' });
    }
  }
  if (!check && json(old) !== json(next)) {
    mkdirSync(dirname(receipt), { recursive: true });
    if (info(receipt) && (info(receipt)?.nlink !== 1 || !info(receipt)?.isFile()))
      throw Error('Invalid skills manifest.');
    writeFileSync(receipt, json(next));
  }
  messages.push(
    check
      ? 'No files changed.'
      : (existsSync(manifest) && !version && messages.includes('Keep package.json')
          ? 'Run npm install ' + name + '@' + pkg.version
          : 'Run npm install') +
          ' in ' +
          folder +
          ' then node kiln.mjs doctor.',
  );
  return messages.join('\n');
}
export function doctor() {
  const require = createRequire(resolve('package.json'));
  const lines = ['Node ' + process.version, 'Engine ' + pkg.version];
  for (const [name, pin] of Object.entries(pkg.peerDependencies)) {
    try {
      lines.push(name + ' available at ' + require.resolve(name));
    } catch {
      lines.push('Optional ' + name + ' missing. Run npm install ' + name + '@' + pin);
    }
  }
  return lines.join('\n');
}
