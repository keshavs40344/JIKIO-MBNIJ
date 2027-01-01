import { readFileSync, writeFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';

const root = new URL('../', import.meta.url);
const { packages } = JSON.parse(readFileSync(new URL('package-lock.json', root), 'utf8'));
const file = new URL('docs/dependencies.tsv', root);
const rows = ['lock_path\tversion\tdeclared_license\tdev_only\toptional'];
for (const path of Object.keys(packages).filter(Boolean).sort()) {
  const { version, license, dev, optional } = packages[path];
  assert(version && license, 'Review missing version or licence for ' + path);
  rows.push([path, version, license, !!dev, !!optional].join('\t'));
}
const output = rows.join('\n') + '\n';
if (process.argv.includes('--write')) writeFileSync(file, output);
assert(readFileSync(file, 'utf8').replaceAll('\r\n', '\n') === output,
  'Review the lockfile and run node scripts/dependency-register.mjs --write');
console.log(rows.length - 1, 'dependency entries verified');
