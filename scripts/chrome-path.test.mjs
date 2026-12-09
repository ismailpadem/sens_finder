import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { findChrome } from './chrome-path.mjs';

const root = mkdtempSync(join(tmpdir(), 'sens-bulucu-chrome-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

function fakeInstall(name) {
  const dir = join(root, name, 'Google', 'Chrome', 'Application');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'chrome.exe'), '');
  return join(root, name);
}

describe('findChrome', () => {
  it('returns null when Chrome is not installed, so no other browser is opened', () => {
    expect(findChrome({})).toBeNull();
    expect(findChrome({ ProgramFiles: join(root, 'missing'), LOCALAPPDATA: join(root, 'also-missing') })).toBeNull();
  });

  it('finds a machine-wide installation', () => {
    const programFiles = fakeInstall('pf');
    expect(findChrome({ ProgramFiles: programFiles })).toBe(join(programFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'));
  });

  it('finds a per-user installation', () => {
    const local = fakeInstall('local');
    expect(findChrome({ ProgramFiles: join(root, 'missing'), LOCALAPPDATA: local })).toBe(join(local, 'Google', 'Chrome', 'Application', 'chrome.exe'));
  });
});
