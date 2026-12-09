import fs from 'fs';
import path from 'path';

function collectSourceFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__') {
        continue;
      }
      collectSourceFiles(full, acc);
    } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.(spec|test)\.(ts|tsx)$/.test(entry.name)) {
      acc.push(full);
    }
  }
  return acc;
}

describe('CEO OS single-source & zero-jargon invariant across client/src/components/Ceo', () => {
  const ceoRoot = path.resolve(__dirname, '../..');
  const aopRoot = path.resolve(__dirname, '..');
  const allCeoFiles = collectSourceFiles(ceoRoot);
  const aopAndShellFiles = [
    ...collectSourceFiles(aopRoot),
    path.join(ceoRoot, 'index.tsx'),
    path.join(ceoRoot, 'LiquidSidebar.tsx'),
    path.join(ceoRoot, 'paths.ts'),
  ];

  it('has zero hardcoded company literals across all non-test files in client/src/components/Ceo', () => {
    const forbiddenLiterals = [
      /Phú An/,
      /Bao Bì/,
      /\b186[.,]4\b/,
      /\b242[.,]0\b/,
      /\b268[.,]04\b/,
      /\b212[.,]05\b/,
    ];
    const violations: string[] = [];
    for (const file of allCeoFiles) {
      const text = fs.readFileSync(file, 'utf8');
      for (const regex of forbiddenLiterals) {
        if (regex.test(text)) {
          violations.push(`${path.relative(ceoRoot, file)} matched ${String(regex)}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('has zero banned EA/consulting jargon tokens across client/src/components/Ceo', () => {
    const bannedTokens = [
      'A' + 'DR',
      'R' + 'TO',
      'R' + 'PO',
      'SHA-' + '256',
      'AB' + 'B',
      'SB' + 'B',
      'K' + 'RI',
      'Va' + 'R',
    ];
    const bannedJargon = bannedTokens.map((tok) => new RegExp(`\\b${tok}\\b`));
    const violations: string[] = [];
    for (const file of allCeoFiles) {
      const text = fs.readFileSync(file, 'utf8');
      for (const regex of bannedJargon) {
        if (regex.test(text)) {
          violations.push(`${path.relative(ceoRoot, file)} matched ${String(regex)}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('enforces zero em-dashes and zero scattered toFixed() in unified AOP UI and shell files', () => {
    const violations: string[] = [];
    for (const file of aopAndShellFiles) {
      const text = fs.readFileSync(file, 'utf8');
      if (text.includes('\u2014')) {
        violations.push(`${path.relative(ceoRoot, file)} contains em-dash`);
      }
      if (/\.toFixed\s*\(/.test(text)) {
        violations.push(`${path.relative(ceoRoot, file)} contains .toFixed()`);
      }
      if (/\.innerText\b/.test(text)) {
        violations.push(`${path.relative(ceoRoot, file)} reads DOM innerText`);
      }
    }
    expect(violations).toEqual([]);
  });
});
