// The digest of the code a tile picture is drawn by: every source file that shapes a model or
// draws it (the turned core, the flat cores, the viewer's light, the app's geometry, words and
// scene), read with its comments and spaces taken out, so a reworded comment never asks for new
// pictures but any change to the code does. The renderers record it beside each picture;
// tests/pictures.test.mts compares it with the code as it is now.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The repository's root, from this file's own place (a bundled test passes its own). */
const HERE_ROOT = join(fileURLToPath(new URL('../../', import.meta.url)), '../..');

/** What a picture is drawn by, from the repository's root: folders (every .ts in them) and files. */
export const ENGINE_SOURCES = [
  'packages/turned/src',
  'packages/laser/src',
  'packages/shapes/src',
  'packages/viewer/src',
  'apps/ornament-studio/src/geometry',
  'apps/ornament-studio/src/ported',
  'apps/ornament-studio/src/prepare.ts',
  'apps/ornament-studio/src/prepareFlat.ts',
  'apps/ornament-studio/src/words.ts',
  'apps/ornament-studio/src/scene.ts',
  'apps/ornament-studio/src/flat-texts.ts',
  'apps/ornament-studio/src/worker.ts',
];

/** Files inside those folders that never draw a picture: the 3D gizmo and size arrows are overlays
 *  for editing, on their own subpaths (`@vostok/viewer/gizmo`, `@vostok/viewer/size-arrows`), which
 *  nothing here loads. */
const LEFT_OUT = new Set(['packages/viewer/src/gizmo.ts', 'packages/viewer/src/size-arrows.ts']);

function files(root, path) {
  const full = join(root, path);
  if (!statSync(full).isDirectory()) return [full];
  return readdirSync(full, { recursive: true })
    .map((f) => join(full, String(f)))
    .filter((f) => /\.(ts|mts)$/.test(f) && !f.endsWith('.d.ts') && statSync(f).isFile());
}

/** The code's text with comments and blank space taken out. */
function bare(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1')
    .replace(/\s+/g, '');
}

function digestText(text) {
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c ^ (i & 0xff), 0x01000193) >>> 0;
  }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
}

/** The digest of the drawing code as it is on disk now. */
export function engineStamp(root = HERE_ROOT) {
  const name = (f) => relative(root, f).replace(/\\/g, '/');
  const all = ENGINE_SOURCES.flatMap((p) => files(root, p)).filter((f) => !LEFT_OUT.has(name(f))).sort();
  return digestText(all.map((f) => `${name(f)}:${bare(readFileSync(f, 'utf8'))}`).join('|'));
}
