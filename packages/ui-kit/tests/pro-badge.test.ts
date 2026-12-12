/*
  The paid badge on an option: `segmentedControl` options in every variant and `previewBar`
  modes take `badge`, drawn as the very pill `button({ badge })` draws, in a stand-in document
  (support/mini-dom.ts) with the kit's stylesheets cascaded onto it (support/cascade.ts).

  Without `badge` every option is built exactly as before; with it, the option gains the pill
  (and, on a tab, a span round its label) and nothing else, and no inline style.

    pnpm --filter @vostok/ui-kit test
*/
import './support/install-mini-dom';
import { html, MiniElement } from './support/mini-dom';
import { ICONS } from '../src/icons';
import { button } from '../src/components/button';
import { segmentedControl, type SegmentedOption } from '../src/components/controls';
import { previewBar } from '../src/components/stage';
import { chip } from '../src/components/elements';

let pass = 0;
const fails: string[] = [];
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) pass++;
  else fails.push(name);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || !detail ? '' : ` (${detail})`}`);
};

/** Markup with the counter ids renumbered from the start, so two builds compare. */
function norm(node: unknown): string {
  const seen = new Map<string, string>();
  return html(node as MiniElement).replace(/\b(vl-[a-z]+)-(\d+)\b/g, (m, prefix: string) => {
    if (!seen.has(m)) seen.set(m, `${prefix}-#${seen.size}`);
    return seen.get(m)!;
  });
}
const mini = (node: unknown) => node as MiniElement;
const styles = (markup: string) => (markup.match(/ style="/g) ?? []).length;

{
  const b = button({ label: 'Draw your own', badge: 'Pro' });
  check('button badge: renders badge text', mini(b).querySelector('.vl-btn__badge')?.textContent === 'Pro');
  b.setBadge('Paid');
  check('button badge: setBadge still rewrites the word', mini(b).querySelector('.vl-btn__badge')!.textContent === 'Paid');
}

/* ------------------------------------------------------------- segmented control */

const OPTS = (badge?: string): SegmentedOption[] => [
  { value: 'one', label: 'One cap' },
  { value: 'set', label: 'Full set', ...(badge === undefined ? {} : { badge }) },
];
const VARIANTS = ['tabs', 'cards', 'pictures', 'tiles'] as const;

for (const variant of VARIANTS) {
  const build = (badge?: string, icon = false) =>
    segmentedControl({
      variant,
      options: OPTS(badge).map((o) => (icon ? { ...o, icon: ICONS.box } : o)),
      value: 'one',
      ...(variant === 'cards' ? { columns: 2 } : {}),
    });
  const plain = norm(build());
  check(`${variant}: no badge builds no pill`, !plain.includes('vl-btn__badge') && !plain.includes('vl-tab--badged'));
  check(`${variant}: badge: undefined builds what the default builds`, norm(build(undefined)) === plain);
  const badged = build('Pro');
  const markup = norm(badged);
  const tab = mini(badged).querySelectorAll('.vl-tab')[1]!;
  const first = mini(badged).querySelectorAll('.vl-tab')[0]!;
  check(`${variant}: the badged option carries the pill`, tab.querySelector('.vl-btn__badge')?.textContent === 'Pro', tab.innerHTML);
  check(`${variant}: only that option has one`, mini(badged).querySelectorAll('.vl-btn__badge').length === 1 && !first.innerHTML.includes('vl-btn__badge'));
  check(`${variant}: the other option is built as before`, html(first) === html(mini(build()).querySelectorAll('.vl-tab')[0]!));
  check(`${variant}: the badged option says so in its class`, tab.classList.contains('vl-tab--badged'));
  check(`${variant}: no inline style for it`, styles(markup) === styles(plain));
  check(`${variant}: the option's name still reads label first`, tab.textContent.startsWith('Full set'), tab.textContent);
  if (variant === 'tabs' || variant === 'cards') {
    check(`${variant}: the label sits in a span of its own before the pill`, tab.querySelector('.vl-tab__name')?.textContent === 'Full set' && tab.lastElementChild!.classList.contains('vl-btn__badge'));
    const withIcon = mini(build('Pro', true)).querySelectorAll('.vl-tab')[1]!;
    const order = withIcon.childNodes.map((c) => (c instanceof MiniElement ? c.className : html(c).startsWith('<svg') ? 'svg' : '?')).join(',');
    check(`${variant}: with an icon, icon then label then pill`, order === 'svg,vl-tab__name,vl-btn__badge', order);
  } else {
    check(`${variant}: the pill follows the name inside the label`, tab.querySelector('.vl-tab__label')!.lastElementChild!.classList.contains('vl-btn__badge'));
  }

  // Behaviour is untouched: a tap picks, the arrow keys move, a badged option is an option.
  let picked = '';
  const live = segmentedControl({ variant, options: OPTS('Pro'), value: 'one', onChange: (v) => (picked = v) });
  mini(live).querySelectorAll('.vl-tab')[1]!.click();
  check(`${variant}: a tap on the badged option picks it`, picked === 'set' && live.getValue() === 'set');
  mini(live).dispatchEvent({ type: 'keydown', key: 'ArrowLeft' });
  check(`${variant}: the arrow keys still move the choice`, live.getValue() === 'one');

  // setBadge: off, the tab is drawn as it is built without a badge; on again, as built with one.
  for (const icon of [false, true]) {
    const at = icon ? ' (with an icon)' : '';
    const flip = build('Pro', icon);
    flip.setBadge('set', null);
    check(`${variant}${at}: setBadge(null) draws the tab as built without a badge`, norm(flip) === norm(build(undefined, icon)), norm(flip));
    flip.setBadge('set', 'Pro');
    check(`${variant}${at}: setBadge back draws it as built with one`, norm(flip) === norm(build('Pro', icon)), norm(flip));
  }
  const grown = build();
  grown.setBadge('set', 'Pro');
  check(`${variant}: a badge on an option built without one draws it as built with one`, norm(grown) === norm(build('Pro')));
  grown.setBadge('nope' as never, 'Pro');
  check(`${variant}: setBadge on a value it does not have changes nothing`, norm(grown) === norm(build('Pro')));
}

/* setOptionLabel: a tile renamed while on screen (the shape in use when it is none of the offered
   ones) changes its words and keeps its picture and its badge; a plain tab has no tile label, so
   asking changes nothing. */
for (const variant of ['pictures', 'tiles'] as const) {
  const row = segmentedControl({ variant, options: OPTS('Pro'), value: 'one' });
  const tile = mini(row).querySelectorAll('.vl-tab')[1]!;
  const picture = tile.querySelector('.vl-tab__picture');
  row.setOptionLabel('set', 'Pumpkin');
  const name = tile.querySelector('.vl-tab__label');
  const said = name?.textContent ?? '';
  check(`${variant} setOptionLabel: the tile says its new name`, said.startsWith('Pumpkin') && !said.includes('Full set'), said);
  check(`${variant} setOptionLabel: the badge stays after it`, name?.querySelectorAll('.vl-btn__badge').length === 1);
  check(`${variant} setOptionLabel: the picture is untouched`, tile.querySelector('.vl-tab__picture') === picture);
}
{
  const tabs = segmentedControl({ options: OPTS(), value: 'one' });
  const before = norm(tabs);
  tabs.setOptionLabel('set', 'Pumpkin');
  check('tabs setOptionLabel: a plain tab is left as built', norm(tabs) === before);
}

/* ------------------------------------------------------------------ preview bar */

{
  const MODES = (badge?: string) => [
    { value: 'cap', label: 'One cap' },
    { value: 'set', label: 'Full set', ...(badge === undefined ? {} : { badge }) },
  ];
  const build = (badge?: string) => previewBar({ modes: { options: MODES(badge), value: 'cap', onChange() {} }, label: 'View' });
  const plain = norm(build().root);
  check('previewBar: no badge builds no pill', !plain.includes('vl-btn__badge'));
  check('previewBar: badge: undefined builds what the default builds', norm(build(undefined).root) === plain);
  const badged = build('Pro');
  const btn = mini(badged.root).querySelectorAll('.vl-preview-bar__btn')[1]!;
  check('previewBar: the badged mode carries the pill after its label', btn.textContent === 'Full setPro' && !!btn.querySelector('.vl-btn__badge'), btn.innerHTML);
  let picked = '';
  const live = previewBar({ modes: { options: MODES('Pro'), value: 'cap', onChange: (v) => (picked = v) } });
  mini(live.root).querySelectorAll('.vl-preview-bar__btn')[1]!.click();
  check('previewBar: a tap on the badged mode picks it', picked === 'set' && mini(live.root).querySelectorAll('.vl-preview-bar__btn')[1]!.getAttribute('aria-pressed') === 'true');

  // setBadge: a mode bought since the build loses its pill and is built as if it never had one;
  // given back, it is the same pill; asked of a mode that does not exist, nothing happens.
  const later = build('Pro');
  later.setBadge('set', null);
  check('previewBar setBadge(null): the mode is what it is without a badge', norm(later.root) === plain, norm(later.root));
  later.setBadge('set', 'Pro');
  check('previewBar setBadge: the pill comes back as built', norm(later.root) === norm(build('Pro').root));
  later.setBadge('set', 'Pro');
  check('previewBar setBadge: twice is still one pill', mini(later.root).querySelectorAll('.vl-btn__badge').length === 1);
  later.setBadge('nope' as 'set', 'Pro');
  check('previewBar setBadge: an unknown mode changes nothing', norm(later.root) === norm(build('Pro').root));
  const unbadged = build();
  unbadged.setBadge('cap', 'New');
  check('previewBar setBadge: a mode built without one can gain one', mini(unbadged.root).querySelectorAll('.vl-preview-bar__btn')[0]!.textContent === 'One capNew');

  // setModeVisible: a mode the stage cannot show goes away rather than greying out, and comes
  // back as built; an unknown mode changes nothing. It fires nothing either way.
  let fired = 0;
  const vis = previewBar({ modes: { options: MODES(), value: 'cap', onChange: () => fired++ } });
  const before = norm(vis.root);
  vis.setModeVisible('set', false);
  const setBtn = mini(vis.root).querySelectorAll('.vl-preview-bar__btn')[1]!;
  check('previewBar setModeVisible(false): the mode is hidden', setBtn.hidden === true);
  vis.setModeVisible('set', true);
  check('previewBar setModeVisible(true): back as built', norm(vis.root) === before, norm(vis.root));
  vis.setModeVisible('nope' as 'set', false);
  check('previewBar setModeVisible: an unknown mode changes nothing, and nothing fires', norm(vis.root) === before && fired === 0);
}

/* ------------------------------------------------------------------ chip count */

{
  const plainChip = norm(chip({ label: 'Numbers' }));
  check('chip: no count builds what it always built', plainChip === '<button class="vl-chip" type="button" aria-pressed="false">Numbers</button>', plainChip);
  check('chip: count: undefined builds the same', norm(chip({ label: 'Numbers', count: undefined })) === plainChip);
  const counted = chip({ label: 'Numbers', count: 10 });
  check('chip count: a quiet span after the label', norm(counted) === '<button class="vl-chip" type="button" aria-pressed="false">Numbers<span class="vl-chip__count">10</span></button>', norm(counted));
  counted.setCount(11);
  check('chip setCount: rewrites the number', mini(counted).querySelector('.vl-chip__count')!.textContent === '11');
  counted.setCount(null);
  check('chip setCount(null): back to the plain chip', norm(counted) === plainChip);
  counted.setCount('3');
  check('chip setCount: adds one to a chip without', mini(counted).querySelectorAll('.vl-chip__count').length === 1 && mini(counted).textContent === 'Numbers3');
  check('chip count: no inline style', styles(norm(counted)) === 0);
}

// previewBar.setToggleVisible: a switch that does not apply goes away, the divider with the last.
{
  const bar = previewBar({
    modes: { options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }], value: 'a', onChange() {} },
    toggles: [
      { id: 'one', label: 'One', pressed: true, onToggle() {} },
      { id: 'two', label: 'Two', pressed: false, onToggle() {} },
    ],
  });
  const root = mini(bar.root);
  const rule = root.querySelector('.vl-preview-bar__rule')!;
  const toggles = root.querySelectorAll('.vl-preview-bar__toggle');
  check('setToggleVisible: everything shows by default', !rule.hidden && toggles.every((t) => !t.hidden));
  bar.setToggleVisible('one', false);
  check('setToggleVisible: hides that switch only', toggles[0]!.hidden && !toggles[1]!.hidden && !rule.hidden);
  bar.setToggleVisible('two', false);
  check('setToggleVisible: the divider goes with the last switch', rule.hidden);
  bar.setToggleVisible('two', true);
  check('setToggleVisible: and comes back with one', !rule.hidden && !toggles[1]!.hidden && toggles[0]!.hidden);
  bar.setToggleVisible('nope', false);
  check('setToggleVisible: an unknown id changes nothing', !rule.hidden && !toggles[1]!.hidden);
}

// Cards in one column: keeps explicit columns when hiding options, or re-tracks when dynamic.
{
  const build = (columns?: number) => segmentedControl({ variant: 'cards', columns, options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }, { value: 'c', label: 'C' }] });
  const one = mini(build(1));
  const two = mini(build(2));
  check('cards: only one column gets the class', one.classList.contains('vl-tabs--one-column') && !two.classList.contains('vl-tabs--one-column'));
  const kept = build(1);
  kept.setOptionVisible('c', false);
  const keptCols = kept.style.gridTemplateColumns;
  kept.setOptionVisible('c', true);
  const free = segmentedControl({ variant: 'cards', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }, { value: 'c', label: 'C' }] });
  free.setOptionVisible('c', false);
  check('cards: hiding an option keeps the columns the row was given',
    keptCols === 'repeat(1, minmax(0, 1fr))' && kept.style.gridTemplateColumns === 'repeat(1, minmax(0, 1fr))', `${keptCols} / ${kept.style.gridTemplateColumns}`);
  check('…and a row without them still re-tracks to the options showing', free.style.gridTemplateColumns === 'repeat(2, minmax(0, 1fr))', free.style.gridTemplateColumns);
}

console.log(`\npro badge: ${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
