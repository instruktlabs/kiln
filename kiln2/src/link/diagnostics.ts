import type { Identifier, Literal, Node, Pattern } from 'acorn';
export interface Issue {
  file: string;
  line: number;
  code: string;
  message: string;
}
export type Report = (node: Node, code: string, message: string) => void;
export function nameOf(n: Identifier | Literal) {
  return n.type === 'Identifier' ? n.name : String(n.value);
}
export function bindings(p: Pattern, take: (id: Identifier) => void) {
  switch (p.type) {
    case 'Identifier':
      take(p);
      break;
    case 'RestElement':
      bindings(p.argument, take);
      break;
    case 'AssignmentPattern':
      bindings(p.left, take);
      break;
    case 'ObjectPattern':
      for (const item of p.properties)
        bindings(item.type === 'RestElement' ? item.argument : item.value, take);
      break;
    case 'ArrayPattern':
      for (const item of p.elements) if (item) bindings(item, take);
      break;
  }
}
function distance(a: string, b: string) {
  let before: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next.push(Math.min(next[j - 1] + 1, prev[j] + 1, prev[j - 1] + Number(a[i - 1] !== b[j - 1])));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        next[j] = Math.min(next[j], before[j - 2] + 1);
    }
    before = prev;
    prev = next;
  }
  return prev[b.length];
}
export function suggest(word: string, choices: Iterable<string>) {
  if (word.length > 96) return '';
  let best = word.length <= 2 ? 1 : 2,
    answer = '';
  for (const candidate of choices) {
    if (Math.abs(word.length - candidate.length) > best) continue;
    const d = distance(word, candidate);
    if (d <= best && (!answer || d < best)) {
      answer = candidate;
      best = d;
    }
  }
  return answer ? ` Did you mean ${answer}?` : '';
}
