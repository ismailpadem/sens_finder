// End-to-end tests are not run while CS2 is open (spec section 18).
//
// This only reads the names in the system's process list, the way Task Manager shows
// them. It never opens, inspects or touches a process.
import { spawnSync } from 'node:child_process';

/**
 * True when the output of `tasklist /FO CSV /NH` lists this image name.
 * Each line starts with the quoted image name: "cs2.exe","1234","Console","1","1,234 K".
 */
export function listsProcess(tasklistCsv, imageName) {
  const wanted = imageName.toLowerCase();
  for (const line of tasklistCsv.split(/\r?\n/)) {
    const match = /^"([^"]*)"/.exec(line.trim());
    if (match && match[1].toLowerCase() === wanted) return true;
  }
  return false;
}

/** true or false when the process list could be read; null when it could not. */
export function isProcessListed(imageName, run = spawnSync) {
  const result = run('tasklist', ['/FO', 'CSV', '/NH'], { encoding: 'utf8', windowsHide: true });
  if (result.error || result.status !== 0 || typeof result.stdout !== 'string') return null;
  return listsProcess(result.stdout, imageName);
}

/**
 * Why an end-to-end run must not start, or null when it may.
 * Unknown counts as "do not run": without the list there is no way to know that the game is closed.
 */
export function endToEndBlocker(run = spawnSync) {
  const listed = isProcessListed('cs2.exe', run);
  if (listed === true) return 'cs2.exe is running. End-to-end tests are not run while the game is open; run the unit tests only (npm test).';
  if (listed === null) return 'The process list could not be read, so it is not known whether CS2 is closed. Run the unit tests only (npm test).';
  return null;
}
