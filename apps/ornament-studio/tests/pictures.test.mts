// The tile pictures show what a click gives (fixes 1, F13): every template tile, every Kind tile,
// every style, pattern and hanger-type tile was drawn from the very state it stands for, by the
// geometry code as it is now. Each picture's stamp (src/pictures/stamps.json,
// src/templates/stamps.json, written by the renderers) holds the digest of the state it was drawn
// from and of the code that drew it; this works both out afresh. A template or a default changed,
// or a shape, a hanger or a pattern did, and its picture was not drawn again: this fails, naming
// the pictures and the command that draws them.
//
//   pnpm --filter ornament-studio test
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { engineStamp } from '../scripts/pictures/engine-stamp.mjs';
import { stampedTiles, stateDigest, templateTile, tileState, type StampedGroup, type Stamps } from '../src/picture-stamps';
import { TEMPLATES } from '../src/templates';
import { kindOpening } from '../src/openings';
import { DEFAULT_SETTINGS, KIND_TILES, defaultFontOf } from '../src/state';

const APP = process.cwd();
const ROOT = join(APP, '../..');

let failures = 0;
let checks = 0;
function check(ok: boolean, what: string) {
  checks++;
  if (!ok) {
    failures++;
    console.log(`FAIL ${what}`);
  } else if (process.env.VERBOSE) console.log(`ok   ${what}`);
}
const read = (file: string): Stamps => (existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Stamps) : {});
const engine = engineStamp(ROOT);

// ---- what a Kind tile stands for: the kind as picking it from the first screen gives it ---------
{
  const bauble = kindOpening('bauble');
  check(JSON.stringify(bauble) === JSON.stringify(DEFAULT_SETTINGS), 'Kind: the bauble opens as the first screen');
  const flat = kindOpening('flat');
  check(flat.kind === 'flat' && flat.flatShape === 'snow-crystal' && flat.line1 === 'Alex', `Kind: the flat ornament opens on the Snow crystal with "Alex" (${flat.flatShape}, "${flat.line1}")`);
  check(flat.font === defaultFontOf(flat), `Kind: the flat ornament opens in its own face (${flat.font})`);
  const tree = kindOpening('tree');
  check(tree.treeStyle === 'names', `Kind: the family tree opens as the names tree (${tree.treeStyle})`);
  const ring = kindOpening('ring');
  check(ring.line1 === 'Smiths' && ring.flatHanger !== 'hole', `Kind: the Family ring opens on "Smiths", hung above its rim (${ring.line1}, ${ring.flatHanger})`);
  check(KIND_TILES.every((t) => kindOpening(t.value).kind === t.value), 'Kind: every tile opens its own kind');
}

// ---- every stamped picture: its state and its code -------------------------------------------
const stale: string[] = [];
{
  const stamps = read(join(APP, 'src/pictures/stamps.json'));
  for (const key of stampedTiles()) {
    const [group, id] = key.split('/') as [StampedGroup, string];
    const file = join(APP, 'src/pictures', group, `${id}.webp`);
    const stamp = stamps[key];
    const ok = existsSync(file) && !!stamp && stamp.state === stateDigest(tileState(group, id)) && stamp.engine === engine;
    check(ok, `picture ${key}: drawn from its state, by the code as it is${!existsSync(file) ? ' (no picture)' : !stamp ? ' (no stamp)' : stamp.state !== stateDigest(tileState(group, id)) ? ' (its state changed)' : stamp.engine !== engine ? ' (the geometry changed)' : ''}`);
    if (!ok && !stale.includes(group)) stale.push(group);
  }
}
let templatesStale = false;
{
  const stamps = read(join(APP, 'src/templates/stamps.json'));
  for (const t of TEMPLATES) {
    const file = join(APP, 'src/templates', `${t.id}.webp`);
    const stamp = stamps[t.id];
    const ok = existsSync(file) && !!stamp && stamp.state === stateDigest(templateTile(t.id)) && stamp.engine === engine;
    check(ok, `template ${t.id}: drawn from the state picking it gives, by the code as it is${!existsSync(file) ? ' (no picture)' : !stamp ? ' (no stamp)' : stamp.state !== stateDigest(templateTile(t.id)) ? ' (the template changed)' : stamp.engine !== engine ? ' (the geometry changed)' : ''}`);
    if (!ok) templatesStale = true;
  }
}

// ---- the digests themselves --------------------------------------------------------------------
check(stateDigest({ a: 1, b: [2, 3] }) === stateDigest({ b: [2, 3], a: 1 }), 'a state reads the same whatever its keys\' order');
check(stateDigest({ a: 1 }) !== stateDigest({ a: 2 }), 'a changed state reads differently');
check(stateDigest(templateTile('merry')) !== stateDigest(templateTile('tree')), 'two templates read differently');

if (stale.length || templatesStale) {
  console.log('\nDraw them again (a vite on 5342 with tests/texture-lab/vite.lab.config.ts):');
  if (stale.length) console.log(`  node apps/ornament-studio/tests/browser/browser-lock.mjs pictures -- node apps/ornament-studio/scripts/pictures/render.mjs - http://localhost:5342/scripts/pictures/render.html ${stale.join(',')}`);
  if (templatesStale) console.log('  node apps/ornament-studio/tests/browser/browser-lock.mjs templates -- node apps/ornament-studio/scripts/templates/render.mjs - http://localhost:5342/scripts/templates/render.html');
}
console.log(`\npictures: ${checks - failures}/${checks} checks passed`);
if (failures) process.exit(1);
