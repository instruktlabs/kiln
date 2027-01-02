import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild-wasm';

const compiler = fileURLToPath(new URL('../node_modules/typescript/bin/tsc', import.meta.url));
export async function audit(root, files) {
  const cwd = realpathSync(root),
    errors = new Set();
  function external(file) {
    const p = resolve(cwd, file);
    const name = relative(cwd, existsSync(p) ? realpathSync(p) : p);
    return name === '..' || name.startsWith(`..${sep}`) || isAbsolute(name);
  }
  const pkg = existsSync(resolve(cwd, 'package.json'))
    ? JSON.parse(readFileSync(resolve(cwd, 'package.json')))
    : {};
  const allowed = new Set([
    ...Object.keys(pkg.devDependencies ?? {}),
    ...Object.keys(pkg.peerDependencies ?? {}),
  ]);
  for (const entry of files) {
    const code = readFileSync(entry, 'utf8');
    for (const m of code.matchAll(/(?:\bfrom\s*|\b(?:import|require)\s*(?:\(\s*)?)['"]([^'"]+)['"]/g)) {
      const spec = m[1],
        name = spec
          .split('/')
          .slice(0, spec.startsWith('@') ? 2 : 1)
          .join('/');
      if (
        spec.startsWith('.') || isAbsolute(spec)
          ? external(resolve(dirname(entry), spec))
          : !allowed.has(name) && !builtinModules.includes(spec.replace(/^node:/, ''))
      )
        errors.add(`source ${spec}`);
    }
  }
  const names = execFileSync(
    process.execPath,
    [
      compiler,
      '--ignoreConfig',
      '--listFilesOnly',
      '--module',
      'nodenext',
      '--allowJs',
      '--noEmit',
      ...files,
    ],
    { cwd, encoding: 'utf8', maxBuffer: 8000000 },
  );
  for (const file of names.trim().split(/\r?\n/))
    if (external(file) && !file.endsWith('.d.ts')) errors.add(`resolution ${file}`);
  const result = await build({
    entryPoints: files,
    absWorkingDir: cwd,
    write: false,
    outdir: 'dist',
    platform: 'node',
    format: 'esm',
    bundle: true,
    metafile: true,
    packages: 'external',
  });
  for (const file of Object.keys(result.metafile.inputs))
    if (external(file)) errors.add(`bundle ${file}`);
  return [...errors];
}
