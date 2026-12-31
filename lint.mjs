import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = dirname(fileURLToPath(import.meta.url));
const errors = [];

const fail = (msg) => errors.push(msg);

// 1. Syntax-check every JS/MJS source file with `node --check`.
const jsFiles = [
  'src/engine.js',
  'src/app.js',
  'build.mjs',
  'lint.mjs',
  'tests/engine.test.js',
  'tests/tier1.test.js',
];
for (const rel of jsFiles) {
  const result = spawnSync(process.execPath, ['--check', join(ROOT, rel)], { encoding: 'utf8' });
  if (result.status !== 0) {
    fail(`${rel}: syntax error\n${result.stderr.trim()}`);
  }
}

// 2. Validate both data files parse as JSON.
for (const rel of ['data/factors.json', 'data/tier1.json']) {
  try {
    JSON.parse(readFileSync(join(ROOT, rel), 'utf8'));
  } catch (err) {
    fail(`${rel}: invalid JSON: ${err.message}`);
  }
}

// 3. Cross-check every getElementById(...) in app.js has a matching id in index.html.
const appCode = readFileSync(join(ROOT, 'src/app.js'), 'utf8');
const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
const idRefs = [...appCode.matchAll(/getElementById\(['"]([^'"]+)['"]\)/g)].map((m) => m[1]);
const htmlIds = new Set([...html.matchAll(/\bid=["']([^"']+)["']/g)].map((m) => m[1]));
for (const id of idRefs) {
  if (!htmlIds.has(id)) {
    fail(`src/app.js references element id "${id}" but index.html has no matching id="..."`);
  }
}

if (errors.length > 0) {
  console.error('Lint failed:\n- ' + errors.join('\n- '));
  process.exit(1);
}
console.log('Lint passed: syntax OK, JSON OK, DOM IDs consistent.');
