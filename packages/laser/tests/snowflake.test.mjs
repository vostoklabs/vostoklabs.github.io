// The snowflake designs and the gift tag they go through, held to what they drew when they came
// to the shelf (the digests below), and to the rules a design and the tag keep at every size:
//
// 1. six designs in picker order, each id once; retired ids open as the nearest design, an
//    unknown one as the first;
// 2. every design, at the tag's sizes, reaches exactly half its diameter, has wood, windows, six
//    arms and six cut-outs, its windows inside the hub, and is centred on the origin;
// 3. drawn at one size and scaled to another, the reach and the lines scale with it;
// 4. placeFlake turns counter-clockwise, then moves;
// 5. a picker tile per design, none alike;
// 6. the gift tag is counter-clockwise, as wide and tall as asked from the middle of its bottom
//    edge, its top corners scooped, and no point repeated.
//
// Run: node tests/snowflake.test.mjs   (esbuild bundles the TS source under test)
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = `${here}..`.split('\\').join('/');
const tmp = `${root}/tests/.tmp`;
mkdirSync(tmp, { recursive: true });
const entry = `${tmp}/snowflake-entry.mjs`;
writeFileSync(entry, `export * from '${root}/src/snowflake.ts';\nexport { signedArea, bboxOf } from '@vostok/shapes';\n`);
// Paths here contain a space, and `shell: true` on Windows re-splits the argv — so quote them.
execFileSync('npx', ['esbuild', `"${entry}"`, '--bundle', '--format=esm', '--platform=node', `"--outfile=${tmp}/snowflake-bundle.mjs"`, '--log-level=error'], { shell: true, stdio: 'inherit', cwd: root });
const F = await import(`file://${tmp}/snowflake-bundle.mjs?t=${Date.now()}`);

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
const points = (shapes) => shapes.flat(2);
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

// ---- 1. the designs

const IDS = ['classic', 'fern', 'star', 'plate', 'crystal', 'berry'];
ok(exact(F.FLAKES.map((f) => f.id)) === exact(IDS), `six designs in picker order (${F.FLAKES.map((f) => f.id)})`);
for (const id of IDS) ok(F.isFlakeId(id) && F.flakeId(id) === id, `${id} is a design and opens as itself`);
for (const [old, now] of [['fir', 'fern'], ['petal', 'fern'], ['spark', 'star'], ['frost', 'classic'], ['nonsense', 'classic']]) {
  ok(!F.isFlakeId(old) && F.flakeId(old) === now, `${old} opens as ${now}`);
}

// ---- 2. every design at the tag's sizes

for (const id of IDS) {
  for (const D of [35, 40, 46]) {
    const f = F.snowflake(id, D);
    const tag = `${id} at ${D} mm`;
    ok(near(f.reach, D / 2), `${tag}: reaches half its diameter (${f.reach})`);
    ok(f.islands.length > 0 && f.windows.length > 0 && f.hubWood.length > 0, `${tag}: wood, windows and a hub`);
    ok(f.arms.length === 6 && f.cutouts.length === 6 && f.arms.every((a) => a.length) && f.cutouts.every((c) => c.length), `${tag}: six arms, six cut-outs`);
    const far = Math.max(...points(f.windows).map(([x, y]) => Math.hypot(x, y)));
    ok(far <= f.hub + 1e-9 && f.hub < f.reach, `${tag}: windows inside the hub (${far.toFixed(2)} ≤ ${f.hub.toFixed(2)} < ${f.reach})`);
    const tips = Math.max(...points(f.islands).map(([x, y]) => Math.hypot(x, y)));
    ok(tips <= f.reach + 1e-6, `${tag}: no wood past the reach (${tips.toFixed(3)})`);
    const b = F.bboxOf(f.islands);
    ok(near(b.minX + b.maxX, 0, 1e-6), `${tag}: centred across (${(b.minX + b.maxX).toExponential(1)})`);
    ok(f.spine === F.WIDTHS.spine && f.branch === F.WIDTHS.branch && f.web === F.WIDTHS.web, `${tag}: drawn at its own size, the house widths`);
  }
}

// ---- 3. drawn at one size, scaled to another

for (const id of IDS) {
  const f = F.snowflake(id, 47.5, 32);
  const k = 47.5 / 32;
  ok(near(f.reach, 47.5 / 2) && near(f.spine, k * F.WIDTHS.spine) && near(f.branch, k * F.WIDTHS.branch), `${id}: drawn at 32 and scaled to 47.5, the lines grow by ${k.toFixed(3)}`);
}

// ---- 4. placing

{
  const placed = F.placeFlake([[[[1, 0], [0, 1], [-1, 0]]]], 10, -5, 90);
  const [p] = placed[0][0];
  ok(near(p[0], 10) && near(p[1], -4), `a quarter turn counter-clockwise, then the move: (1, 0) lands on (10, -4), got (${p})`);
}

// ---- 5. picker tiles

{
  const thumbs = IDS.map((id) => F.flakeThumb(id));
  ok(thumbs.every((t) => t.startsWith('M') && t.endsWith('Z')), 'every tile is a closed path');
  ok(new Set(thumbs).size === IDS.length, 'no two tiles alike');
}

// ---- 6. the gift tag

for (const [w, h] of [[50, 80], [40, 60], [60, 100]]) {
  const ring = F.giftTagRing(w, h);
  const b = F.bboxOf([[ring]]);
  ok(F.signedArea(ring) > 0, `${w} × ${h}: counter-clockwise`);
  ok(near(b.minX, -w / 2, 1e-9) && near(b.maxX, w / 2, 1e-9) && near(b.minY, 0, 1e-9) && b.maxY <= h + 1e-9 && b.maxY > h - 1, `${w} × ${h}: its box from the middle of the bottom edge (${exact([b.minX, b.maxX, b.minY, b.maxY].map((v) => +v.toFixed(6)))})`);
  const scoop = 0.19 * w;
  ok(F.signedArea(ring) < w * h - 2 * (Math.PI / 4) * scoop * scoop + 1, `${w} × ${h}: both top corners scooped (${F.signedArea(ring).toFixed(1)} mm²)`);
  ok(ring.every((p, i) => Math.hypot(p[0] - ring[(i + 1) % ring.length][0], p[1] - ring[(i + 1) % ring.length][1]) > 1e-9), `${w} × ${h}: no point twice`);
  ok(!ring.some(([x, y]) => x > w / 2 - scoop + 1e-6 && y > h - scoop + 1e-6 && Math.hypot(x - w / 2, y - h) < scoop - 1e-6), `${w} × ${h}: nothing inside a scoop`);
}

// ---- the digests, taken when the designs came to the shelf (the app file they came from gave
// the same). A change that moves one moves every tag already cut, so it is made on purpose.

const PINNED = {
  designs: '7b111770ba89c99e',
  scaled: 'fd5f388c1b0da02b',
  thumbs: '4eec5a2bc9356b54',
  tags: 'fb1fcc04cc006b41',
};
const got = {
  designs: sha(IDS.map((id) => F.snowflake(id, 40))),
  scaled: sha(IDS.map((id) => F.snowflake(id, 47.5, 32))),
  thumbs: sha(IDS.map((id) => F.flakeThumb(id))),
  tags: sha([[50, 80], [40, 60], [60, 100]].map(([w, h]) => F.giftTagRing(w, h))),
};
if (process.argv.includes('--print')) console.log(JSON.stringify(got, null, 2));
for (const [name, want] of Object.entries(PINNED)) ok(got[name] === want, `${name}: ${got[name]} (pinned ${want})`);

console.log(`snowflake: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
