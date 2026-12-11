import fs from 'fs';
import path from 'path';
import ts from 'typescript';

/**
 * Cloudflare Workers refuse timers, fetch and random values while the script loads ("Disallowed operation called
 * within global scope"), so the Worker would fail on every request. This guard finds such calls at module scope
 * (outside any function, method or arrow function) anywhere under packages/api/src/ceo.
 */
const ROOT = path.resolve(__dirname, '..');
const BANNED = new Set([
  'setInterval',
  'setTimeout',
  'fetch',
  'crypto.getRandomValues',
  'crypto.randomUUID',
  'globalThis.crypto.getRandomValues',
  'globalThis.crypto.randomUUID',
]);

function sources(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : sources(full);
    return /\.ts$/.test(entry.name) && !/\.(spec|test)\.ts$/.test(entry.name) ? [full] : [];
  });
}

function isFunctionLike(node: ts.Node): boolean {
  return (
    ts.isFunctionDeclaration(node) ||
    ts.isFunctionExpression(node) ||
    ts.isArrowFunction(node) ||
    ts.isMethodDeclaration(node) ||
    ts.isConstructorDeclaration(node) ||
    ts.isGetAccessorDeclaration(node) ||
    ts.isSetAccessorDeclaration(node)
  );
}

export function globalScopeCalls(file: string, text: string): string[] {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.ES2022, true);
  const found: string[] = [];
  const visit = (node: ts.Node, inFunction: boolean): void => {
    const inside = inFunction || isFunctionLike(node);
    if (!inside && ts.isCallExpression(node) && BANNED.has(node.expression.getText(sf))) {
      const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
      found.push(`${path.relative(ROOT, file)}:${line + 1} ${node.expression.getText(sf)}()`);
    }
    ts.forEachChild(node, (child) => visit(child, inside));
  };
  visit(sf, false);
  return found;
}

describe('ceo: no timers, fetch or random values at module scope (Cloudflare Workers)', () => {
  it('finds a module-level timer and ignores one inside a function', () => {
    const bad = 'const t = setInterval(() => {}, 1000);\nexport function f() { return setTimeout(() => {}, 1); }\n';
    expect(globalScopeCalls('x.ts', bad)).toHaveLength(1);
    expect(globalScopeCalls('x.ts', 'class A { x = fetch("/"); }\n')).toHaveLength(1);
    expect(globalScopeCalls('x.ts', 'export const f = () => crypto.getRandomValues(new Uint8Array(1));\n')).toEqual([]);
  });

  it('has none in packages/api/src/ceo', () => {
    const found = sources(ROOT).flatMap((file) => globalScopeCalls(file, fs.readFileSync(file, 'utf8')));
    expect(found).toEqual([]);
  });
});
