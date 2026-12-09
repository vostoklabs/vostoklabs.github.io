/*
  sampleGrid() in the stand-in document (support/mini-dom.ts): grid, row, fold, bare, minPx, setPicture.

    pnpm --filter @vostok/ui-kit test
*/
import './support/install-mini-dom';
import { html, type MiniElement } from './support/mini-dom';
import { sampleGrid, thumbGrid, thumbTile, type SampleItem } from '../src/components/sources';

let pass = 0;
const fails: string[] = [];
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) pass++;
  else fails.push(name);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || !detail ? '' : ` (${detail})`}`);
};
const one = (root: unknown, sel: string) => (root as MiniElement).querySelector(sel) as unknown as MiniElement | null;
const all = (root: unknown, sel: string) => (root as MiniElement).querySelectorAll(sel) as unknown as MiniElement[];

// ---- row and setPicture
{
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

  const later = sampleGrid({ items: [{ id: 'c', label: 'C', src: '' }, { id: 'd', label: 'D', src: 'd.png' }], onPick: () => {} });
  const tiles = all(later, '.vl-sample');
  check('an empty src: no picture yet, an empty frame holds its place', all(tiles[0], 'img').length === 0 && all(tiles[0], '.vl-sample__blank').length === 1);
  check('an empty src: the name shows at once', (tiles[0]!.textContent ?? '').includes('C'));
  check('a tile with a picture has no empty frame', all(tiles[1], '.vl-sample__blank').length === 0 && one(tiles[1], 'img')?.getAttribute('src') === 'd.png');
  later.setPicture('c', 'c.png');
  later.setPicture('nope', 'x.png');
  check("setPicture puts the picture in the frame's place", all(tiles[0], '.vl-sample__blank').length === 0 && one(tiles[0], 'img')?.getAttribute('src') === 'c.png' && one(tiles[0], 'img')?.getAttribute('alt') === 'C');
  check('setPicture leaves the other tiles alone', one(tiles[1], 'img')?.getAttribute('src') === 'd.png' && all(later, 'img').length === 2);
  later.setPicture('c', 'c2.png');
  check('a second picture swaps the first in place', all(tiles[0], 'img').length === 1 && one(tiles[0], 'img')?.getAttribute('src') === 'c2.png');
}

const items: SampleItem[] = [
  { src: 'a.png', label: 'Apple', id: 'Apple' },
  { src: 'b.png', label: 'Bell', id: 'Bell' },
];
const noop = () => {};
const details = (g: HTMLElement) => g.querySelector('details') as HTMLDetailsElement | null;

// ---- default: unchanged
const plain = sampleGrid({ heading: 'Samples', items, onPick: noop });
check('no fold: no details element', details(plain) === null);
check(
  'no fold: heading span then the grid, as before',
  html(plain).startsWith('<div><span class="vl-samples__heading">Samples</span><div class="vl-samples">'),
  html(plain).slice(0, 120),
);
plain.setSelected('Bell');
check(
  'no fold: aria-pressed marks the loaded tile',
  plain.querySelectorAll('[aria-pressed="true"]').length === 1 &&
    plain.querySelector('[aria-pressed="true"]')?.getAttribute('title') === 'Bell',
);

// ---- fold closed
const closed = sampleGrid({ heading: 'Halloween', items, onPick: noop, fold: 'closed' });
const d = details(closed)!;
check('closed: a details element', d !== null);
check('closed: it starts closed', d?.open === false);
check('closed: its summary is the heading', d?.querySelector('summary')?.textContent === 'Halloween');
check('closed: no plain heading span besides it', closed.querySelector('.vl-samples__heading') === null);
check('closed: the tiles are inside it', d?.querySelectorAll('.vl-sample').length === 2);

// ---- fold open
const open = sampleGrid({ heading: 'Christmas', items, onPick: noop, fold: 'open' });
check('open: it starts open', details(open)?.open === true);

// ---- fold without a heading is ignored
const nameless = sampleGrid({ items, onPick: noop, fold: 'closed' });
check('fold without a heading: ignored, no details', details(nameless) === null);
check('fold without a heading: the grid is there', nameless.querySelectorAll('.vl-sample').length === 2);

// ---- setSelected and the fold
closed.setSelected(null);
check('null leaves a closed fold closed', d.open === false);
closed.setSelected('Elsewhere');
check('an id held by another grid leaves it closed', d.open === false);
closed.setSelected('Apple');
check('an id this grid holds opens it', d.open === true);
check('and marks that tile', closed.querySelector('[aria-pressed="true"]')?.getAttribute('title') === 'Apple');
d.open = false; // the customer folds it again
closed.setSelected('Apple');
check('the same id again leaves the customer\'s fold closed', d.open === false);
closed.setSelected('Bell');
check('a different id of this grid opens it again', d.open === true);
check(
  'aria-pressed is still one tile',
  closed.querySelectorAll('[aria-pressed="true"]').length === 1 &&
    closed.querySelectorAll('[aria-pressed="false"]').length === 1,
);

// ---- bare: renders on a clear ground; off by default
check('bare: off by default, the grid as before', plain.querySelector('.vl-samples')?.getAttribute('class') === 'vl-samples');
const bare = sampleGrid({ items, onPick: noop, bare: true });
check('bare: the grid says so, once', bare.querySelector('.vl-samples')?.getAttribute('class') === 'vl-samples vl-samples--bare');
check('bare: the tiles are the same tiles', bare.querySelectorAll('.vl-sample').length === 2 && bare.querySelectorAll('img').length === 2);

// ---- minPx: the column width, as thumbGrid's; nothing set without it
check('minPx: no inline width by default', !(plain.querySelector('.vl-samples') as unknown as HTMLElement).style.getPropertyValue('--sample-min'));
const narrow = sampleGrid({ items, onPick: noop, minPx: 56 });
check('minPx: sets the smallest tile width', (narrow.querySelector('.vl-samples') as unknown as HTMLElement).style.getPropertyValue('--sample-min') === '56px');

// ---- thumbGrid rows: a few rows, the rest scrolled to; left out, the grid as before
{
  const tiles = () => [thumbTile({ label: 'One' }), thumbTile({ label: 'Two' })];
  const allGrid = thumbGrid({ tiles: tiles() });
  check('thumbGrid rows: left out, the grid as before', allGrid.querySelector('.vl-thumb-grid')?.getAttribute('class') === 'vl-thumb-grid');
  const capped = thumbGrid({ tiles: tiles(), rows: 3 });
  check('thumbGrid rows: the grid scrolls past them', capped.querySelector('.vl-thumb-grid')?.getAttribute('class') === 'vl-thumb-grid vl-thumb-grid--rows');
  check('thumbGrid rows: the same tiles', capped.querySelectorAll('.vl-thumb').length === 2);
}

console.log(`\nsample-grid: ${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
