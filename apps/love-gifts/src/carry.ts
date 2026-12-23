// The customer's own words and colours, brought along from gift to gift. Only what they typed or
// picked travels, never a sample.
import { contrastRatio } from '@vostok/ui-kit';
import { hasSymbol, isSymbolChar, nextSymbolChar } from '@vostok/ui-kit/symbol-rules';
import type { Gift, Role, Values, Word } from './gift';
import { IDEAS } from './ideas';
import { openingValues, plainSample } from './kit/build';
import { TEXT_SYMBOLS, readSymbols, swapSymbols, symbolFields, symbolTexts, writeSymbols, type TextSymbol, type TextSymbols } from './text-symbols';
import { fits, lines, manyWord } from './words';

const typed = new Map<string, string>();
let colours: string[] | null = null;

/** Where a role looks when nothing was typed under its own name. */
const ELSE: Partial<Record<Role, Role>> = { them: 'name', name: 'them' };

/** A date is three fields of one role: each is kept under its own kind. */
const slotOf = (w: Pick<Word, 'role' | 'kind'>) => (w.role === 'date' ? `date.${w.kind}` : w.role);

export function remember(w: Pick<Word, 'role' | 'kind'>, text: string): void {
  const at = slotOf(w);
  if (!at) return;
  if (text.trim()) typed.set(at, text);
  else typed.delete(at);
}
export const rememberColours = (picked: string[]): void => {
  colours = picked.length > 2 ? picked : [...picked, ...(colours?.slice(2) ?? [])];
};
/** What was typed for a role on any gift. */
export const recall = (role: Role): string | undefined => typed.get(role) ?? (ELSE[role] ? typed.get(ELSE[role]!) : undefined);
/** Whether a name was typed: the gallery then says that it comes along. */
export const knowsName = (): boolean => (['you', 'them', 'name', 'names'] as const).some((r) => typed.has(r));

/** A sample with the customer's names in it: `{them|Ben}` is the name typed for them, else Ben. */
export const fillSample = (sample: string): string => sample.replace(/\{(\w+)\|([^}]*)\}/g, (_, role: Role, other: string) => recall(role)?.trim() || other);

/** The sample of a field, with the customer's names in it where there is room for them. */
function sampleOf(w: Word): string {
  const text = fillSample(w.sample);
  return fits(w, text) ? text : plainSample(w);
}

/** The customer's words for this field, when there are some and the gift has room for them. */
function carried(w: Word): string | undefined {
  const at = slotOf(w);
  const mine = w.role === 'date' ? typed.get(at!) : w.role && recall(w.role);
  return mine && fits(w, mine) ? mine : undefined;
}

/** One gift as it stands in this visit: its values, and the fields that hold the customer's words
 *  rather than the sample. A field that can be a list of names keeps the list beside them, under
 *  `names`, and `many` says whether it is one now. */
export interface Open {
  values: Values;
  own: Set<string>;
  /** Names an idea brought (`Mom`), by field, with the customer's own name as it was then, or '': the
   *  idea's stays until they type another. */
  brought?: Map<string, string>;
}

/** What each symbol among the words stands for, on every gift of this visit: words travel, so a
 *  character that is one symbol here cannot be another one there. */
const symbols: TextSymbols = new Map();
/** A character for one more symbol. */
export function holdSymbol(s: TextSymbol): string {
  const c = nextSymbolChar((x) => symbols.has(x));
  symbols.set(c, s);
  return c;
}
export const symbolOf = (c: string): TextSymbol | undefined => symbols.get(c);
/** As the customer set it, on every gift it stands on. */
export const setSymbol = (c: string, s: TextSymbol): void => void symbols.set(c, s);

/** The fields whose words stand on a gift together: its list of names takes the place of the one name. */
function together(g: Gift, v: Values): string[] {
  const name = manyWord(g)?.key;
  return symbolFields(g).filter((key) => !name || key !== (v.many ? name : 'names'));
}
const symbolsIn = (text: string): string[] => [...text].filter(isSymbolChar);
/** The words with every symbol one of its own. A copy has the character of the one it was copied from,
 *  in the same words or in others (`taken`): it gets a new one that looks the same. Not when `was`,
 *  the words before, has it already: words that write themselves are written again and again. */
function ownSymbols(text: string, taken: Set<string>, was = ''): string {
  const free = symbolsIn(was).filter((c) => !taken.has(c) && !text.includes(c));
  return swapSymbols(text, (c) => {
    const s = symbols.get(c);
    const had = free.findIndex((f) => symbols.get(f)?.id === s?.id);
    const own = !s || !taken.has(c) ? c : had < 0 ? holdSymbol({ ...s }) : free.splice(had, 1)[0]!;
    taken.add(own);
    return own;
  });
}
/** What was typed in one field, its symbols not those of the gift's other fields. */
export const ownIn = (g: Gift, v: Values, key: string, text: string): string =>
  hasSymbol(text) ? ownSymbols(text, new Set(together(g, v).filter((k) => k !== key).flatMap((k) => symbolsIn(String(v[k] ?? ''))))) : text;
/** The same for all the words of a gift. The customer's own words come first and keep theirs. */
function keepApart(g: Gift, v: Values, own: Set<string> = new Set(), was: Values = {}): void {
  const taken = new Set<string>();
  for (const key of together(g, v).sort((a, b) => Number(own.has(b)) - Number(own.has(a)))) {
    const text = String(v[key] ?? '');
    if (hasSymbol(text)) v[key] = ownSymbols(text, taken, String(was[key] ?? ''));
  }
}

/** The gift's symbols written beside its words, after any change to either. */
export function keepSymbols(g: Gift, v: Values): void {
  const used = writeSymbols(symbols, symbolTexts(g, v));
  if (used || TEXT_SYMBOLS in v) v[TEXT_SYMBOLS] = used;
}
/** The symbols as an undo step had them. */
export function restoreSymbols(v: Values): void {
  for (const [c, s] of readSymbols(v)) symbols.set(c, s);
}
/** The symbols of a loaded gift: one whose character is another symbol by now gets a new one. */
export function takeSymbols(g: Gift, v: Values): void {
  const to = new Map<string, string>();
  for (const [c, s] of readSymbols(v)) {
    const had = symbols.get(c);
    if (!had) symbols.set(c, s);
    else if (JSON.stringify(had) !== JSON.stringify(s)) to.set(c, holdSymbol(s));
  }
  if (to.size) for (const key of symbolFields(g)) if (key in v) v[key] = swapSymbols(String(v[key]), (c) => to.get(c) ?? c);
  keepApart(g, v);
  keepSymbols(g, v);
}

/** The words that write themselves, where the customer has not. `was`: the values before. */
export function fillIn(g: Gift, o: Open, was: Values = { ...o.values }): void {
  if (g.fill) for (const [key, value] of Object.entries(g.fill(o.values, recall))) if (!o.own.has(key)) o.values[key] = value;
  keepApart(g, o.values, o.own, was);
}

/** Words typed in their field: the customer's own from now on, here and on the other gifts. */
export function typeWord(o: Open, w: Word, text: string): void {
  o.values[w.key] = text;
  o.own.add(w.key);
  o.brought?.delete(w.key);
  remember(w, text);
}

/** An idea picked: its words are the customer's now. A name in it is for this gift alone. */
export function takeIdea(g: Gift, o: Open, words: Record<string, string>): void {
  for (const [key, text] of Object.entries(words)) {
    const w = g.words.find((x) => x.key === key)!;
    if (w.role) (o.brought ??= new Map()).set(key, carried(w) ?? '');
    o.values[key] = ownIn(g, o.values, key, fillSample(text));
    o.own.add(key);
  }
}

/** A gift opened, again or for the first time: as it was left, with the newest names. */
export function openGift(g: Gift, left?: Open): Open {
  const o: Open = left ?? { values: openingValues(g), own: new Set() };
  const was = { ...o.values };
  for (const w of g.words) {
    const mine = carried(w);
    if (mine !== undefined && !(o.brought?.has(w.key) && o.brought.get(w.key) === mine)) {
      o.values[w.key] = mine;
      o.brought?.delete(w.key);
      o.own.add(w.key);
    } else if (!o.own.has(w.key)) o.values[w.key] = sampleOf(w);
  }
  if (!left) {
    if (manyWord(g)) Object.assign(o.values, { many: false, names: '' });
    if (colours && !(g.contrast && contrastRatio(colours[0]!, colours[1]!) < g.contrast)) g.slots.forEach((s, i) => (o.values[s.key] = colours![i] ?? o.values[s.key]!));
  }
  fillIn(g, o, was);
  keepSymbols(g, o.values);
  return o;
}

/** A gift from a file. Its words are the customer's, as if they had typed them: not the samples among
 *  them, and a name one of its ideas brings stays on this gift. */
export function loadGift(g: Gift, values: Values): Open {
  takeSymbols(g, values);
  const auto: Values = { ...Object.fromEntries(g.words.map((w) => [w.key, sampleOf(w)])), ...g.fill?.(values, recall) };
  const o: Open = { values, own: new Set(), brought: new Map() };
  const ideas = IDEAS[g.id];
  for (const w of g.words.filter((x) => values[x.key] !== auto[x.key])) {
    const text = String(values[w.key]);
    const at = w.role && ideas ? ideas.fields.indexOf(w.key) : -1;
    o.own.add(w.key);
    if (at >= 0 && ideas!.ideas.some((i) => i.fill[at] === text)) o.brought!.set(w.key, carried(w) ?? '');
    else if (text.trim()) remember(w, text);
  }
  if (values.many && lines(values.names).length) remember({ role: 'names' }, String(values.names));
  return o;
}

/** A gift as one step to undo, with all that is remembered for the other gifts: what a step takes
 *  back is taken back there too, and nothing else is. */
export const stepOf = (o: Open): string =>
  JSON.stringify({ values: o.values, own: [...o.own], brought: [...(o.brought ?? [])], typed: [...typed].sort(), colours });
export function takeStep(step: string): Open {
  const was = JSON.parse(step) as { values: Values; own: string[]; brought: [string, string][]; typed: [string, string][]; colours: string[] | null };
  restoreSymbols(was.values);
  typed.clear();
  for (const [at, text] of was.typed) typed.set(at, text);
  colours = was.colours;
  return { values: was.values, own: new Set(was.own), brought: new Map(was.brought) };
}
