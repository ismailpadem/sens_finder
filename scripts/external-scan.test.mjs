import { describe, expect, it } from 'vitest';
import { findExternalReferences } from './external-scan.mjs';

describe('findExternalReferences', () => {
  it('finds nothing in a page that only uses its own files', () => {
    const html = '<script type="module" src="/assets/index-abc.js"></script><link rel="stylesheet" href="/assets/index.css">';
    expect(findExternalReferences(html)).toEqual([]);
  });

  it('finds scripts, styles, fonts and images loaded from elsewhere', () => {
    expect(findExternalReferences('<script src="https://cdn.example.com/lib.js"></script>')).toEqual(['https://cdn.example.com/lib.js']);
    expect(findExternalReferences('@font-face{src:url(https://fonts.example.com/a.woff2)}')).toEqual(['https://fonts.example.com/a.woff2']);
    expect(findExternalReferences('<img src="http://example.com/a.png">')).toEqual(['http://example.com/a.png']);
    expect(findExternalReferences('new WebSocket("wss://example.com/socket")')).toEqual(['wss://example.com/socket']);
    expect(findExternalReferences('fetch(`https://example.com/api`)')).toEqual(['https://example.com/api']);
  });

  it('finds protocol-relative references', () => {
    expect(findExternalReferences('<script src="//cdn.example.com/lib.js"></script>')).toHaveLength(1);
    expect(findExternalReferences('a{background:url(//example.com/a.png)}')).toHaveLength(1);
    expect(findExternalReferences('@import "//example.com/a.css";')).toHaveLength(1);
  });

  it('does not mistake comments, divisions or paths for references', () => {
    expect(findExternalReferences('const a = b // c\nconst d = e / f;')).toEqual([]);
    expect(findExternalReferences('<a href="/local/page">x</a>')).toEqual([]);
  });

  it('allows the namespace identifiers and message links that libraries carry as text', () => {
    const js = 'createElementNS("http://www.w3.org/2000/svg","svg");throw Error("see https://react.dev/errors/418")';
    expect(findExternalReferences(js)).toEqual([]);
  });

  it('reports anything that is not on the inert list', () => {
    const js = 'x("http://www.w3.org/2000/svg");y("https://telemetry.example.com/collect")';
    expect(findExternalReferences(js)).toEqual(['https://telemetry.example.com/collect']);
    expect(findExternalReferences('"https://react.dev/learn"')).toEqual(['https://react.dev/learn']);
    expect(findExternalReferences('"https://react.dev/errors/418"', [])).toEqual(['https://react.dev/errors/418']);
  });
});
