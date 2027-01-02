import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { catalog } from '../link/catalog.js';
import { suggest } from '../link/diagnostics.js';
import { skills } from './workspace.js';
export function list(dir: string): string[] {
  const files: string[] = [];
  for (const f of readdirSync(dir, { withFileTypes: true })) {
    if (
      f.name.startsWith('.') ||
      ['node_modules', 'saved', 'export', 'dist', 'lib'].includes(f.name) ||
      f.isSymbolicLink()
    )
      continue;
    const p = join(dir, f.name);
    if (f.isDirectory()) files.push(...list(p));
    else if (f.isFile() && p.endsWith('.js')) files.push(p);
  }
  return files;
}
export function find(name: string) {
  const direct = resolve(name);
  if (name.endsWith('.js') && existsSync(direct) && lstatSync(direct).isFile()) return direct;
  const files = list('.').filter((f) => basename(f) === name);
  if (files.length !== 1)
    throw Error(files.length ? `Choose one of ${files.join(', ')}` : `No file called ${name}`);
  return resolve(files[0]);
}
export function words(name?: string) {
  if (!name || name === 'chapters') {
    const chapters = [
      'Authoring chapters (words <chapter>)',
      ...Array.from(skills())
        .filter(([path]) => path.startsWith('kiln-author/references/'))
        .map(
          ([path, body]) =>
            '  ' + basename(path, '.md') + ' — ' + body.split(/\r?\n/, 1)[0].replace(/^# /, ''),
        )
        .sort(),
    ].join('\n');
    if (name === 'chapters') return chapters;
    return (
      Object.entries(catalog)
        .map(([key, names]) => `${key}\n  ${names.join(' ')}`)
        .join('\n') +
      '\n' +
      chapters
    );
  }
  const chapterFile = /^[a-z]+$/.test(name)
    ? new URL('../../skills/kiln-author/references/' + name + '.md', import.meta.url)
    : undefined;
  const chapter = chapterFile && existsSync(chapterFile) ? readFileSync(chapterFile, 'utf8') : undefined;
  if (chapter && !Object.values(catalog).some((keys) => keys.includes(name))) return chapter;
  if (name.includes(' ')) {
    const tokens = name.toLowerCase().match(/[a-z]{3,}/g) ?? [];
    const matches = Array.from(skills())
      .flatMap(([file, body]) =>
        body.split(/\n\n/).map((text) => ({
          file,
          text,
          score: tokens.filter((t) => text.toLowerCase().includes(t)).length,
        })),
      )
      .filter((item) => item.score)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);
    if (matches.length) return matches.map((m) => m.file + '\n' + m.text).join('\n\n');
  }
  for (const [pkg, keys] of Object.entries(catalog)) {
    if (!keys.includes(name)) continue;
    const mod = pkg === 'kiln' ? 'index' : pkg.replace('kiln/', '');
    const dts = readFileSync(new URL(`../words/${mod}.d.ts`, import.meta.url), 'utf8');
    const line = dts
      .split(/^export /m)
      .find(
        (part) =>
          part.startsWith(`function ${name}(`) ||
          part.startsWith(`function ${name}<`) ||
          part.startsWith(`class ${name} `),
      );
    return `${pkg}\n${line?.trim() ?? name}${chapter ? '\n\n' + chapter : ''}`;
  }
  throw Error(`Unknown word ${name}.${suggest(name, Object.values(catalog).flat())}`);
}
