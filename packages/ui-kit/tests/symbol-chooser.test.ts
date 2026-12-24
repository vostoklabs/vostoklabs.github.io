/*
  The symbol chooser (src/components/symbol-chooser.ts) over the real symbol library, in the
  stand-in document (support/mini-dom.ts): what `featured` adds, that a chooser without it is the
  window it was, and where the insert button types a symbol.

    pnpm --filter @vostok/ui-kit test
*/
import './support/vite-glob';
import './support/install-mini-dom';
import { miniDocument, miniStorage, type MiniElement } from './support/mini-dom';
import { SYMBOL_CATEGORIES, listSymbols } from '@vostok/symbols';
import { closeAllDialogs } from '../src/components/dialog';
import { textField } from '../src/components/elements';
import { insertSymbolButton, openSymbolChooser, type SymbolChoice } from '../src/components/symbol-chooser';

let pass = 0;
const fails: string[] = [];
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) pass++;
  else fails.push(name);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || !detail ? '' : ` (${detail})`}`);
};
/** Every tile of a page draws from a chunk loaded on the first one: wait for the grid to settle. */
const settle = async () => {
  for (let i = 0; i < 50; i++) await new Promise((r) => setTimeout(r, 0));
};

const body = miniDocument.body as MiniElement;
const nav = () => body.querySelector('.vl-symbol-library__nav')!;
const navLabels = () => nav().querySelectorAll('button').map((b) => b.textContent);
const pressed = () => nav().querySelectorAll('button').filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent);
const tiles = () => body.querySelectorAll('.vl-symbol-library__tile');
const categoryLabels = SYMBOL_CATEGORIES.map((c) => c.label);
const picks: SymbolChoice[] = [];
const onPick = (choice: SymbolChoice) => void picks.push(choice);

/* ------------------------------------------------------------- without featured, as it was */

{
  const handle = openSymbolChooser({ onPick });
  await settle();
  check('no featured: the categories alone, as before', navLabels().join('|') === categoryLabels.join('|'), navLabels().slice(0, 3).join('|'));
  check('…opening on Popular', pressed().join() === categoryLabels[0], pressed().join());
  check('…with no Christmas among them', !navLabels().includes('Christmas'));
  handle.close();
}
{
  const handle = openSymbolChooser({ onPick, featured: 'nope' });
  await settle();
  check('a featured id that is no collection is ignored', navLabels().join('|') === categoryLabels.join('|') && pressed().join() === categoryLabels[0]);
  handle.close();
}

/* ----------------------------------------------- the app's own shapes, and staying open */

{
  picks.length = 0;
  const shapes: SymbolChoice['shapes'] = [[[[-0.5, -0.5], [0.5, -0.5], [0, 0.5]]]];
  const handle = openSymbolChooser({ onPick, first: [{ id: 'shape:wedge', label: 'Wedge', shapes }], stayOpen: true });
  await settle();
  check("the app's own shape comes first in Popular", tiles()[0]?.getAttribute('aria-label') === 'Wedge');
  tiles()[0]!.click();
  tiles()[1]!.click();
  await settle();
  check('staying open takes several picks', tiles().length > 0 && picks.length === 2, String(picks.length));
  check("…the app's own with its shapes, and one of the library's", picks[0]?.set === 'app' && picks[0].shapes === shapes && picks[1]?.set !== 'app');
  handle.close();
  picks.length = 0;
}

/* ------------------------------------------------------------------------- featured */

const christmasEntries = listSymbols('christmas');
const christmas = christmasEntries.map((e) => e.id);
// The collection's own first symbol, whatever it is: the order is the collection's to keep.
const firstChristmas = christmasEntries[0]!;
{
  const handle = openSymbolChooser({ onPick, featured: 'christmas' });
  await settle();
  check('featured: Christmas is listed first, ahead of every category', navLabels().join('|') === ['Christmas', ...categoryLabels].join('|'), navLabels().slice(0, 3).join('|'));
  check('…and the window opens on it', pressed().join() === 'Christmas', pressed().join());
  const shown = tiles();
  check(
    '…showing the collection, every symbol drawn, in its order',
    shown.length === christmas.length && shown.every((t) => !!t.querySelector('svg')) && shown.every((t, i) => t.getAttribute('aria-label') === christmasEntries[i]!.label),
    `${shown.length} tiles of ${christmas.length}`,
  );
  check('…each tile saying where it comes from', shown[0]!.getAttribute('title') === `${firstChristmas.label} · Vostok Labs`, shown[0]!.getAttribute('title') ?? '');
  shown[0]!.click();
  await settle();
  check('…and a pick hands back the symbol, as shapes', !body.querySelector('.vl-symbol-library') && picks.length === 1 && picks[0]!.id === firstChristmas.id && picks[0]!.set === 'vostok' && picks[0]!.shapes.length > 0, JSON.stringify(picks.map((p) => p.id)));
  void handle;
}
{
  const handle = openSymbolChooser({ onPick, featured: 'christmas', initialCategory: 'animals' });
  await settle();
  check('featured with initialCategory: Christmas still first, the window opens where asked', navLabels()[0] === 'Christmas' && pressed().join() === 'Animals & bugs', pressed().join());
  handle.close();
}
{
  miniStorage.clear();
  const handle = openSymbolChooser({ onPick, featured: 'christmas', myIcons: { key: 'test-chooser-mine' } });
  await settle();
  check('featured with My icons: Christmas, then Popular, then My icons', navLabels().slice(0, 3).join('|') === ['Christmas', categoryLabels[0], 'My icons'].join('|'), navLabels().slice(0, 3).join('|'));
  handle.close();
}
{
  const handle = openSymbolChooser({ onPick, featured: 'christmas', sets: ['vostok'] });
  await settle();
  check('featured keeps to the sets asked for', tiles().length === christmas.filter((id) => id.startsWith('vostok:')).length && tiles().length > 0, String(tiles().length));
  handle.close();
}

/* ----------------------------------------------- the button that types a symbol into a field */

{
  // The stand-in document sends events of its own kind: node's own cannot be given a target.
  (globalThis as any).Event = class { constructor(readonly type: string) {} };
  // The stand-in fields keep a caret, as an <input> does.
  const typed: string[] = [];
  const field = (label: string, value: string) => {
    const f = textField({ label, value, onInput: (v) => void typed.push(`${label}=${v}`) });
    const input = f.field as any;
    input.setSelectionRange = (from: number, to: number) => { input.selectionStart = from; input.selectionEnd = to; };
    return f;
  };
  const [name, second] = [field('name', 'Alex'), field('second', 'Rm 4')];
  const symbol = '[\\uE000-\\uF8FF]';
  const like = (text: string, shape: string) => new RegExp(`^${shape}$`).test(text);
  const pick = async (n: number) => {
    tiles()[n]!.click();
    await settle();
  };

  const stays = insertSymbolButton({ fields: [name, second], stayOpen: true });
  stays.click();
  await settle();
  await pick(0);
  await pick(1);
  check('insert symbol: two picks land one after the other, at the end of a field nobody used', like(name.getValue(), `Alex${symbol}{2}`) && tiles().length > 0, name.getValue());
  check('…each reported as typed', typed.length === 2 && typed.every((t) => t.startsWith('name=')), `${typed.length}: ${typed.join()}`);
  second.field.dispatchEvent({ type: 'focus' } as never);
  second.field.setSelectionRange(0, 2);
  await pick(0);
  check('…then in the field last used, over what is selected in it', like(second.getValue(), `${symbol} 4`), second.getValue());
  second.hidden = true;
  await pick(0);
  check('…and never in a hidden one', like(name.getValue(), `Alex${symbol}{3}`) && like(second.getValue(), `${symbol} 4`));
  closeAllDialogs();

  const closes = insertSymbolButton({ fields: [name] });
  closes.click();
  await settle();
  await pick(0);
  check('…and without stayOpen the window closes on a pick', tiles().length === 0 && like(name.getValue(), `Alex${symbol}{4}`), name.getValue());
}

console.log(`\nsymbol chooser: ${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
