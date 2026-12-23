/*
  The icon block for a narrow panel (src/components/symbol-compact.ts) over the real symbol library,
  in the stand-in document: an app's own tiles and a collection ahead of the library, and that a
  block without either is the block it was.

    pnpm --filter @vostok/ui-kit test
*/
import './support/vite-glob';
import './support/install-mini-dom';
import { miniDocument, type MiniElement } from './support/mini-dom';
import { listSymbols } from '@vostok/symbols';
import { compactSymbolChooser } from '../src/components/symbol-compact';
import type { SymbolChoice } from '../src/components/symbol-chooser';
import { el } from '../src/dom';

let pass = 0;
const fails: string[] = [];
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) pass++;
  else fails.push(name);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || !detail ? '' : ` (${detail})`}`);
};
const settle = async () => {
  for (let i = 0; i < 50; i++) await new Promise((r) => setTimeout(r, 0));
};
const mini = (n: unknown) => n as MiniElement;
const names = (root: unknown) => mini(root).querySelectorAll('.vl-icon-compact__tile').map((t) => t.getAttribute('aria-label') ?? '');
const chosen = (root: unknown) => mini(root).querySelectorAll('.vl-icon-compact__tile').filter((t) => t.getAttribute('aria-pressed') === 'true').map((t) => t.getAttribute('aria-label')).join();

const popular = listSymbols('popular').map((e) => e.label);
const love = listSymbols('love').map((e) => e.label);
const picks: SymbolChoice[] = [];
const owns: string[] = [];

{
  const plain = compactSymbolChooser({ value: listSymbols('popular')[0]!.id, onChange: (c) => void picks.push(c) });
  mini(miniDocument.body).append(mini(plain));
  check('nothing asked for: Popular first, as before', names(plain).slice(0, popular.length).join('|') === popular.join('|'));
  check('…and the button says All icons', mini(plain).querySelectorAll('button').some((b) => b.textContent?.trim() === 'All icons'));
}
{
  const draw = () => el('span') as HTMLElement;
  const block = compactSymbolChooser({
    value: 'none',
    own: [{ id: 'none', label: 'None', draw }, { id: 'heart', label: 'Heart', draw }],
    onOwn: (id) => void owns.push(id),
    featured: 'love',
    allLabel: 'All symbols',
    onChange: (c) => void picks.push(c),
  });
  mini(miniDocument.body).append(mini(block));
  const shown = names(block);
  check('the app\'s own tiles come first, then the collection', shown.slice(0, 2 + love.length).join('|') === ['None', 'Heart', ...love].join('|'), shown.slice(0, 5).join('|'));
  check('…each symbol once', new Set(listSymbols('love').map((e) => e.id)).size === love.length && shown.filter((n) => n === 'Rose').length === 1);
  check('…None is shown as the choice', chosen(block) === 'None', chosen(block));
  check('the button says what the app calls it', mini(block).querySelectorAll('button').some((b) => b.textContent?.trim() === 'All symbols'));

  const tile = (name: string) => mini(block).querySelectorAll('.vl-icon-compact__tile').find((t) => t.getAttribute('aria-label') === name)!;
  tile('Heart').click();
  await settle();
  check('a pick of an own tile hands back its id, and no shapes are loaded', owns.join() === 'heart' && picks.length === 0 && block.getValue() === 'heart' && chosen(block) === 'Heart');
  tile('Rose').click();
  await settle();
  check('a pick of a library tile hands back its shapes', picks.length === 1 && picks[0]!.id === 'fluent:rose' && picks[0]!.shapes.length > 0);

  // A symbol the grid does not list takes the place after the app's own.
  const all = new Set(mini(block).querySelectorAll('.vl-icon-compact__tile').map((t) => t.getAttribute('aria-label')));
  const other = listSymbols('all').find((e) => !all.has(e.label));
  if (other) {
    block.setValue(other.id);
    check('a symbol the grid does not hold is shown after the app\'s own', names(block)[2] === other.label && names(block)[0] === 'None', names(block).slice(0, 4).join('|'));
  }
  block.setValue('none');
  check('setValue takes an own id', block.getValue() === 'none' && chosen(block) === 'None');
}

console.log(`\nsymbol grid: ${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
