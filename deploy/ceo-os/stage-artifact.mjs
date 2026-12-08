import fs from 'node:fs';
import path from 'node:path';

const stage = process.argv[2];
if (!stage || !fs.statSync(stage).isDirectory())
  throw new Error('Supply an empty staging directory');
const manifests = path.join(stage, 'manifests');
const runtime = path.join(stage, 'runtime');
const excludedDirs = new Set([
  'node_modules',
  '__tests__',
  '__test-utils__',
  '__mocks__',
  'test',
  'tests',
  'coverage',
  '.git',
  'logs',
  'artifacts',
]);
function copy(source, target, filter = () => true) {
  const stat = fs.lstatSync(source);
  if (stat.isSymbolicLink()) throw new Error(`Refusing artifact symlink: ${source}`);
  const name = path.basename(source);
  if (
    excludedDirs.has(name) ||
    name.startsWith('.env') ||
    name === '.gitignore' ||
    /\.(spec|test)\./.test(name) ||
    /\.(map|ts|tsx|cts|mts)$/.test(name)
  )
    return;
  if (stat.isDirectory()) {
    for (const child of fs.readdirSync(source))
      copy(path.join(source, child), path.join(target, child), filter);
    return;
  }
  if (!filter(source)) return;
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(source, target);
}
function manifest(dir) {
  const file = path.join(dir, 'package.json');
  const dest = path.join(manifests, file);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(file, dest);
}
manifest('.');
fs.copyFileSync('package-lock.json', path.join(manifests, 'package-lock.json'));
manifest('api');
manifest('client');
const workspaces = fs
  .readdirSync('packages')
  .filter((name) => fs.existsSync(`packages/${name}/package.json`));
for (const name of workspaces) {
  manifest(`packages/${name}`);
  const pkg = JSON.parse(fs.readFileSync(`packages/${name}/package.json`, 'utf8'));
  // Every declared entry/export must exist, including auxiliary CJS entry points.
  function verify(value) {
    if (typeof value === 'string' && !/\.(ts|cts|mts)$/.test(value)) {
      const relative = value.replace(/^\.\//, '');
      const prefix = relative.includes('*') ? relative.slice(0, relative.indexOf('*')) : relative;
      const target = path.join('packages', name, prefix);
      if (!fs.existsSync(target)) throw new Error(`Missing built export: ${name}/${value}`);
      if (relative.includes('*') && !fs.readdirSync(target).length)
        throw new Error(`Empty wildcard export: ${name}/${value}`);
      // Some workspaces expose a small runtime asset outside dist (the Tailwind preset).
      if (!relative.startsWith('dist/') && relative !== 'package.json') {
        copy(target, path.join(runtime, 'packages', name, prefix));
      }
    } else if (value && typeof value === 'object') Object.values(value).forEach(verify);
  }
  verify(pkg.exports);
  verify(pkg.main);
  verify(pkg.module);
  if (!fs.existsSync(`packages/${name}/dist`)) throw new Error(`Missing dist: ${name}`);
  copy(`packages/${name}/dist`, path.join(runtime, 'packages', name, 'dist'));
}
// This file: dependency is outside npm's workspace globs; npm needs its JS export too.
manifest('vendor/code');
copy(
  'vendor/code',
  path.join(manifests, 'vendor/code'),
  (file) => /\.(json|js)$/.test(file) || path.basename(file) === 'LICENSE',
);
copy(
  'api',
  path.join(runtime, 'api'),
  (file) =>
    /\.(js|json|handlebars)$/.test(file) &&
    !/^(jest\.|jsconfig|typedefs)/.test(path.basename(file)),
);
for (const name of ['create-user.js', 'connect.js', 'helpers.js'])
  copy(`config/${name}`, path.join(runtime, 'config', name));
copy('config/ceo-os', path.join(runtime, 'config/ceo-os'));
if (!fs.existsSync('client/dist/index.html')) throw new Error('Missing client/dist/index.html');
if (!fs.existsSync('client/dist/assets') || !fs.readdirSync('client/dist/assets').length)
  throw new Error('Missing client assets');
copy('client/dist', path.join(runtime, 'client/dist'));
copy('client/public', path.join(runtime, 'client/public'));
// Ship only the distilled CEO OS skills under skill/ (no unrelated skill catalog).
fs.mkdirSync(path.join(runtime, 'skill'), { recursive: true });
copy('skill', path.join(runtime, 'skill'));
copy(
  'deploy/ceo-os',
  path.join(stage, 'deploy/ceo-os'),
  (file) => !/\.tar\.gz(\.sha256)?$/.test(file),
);
// Include the placeholder template only; copy() excludes every .env* by default.
fs.copyFileSync('deploy/ceo-os/.env.example', path.join(stage, 'deploy/ceo-os/.env.example'));
fs.mkdirSync(path.join(stage, 'config/ceo-os'), { recursive: true });
fs.copyFileSync('config/ceo-os/librechat.yaml', path.join(stage, 'config/ceo-os/librechat.yaml'));
console.log(`Staged ${workspaces.length + 2} workspace manifests and prebuilt runtime files`);
