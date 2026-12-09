// The crossword layout and the crossword ornament's frame, board and tile fit, held to what they
// gave when they came to the shelf (the digests below) and to their rules:
//
// 1. the layout is deterministic for a seed; every placed word reads across or down where its
//    placement says, every crossing holds one letter, and the maximal runs of the grid are
//    exactly the placed words, so no two words run alongside each other;
// 2. a word that shares no letter is left unplaced, and the board gives it a row of its own under
//    the crossword, as it does a name typed twice;
// 3. crosswordCells centres the grid on the origin at the asked pitch;
// 4. both frames: the window inside the silhouette, the band under the window, the clearance
//    positive inside the window and negative outside it, the chord the band's width;
// 5. the fit keeps every tile's four corners `margin` inside the window, and the board within the
//    fill ceiling; a bigger margin never gives bigger tiles.
//
// Run: node tests/crossword.test.mjs   (esbuild bundles the TS source under test)
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = `${here}..`.split('\\').join('/');
const tmp = `${root}/tests/.tmp`;
mkdirSync(tmp, { recursive: true });
const entry = `${tmp}/crossword-entry.mjs`;
writeFileSync(entry, `export * from '${root}/src/crossword.ts';\nexport { signedArea, bboxOf, pointInRing } from '@vostok/shapes';\n`);
// Paths here contain a space, and `shell: true` on Windows re-splits the argv — so quote them.
execFileSync('npx', ['esbuild', `"${entry}"`, '--bundle', '--format=esm', '--platform=node', `"--outfile=${tmp}/crossword-bundle.mjs"`, '--log-level=error'], { shell: true, stdio: 'inherit', cwd: root });
const C = await import(`file://${tmp}/crossword-bundle.mjs?t=${Date.now()}`);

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

const LISTS = [
  ['SARAH', 'JORDAN', 'DAVID', 'CHRIS'],
  ['AVA', 'NOAH', 'HARPER', 'ALEXANDER', 'ELSIE'],
  ['MAMA', 'DAD', 'ELLA', 'JAY', 'OLIVIA', 'GRANDAD', 'NANA', 'MILO'],
  ['ANNA', 'OTTO', 'XYZ'],
];
const PREFERS = ['compact', 'wide', 'tall'];

/** The maximal runs of two or more letters, across and down. */
function runsOf(lay) {
  const at = new Map(lay.cells.map((c) => [`${c.row},${c.col}`, c.char]));
  const runs = [];
  for (const [dr, dc] of [[0, 1], [1, 0]]) {
    for (const c of lay.cells) {
      if (at.has(`${c.row - dr},${c.col - dc}`)) continue;
      let s = '';
      for (let r = c.row, k = c.col; at.has(`${r},${k}`); r += dr, k += dc) s += at.get(`${r},${k}`);
      if (s.length > 1) runs.push(s);
    }
  }
  return runs.sort();
}

// ---- 1-3. the layout

for (const words of LISTS) {
  for (const prefer of PREFERS) {
    const tag = `${words.join(' ')} (${prefer})`;
    const a = C.layoutCrossword(words, { seed: 7, prefer });
    const b = C.layoutCrossword(words, { seed: 7, prefer });
    ok(exact(a) === exact(b), `${tag}: the same seed lays it out the same`);
    const at = new Map(a.cells.map((c) => [`${c.row},${c.col}`, c.char]));
    ok(a.placements.every((p) => [...p.word].every((ch, i) => at.get(p.dir === 'across' ? `${p.row},${p.col + i}` : `${p.row + i},${p.col}`) === ch)), `${tag}: every word reads where its placement says`);
    ok(exact(runsOf(a)) === exact([...a.placed].sort()), `${tag}: the grid's runs are exactly the placed words (${runsOf(a).join(',')})`);
    ok(a.placed.length + a.unplaced.length === new Set(words).size, `${tag}: every word placed or listed as unplaced`);
    ok(a.cells.every((c) => c.row >= 0 && c.col >= 0 && c.row < a.rows && c.col < a.cols), `${tag}: cells inside ${a.cols} × ${a.rows}`);
    const mm = C.crosswordCells(a, 10);
    ok(mm.every((c, i) => c.char === a.cells[i].char && c.x === -((a.cols - 1) * 10) / 2 + a.cells[i].col * 10 && c.y === ((a.rows - 1) * 10) / 2 - a.cells[i].row * 10), `${tag}: cells in millimetres, the grid centred, row 0 at the top`);
  }
}
{
  const lay = C.layoutCrossword(['ANNA', 'OTTO', 'XYZ'], { seed: 1 });
  ok(lay.unplaced.includes('XYZ'), `a word sharing no letter is left unplaced (${lay.unplaced})`);
  const board = C.crosswordBoard(lay, ['ANNA', 'OTTO', 'XYZ', 'ANNA']);
  ok(exact(board.strays) === exact([...lay.unplaced.map((word) => ({ word, repeat: false })), { word: 'ANNA', repeat: true }]), `the board lists the stray and the repeat (${exact(board.strays)})`);
  ok(board.rows === lay.rows + 2 * board.strays.length, `each stray gets a gap row and a row of its own (${board.rows} rows)`);
  ok(board.cells.length === lay.cells.length + board.strays.reduce((n, s) => n + s.word.length, 0), 'and a tile for each of its letters');
  ok(Math.min(...board.cells.map((c) => c.row)) === 0 && Math.min(...board.cells.map((c) => c.col)) === 0, 'the board starts at row 0, column 0');
  const none = C.crosswordBoard({ cells: [], rows: 0, cols: 0, placed: [], unplaced: [], crossings: 0, placements: [] }, []);
  ok(none.cells.length === 0 && none.cols === 0 && none.rows === 0, 'no names, no board');
}

// ---- 4. the frames

for (const shape of ['round', 'square']) {
  for (const [D, rim, band] of [[100, 7, 14], [120, 8.4, 16.8], [80, 5.6, 0]]) {
    const tag = `${shape} ${D} mm, rim ${rim}, band ${band}`;
    const f = C.crosswordFrame(shape, D, rim, band);
    const ob = C.bboxOf([[f.outer]]);
    const wb = C.bboxOf([[f.window]]);
    ok(Math.abs(ob.maxX - ob.minX - D) < 1e-6 && Math.abs(ob.maxY - ob.minY - D) < 1e-6, `${tag}: the silhouette is ${D} across`);
    ok(C.signedArea(f.outer) > 0 && C.signedArea(f.window) > 0, `${tag}: both rings counter-clockwise`);
    ok(f.window.every((p) => C.pointInRing(p, f.outer)), `${tag}: the window inside the silhouette`);
    ok(f.bandDepth === Math.min(band, shape === 'square' ? 0.5 * (D - 2 * rim) : 0.5 * (D / 2 - rim)), `${tag}: the band ${f.bandDepth} deep`);
    ok(band ? f.band.length === 1 && C.bboxOf(f.band).maxY <= wb.minY + 1e-6 : f.band.length === 0, `${tag}: the band under the window`);
    ok(f.clearance(0, (wb.minY + wb.maxY) / 2) > 0 && f.clearance(0, D) < 0 && f.clearance(D, 0) < 0, `${tag}: clearance positive inside, negative outside`);
    ok(f.window.every(([x, y]) => Math.abs(f.clearance(x, y)) < 0.05), `${tag}: clearance zero on the window's edge`);
    if (band) ok(Math.abs(f.chordAt(f.bandY) - (C.bboxOf(f.band).maxX - C.bboxOf(f.band).minX)) < (shape === 'square' ? 1e-9 : 0.5 * D), `${tag}: the chord is the band's width`);
  }
}

// ---- 5. the fit

const WELD = 0.3;
for (const shape of ['round', 'square']) {
  for (const words of LISTS) {
    const f = C.crosswordFrame(shape, 100, 7, 14);
    const lay = C.layoutCrossword(words, { seed: 1, prefer: 'compact' });
    const board = C.crosswordBoard(lay, words);
    const fit = C.fitCrosswordBoard(f, board.cells, board.cols, board.rows, 3, WELD);
    const tag = `${shape}, ${words.length} names`;
    ok(fit.tile > 0 && Number.isFinite(fit.skew), `${tag}: tiles ${fit.tile.toFixed(2)} mm`);
    const pitch = fit.tile - WELD;
    const h = fit.tile / 2;
    const worst = Math.min(...board.cells.flatMap((c) => {
      const x = (c.col - (board.cols - 1) / 2) * pitch;
      const y = ((board.rows - 1) / 2 - c.row) * pitch + fit.cy;
      return [f.clearance(x - h, y - h), f.clearance(x + h, y - h), f.clearance(x - h, y + h), f.clearance(x + h, y + h)];
    }));
    ok(worst >= 3 - 1e-9, `${tag}: every tile corner keeps 3 mm inside the window (${worst.toFixed(2)})`);
    const wb = C.bboxOf([[f.window]]);
    const sideW = (board.cols - 1) * pitch + fit.tile;
    const sideH = (board.rows - 1) * pitch + fit.tile;
    ok(Math.sqrt(sideW * sideH) <= 0.7 * Math.sqrt((wb.maxX - wb.minX) * (wb.maxY - wb.minY)) + 1e-6, `${tag}: within the fill ceiling`);
    const tighter = C.fitCrosswordBoard(f, board.cells, board.cols, board.rows, 6, WELD);
    ok(tighter.tile <= fit.tile + 1e-9, `${tag}: a bigger margin never gives bigger tiles (${tighter.tile.toFixed(2)})`);
  }
}
{
  const f = C.crosswordFrame('round', 100, 7, 14);
  const empty = C.fitCrosswordBoard(f, [], 0, 0, 3, WELD);
  ok(empty.tile === 0 && empty.skew === Infinity, 'no board, no tiles');
}
{
  // `fill`: a board that fills its window never has smaller tiles, and a small board (whose tiles
  // the default share holds back) grows; every tile is still `margin` inside the window; the
  // default share named is the same call as leaving it out.
  for (const [s, w] of [['round', ['SARAH', 'JORDAN', 'DAVID', 'CHRIS']], ['square', ['SARAH', 'JORDAN', 'DAVID', 'CHRIS']], ['round', ['ANN', 'NAT']], ['square', ['ANN', 'NAT']]]) {
    const f = C.crosswordFrame(s, 90, 6.3, 12.6);
    const b = C.crosswordBoard(C.layoutCrossword(w, { seed: 1, prefer: 'compact', tries: 120 }), w);
    const base = C.fitCrosswordBoard(f, b.cells, b.cols, b.rows, 3, WELD);
    const same = C.fitCrosswordBoard(f, b.cells, b.cols, b.rows, 3, WELD, { fill: 0.7 });
    const full = C.fitCrosswordBoard(f, b.cells, b.cols, b.rows, 3, WELD, { fill: 1 });
    ok(same.tile === base.tile && same.cy === base.cy, `${s} ${w.length} names: fill 0.7 is the default fit`);
    // Never smaller than the bisection's step (a higher ceiling halves from further up); where the
    // default share is what holds a board back (two names in a square), it grows.
    const grows = s === 'square' && w.length === 2;
    ok(full.tile >= 0.99 * base.tile && (!grows || full.tile > base.tile * 1.1), `${s} ${w.length} names: fill 1 ${grows ? 'grows' : 'never shrinks'} the tiles (${base.tile.toFixed(2)} → ${full.tile.toFixed(2)} mm)`);
    const pitch = full.tile - WELD;
    const h = full.tile / 2;
    const inside = b.cells.every((c) => {
      const x = (c.col - (b.cols - 1) / 2) * pitch;
      const y = ((b.rows - 1) / 2 - c.row) * pitch + full.cy;
      return [[-h, -h], [h, -h], [-h, h], [h, h]].every(([dx, dy]) => f.clearance(x + dx, y + dy) >= 3 - 1e-9);
    });
    ok(inside, `${s} ${w.length} names: fill 1 keeps every tile 3 mm inside the window`);
  }
}

// ---- the digests, taken when the layout and the frame came to the shelf (the app files they
// came from gave the same builds). A change that moves one is made on purpose.

const PINNED = {
  layouts: '80fdc2b983ab202c',
  frames: 'f002c45d4667e2e4',
  fits: '4c8f9b4692feee61',
};
const got = {
  layouts: sha(LISTS.flatMap((w) => PREFERS.map((prefer) => [C.layoutCrossword(w, { seed: 3, prefer, tries: 120 }), C.crosswordCells(C.layoutCrossword(w, { seed: 3, prefer, tries: 120 }), 9.7)]))),
  frames: sha(['round', 'square'].map((s) => { const f = C.crosswordFrame(s, 100, 7, 14); return [f.outer, f.window, f.band, f.bandY, f.bandDepth, f.chordAt(f.bandY), f.clearance(3, 4)]; })),
  fits: sha(['round', 'square'].flatMap((s) => LISTS.map((w) => {
    const f = C.crosswordFrame(s, 100, 7, 14);
    const b = C.crosswordBoard(C.layoutCrossword(w, { seed: 2, prefer: 'wide', tries: 120 }), w);
    return [b, C.fitCrosswordBoard(f, b.cells, b.cols, b.rows, 3, WELD)];
  }))),
};
if (process.argv.includes('--print')) console.log(JSON.stringify(got, null, 2));
for (const [name, want] of Object.entries(PINNED)) ok(got[name] === want, `${name}: ${got[name]} (pinned ${want})`);

console.log(`crossword: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
