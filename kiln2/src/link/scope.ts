import type { AnyNode, Identifier, Pattern, Program } from 'acorn';
import { fullAncestor } from 'acorn-walk';
import { bindings, type Report, suggest } from './diagnostics.js';

const globals = new Set(
  'Array Boolean Error Float32Array Float64Array Int8Array Int16Array Int32Array JSON Map Math NaN Number Object RangeError Set String TypeError Uint8Array Uint16Array Uint32Array Infinity undefined isFinite isNaN parseFloat parseInt'.split(
    ' ',
  ),
);
const forbidden = new Set([
  '__proto__',
  'prototype',
  'constructor',
  'getPrototypeOf',
  'setPrototypeOf',
  'caller',
  'callee',
]);
const functionScope = (n: AnyNode) =>
  n.type === 'Program' ||
  n.type === 'FunctionDeclaration' ||
  n.type === 'FunctionExpression' ||
  n.type === 'ArrowFunctionExpression';
const blockScope = (n: AnyNode) =>
  functionScope(n) ||
  [
    'BlockStatement',
    'ForStatement',
    'ForOfStatement',
    'ForInStatement',
    'SwitchStatement',
    'CatchClause',
  ].includes(n.type);
function nearest(path: AnyNode[], test: (n: AnyNode) => boolean) {
  for (let i = path.length - 2; i >= 0; i--) if (test(path[i])) return path[i];
  return path[0];
}
function key(n: AnyNode, computed: boolean) {
  if (n.type === 'Literal') return String(n.value);
  if (n.type === 'Identifier' && !computed) return n.name;
  return undefined;
}

export function inspect(program: Program, namespaces: Map<string, readonly string[]>, report: Report) {
  const uses = new Set<Identifier>();
  const scopes = new Map<AnyNode, Set<string>>();
  const ids = new Set<Identifier>();
  function bind(owner: AnyNode, p: Pattern | null | undefined) {
    if (!p) return;
    const names = scopes.get(owner) ?? new Set<string>();
    scopes.set(owner, names);
    bindings(p, (id) => {
      names.add(id.name);
      ids.add(id);
    });
  }
  fullAncestor(program, (n, _, path) => {
    switch (n.type) {
      case 'ImportDeclaration':
        for (const s of n.specifiers) bind(program, s.local);
        break;
      case 'CatchClause':
        bind(n, n.param);
        break;
      case 'VariableDeclaration':
        for (const d of n.declarations)
          bind(nearest(path, n.kind === 'var' ? functionScope : blockScope), d.id);
        break;
      case 'ClassDeclaration':
        bind(nearest(path, blockScope), n.id);
        break;
      case 'ClassExpression':
        bind(n, n.id);
        break;
      case 'FunctionDeclaration':
      case 'FunctionExpression':
      case 'ArrowFunctionExpression':
        if (n.type === 'FunctionDeclaration') bind(nearest(path, blockScope), n.id);
        if (n.type === 'FunctionExpression') bind(n, n.id);
        for (const p of n.params) bind(n, p);
        if (n.async || n.generator) report(n, 'async', 'Use an ordinary synchronous function.');
        break;
      case 'ImportExpression':
      case 'MetaProperty':
        report(n, 'import', 'Use a static import from an asset file or a supported package.');
        break;
      case 'AwaitExpression':
      case 'YieldExpression':
        report(n, 'async', 'Use synchronous expressions.');
        break;
      case 'ForOfStatement':
        if (n.await) report(n, 'async', 'Use a synchronous loop.');
        break;
      case 'MemberExpression':
      case 'Property':
      case 'MethodDefinition':
      case 'PropertyDefinition': {
        const k = key(n.type === 'MemberExpression' ? n.property : n.key, n.computed);
        if (k && forbidden.has(k)) report(n, 'property', `${k} is unavailable in asset programs.`);
        break;
      }
    }
  });
  fullAncestor(program, (n, _, path) => {
    if (n.type !== 'Identifier' || ids.has(n)) return;
    const parent = path.at(-2);
    let owner: AnyNode | undefined;
    for (let i = path.length - 1; i >= 0; i--) {
      if (scopes.get(path[i])?.has(n.name)) {
        owner = path[i];
        break;
      }
    }
    if (!owner && !globals.has(n.name)) {
      if (n.name === 'createRoot' && parent?.type === 'CallExpression' && parent.callee === n) {
        report(
          n,
          'kiln-1',
          'This looks like a Kiln 1.x program. Ask your agent to rebuild it in a separate Kiln 2 folder. To run the original, install @instruktlabs/kiln@1.',
        );
        return;
      }
      const visible = path.flatMap((p) => [...(scopes.get(p) ?? [])]);
      report(n, 'name', `${n.name} is not defined.${suggest(n.name, visible)}`);
      return;
    }
    if (owner === program) uses.add(n);
    const math = !owner && n.name === 'Math';
    const available = owner === program ? namespaces.get(n.name) : undefined;
    if (!math && !available) return;
    const check = (k: string | undefined) => {
      if (!k) report(n, 'member', `Choose a named member of ${n.name}.`);
      else if (math && k === 'random')
        report(n, 'random', 'Use random(seed) from kiln instead of Math.random().');
      else if (available && !available.includes(k))
        report(n, 'member', `${n.name} does not export ${k}.${suggest(k, available)}`);
    };
    if (parent?.type === 'MemberExpression' && parent.object === n)
      check(key(parent.property, parent.computed));
    else if (
      parent?.type === 'VariableDeclarator' &&
      parent.init === n &&
      parent.id.type === 'ObjectPattern'
    ) {
      for (const p of parent.id.properties)
        check(p.type === 'RestElement' ? undefined : key(p.key, p.computed));
    } else check(undefined);
  });
  return uses;
}
