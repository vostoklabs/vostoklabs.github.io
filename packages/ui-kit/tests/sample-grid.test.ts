/*
  sampleGrid() in the stand-in document (support/mini-dom.ts): a grid by default, one row when asked.

    pnpm --filter @vostok/ui-kit test
*/
import './support/install-mini-dom';
import { type MiniElement } from './support/mini-dom';
import { sampleGrid } from '../src/components/sources';

let pass = 0;
const fails: string[] = [];
const check = (name: string, ok: boolean) => {
  if (ok) pass++;
  else fails.push(name);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`);
};
const one = (root: unknown, sel: string) => (root as MiniElement).querySelector(sel) as unknown as MiniElement | null;
const all = (root: unknown, sel: string) => (root as MiniElement).querySelectorAll(sel) as unknown as MiniElement[];

const items = [
  { id: 'a', label: 'A', src: 'a.png' },
  { id: 'b', label: 'B', src: 'b.png' },
];
let picked = '';
const grid = sampleGrid({ heading: 'Heading', items, onPick: (item) => (picked = item.id!) });
check('by default it is a grid', one(grid, '.vl-samples')?.className === 'vl-samples');
const row = sampleGrid({ items, onPick: () => {}, row: true });
check('row: asked for, it is one row', one(row, '.vl-samples')?.className === 'vl-samples vl-samples--row');
check('row: its tiles are the same tiles', all(row, '.vl-sample').length === 2);

(all(grid, '.vl-sample')[1] as unknown as HTMLElement).click();
check('a tile picks its item', picked === 'b');
grid.setSelected('b');
check('selection marks the tile', all(grid, '.vl-sample')[1]!.getAttribute('aria-pressed') === 'true');

// A tile whose picture is still being made: its name now, its picture when it comes.
const later = sampleGrid({ items: [{ id: 'c', label: 'C', src: '' }, { id: 'd', label: 'D', src: 'd.png' }], onPick: () => {} });
const tiles = all(later, '.vl-sample');
// No <img> without a src: a browser draws that as a broken picture beside its alt text.
check('an empty src: no picture yet, an empty frame holds its place', all(tiles[0], 'img').length === 0 && all(tiles[0], '.vl-sample__blank').length === 1);
check('an empty src: the name shows at once', (tiles[0]!.textContent ?? '').includes('C'));
check('a tile with a picture has no empty frame', all(tiles[1], '.vl-sample__blank').length === 0 && one(tiles[1], 'img')?.getAttribute('src') === 'd.png');
later.setPicture('c', 'c.png');
later.setPicture('nope', 'x.png');
check("setPicture puts the picture in the frame's place", all(tiles[0], '.vl-sample__blank').length === 0 && one(tiles[0], 'img')?.getAttribute('src') === 'c.png' && one(tiles[0], 'img')?.getAttribute('alt') === 'C');
check('setPicture leaves the other tiles alone', one(tiles[1], 'img')?.getAttribute('src') === 'd.png' && all(later, 'img').length === 2);
later.setPicture('c', 'c2.png');
check('a second picture swaps the first in place', all(tiles[0], 'img').length === 1 && one(tiles[0], 'img')?.getAttribute('src') === 'c2.png');

console.log(`\nsample grid: ${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
