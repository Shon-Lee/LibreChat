const fs = require('node:fs');
const path = require('node:path');
const yaml = require('js-yaml');
const { configSchema } = require('librechat-data-provider');

const file = process.argv[2] || path.resolve(__dirname, '../../config/ceo-os/librechat.yaml');
const input = yaml.load(fs.readFileSync(file, 'utf8'));
const result = configSchema.safeParse(input);
if (!result.success) {
  console.error(result.error.issues.map(({ path, message }) => ({ path, message })));
  process.exit(1);
}
// Zod strips unknown keys in many sections; detect typos rather than accepting them silently.
function checkKeys(raw, parsed, prefix = '') {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
  for (const key of Object.keys(raw)) {
    if (!Object.hasOwn(parsed || {}, key)) throw new Error(`Unknown config key: ${prefix}${key}`);
    checkKeys(raw[key], parsed[key], `${prefix}${key}.`);
  }
}
checkKeys(input, result.data);
console.log(`configSchema accepted ${path.basename(file)} (version ${result.data.version})`);
