import type { Node, Program } from 'acorn';
import { fullAncestor } from 'acorn-walk';
import { type Issue, nameOf, suggest } from './diagnostics.js';
import { link, type Module } from './index.js';

export interface Job {
  entry: string;
  files: Record<string, string>;
  sizes?: Record<string, unknown>;
  steps?: number;
  draft?: boolean;
}
export interface Result {
  issues: Issue[];
  value?: unknown;
}
const quote = JSON.stringify;
function entryFunction(p: Program, key: string) {
  for (const n of p.body) {
    const d = n.type === 'ExportNamedDeclaration' ? n.declaration : n;
    if (d?.type === 'FunctionDeclaration' && d.id.name === key) return d;
    if (d?.type === 'VariableDeclaration')
      for (const v of d.declarations) {
        if (
          v.id.type === 'Identifier' &&
          v.id.name === key &&
          v.init?.type === 'ArrowFunctionExpression'
        )
          return v.init;
      }
  }
}
function line(n: Node) {
  return n.loc?.start.line ?? 1;
}
function sizeCheck(
  p: Program,
  key: string,
  file: string,
  sizes: Record<string, unknown>,
  issues: Issue[],
  location?: Node,
) {
  const fn = entryFunction(p, key);
  if (!fn) return;
  const param = fn.params[0];
  const obj = param?.type === 'AssignmentPattern' ? param.left : param;
  const keys: string[] = [];
  if (obj) {
    if (obj.type !== 'ObjectPattern') return;
    for (const prop of obj.properties) {
      if (prop.type === 'RestElement' || prop.computed || prop.key.type !== 'Identifier') return;
      keys.push(prop.key.name);
    }
  }
  for (const name of Object.keys(sizes)) {
    if (!keys.includes(name))
      issues.push({
        file,
        line: line(location ?? fn),
        code: 'size',
        message: `${key} does not take ${name}.${suggest(name, keys)}`,
      });
  }
}

type Change = { start: number; end: number; text: string };
function instrument(
  program: Program,
  constructors: Set<string>,
  file: string,
  changes: Change[],
  issues: Issue[],
) {
  function insert(start: number, text: string) {
    changes.push({ start, end: start, text });
  }
  const sites: Node[] = [];
  const mark = (n: Node) => `__kiln$step(${quote(file)},${line(n)});`;
  fullAncestor(program, (n, _, path) => {
    const parent = path.at(-2);
    if (
      n.type === 'CallExpression' &&
      n.callee.type === 'Identifier' &&
      constructors.has(n.callee.name)
    ) {
      sites.push(n.callee);
    }
    if (
      n.type === 'VariableDeclarator' &&
      n.id.type === 'Identifier' &&
      n.init?.type === 'CallExpression'
    ) {
      insert(n.init.start, `__kiln$name(${quote(n.id.name)},`);
      insert(n.init.end, ')');
    }
    if (n.type === 'Identifier' && n.name.startsWith('__kiln$'))
      issues.push({
        file,
        line: line(n),
        code: 'name',
        message: 'Names beginning with __kiln$ are reserved.',
      });
    if (parent?.type === 'BlockStatement' && parent.body.some((v) => v === n)) insert(n.start, mark(n));
    if (
      n.type === 'FunctionDeclaration' ||
      n.type === 'FunctionExpression' ||
      n.type === 'ArrowFunctionExpression'
    ) {
      if (n.body.type === 'BlockStatement') insert(n.body.start + 1, mark(n));
      else {
        insert(n.body.start, `(${mark(n).slice(0, -1)},`);
        insert(n.body.end, ')');
      }
    }
    if (
      n.type === 'ForStatement' ||
      n.type === 'ForInStatement' ||
      n.type === 'ForOfStatement' ||
      n.type === 'DoWhileStatement' ||
      n.type === 'WhileStatement'
    ) {
      if (n.body.type === 'BlockStatement') insert(n.body.start + 1, mark(n));
      else {
        insert(n.body.start, `{${mark(n)}`);
        insert(n.body.end, '}');
      }
    }
  });
  // Put the step inside any label attached to the full call expression.
  for (const n of sites) {
    insert(n.start, `(${mark(n).slice(0, -1)},`);
    insert(n.end, ')');
  }
}
function apply(text: string, changes: Change[]) {
  let start = 0,
    out = '';
  for (const c of changes.sort((a, b) => a.start - b.start)) {
    out += text.slice(start, c.start) + c.text;
    start = c.end;
  }
  return out + text.slice(start);
}
function moduleText(text: string, file: string, m: Module, issues: Issue[]) {
  const imports: string[] = [],
    exports = new Map(m.names.map((name) => [name, name]));
  const changes: Change[] = [];
  const constructors = new Set<string>();
  for (const [n, target] of m.edges) {
    const source = `__kiln$modules[${quote(target)}]`;
    for (const s of n.specifiers) {
      if (
        target === 'kiln' &&
        s.type === 'ImportSpecifier' &&
        ['box', 'bar', 'rod', 'ring', 'turned', 'mesh', 'ball', 'soft', 'wrap', 'part'].includes(
          nameOf(s.imported),
        )
      )
        constructors.add(s.local.name);
      const access =
        s.type === 'ImportNamespaceSpecifier'
          ? ''
          : `[${quote(s.type === 'ImportDefaultSpecifier' ? 'default' : nameOf(s.imported))}]`;
      imports.push(`const ${s.local.name}=${source}${access};`);
    }
    changes.push({ start: n.start, end: n.end, text: ';' });
  }
  for (const n of m.program.body) {
    if (n.type === 'ExportNamedDeclaration') {
      for (const s of n.specifiers) exports.set(nameOf(s.exported), nameOf(s.local));
      changes.push({
        start: n.start,
        end: n.declaration?.start ?? n.end,
        text: n.declaration ? '' : ';',
      });
    } else if (n.type === 'ExportDefaultDeclaration') {
      const d = n.declaration;
      const named = (d.type === 'FunctionDeclaration' || d.type === 'ClassDeclaration') && d.id;
      exports.set('default', named ? named.name : '__kiln$default');
      changes.push({ start: n.start, end: d.start, text: named ? '' : 'const __kiln$default=' });
    }
  }
  instrument(m.program, constructors, file, changes, issues);
  const props = Array.from(exports, ([k, v]) => `[${quote(k)}]:${v}`).join(',');
  return `__kiln$modules[${quote(file)}]=(()=>{\n${imports.join('\n')}\n${apply(text, changes)}\n;return Object.freeze({${props}});})();\n`;
}
export function prepare(job: Job) {
  const { files, entry, sizes = {} } = job;
  const { issues, order, modules } = link(files, entry);
  const root = modules.get(entry);
  if (!root) return { issues, script: '' };
  const key = root.names.includes('alone') ? 'alone' : (entry.split('/').pop()?.slice(0, -3) ?? '');
  if (!root.names.includes(key) && entryFunction(root.program, key)) root.names.push(key);
  if (!root.names.includes(key))
    issues.push({
      file: entry,
      code: 'entry',
      line: 1,
      message: `Export a function called ${key} or alone.`,
    });
  sizeCheck(root.program, key, entry, sizes, issues);
  let script = '';
  for (const file of order) {
    const m = modules.get(file);
    if (!m) continue;
    const functions = new Map<string, { p: Program; key: string }>();
    for (const [node, target] of m.edges) {
      const dep = modules.get(target);
      if (!dep) continue;
      for (const spec of node.specifiers)
        if (spec.type === 'ImportSpecifier')
          functions.set(spec.local.name, { p: dep.program, key: nameOf(spec.imported) });
    }
    fullAncestor(m.program, (n) => {
      if (n.type !== 'CallExpression' || n.callee.type !== 'Identifier' || !m.uses.has(n.callee)) return;
      const arg = n.arguments[0];
      if (arg?.type !== 'ObjectExpression') return;
      const fn = functions.get(n.callee.name) ?? { p: m.program, key: n.callee.name };
      for (const property of arg.properties) {
        if (property.type !== 'Property' || property.computed) continue;
        const k = property.key;
        if (k.type === 'Identifier' || k.type === 'Literal')
          sizeCheck(fn.p, fn.key, file, { [nameOf(k)]: true }, issues, property);
      }
    });
    script += moduleText(files[file], file, m, issues);
  }
  if (issues.length) return { issues, script: '' };
  const call = `__kiln$modules[${quote(entry)}][${quote(key)}](JSON.parse(${quote(quote(sizes))}))`;
  return {
    issues,
    script: `(__kiln$modules,__kiln$step,__kiln$name)=>{ "use strict";\n${script}return ${call};\n}`,
  };
}
