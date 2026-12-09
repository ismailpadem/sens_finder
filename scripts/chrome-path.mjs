// Finding and starting Chrome on Windows. Only Chrome is looked for: it is the target browser (spec section 5).
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

/** @returns {string | null} full path of chrome.exe, or null when Chrome is not installed in a usual place */
export function findChrome(env = process.env) {
  const roots = [env['ProgramFiles'], env['ProgramFiles(x86)'], env['LOCALAPPDATA']];
  for (const root of roots) {
    if (!root) continue;
    const candidate = join(root, 'Google', 'Chrome', 'Application', 'chrome.exe');
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

/**
 * Open a URL in a new Chrome window. Chrome keeps running after this process ends.
 * @param {string} chromePath
 * @param {string} url
 * @param {string[]} [extraArgs] only for checks; normal use passes none
 */
export function openChrome(chromePath, url, extraArgs = []) {
  const child = spawn(chromePath, [...extraArgs, '--new-window', url], { detached: true, stdio: 'ignore' });
  child.unref();
  return child;
}
