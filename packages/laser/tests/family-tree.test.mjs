// The family-names tree held to what makes it print as one piece:
//
// 1. Every name stands on its rung and touches nothing else: no letter above its baseline meets
//    the frame, so a name is held by its weld, not by touching a rail.
// 2. One piece after welding, even with i-dots, umlauts, apostrophes and hyphens, in a stand-in
//    face and in real fonts.
// 3. Rungs and rails never thinner than 2.4 mm, letters never below the minimum size: a long name
//    with a space is wrapped, one without is kept at the minimum and the tree comes out wider.
// 4. Shortest names at the top, the star highest, the year in a trunk under the tree.
// 5. The colour parts never overlap and add up to the outline.
//
// Run: node tests/family-tree.test.mjs   (esbuild bundles the TS source under test)
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = `${here}..`.split('\\').join('/');
const tmp = `${root}/tests/.tmp-family-tree`;
mkdirSync(tmp, { recursive: true });
const entry = `${tmp}/entry.mjs`;
writeFileSync(entry, [
  `export * from '${root}/src/familyTree.ts';`,
  `export { intersectShapes, unionShapes } from '${root}/src/csg2d.ts';`,
  `export { islandsFromContours, signedArea, bboxOf } from '@vostok/shapes';`,
].join('\n') + '\n');
// Paths here contain a space, and `shell: true` on Windows re-splits the argv — so quote them.
execFileSync('npx', ['esbuild', `"${entry}"`, '--bundle', '--format=esm', '--platform=node', `"--outfile=${tmp}/bundle.mjs"`, '--log-level=error'], { shell: true, stdio: 'inherit', cwd: root });
const L = await import(`file://${tmp}/bundle.mjs?t=${Date.now()}`);

const Module = (await import(pathToFileURL(`${root}/node_modules/manifold-3d/manifold.js`).href)).default;
const wasm = await Module();
wasm.setup();
wasm.setMinCircularEdgeLength(0.15);
wasm.setMinCircularAngle(3);

let pass = 0;
const fails = [];
const check = (name, ok, detail = '') => {
  if (ok) pass++;
  else fails.push(`${name}${detail ? ' — ' + detail : ''}`);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
};

const areaOf = (shapes) => shapes.reduce((s, isl) => s + isl.reduce((t, r) => t + L.signedArea(r), 0), 0);
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

/**
 * A stand-in face, built from boxes so the test needs no font: capitals reach the cap height,
 * lower case 0.7 of it; i and j have a dot apart from the stem, ä/ö/ü/ë two, g/j/y/p a descender,
 * an apostrophe floats at the top and a hyphen floats in the middle.
 */
function boxShaper(text, size) {
  const out = [];
  let x = 0;
  const adv = 0.62 * size;
  const w = 0.5 * size;
  for (const ch of text) {
    if (ch === ' ') { x += adv; continue; }
    const lower = ch === ch.toLowerCase() && ch !== ch.toUpperCase();
    const h = lower ? 0.7 * size : size;
    if (ch === "'") out.push([rect(x + 0.2 * size, 0.7 * size, x + 0.3 * size, size)]);
    else if (ch === '-') out.push([rect(x, 0.35 * size, x + w, 0.45 * size)]);
    else if (ch === 'i' || ch === 'j') {
      out.push([rect(x + 0.2 * size, ch === 'j' ? -0.22 * size : 0, x + 0.3 * size, h - 0.15 * size)]);
      out.push([rect(x + 0.2 * size, h, x + 0.3 * size, h + 0.1 * size)]);
    } else if ('äöüë'.includes(ch)) {
      out.push([rect(x, 0, x + w, h)]);
      out.push([rect(x + 0.05 * size, h + 0.1 * size, x + 0.15 * size, h + 0.2 * size)]);
      out.push([rect(x + 0.35 * size, h + 0.1 * size, x + 0.45 * size, h + 0.2 * size)]);
    } else if ('gjyp'.includes(ch)) out.push([rect(x, -0.22 * size, x + w, h)]);
    else out.push([rect(x, 0, x + w, h)]);
    x += adv;
  }
  return out;
}

const FAMILY = ['Anna', 'Christopher', 'Ben', 'Lily', 'Jürgen', "O'Neil", 'Mia-Rose'];

// ---- 1, 4. the layout ---------------------------------------------------------------------------
{
  const t = L.layoutFamilyTree(FAMILY, boxShaper, { width: 90, year: '2026' });
  check('every name gets a row', t.rows.length === FAMILY.length, `${t.rows.length}`);
  const widths = t.rows.map((r) => { const b = L.bboxOf(r.shapes); return b.maxX - b.minX; });
  check('shortest names at the top', t.rows.every((r, i) => i === 0 || (widths[i] >= widths[i - 1] - 1e-9 && r.baseline < t.rows[i - 1].baseline)));
  check('fitted to the width', t.width <= 90 + 1e-6 && t.width > 85, `${t.width.toFixed(2)} mm, letters ${t.cap} mm`);
  check('letters at least 5 mm', t.cap >= 5);
  check('the bottom sits on y = 0', Math.abs(L.bboxOf([...t.frame, ...t.star, ...t.year]).minY) < 1e-6);
  const star = L.bboxOf(t.star);
  const all = L.bboxOf([...t.frame, ...t.rows.flatMap((r) => r.shapes)]);
  check('the star is the highest thing', star.maxY > all.maxY + 2, `${star.maxY.toFixed(1)} vs ${all.maxY.toFixed(1)}`);
  const year = L.bboxOf(t.year);
  const lowest = Math.min(...t.rows.map((r) => r.baseline));
  check('the year is under the tree', year.maxY < lowest - 2.4, `${year.maxY.toFixed(1)} under ${lowest.toFixed(1)}`);
  check('nothing to report on an ordinary list', t.notes.length === 0, JSON.stringify(t.notes));

  // A name touches the frame only on its own rung, whose top is the weld above the baseline.
  const frame = L.unionShapes(wasm, t.frame);
  let worst = -Infinity;
  for (const r of t.rows) {
    const touch = L.intersectShapes(wasm, r.shapes, frame);
    if (touch.length) worst = Math.max(worst, L.bboxOf(touch).maxY - (r.baseline + 0.4));
  }
  check('names meet the frame only at their rung', worst <= 1e-6, `highest contact ${worst.toFixed(3)} mm over the rung`);
  // …and every row does meet it there, by the weld.
  const welded = t.rows.every((r) => {
    const touch = L.intersectShapes(wasm, r.shapes, frame);
    return touch.length > 0 && areaOf(touch) > 0.3 * 0.5 * r.text.length;
  });
  check('every name sinks into its rung', welded);

  // ---- 2, 5. one piece, parts apart ----
  const w = L.weldFamilyTree(wasm, t);
  check('welded into one piece', w.outline.length === 1 && w.loose === 0, `${w.outline.length} islands`);
  // i (Lily, Mia), ü (two dots), j has none here, the apostrophe, the hyphen.
  check('floating marks bridged', w.bridges >= 6, `${w.bridges} bridges`);
  const parts = [w.parts.frame, w.parts.star, w.parts.names, w.parts.year];
  let overlap = 0;
  for (let a = 0; a < parts.length; a++) for (let b = a + 1; b < parts.length; b++) {
    if (parts[a].length && parts[b].length) overlap += areaOf(L.intersectShapes(wasm, parts[a], parts[b]));
  }
  check('colour parts never overlap', overlap < 0.01, `${overlap.toFixed(4)} mm²`);
  const sum = parts.reduce((s, p) => s + areaOf(p), 0);
  check('colour parts add up to the outline', Math.abs(sum - areaOf(w.outline)) < 0.05, `${sum.toFixed(2)} vs ${areaOf(w.outline).toFixed(2)}`);
}

// ---- 3. limits ----------------------------------------------------------------------------------
{
  const a = L.layoutFamilyTree(['Ann', 'Bob'], boxShaper, { bar: 1 });
  const b = L.layoutFamilyTree(['Ann', 'Bob'], boxShaper, { bar: 2.4 });
  check('a bar under 2.4 mm is drawn at 2.4', JSON.stringify(a.frame) === JSON.stringify(b.frame));
  const few = L.layoutFamilyTree(['Al', 'Bo'], boxShaper, { width: 120 });
  check('a short list stops at the largest letter size', few.cap === 12 && few.width < 120, `${few.cap} mm, ${few.width.toFixed(1)} wide`);

  const wrap = L.layoutFamilyTree(['Al', 'Bo', 'Alexandra Montgomery'], boxShaper, { width: 50 });
  const note = wrap.notes.find((n) => n.kind === 'wrapped');
  check('a name too long for the width is wrapped', !!note && note.names[0] === 'Alexandra Montgomery' && wrap.rows.length === 4, JSON.stringify(wrap.notes));
  check('…its halves on two rows, in order', wrap.rows.some((r, i) => r.text === 'Alexandra' && wrap.rows[i + 1]?.text === 'Montgomery'));
  check('…every letter still at least 5 mm', wrap.cap >= 5 && wrap.width <= 50 + 1e-6, `${wrap.cap} mm, ${wrap.width.toFixed(1)} wide`);

  const big = L.layoutFamilyTree(['Al', 'Bartholomewsson'], boxShaper, { width: 40 });
  const enl = big.notes.find((n) => n.kind === 'enlarged');
  check('a long name with no space keeps 5 mm letters', big.cap === 5 && !!enl && enl.names[0] === 'Bartholomewsson', JSON.stringify(big.notes));
  check('…and the tree comes out wider than asked', big.width > 40, `${big.width.toFixed(1)} mm`);

  // A long list of short names: the sides steepen before the letters drop under 5 mm.
  const many = Array.from({ length: 12 }, (_, i) => `Kid${i}`);
  const slim = L.layoutFamilyTree(many, boxShaper, { width: 80 });
  const fixed = L.layoutFamilyTree(many, boxShaper, { width: 80, minSlope: 24 });
  check('a long list gets a slimmer tree, not a wider one', slim.width <= 80 + 1e-6 && slim.cap >= 5 && slim.notes.length === 0 && fixed.width > 80,
    `slim ${slim.width.toFixed(1)} × ${slim.height.toFixed(1)}, fixed ${fixed.width.toFixed(1)}`);
  const huge = L.layoutFamilyTree(Array.from({ length: 30 }, (_, i) => `Kid${i}`), boxShaper, { width: 80 });
  const hn = huge.notes.find((n) => n.kind === 'enlarged');
  check('a list too long for the width says so, naming no name', huge.cap === 5 && !!hn && hn.names.length === 0 && huge.width > 80, JSON.stringify(huge.notes));

  const typed = L.layoutFamilyTree(['Christopher', 'Al'], boxShaper, { sort: false });
  check('sort off keeps the typed order', typed.rows[0].text === 'Christopher');
  check('blank lines dropped, spaces tidied', L.layoutFamilyTree(['  Ann  ', '', '   ', 'Bo  b'], boxShaper).rows.map((r) => r.text).join('|') === 'Ann|Bo b'
    || L.layoutFamilyTree(['  Ann  ', '', '   ', 'Bo  b'], boxShaper).rows.map((r) => r.text).join('|') === 'Bo b|Ann');
  const none = L.layoutFamilyTree([], boxShaper, { year: '2026' });
  check('no names: still a tree with its star and year', none.rows.length === 0 && none.star.length === 1 && none.year.length > 0);
  check('splitName at the space nearest the middle', JSON.stringify(L.splitName('Anna Maria Lopez')) === JSON.stringify(['Anna Maria', 'Lopez']) || JSON.stringify(L.splitName('Anna Maria Lopez')) === JSON.stringify(['Anna', 'Maria Lopez']));
  check('splitName: no space, no split', L.splitName('Bartholomew') === null);
}

// ---- 2 again, with real faces ------------------------------------------------------------------
{
  const require_ = createRequire(fileURLToPath(new URL('../../fonts/package.json', import.meta.url)));
  const opentype = require_('opentype.js');
  const FONTS = `${root}/../fonts/src/fonts`;
  const polygons = (commands) => {
    const out = [];
    let cur = [];
    for (const c of commands) {
      if (c.type === 'M') { if (cur.length > 2) out.push(cur); cur = [[c.x, -c.y]]; }
      else if (c.type === 'L') cur.push([c.x, -c.y]);
      else if (c.type === 'Q' || c.type === 'C') {
        const p0 = cur[cur.length - 1];
        if (!p0) continue;
        for (let i = 1; i <= 8; i++) {
          const t = i / 8;
          if (c.type === 'Q') cur.push([(1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * c.x1 + t * t * c.x, (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * -c.y1 + t * t * -c.y]);
          else cur.push([(1 - t) ** 3 * p0[0] + 3 * (1 - t) ** 2 * t * c.x1 + 3 * (1 - t) * t * t * c.x2 + t ** 3 * c.x,
            (1 - t) ** 3 * p0[1] + 3 * (1 - t) ** 2 * t * -c.y1 + 3 * (1 - t) * t * t * -c.y2 + t ** 3 * -c.y]);
        }
      } else if (c.type === 'Z') { if (cur.length > 2) out.push(cur); cur = []; }
    }
    if (cur.length > 2) out.push(cur);
    return out;
  };
  for (const id of ['montserrat', 'pacifico', 'playfair-display'].filter((f) => existsSync(`${FONTS}/${f}.ttf`))) {
    const font = opentype.parse(readFileSync(`${FONTS}/${id}.ttf`).buffer.slice(0));
    const capUnits = font.tables.os2?.sCapHeight || font.unitsPerEm * 0.7;
    const shaper = (text, size) => L.islandsFromContours(polygons(font.getPath(text, 0, 0, (size * font.unitsPerEm) / capUnits).commands));
    const t = L.layoutFamilyTree(['Jürgen', 'Łukasz', 'Zoë', 'Mia', "O'Brien", 'Anne-Marie', 'Fiona'], shaper, { width: 90, year: '2026' });
    const w = L.weldFamilyTree(wasm, t);
    check(`${id}: welded into one piece`, w.outline.length === 1, `${w.outline.length} islands, ${w.bridges} bridges, letters ${t.cap} mm`);
  }
}

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) {
  for (const f of fails) console.log(`  FAIL ${f}`);
  process.exit(1);
}
