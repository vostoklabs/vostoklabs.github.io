/*
  Symbols in a text (src/components/symbol-text-field.ts) and the controls of one of them
  (src/components/symbol-inspector.ts), in the stand-in document with a selection of its own: that
  one line is what it was, and what `rows`, the corner action, a sample and the Turn slider add.
  How the caret, the keys and the look behave is the browser's to show; here is what the value does.

    pnpm --filter @vostok/ui-kit test
*/
import './support/install-mini-dom';
import { MiniElement, MiniNode, MiniText, miniDocument, type MiniEvent } from './support/mini-dom';
import { symbolInspector } from '../src/components/symbol-inspector';
import { symbolTextField, type SymbolTextFieldOptions } from '../src/components/symbol-text-field';
import { el } from '../src/dom';
import { SYMBOL_FIRST } from '../src/symbols/rules';

let pass = 0;
const fails: string[] = [];
const check = (name: string, ok: boolean, detail: unknown = '') => {
  if (ok) pass++;
  else fails.push(name);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` (${JSON.stringify(detail)})`}`);
};

/* What the field asks of a document beyond the kit's stand-in: node types, siblings, a selection. */
const sibling = (n: MiniNode, by: number) => n.parentNode?.childNodes[n.parentNode.childNodes.indexOf(n) + by] ?? null;
Object.defineProperties(MiniNode.prototype, {
  nodeType: { get() { return this instanceof MiniText ? 3 : 1; } },
  nodeName: { get() { return this instanceof MiniElement ? this.tagName : '#text'; } },
  nextSibling: { get() { return sibling(this, 1); } },
  previousSibling: { get() { return sibling(this, -1); } },
});
Object.defineProperty(MiniElement.prototype, 'lastChild', { get() { return this.childNodes[this.childNodes.length - 1] ?? null; } });
Object.assign(MiniElement.prototype, {
  setSelectionRange(this: Record<string, unknown>, a: number, b: number) { Object.assign(this, { selectionStart: a, selectionEnd: b }); },
  select(this: { value: string; setSelectionRange(a: number, b: number): void }) { this.setSelectionRange(0, this.value.length); },
});
interface Spot { startContainer: MiniNode; startOffset: number; endContainer: MiniNode; endOffset: number }
let range: Spot | null = null;
const span = (node: MiniNode, a: number, last = node, b = a): Spot => ({ startContainer: node, startOffset: a, endContainer: last, endOffset: b });
Object.assign(globalThis, { Element: MiniElement });
Object.assign(MiniNode, { TEXT_NODE: 3 });
Object.assign(miniDocument, {
  createRange: () => {
    const r = span(miniDocument.body, 0) as Spot & Record<string, unknown>;
    r.setStart = (n: MiniNode, at: number) => Object.assign(r, span(n, at));
    r.setStartBefore = (n: MiniNode) => Object.assign(r, span(n.parentNode!, n.parentNode!.childNodes.indexOf(n)));
    r.collapse = () => {};
    return r;
  },
});
Object.assign(window, {
  getSelection: () => ({
    get rangeCount() { return range ? 1 : 0; },
    getRangeAt: () => range,
    removeAllRanges: () => { range = null; },
    addRange: (r: Spot) => { range = r; },
    selectAllChildren: (n: MiniElement) => { range = span(n, 0, n, n.childNodes.length); },
  }),
});

const CAT = String.fromCodePoint(SYMBOL_FIRST);
const DOG = String.fromCodePoint(SYMBOL_FIRST + 1);

function made(o: Partial<SymbolTextFieldOptions> = {}) {
  const log = { input: [] as string[], commit: [] as string[], picked: [] as (string | null)[] };
  range = null;
  miniDocument.activeElement = null;
  const field = symbolTextField({
    label: 'Words',
    value: '',
    renderSymbol: () => el('i'),
    onInput: (t) => void log.input.push(t),
    onCommit: (t) => void log.commit.push(t),
    onSelectSymbol: (c) => void log.picked.push(c),
    ...o,
  });
  const root = field as unknown as MiniElement;
  miniDocument.body.replaceChildren(root);
  const native = root.querySelector(o.rows === undefined ? 'input' : 'textarea')!;
  const rich = root.querySelector('.vl-symbol-field__rich')!;
  const fire = (on: MiniElement, type: string, more: Partial<MiniEvent> = {}) => on.dispatchEvent({ type, ...more });
  /** The caret in the token editor, in the nth piece of it. */
  const caret = (piece: number, at: number) => {
    rich.focus();
    range = span(rich.childNodes[piece]!, at);
    fire(rich, 'keyup');
  };
  const paste = (text: string) => fire(rich, 'paste', { clipboardData: { getData: () => text } });
  const type = (text: string) => {
    native.focus();
    native.value = text;
    Object.assign(native, { selectionStart: text.length, selectionEnd: text.length });
    fire(native, 'input');
  };
  return { field, root, native, rich, fire, caret, paste, type, log };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

/* ------------------------------------------------------------------------- one line, as it was -- */
{
  const action = el('button');
  const t = made({ value: `Hi ${CAT}`, action });
  check('one line: the plain field is an input', !!t.native && !t.root.querySelector('textarea'));
  check('…its editor says one line, and carries no line of its own', t.rich.getAttribute('aria-multiline') === 'false' && t.rich.className === 'vl-symbol-field__rich' && !t.rich.querySelector('br'));
  check('…the action stands beside the field', (action as unknown as MiniElement).parentNode === t.root);
  t.caret(0, 3);
  t.paste('a\r\nb\nc');
  check('…a pasted line break is a space', t.field.getValue() === `Hi a b c${CAT}`, t.field.getValue());
  const broke = t.fire(t.rich, 'beforeinput', { inputType: 'insertParagraph' });
  check('…Enter makes no line', !broke && t.field.getValue() === `Hi a b c${CAT}` && !t.fire(t.rich, 'keydown', { key: 'Enter' }));
  check('…undo is left to the browser', t.fire(t.rich, 'keydown', { key: 'z', ctrlKey: true }));
}
{
  const t = made({ value: 'Mia' });
  t.native.select();
  t.field.insertAtCaret(CAT);
  check('…an insert takes the place of what is selected', t.field.getValue() === CAT, t.field.getValue());
  check('…the symbol is picked, and the editor swapped in', t.log.picked.join() === CAT && t.native.hidden && !t.rich.hidden);
}

/* ------------------------------------------------------------------------------ several lines -- */
{
  const t = made({ value: `One\n${CAT} two`, rows: 3, compact: true, help: 'Up to 3 lines.' });
  check('several lines: the plain field is a textarea of as many rows', t.native.getAttribute('rows') === '3' && !!t.root.querySelector('.vl-help'));
  check('…its editor says so', t.rich.getAttribute('aria-multiline') === 'true' && t.rich.style.getPropertyValue('--rows') === '3');
  t.caret(2, 4);
  t.fire(t.rich, 'beforeinput', { inputType: 'insertParagraph' });
  check('…Enter makes a line', t.field.getValue() === `One\n${CAT} two\n`, t.field.getValue());
  t.paste('a\r\nb');
  check('…pasted lines stay lines', t.field.getValue() === `One\n${CAT} two\na\nb`, t.field.getValue());
  check('…and the text is never a <br> more than typed', t.rich.querySelectorAll('br').length === 1 && t.log.input.at(-1) === t.field.getValue());

  // A keyboard that writes its own markup for a new line.
  const line = new MiniElement('div');
  line.append(new MiniText('three'));
  t.rich.replaceChildren(new MiniText('One'), new MiniElement('br'), ...t.rich.childNodes.slice(1, 2), line);
  range = span(line.childNodes[0]!, 5);
  t.fire(t.rich, 'input');
  check('…lines a keyboard made its own way read as lines', t.field.getValue() === `One\n${CAT}\nthree`, t.field.getValue());
  check('…and are drawn again as this field keeps them', !t.rich.querySelector('div') && t.rich.querySelectorAll('br').length === 1);
}
{
  const t = made({ value: 'Love', rows: 2 });
  for (const typed of ['Love ', 'Love y', 'Love yo']) t.type(typed);
  t.field.insertAtCaret(CAT);
  t.caret(2, 0);
  t.fire(t.rich, 'beforeinput', { inputType: 'insertLineBreak' });
  const undo = () => t.fire(t.root.querySelector('.vl-symbol-field__box')!, 'keydown', { key: 'z', ctrlKey: true });
  const seen = [t.field.getValue()];
  check('undo is the field\'s own once it holds a symbol', !undo());
  seen.push(t.field.getValue());
  undo();
  seen.push(t.field.getValue());
  undo();
  seen.push(t.field.getValue());
  check('…a step at a time, a run of letters as one', JSON.stringify(seen) === JSON.stringify([`Love yo${CAT}\n`, `Love yo${CAT}`, 'Love yo', 'Love ']), seen);
  t.fire(t.root.querySelector('.vl-symbol-field__box')!, 'keydown', { key: 'Z', ctrlKey: true, shiftKey: true });
  t.fire(t.root.querySelector('.vl-symbol-field__box')!, 'keydown', { key: 'y', ctrlKey: true });
  check('…and forward again', t.field.getValue() === `Love yo${CAT}`, t.field.getValue());
  t.field.setValue(`Other ${DOG}`);
  undo();
  check('…never back into a text from before a load', t.field.getValue() === `Other ${DOG}`);

  let copied = '';
  const clipboardData = { setData: (_: string, text: string) => void (copied = text) };
  t.caret(0, 3);
  range = { ...range!, endContainer: t.rich.childNodes[2]!, endOffset: 0 };
  t.fire(t.rich, 'copy', { clipboardData });
  check('a copy takes the symbol along', copied === `er ${DOG}` && t.field.getValue() === `Other ${DOG}`, copied);
  t.fire(t.rich, 'cut', { clipboardData });
  check('…and a cut takes it out', copied === `er ${DOG}` && t.field.getValue() === 'Oth', t.field.getValue());
}

/* ------------------------------------------------------ a text the app keeps in a way of its own -- */
{
  // A copy of a symbol gets the next character.
  const rewrite = (text: string) => {
    let n = 0;
    return Array.from(text).map((c) => (c === CAT && n++ ? DOG : c)).join('');
  };
  const t = made({ value: `Mia ${CAT} & Leo`, undo: true, rewrite });
  const box = t.root.querySelector('.vl-symbol-field__box')!;
  t.caret(2, 6);
  t.paste(`${CAT}!`);
  const both = `Mia ${CAT} & Leo${DOG}!`;
  check('rewrite: a pasted copy is stored and reported as the app has it', t.field.getValue() === both && t.log.input.join() === both, t.field.getValue());
  check('…with the caret after what was pasted', range?.startContainer === t.rich.childNodes[4] && range?.startOffset === 1);
  t.fire(box, 'keydown', { key: 'z', ctrlKey: true });
  check('…undo takes the copy away', t.field.getValue() === `Mia ${CAT} & Leo`, t.field.getValue());
  t.fire(box, 'keydown', { key: 'y', ctrlKey: true });
  check('…and redo brings it back', t.field.getValue() === both, t.field.getValue());
  let swap = '';
  const u = made({ value: `A${CAT}`, undo: true, rewrite: (text) => (swap ? text.replace(CAT, swap) : text) });
  const over = u.root.querySelector('.vl-symbol-field__box')!;
  u.caret(2, 0);
  u.paste('b');
  u.fire(u.rich.querySelector('.vl-symbol-field__token')!, 'keydown', { key: 'Delete' });
  // By now the character stands somewhere else.
  swap = DOG;
  u.fire(over, 'keydown', { key: 'z', ctrlKey: true });
  check('a step back can be rewritten too', u.field.getValue() === `A${DOG}b`, u.field.getValue());
  u.fire(over, 'keydown', { key: 'y', ctrlKey: true });
  check('…and the way forward stays', u.field.getValue() === 'Ab', u.field.getValue());
  let heard = 0;
  u.root.addEventListener('keydown', () => void heard++);
  u.fire(over, 'keydown', { key: 'z', ctrlKey: true });
  u.fire(over, 'keydown', { key: 'ArrowLeft' });
  check('the page does not undo a second time for one press, and hears every other key', heard === 1, heard);
  const v = made({ value: `A${CAT}`, rewrite });
  v.field.insertAtCaret(CAT);
  check('a symbol put in is picked by the character it got', v.log.picked.join() === DOG && v.field.getValue() === `A${CAT}${DOG}`, v.log.picked);
  const w = made({ value: 'Leo', rewrite });
  w.type(`Leo${CAT}${CAT}`);
  check('text pasted in the plain field as well', w.field.getValue() === `Leo${CAT}${DOG}` && w.rich.querySelectorAll('.vl-symbol-field__token').length === 2, w.field.getValue());
}

/* ------------------------------------------------------------- a sample, and a symbol added to it -- */
{
  let sample = true;
  const t = made({ value: 'Mia', isSample: () => sample });
  t.fire(t.native, 'mousedown');
  t.native.focus();
  t.fire(t.native, 'focus');
  check('a sample is selected when its field is entered', (t.native as unknown as { selectionEnd: number }).selectionEnd === 3 && !t.fire(t.native, 'mouseup'));
  t.fire(t.native, 'mousedown');
  check('…and the next click puts the caret in it', t.fire(t.native, 'mouseup'));
  t.native.blur();
  t.field.insertAtCaret(CAT, true);
  check('…and is not wiped by a symbol put in with keep', t.field.getValue() === `Mia${CAT}`, t.field.getValue());
  check('…which is a step of its own', t.log.commit.join() === `Mia${CAT}`, t.log.commit);
  t.fire(t.rich, 'mousedown');
  t.rich.focus();
  t.fire(t.rich, 'focus');
  check('…a sample that holds a symbol is selected too', range?.startOffset === 0 && range.endOffset === t.rich.childNodes.length);
  sample = false;
  check('…the customer\'s own words are not', t.fire(t.rich, 'mouseup'));
}
{
  const t = made({ value: 'Mia' });
  t.type('Miau');
  t.fire(t.native, 'focusout');
  await tick();
  check('no commit while the field is still in use', !t.log.commit.length);
  t.native.blur();
  t.fire(t.native, 'focusout');
  t.fire(t.native, 'focusout');
  await tick();
  check('one commit when it is left', t.log.commit.join() === 'Miau', t.log.commit);
}
{
  const action = el('button');
  const t = made({ rows: 2, action, actionAt: 'label' });
  const at = (action as unknown as MiniElement).parentNode!;
  check('the action can stand on the label\'s line, after the box for Tab', at.classList.contains('vl-field') && at.lastElementChild === (action as unknown as MiniElement));
  check('…and the field is the same otherwise', !t.root.childNodes.includes(action as unknown as MiniElement));
}

/* ----------------------------------------------------------------------------- the inspector -- */
{
  const values = { scale: 1, dx: 0, dy: 0, rotation: 0, flip: false };
  const labels = (n: unknown) => (n as MiniElement).querySelectorAll('input').filter((i) => i.getAttribute('type') === 'range').length;
  const was = symbolInspector({ label: 'Cat', values, onChange: () => {} });
  check('the inspector as it was: one slider, the pad and Flip', labels(was) === 1 && !(was as unknown as MiniElement).textContent.includes('Turn') && (was as unknown as MiniElement).textContent.includes('Symbol size'));
  const patches: unknown[] = [];
  const one = symbolInspector({ label: 'Cat', values, turn: true, sizeRange: [50, 150], offset: false, flip: false, onChange: (p) => void patches.push(p) });
  const sliders = (one as unknown as MiniElement).querySelectorAll('input').filter((i) => i.getAttribute('type') === 'range');
  check('with turn: Size and Turn', sliders.length === 2 && (one as unknown as MiniElement).textContent.includes('Turn') && !(one as unknown as MiniElement).textContent.includes('Flip'));
  check('…within the sizes asked for', sliders[0]!.getAttribute('min') === '50' && sliders[0]!.getAttribute('max') === '150');
  sliders[1]!.value = '30';
  sliders[1]!.dispatchEvent({ type: 'input' });
  check('…to the right is clockwise', JSON.stringify(patches) === '[{"rotation":-30}]', patches);
}

console.log(`\nsymbol text field: ${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
