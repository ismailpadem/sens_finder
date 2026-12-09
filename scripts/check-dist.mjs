// Fails the build when dist/ refers to anything outside the app's own origin (spec section 5).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findExternalReferences, SCANNED_EXTENSIONS } from './external-scan.mjs';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));

/** @returns {string[]} */
function listFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...listFiles(path));
    else out.push(path);
  }
  return out;
}

let files;
try {
  files = listFiles(dist);
} catch {
  console.error('check-dist: dist/ not found. Run the build first.');
  process.exit(1);
}

let scanned = 0;
let problems = 0;
for (const file of files) {
  if (!SCANNED_EXTENSIONS.includes(extname(file).toLowerCase())) continue;
  scanned++;
  const references = findExternalReferences(readFileSync(file, 'utf8'));
  for (const reference of new Set(references)) {
    problems++;
    console.error(`check-dist: ${relative(dist, file)} refers to ${reference}`);
  }
}

if (scanned === 0) {
  console.error('check-dist: nothing to scan in dist/.');
  process.exit(1);
}
if (problems > 0) {
  console.error(`check-dist: ${problems} external reference(s) found. The built app must load nothing from outside.`);
  process.exit(1);
}
console.log(`check-dist: ${scanned} file(s) scanned, no external references.`);
