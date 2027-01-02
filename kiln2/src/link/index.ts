import { type ImportDeclaration, type Program, parse } from 'acorn';
import { catalog } from './catalog.js';
import { bindings, type Issue, nameOf, type Report, suggest } from './diagnostics.js';
import { inspect } from './scope.js';

function legal(file: string) {
  return (
    file.endsWith('.js') &&
    file
      .split('/')
      .every(
        (s) =>
          !!s &&
          s !== '.' &&
          s !== '..' &&
          !/[\\:%?#]/.test(s) &&
          [...s].every((c) => c.charCodeAt(0) >= 32),
      )
  );
}
export function resolve(file: string, source: string) {
  if (Object.hasOwn(catalog, source)) return source;
  if (!/^\.\.?\//.test(source)) return;
  const parts = file.split('/').slice(0, -1);
  for (const seg of source.split('/')) {
    if (seg === '.') continue;
    if (seg === '..') {
      if (!parts.pop()) return;
    } else parts.push(seg);
  }
  const target = parts.join('/');
  if (legal(target)) return target;
}
function exportsOf(program: Program, report: Report) {
  const names = new Set<string>();
  for (const n of program.body) {
    if (n.type === 'ExportDefaultDeclaration') names.add('default');
    if (n.type === 'ExportAllDeclaration' || (n.type === 'ExportNamedDeclaration' && n.source)) {
      report(n, 'export', 'Import the names first, then export them locally.');
      continue;
    }
    if (n.type !== 'ExportNamedDeclaration') continue;
    for (const s of n.specifiers) names.add(nameOf(s.exported));
    const d = n.declaration;
    if (d?.type === 'VariableDeclaration')
      for (const v of d.declarations) bindings(v.id, (id) => names.add(id.name));
    else if (d?.id) names.add(d.id.name);
  }
  return [...names];
}
export interface Module {
  uses: Set<import('acorn').Identifier>;
  program: Program;
  names: string[];
  edges: Map<ImportDeclaration, string>;
  report: Report;
}
// Parse the complete folder for diagnostics, but schedule only reachable modules.
// This pass never runs user code. Runtime limits belong to the execution host.
export function link(files: Readonly<Record<string, string>>, entry: string) {
  const issues: Issue[] = [];
  const modules = new Map<string, Module>();
  const add = (file: string, line: number, code: string, message: string) =>
    issues.push({ file, line, code, message });
  if (!Object.hasOwn(files, entry)) add(entry, 1, 'entry', 'Entry file is missing.');
  for (const file of Object.keys(files).sort()) {
    if (!legal(file)) {
      add(file, 1, 'path', 'Choose a relative .js file inside the asset folder.');
      continue;
    }
    const report: Report = (n, code, message) => add(file, n.loc?.start.line ?? 1, code, message);
    try {
      const program = parse(files[file], { ecmaVersion: 2024, sourceType: 'module', locations: true });
      modules.set(file, {
        program,
        names: exportsOf(program, report),
        edges: new Map(),
        uses: new Set(),
        report,
      });
    } catch (err) {
      const e = err as Error & { loc?: { line: number } };
      add(file, e.loc?.line ?? 1, 'syntax', e.message);
    }
  }
  for (const [file, m] of modules) {
    const ns = new Map<string, readonly string[]>();
    for (const n of m.program.body) {
      if (n.type !== 'ImportDeclaration') continue;
      const source = String(n.source.value);
      const target = resolve(file, source);
      const available = target && (modules.get(target)?.names ?? catalog[target]);
      if (!target || !available) {
        m.report(
          n,
          'import',
          'Cannot import ' +
            source +
            ' from ' +
            file +
            '. Choose a supported package or a relative .js file.',
        );
        continue;
      }
      m.edges.set(n, target);
      for (const s of n.specifiers) {
        if (s.type === 'ImportNamespaceSpecifier') {
          ns.set(s.local.name, available);
          continue;
        }
        const name = s.type === 'ImportDefaultSpecifier' ? 'default' : nameOf(s.imported);
        if (!available.includes(name))
          m.report(s, 'import', `${source} does not export ${name}.${suggest(name, available)}`);
      }
    }
    m.uses = inspect(m.program, ns, m.report);
  }
  const order: string[] = [];
  const done = new Set<string>(),
    pending = new Set<string>();
  function visit(file: string, include: boolean) {
    const m = modules.get(file);
    if (!m || done.has(file)) return;
    pending.add(file);
    for (const [source, dep] of m.edges) {
      if (pending.has(dep)) m.report(source, 'cycle', `Circular import through ${dep}.`);
      else visit(dep, include);
    }
    pending.delete(file);
    done.add(file);
    if (include) order.push(file);
  }
  visit(entry, true);
  for (const file of modules.keys()) visit(file, false);
  return {
    issues,
    order: issues.length ? [] : order,
    modules: issues.length ? new Map<string, Module>() : modules,
  };
}
