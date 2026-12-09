// The names tree's toppers and its weld test, held to what they drew when they came to the shelf
// (the digests below) and to their rules:
//
// 1. every topper, at every width, is centred on x = 0 with its lowest point on y = 0, and its
//    hole lies on its centre line inside it;
// 2. the width is never under what the hole and the thinnest line need, and never under what was
//    asked; an unknown kind is the star;
// 3. inkSpans reads a hole as a hole and two overlapping islands as one run, grown at both ends;
// 4. welded is true only where the two bodies have ink at the same x across the band they share.
//
// Run: node tests/names-tree.test.mjs   (esbuild bundles the TS source under test)
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = `${here}..`.split('\\').join('/');
const tmp = `${root}/tests/.tmp`;
mkdirSync(tmp, { recursive: true });
const entry = `${tmp}/names-tree-entry.mjs`;
writeFileSync(entry, `export * from '${root}/src/namesTree.ts';\nexport { bboxOf } from '@vostok/shapes';\n`);
// Paths here contain a space, and `shell: true` on Windows re-splits the argv — so quote them.
execFileSync('npx', ['esbuild', `"${entry}"`, '--bundle', '--format=esm', '--platform=node', `"--outfile=${tmp}/names-tree-bundle.mjs"`, '--log-level=error'], { shell: true, stdio: 'inherit', cwd: root });
const T = await import(`file://${tmp}/names-tree-bundle.mjs?t=${Date.now()}`);

let pass = 0;
let fail = 0;
const ok = (cond, msg) => {
  if (cond) pass++;
  else {
    fail++;
    console.error(`FAIL ${msg}`);
  }
};
const exact = (v) => JSON.stringify(v, (_k, x) => (typeof x === 'number' ? (Object.is(x, -0) ? '-0' : Number.isFinite(x) ? x : String(x)) : x));
const sha = (v) => createHash('sha256').update(exact(v)).digest('hex').slice(0, 16);
const KINDS = ['star', 'snowflake', 'angel'];

// ---- 1. placed

for (const kind of KINDS) {
  for (const [w, holeR] of [[22, 4.7], [30, 4.7], [44, 6]]) {
    const { shapes, hole } = T.topperAt(kind, w, holeR);
    const b = T.bboxOf(shapes);
    const tag = `${kind} ${w} mm, hole ${holeR}`;
    ok(Math.abs(b.minX + b.maxX) < 1e-9 && Math.abs(b.minY) < 1e-9, `${tag}: centred, standing on y = 0 (${(b.minX + b.maxX).toExponential(1)}, ${b.minY.toExponential(1)})`);
    ok(Math.abs(hole[0]) < 1e-9 && hole[1] > b.minY && hole[1] < b.maxY, `${tag}: the hole on the centre line, inside (${hole[1].toFixed(2)} in 0–${b.maxY.toFixed(2)})`);
    ok(b.maxX - b.minX <= w + 1e-6 && b.maxX - b.minX > 0.8 * w, `${tag}: no wider than asked, and near it (${(b.maxX - b.minX).toFixed(2)})`);
  }
}

// ---- 2. sized

ok(T.topperWidth('snowflake', 10, 4.7) >= 1.8 / 0.055 - 1e-9, `the snowflake never under its 1.8 mm spines (${T.topperWidth('snowflake', 10, 4.7).toFixed(2)})`);
ok(T.topperWidth('snowflake', 40, 4.7) === 50, 'and otherwise 1.25 of what is asked');
ok(T.topperWidth('angel', 10, 4.7) === 30 && T.topperWidth('angel', 40, 4.7) === 46, 'the angel never under 30 mm, otherwise 1.15 of what is asked');
ok(T.topperWidth('star', 40, 4.7) === 40, 'the star as asked when its core holds the hole');
ok(T.topperWidth('star', 10, 4.7) > 10 && T.topperWidth('star', 10, 6) > T.topperWidth('star', 10, 4.7), 'and grown when it does not, more for a bigger hole');
ok(exact(T.topperAt('wreath', 30, 4.7)) === exact(T.topperAt('star', 30, 4.7)), 'an unknown kind is the star');

// ---- 3. ink on a line

const sq = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
ok(exact(T.inkSpans([[sq(0, 0, 10, 10)]], 5)) === exact([[0, 10]]), 'a square: one run');
ok(exact(T.inkSpans([[sq(0, 0, 10, 10), sq(3, 3, 7, 7).reverse()]], 5)) === exact([[0, 3], [7, 10]]), 'a hole is a hole');
ok(exact(T.inkSpans([[sq(0, 0, 6, 10)], [sq(4, 0, 10, 10)]], 5)) === exact([[0, 10]]), 'two islands overlapping: one run, not a gap');
ok(exact(T.inkSpans([[sq(0, 0, 10, 10)]], 5, 0.5)) === exact([[-0.5, 10.5]]), 'grown at both ends');
ok(T.inkSpans([[sq(0, 0, 10, 10)]], 12).length === 0, 'nothing above it');

// ---- 4. welded

ok(T.welded([[sq(0, 8, 10, 20)]], 0, 8, [[sq(0, 0, 10, 10)]], 0, 10), 'one body sunk into the other: welded');
ok(!T.welded([[sq(0, 10, 10, 20)]], 0, 10, [[sq(0, 0, 10, 10)]], 0, 10), 'only touching: not welded');
ok(!T.welded([[sq(0, 8, 4, 20)]], 0, 8, [[sq(6, 0, 10, 10)]], 0, 10), 'boxes overlapping in height, ink side by side: not welded');
ok(!T.welded([[sq(0, 8, 4, 20)]], 0, 8, [[sq(4.5, 0, 10, 10)]], 0.5, 10), 'a pair the thickening only brings to touching: not welded');
ok(T.welded([[sq(0, 8, 4, 20)]], 0, 8, [[sq(4.5, 0, 10, 10)]], 0.6, 10), 'one it brings 0.1 mm into each other: welded');

// ---- the digests, taken when the toppers came to the shelf (the app file they came from gave
// the same builds). A change that moves one is made on purpose.

const PINNED = { toppers: 'b86ad0a69a766c04', widths: 'd745309dd6b4c4cf' };
const got = {
  toppers: sha(KINDS.flatMap((k) => [[22, 4.7], [30, 4.7], [44, 6]].map(([w, r]) => T.topperAt(k, w, r)))),
  widths: sha(KINDS.flatMap((k) => [10, 25, 40].map((w) => T.topperWidth(k, w, 4.7)))),
};
if (process.argv.includes('--print')) console.log(JSON.stringify(got, null, 2));
for (const [name, want] of Object.entries(PINNED)) ok(got[name] === want, `${name}: ${got[name]} (pinned ${want})`);

console.log(`names tree: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
