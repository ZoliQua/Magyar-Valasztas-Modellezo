// Verzióőr: minden frissítésnél nőnie kell a verziónak, és szerepelnie kell a CHANGELOG-ban.
// Használat: node scripts/check-version.mjs [alap git-ref]   (pl. origin/main)
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const read = path => JSON.parse(readFileSync(path, 'utf8')).version;
const fail = message => { console.error(`✗ ${message}`); process.exitCode = 1; };

const version = read('package.json');
for (const path of ['backend/package.json', 'frontend/package.json', 'package-lock.json']) {
  if (read(path) !== version) fail(`${path}: ${read(path)}, a gyökérben ${version} (npm run verzio)`);
}
if (!new RegExp(`^version: ${version.replaceAll('.', '\\.')}$`, 'm').test(readFileSync('CITATION.cff', 'utf8'))) {
  fail(`CITATION.cff: a version mező nem ${version}`);
}
if (!readFileSync('CHANGELOG.md', 'utf8').includes(`## [${version}]`)) {
  fail(`CHANGELOG.md: hiányzik a(z) [${version}] bejegyzés`);
}

const base = process.argv[2];
if (base) {
  const previous = JSON.parse(execFileSync('git', ['show', `${base}:package.json`], { encoding: 'utf8' })).version;
  const newer = version.localeCompare(previous, 'en', { numeric: true }) > 0;
  if (!newer) fail(`A verzió (${version}) nem nagyobb, mint a(z) ${base} ágé (${previous})`);
}
if (!process.exitCode) console.log(`✓ Verzió: ${version}`);
