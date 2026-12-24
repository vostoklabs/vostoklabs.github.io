/*
  The symbols in a name. Every symbol the picker offers has a glyph in the font that draws the
  keychain, and a project saved with the older Font Awesome characters opens on the same symbols.

    pnpm --filter name-keychain test
*/
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { getHorizontalContours, getVerticalContours } from '@vostok/fonts/textLayout';
import { FONT_AWESOME_TWINS, listSymbols, symbolById, SYMBOL_CATEGORIES } from '@vostok/symbols';
import { lettersOf, SYMBOL_SET, upgradeSymbols } from '../src/symbols';

let pass = 0;
const fails: string[] = [];
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) pass++;
  else fails.push(name);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || !detail ? '' : ` (${detail})`}`);
};

const FONTS = resolve('../../packages/fonts');
const opentype = createRequire(`${FONTS}/package.json`)('opentype.js');
const load = (id: string) => {
  const b = readFileSync(`${FONTS}/src/fonts/${id}.ttf`);
  return opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
};
const icons = load('icon-fallback');
const plain = load('chakra-petch');
/** The outlines the keychain is built from, for one line of text in a face. */
const outlines = (face: unknown, text: string) => getHorizontalContours(face, icons, text, '', 14, 9, 8, 'center', 0.62, 0).contours;
const drawn = (text: string) => outlines(plain, text).length;

const offered = new Map(
  SYMBOL_CATEGORIES.flatMap((c) => listSymbols(c.id, { sets: ['material'] })).map((e) => [e.id, e]),
);
check('the picker offers the whole Material set', offered.size > 1400, String(offered.size));
const blank = [...offered.values()].filter((e) => !e.char || !drawn(e.char)).map((e) => e.id);
check('every symbol it offers draws something', !blank.length, blank.join(' '));

// Bungee keeps over a hundred glyphs of its own at the symbols' codes.
const bungee = load('bungee');
const shape = (c: number[][][]) => JSON.stringify(c);
const taken = [...offered.values()].filter((e) => bungee.charToGlyph(e.char!).index !== 0);
const alone = (face: unknown, char: string) => shape(getVerticalContours(face, icons, char, 14, 1, 0).contours);
check('a face with glyphs of its own at those codes still draws the symbol picked',
  taken.length > 100 && taken.every((e) => shape(outlines(bungee, e.char!)) === shape(outlines(icons, e.char!)) && alone(bungee, e.char!) === alone(icons, e.char!)), String(taken.length));
check('…and its letters stay its own', shape(outlines(bungee, 'Ab')) !== shape(outlines(plain, 'Ab')));

const wrong: string[] = [];
for (const [code, label, id] of FONT_AWESOME_TWINS) {
  const { params, lost } = upgradeSymbols({ name: `A${String.fromCharCode(code)}B` });
  const twin = id ? symbolById(id)?.char : undefined;
  if (params.name !== `A${twin ?? ''}B` || lost !== (twin ? 0 : 1)) wrong.push(label);
}
check('each old symbol opens as its Material twin, or is counted as lost', !wrong.length, wrong.join(' '));

const heart = upgradeSymbols({ name: 'Ann \uf004', secondLine: '\uf6be\uf005', size: 20 });
check('an old project keeps its heart and star, on both lines',
  heart.params.name === `Ann ${symbolById('material:favorite')!.char}` && heart.params.secondLine === symbolById('material:star')!.char && heart.params.size === 20);
check('…and says one symbol, the cat, is gone', heart.lost === 1, String(heart.lost));

const again = upgradeSymbols(heart.params);
check('a project saved by this version opens exactly as it was', again.params === heart.params && again.lost === 0 && again.params.symbolSet === SYMBOL_SET);
check('letters of any alphabet are left alone', upgradeSymbols({ name: 'Žofie Аня 愛' }).params.name === 'Žofie Аня 愛');
check('the font cards are given the letters alone', lettersOf(`Ann ${symbolById('material:favorite')!.char}`) === 'Ann ');
check('a value that is no text is left for the app to judge', upgradeSymbols({ name: 7 }).params.name === 7);

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
