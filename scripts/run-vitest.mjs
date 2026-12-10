/**
 * Starts Vitest from the project folder as the file system spells it.
 *
 * On Windows a terminal can hand over the folder with a lower-case drive letter; the terminal
 * of VS Code does ("c:\Users\…"). Vitest then loads its own runtime under two addresses:
 * "file:///c:/…" for the worker it starts, "file:///C:/…" for what a test file imports. Node
 * takes these for two modules, the two copies do not share their state, and every test file
 * fails before its first test with "Cannot read properties of undefined (reading 'config')"
 * or "Vitest failed to find the current suite".
 *
 *   node scripts/run-vitest.mjs run [arguments of vitest]
 */
import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The folder as the file system names it: on Windows with the drive letter in upper case. */
export function trueFolder(folder) {
  const real = realpathSync.native(folder);
  return /^[a-z]:/.test(real) ? real[0].toUpperCase() + real.slice(1) : real;
}

const isMain = process.argv[1] !== undefined && realpathSync.native(process.argv[1]).toLowerCase() === realpathSync.native(fileURLToPath(import.meta.url)).toLowerCase();
if (isMain) {
  const root = trueFolder(join(dirname(fileURLToPath(import.meta.url)), '..'));
  const result = spawnSync(process.execPath, [join(root, 'node_modules', 'vitest', 'vitest.mjs'), ...process.argv.slice(2)], { cwd: root, stdio: 'inherit' });
  if (result.error) {
    console.error(`run-vitest: ${result.error.message}`);
    process.exit(1);
  }
  process.exit(result.status ?? 1);
}
