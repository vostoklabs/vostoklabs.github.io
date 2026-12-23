/*
  pnpm --filter @vostok/ui-kit test

  `@vostok/ui-kit/symbol-rules` loads in plain node, by the package's own name, with no DOM and
  none of the rest of the kit: what code outside a browser needs to ask which characters are
  symbols (the letters on a row of keys, a node test of the text a model carries). rules.ts is
  TypeScript that node strips by itself, and it imports nothing, so nothing further has to
  resolve.
*/
import { readFileSync } from 'node:fs';

const rules = await import('@vostok/ui-kit/symbol-rules');

let failed = 0;
let passed = 0;
const ok = (cond, msg) => {
  if (cond) passed++;
  else {
    failed++;
    console.error(`  FAIL  ${msg}`);
  }
};

ok(typeof document === 'undefined' && typeof window === 'undefined', 'this process has no DOM, so a module that needed one could not have loaded');

const source = readFileSync(new URL('../src/symbols/rules.ts', import.meta.url), 'utf8');
ok(!/^\s*(import|export\s+[^;]*\sfrom)\s/m.test(source), 'rules.ts imports nothing, so the subpath carries no other kit module');

// Everything the kit's front door hands out from the rules, the subpath hands out too.
const index = readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8');
const block = index.match(/export\s*\{([^}]*)\}\s*from\s*'\.\/symbols\/rules'/);
const names = (block?.[1] ?? '').split(',').map((s) => s.trim()).filter((s) => s && !s.startsWith('type '));
ok(names.length >= 8, `the front door's rules were found (${names.join(', ')})`);
for (const n of names) ok(n in rules, `${n} through @vostok/ui-kit/symbol-rules`);

const sym = String.fromCodePoint(0xf0001);
ok(rules.isSymbolChar(sym), 'a private-use code point is a symbol');
ok(!rules.isSymbolChar('A') && !rules.isSymbolChar('\u{1F600}'), 'a letter and an emoji are not');
ok(rules.hasSymbol(`A${sym}B`) && !rules.hasSymbol('AB'), 'hasSymbol');
ok(rules.codePointCount(`A${sym}B`) === 3, 'a symbol counts once');
ok(rules.insertText('AB', 1, 1, `${sym}C`, 3)?.value === `A${sym}B`, 'an insert is held to the limit in code points');

// Undo for a text with symbols in it: words are steps, and so is each symbol.
const steps = rules.textHistory('');
const typed = [];
let text = '';
for (const ch of `my cat${sym}!`) {
  text += ch;
  steps.note(text, text.length);
}
for (let s = steps.undo(); s; s = steps.undo()) typed.push(s.value);
ok(JSON.stringify(typed) === JSON.stringify([`my cat${sym}`, 'my cat', 'my ', '']), `undo goes back word by word, a symbol by itself (${JSON.stringify(typed)})`);
ok(steps.redo()?.value === 'my ' && steps.redo()?.value === 'my cat', 'redo comes back the same way');
steps.note('my dog', 6);
ok(steps.redo() === null && steps.undo()?.value === 'my cat', 'an edit after an undo drops what was undone');
const erase = rules.textHistory('cats');
erase.note('cat', 3);
erase.note('ca', 2);
ok(erase.undo()?.value === 'cats', 'letters taken away one after another are one step');
const mid = rules.textHistory(`a${sym}b`);
mid.note('ab', 1);
const back = mid.undo();
ok(back?.value === `a${sym}b` && back.caret === 3, 'the caret comes back after what changed, never inside a symbol');
// A copy pasted before its original: the original gets another character, and the caret still stays with the copy.
const other = String.fromCodePoint(rules.SYMBOL_FIRST + 7);
const twin = rules.textHistory(`Mia${sym}!`);
twin.note(`M${sym}ia${sym}!`, 3);
twin.amend(`M${sym}ia${other}!`);
ok(twin.undo()?.caret === 1 && twin.redo()?.caret === 3, 'the caret stays with what was pasted, whatever character its twin got');
const swap = rules.textHistory(`a${sym}b`);
swap.note(`a${other}b`, 3);
ok(swap.undo()?.caret === 3, 'one symbol for another is a change too');

console.log(failed ? `symbol rules subpath: ${failed} FAILED, ${passed} passed` : `symbol rules subpath: ${passed} passed, 0 failed`);
process.exit(failed ? 1 : 0);
