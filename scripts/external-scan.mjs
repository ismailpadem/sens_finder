// Finds references to anything outside the app's own origin in built files (spec section 5).
// Plain JavaScript so that it runs with Node directly, without a build step.

/**
 * Absolute URLs that appear in the bundles as inert text: they are never requested.
 * Anything not listed here fails the check, so a new dependency that phones home is noticed.
 */
export const INERT_URL_PREFIXES = [
  // XML namespace identifiers React DOM uses when it creates elements.
  'http://www.w3.org/1999/xhtml',
  'http://www.w3.org/2000/svg',
  'http://www.w3.org/1998/Math/MathML',
  'http://www.w3.org/1999/xlink',
  'http://www.w3.org/XML/1998/namespace',
  // The link React puts into its minified error messages.
  'https://react.dev/errors/',
];

const ABSOLUTE_URL = /\b(?:https?|wss?|ftp):\/\/[^\s"'`<>)\\]+/gi;
// Protocol-relative references in the places where a browser would load them.
const PROTOCOL_RELATIVE = /(?:src|href|action|poster|data)\s*=\s*["']?\/\/[^\s"'>]+|url\(\s*["']?\/\/[^\s"')]+|@import\s+["']\/\/[^\s"']+/gi;

/**
 * @param {string} text contents of one built file
 * @param {readonly string[]} [inert] URL prefixes that are allowed as text
 * @returns {string[]} every external reference that is not on the inert list
 */
export function findExternalReferences(text, inert = INERT_URL_PREFIXES) {
  const found = [];
  for (const match of text.matchAll(ABSOLUTE_URL)) {
    const url = match[0];
    if (!inert.some((prefix) => url.startsWith(prefix))) found.push(url);
  }
  for (const match of text.matchAll(PROTOCOL_RELATIVE)) found.push(match[0]);
  return found;
}

/** File types a browser loads and interprets. Source maps are local debugging data and are not scanned. */
export const SCANNED_EXTENSIONS = ['.html', '.js', '.mjs', '.css', '.json', '.svg', '.webmanifest'];
