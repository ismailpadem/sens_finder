import { describe, expect, it } from 'vitest';
import { endToEndBlocker, isProcessListed, listsProcess } from './process-guard.mjs';

const LIST = [
  '"System Idle Process","0","Services","0","8 K"',
  '"chrome.exe","9120","Console","1","212,004 K"',
  '"node.exe","16224","Console","1","88,112 K"',
].join('\r\n');
const WITH_GAME = `${LIST}\r\n"cs2.exe","4321","Console","1","3,104,220 K"\r\n`;

const runner = (stdout, status = 0) => () => ({ status, stdout });

describe('listsProcess', () => {
  it('finds an image name, whatever its case', () => {
    expect(listsProcess(WITH_GAME, 'cs2.exe')).toBe(true);
    expect(listsProcess(WITH_GAME.replace('cs2.exe', 'CS2.EXE'), 'cs2.exe')).toBe(true);
    expect(listsProcess(LIST, 'cs2.exe')).toBe(false);
  });

  it('compares the whole name, not a part of it', () => {
    expect(listsProcess('"cs2.exe.bak","1","Console","1","1 K"', 'cs2.exe')).toBe(false);
    expect(listsProcess('"notcs2.exe","1","Console","1","1 K"', 'cs2.exe')).toBe(false);
    expect(listsProcess('"chrome.exe","1","Console","1","cs2.exe"', 'cs2.exe')).toBe(false);
  });
});

describe('isProcessListed', () => {
  it('reads the list it is given', () => {
    expect(isProcessListed('cs2.exe', runner(WITH_GAME))).toBe(true);
    expect(isProcessListed('cs2.exe', runner(LIST))).toBe(false);
  });

  it('answers null when the list cannot be read', () => {
    expect(isProcessListed('cs2.exe', runner('', 1))).toBeNull();
    expect(isProcessListed('cs2.exe', () => ({ error: new Error('ENOENT'), status: null, stdout: '' }))).toBeNull();
  });
});

describe('endToEndBlocker', () => {
  it('lets a run start only when the list was read and the game is not in it', () => {
    expect(endToEndBlocker(runner(LIST))).toBeNull();
    expect(endToEndBlocker(runner(WITH_GAME))).toContain('cs2.exe is running');
    expect(endToEndBlocker(runner('', 1))).toContain('could not be read');
  });
});
