// What the line under the model says, and what stops the download.
import { contrastRatio, type Diagnostic } from '@vostok/ui-kit';
import type { Built } from './engine';
import type { FacesUsed } from './faces';
import type { Gift, Values } from './gift';
import type { Laid } from './plate';
import { asked, isSet, lengthOf, lines, manyWord } from './words';

/** The most of one gift a file takes. */
export const MOST = 40;

/** What is wrong with the words before anything is built, so a novel pasted in a name does not
 *  keep the engine busy. */
export function wordsStop(g: Gift, v: Values): string[] {
  const many = manyWord(g);
  if (many && v.many) {
    const names = lines(v.names);
    if (names.length > MOST) return [`${names.length} names. One file takes ${MOST}.`];
    const at = String(v.names).split(/\r?\n/).findIndex((l) => lengthOf(l) > many.max * 4);
    return at < 0 ? [] : [`Line ${at + 1} is too long here. Shorten it.`];
  }
  const long = g.words.find((w) => asked(w, v) && w.kind !== 'list' && w.kind !== 'link' && lengthOf(String(v[w.key] ?? '')) > w.max * 4);
  return long ? [`This ${long.role && long.role !== 'date' ? 'name' : 'text'} is too long here. Shorten it.`] : [];
}

export function problemsOf(g: Gift, bags: Values[], b: Built | null, laid: Laid | null, faces: FacesUsed, colours: string[]): Diagnostic[] {
  const out: Diagnostic[] = [];
  const stop = (message: string) => {
    if (!out.some((d) => d.message === message)) out.push({ level: 'error', message });
  };
  // What a gift says of words it cannot write would only mislead.
  if (faces.none) return [{ level: 'error', message: 'We cannot print this alphabet yet.' }];
  if (b) {
    b.sets.forEach((s, i) => {
      if (s.problems.length && s.left === 'all') stop('These signs cannot be printed. Type letters.');
      else for (const p of s.problems) stop(bags.length > 1 && /too long/.test(p) ? `Line ${lineOf(g, bags, i)} is too long here. Shorten it.` : p);
    });
  }
  if (laid?.tooBig) {
    const size = g.settings.find((s) => s.kind === 'size');
    const least = size && size.kind === 'size' && Number(bags[0]![size.key]) <= size.min;
    if (bags.length > 1) stop(`Line ${lineOf(g, bags, laid.tooBig.set)} is too long for this plate. Shorten it.`);
    else stop(size && size.kind === 'size' && !least ? `Too wide for this plate. Lower ${size.label}.` : g.words.length ? 'Too long for this plate. Shorten the name or pick a bigger plate.' : 'Too wide for this plate. Pick a bigger plate.');
  }
  // What lies on what: the words on the body, or on the border between them when there is one.
  const worn = new Set(b?.sets.flatMap((s) => s.pieces.flatMap((p) => p.bodies.map((x) => x.slot))));
  const [x, y, z] = colours;
  const pairs = z && worn.has(g.slots[2]!.key) ? [[x, z], [y, z]] : [[x, y]];
  if (pairs.some(([p, q]) => p && q && p !== q && contrastRatio(p, q) < 1.6)) out.push({ level: 'warning', message: 'These two colors look alike.' });
  return out;
}

/** The line in the field a name of the list came from: empty lines count for the eye. */
function lineOf(g: Gift, bags: Values[], i: number): number {
  const all = String(bags[0]!.names ?? '').split(/\r?\n/);
  let n = -1;
  for (let k = 0; k < all.length; k++) if (all[k]!.trim() && ++n === i) return k + 1;
  return i + 1;
}

const mm = (n: number, places = 0) => String(+n.toFixed(places));

/** `Size 64 × 60 × 4 mm together · 2 pieces · 2 colors · 2 key rings, not included`; or what the gift
 *  still needs from the customer. */
export function describe(g: Gift, bags: Values[], b: Built, laid: Laid, faces: FacesUsed, colours: (slot: string) => string): string {
  const pieces = b.sets.flatMap((s) => s.pieces);
  const [first] = pieces;
  if (!first) return '';
  const says = b.sets[0]!;
  if (says.waits) return says.waits;
  const list = isSet(g, b.sets.length);
  const noun = g.group === 'keychains' && manyWord(g) ? 'keychain' : g.slots[0]!.label.toLowerCase();
  const seg: string[] = [];
  if (list) seg.push(`${says.count ?? `${pieces.length} ${noun}${pieces.length > 1 ? 's' : ''}`} on ${laid.plates} plate${laid.plates > 1 ? 's' : ''}`);
  const [w, h, t] = [0, 1, 2].map((i) => first.max[i]! - first.min[i]!) as [number, number, number];
  // Names in a list make keychains of different lengths: no one size is true of them all.
  const alike = pieces.every((p) => Math.abs(p.max[0] - p.min[0] - w) < 1 && Math.abs(p.max[1] - p.min[1] - h) < 1);
  if (says.size && !(list && b.sets.length > 1 && !alike)) seg.push(/^\d[\d.]* ×/.test(says.size) ? `Size ${says.size}` : says.size);
  else if (alike || pieces.length === 1) seg.push(`Size ${mm(w)} × ${mm(h)} × ${mm(t, 1)} mm${pieces.length > 1 ? ' each' : ''}`);
  if (!list && pieces.length > 1 && !/pieces?\b/i.test(`${says.size ?? ''} ${says.note ?? ''}`)) seg.push(`${pieces.length} pieces`);
  const worn = new Set(pieces.flatMap((p) => p.bodies.map((x) => colours(x.slot)))).size;
  const inks = `${worn} color${worn > 1 ? 's' : ''}`;
  const plain = pieces.every((p) => new Set(p.bodies.map((x) => colours(x.slot))).size < 2);
  // Two plates in the file are news: only the first is on the screen when it opens.
  if (laid.ams) seg.push(`${inks}${list || laid.plates < 2 ? '' : ` on ${laid.plates} plates`}, needs an AMS`);
  else seg.push(list || laid.plates < 2 ? inks : worn === laid.plates && plain ? `${inks}, a plate for each` : `${inks} on ${laid.plates} plates`);
  const ring = bags[0]!.ring && bags[0]!.ring !== 'none' ? 'Key ring not included' : undefined;
  const own = says.note ?? ring;
  const said = [faces.note, b.sets.some((x) => x.left) && 'Some signs are not printed.'].filter((x) => typeof x === 'string');
  if (said.length) seg.push(...said);
  else if (own) seg.push(pieces.length > 1 && list ? own.replace(/^Key ring not/, 'Key rings not') : own);
  return seg.join(' · ');
}
