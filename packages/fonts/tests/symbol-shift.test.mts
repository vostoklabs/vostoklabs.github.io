// Where a symbol sits beside letters. Without `symbolShift` the layout is what it always was;
// with it, the symbol's middle is on the middle of the letters, in every face, line and direction.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import opentype from 'opentype.js';
import { getHorizontalContours, getVerticalContours } from '../src/textLayout';

const dir = join(process.cwd(), 'src/fonts') + '/';
const face = (id: string) => opentype.parse(readFileSync(`${dir}${id}.ttf`).buffer as ArrayBuffer);
const icons = face('icon-fallback');
const HEART = '\ue87d';

/** 1% of the letters: a drawn face's H may dip a little under its own baseline. */
const LEVEL = 0.2;

let pass = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail: unknown = '') => {
  if (ok) pass++;
  else { failed++; console.log(`FAIL ${name} ${detail}`); }
};
const middle = (rings: number[][][]) => {
  const ys = rings.flat().map((p) => p[1]!);
  return (Math.min(...ys) + Math.max(...ys)) / 2;
};
/** How far the symbol after an H (one ring) is above the H's middle. */
const above = (f: unknown, opts: object, line2 = '') => {
  const all = getHorizontalContours(f, icons, `H${HEART}`, line2, 20, 10, 0, 'center', 0.6, 0, opts).contours;
  const symbolRings = getHorizontalContours(f, icons, HEART, '', 20, 10, 0, 'center', 0.6, 0).contours.length;
  return middle(all.slice(1, 1 + symbolRings)) - middle(all.slice(0, 1));
};

for (const id of ['luckiest-guy', 'chakra-petch', 'montserrat', 'bungee', 'pacifico']) {
  const f = face(id);
  const rings = getHorizontalContours(f, icons, 'H', '', 20, 10, 0, 'center', 0.6, 0).contours.length;
  if (rings !== 1) { console.log(`skip ${id}: its H is ${rings} rings`); continue; }
  check(`${id}: level with the letters`, Math.abs(above(f, { symbolShift: 0 })) < LEVEL, above(f, { symbolShift: 0 }));
  check(`${id}: raised by its share of the size`, Math.abs(above(f, { symbolShift: 0.25 }) - 5) < LEVEL);
  check(`${id}: level beside a second line too`, Math.abs(above(f, { symbolShift: 0 }, 'Two')) < LEVEL);
}

const f = face('luckiest-guy');
const text = (s: string, opts?: object) => JSON.stringify(getHorizontalContours(f, icons, s, 'Two', 20, 10, 5, 'left', 0.6, 0.02, opts));
check('letters alone are the same with it and without', text('Name', { symbolShift: 0.3 }) === text('Name'));

const down = (opts?: object) => getVerticalContours(f, icons, `H${HEART}H`, 20, 1, 0, opts).contours;
const rows = down({ symbolShift: 0 });
check('stacked: halfway between the letters over and under it', Math.abs(middle(rows.slice(1, -1)) - (middle(rows.slice(0, 1)) + middle(rows.slice(-1))) / 2) < LEVEL);

console.log(failed ? `${failed} FAILED` : `symbol-shift: ${pass} checks pass`);
process.exit(failed ? 1 : 0);
