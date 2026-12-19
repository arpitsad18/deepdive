#!/usr/bin/env node
/**
 * Generates whale.classic.js from whale.js.
 *
 * preview.html imports the ES module over http(s). When it is opened directly from a file://
 * URL, browsers refuse to load external ES modules (CORS), so the preview loads this classic
 * mirror instead. The mirror is the same source with the ES `export` keywords stripped and the
 * public symbols attached to globalThis.
 *
 * Run after editing whale.js:  node apps/overlay/src/mascot/build-classic.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const sourcePath = join(here, 'whale.js');
const outPath = join(here, 'whale.classic.js');

let source = readFileSync(sourcePath, 'utf8');

if (/^import\s/m.test(source) || /^export\s*\{/m.test(source) || /^export\s+\*\s/m.test(source)) {
  throw new Error('whale.js uses import/export syntax that build-classic.mjs does not support.');
}

const stripped = source
  .replace(/^export default DDWhale;\s*$/m, '')
  .replace(/^export (?=(?:const|let|var|function|class|async function)\b)/gm, '')
  .trimEnd();

if (/^export\s/m.test(stripped)) {
  throw new Error('Unexpected export left in classic mirror.');
}

const output = `/* AUTO-GENERATED from whale.js by build-classic.mjs — do not edit directly. */
/* Classic-script mirror for opening preview.html from a file:// URL; the ES module is whale.js. */
${stripped}

if (typeof globalThis !== 'undefined') {
  globalThis.DDWhale = DDWhale;
  globalThis.DeepDiveWhale = Object.freeze({ DDWhale, WHALE_STATES, defineWhale });
}
`;

writeFileSync(outPath, output, 'utf8');
console.log(`wrote ${outPath} (${output.length} chars)`);
