/*
  textField() under syncControls(), without a browser: a stand-in document with a focus.

    pnpm --filter @vostok/ui-kit test
*/
import { textareaField, textField } from '../src/components/elements';
import { syncControls } from '../src/components/controls';

interface FakeNode {
  value: string;
}

const doc = {
  activeElement: null as unknown,
  createElement: (tag: string) => ({
    tag,
    className: '',
    textContent: '',
    value: '',
    disabled: false,
    id: '',
    style: { cssText: '' },
    attrs: {} as Record<string, string>,
    kids: [] as unknown[],
    setAttribute(k: string, v: string) { this.attrs[k] = v; },
    addEventListener() {},
    append(...c: unknown[]) { this.kids.push(...c); },
  }),
  createTextNode: (text: string) => ({ text }),
};
(globalThis as unknown as { document: unknown }).document = doc;

let pass = 0;
const fails: string[] = [];
const check = (name: string, ok: boolean) => {
  if (ok) pass++;
  else fails.push(name);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`);
};

const field = textField({ label: 'Text', value: 'Old' });
const input = field.field as unknown as FakeNode;

field.setValue('Saved');
check('setValue writes the field when nobody is typing in it', input.value === 'Saved');

// Someone clicks in and starts typing.
doc.activeElement = input;
input.value = 'Half-typ';
field.setValue('Saved');
check('a plain setValue (a rebuild echoing the state) leaves the typed text alone', input.value === 'Half-typ');

// A project loads while they are still in the field.
const state = { text: 'Loaded', size: 3 };
const changed = syncControls(state, { text: field });
check('a load replaces the typed text in the field', input.value === 'Loaded');
check('and the state keeps the loaded value rather than reading the typed text back', state.text === 'Loaded' && changed.length === 0);

input.value = 'typing again';
field.setValue('Echo');
check('after the load, the typist guard holds again', input.value === 'typing again');

doc.activeElement = null;

// One field that means something else in another mode of an app: its words change, its value
// stays.
type Kid = { tag: string; textContent: string; kids: unknown[]; attrs: Record<string, string> };
const named = textField({ label: 'Line 1', value: 'Grandad' });
const namedLabel = (named as unknown as Kid).kids[0] as Kid;
named.setLabel('Centre name');
check('setLabel says the new words above the field', namedLabel.textContent === 'Centre name');
check('and leaves the value alone', named.getValue() === 'Grandad');
const bare = textField({ placeholder: 'Name' });
bare.setLabel('Family name');
check('a field with no label takes it as its accessible name', (bare.field as unknown as Kid).attrs['aria-label'] === 'Family name');

// A longest text: typing stops at it (the browser's part), and a longer value from a file is cut,
// in the state as well as on screen.
const short = textField({ label: 'Name', value: 'Alexandra', maxLength: 5 });
check('maxLength: the input carries the limit', (short.field as unknown as Kid).attrs.maxlength === '5');
check('maxLength: the first value is cut to it', short.getValue() === 'Alexa');
const long = { name: 'Konstantinova' };
check('maxLength: a loaded value is cut, and the state gets the cut one', syncControls(long, { name: short }).join() === 'name' && long.name === 'Konst' && short.getValue() === 'Konst');
short.setValue('Hugo\u{1F600}');
check('maxLength: an emoji that does not fit whole is left out', short.getValue() === 'Hugo');
check('no maxLength: no limit, as before', (() => { const f = textField({ label: 'Any', value: 'x'.repeat(5000) }); return f.getValue().length === 5000 && !('maxlength' in (f.field as unknown as Kid).attrs); })());

// A multi-line field is a ValueRow too: it sits in a controls map, and a load shows in it.
const words = textareaField({ label: 'Words', value: 'Hello' });
const area = words.field as unknown as FakeNode & { disabled: boolean };
const loaded = { words: 'Merry\nChristmas' };
check('textarea: syncControls shows a loaded value, line breaks and all', syncControls(loaded, { words }).length === 0 && area.value === 'Merry\nChristmas');
check('textarea: getValue reads what it holds', (area.value = 'Hello\nworld', words.getValue() === 'Hello\nworld'));
words.setDisabled(true);
check('textarea: setDisabled stops it taking input', area.disabled === true && (words as unknown as Kid).attrs['aria-disabled'] === 'true');

console.log(`\ntext field: ${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
