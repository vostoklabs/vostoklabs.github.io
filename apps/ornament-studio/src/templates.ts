// Ready-made designs at the top of the right panel: pick one, type, export. Each is a finished
// ornament (what it is, its shape, pattern, colours, hanger, face, lettering and sample words);
// picking one sets all of it but keeps the words the customer has already typed.
//
// The pictures are renders of these very settings, made by `scripts/templates/render.mjs` into
// `src/templates/<id>.webp`; run it again after changing a design or the geometry.
import { RELIEF_DEFAULTS } from '@vostok/turned';
import { DEFAULT_NAMES, DEFAULT_SETTINGS, FLAT_TEXT, GOLD, defaultFontOf, PORTED_SAMPLES, THIS_YEAR, coerceSettings, type OrnamentSettings } from './state';
import { FLAT_SAMPLES } from './flat-samples';

/** What a template types for the customer, until they type their own. */
export interface TemplateWords {
  /** The words, a line break between lines. */
  line1: string;
  /** The family tree's names, one a line, and its year. */
  names?: string;
  year?: string;
}

export interface OrnamentTemplate {
  id: string;
  /** Under its picture: what it is, in two or three words. */
  label: string;
  /** Everything but the words, over the defaults. */
  settings: Partial<OrnamentSettings>;
  words: TemplateWords;
}

const RED = '#c8102e';
const WHITE = '#f7f7f5';
const GREEN = '#00ae42';
const BROWN = '#7a5230';

// Six, big, two across (Ian, round 3: "fewer templates but bigger and with a clearer image"):
// three baubles and the three family designs that sell best, each one worth showing.
export const TEMPLATES: OrnamentTemplate[] = [
  {
    id: 'merry',
    label: 'Merry Christmas',
    // The first screen's bauble (round, Twist, Pacifico), its words on a smooth patch so they read
    // at a glance. 100 mm: Pacifico's hairlines print only from 14.3 mm capitals, and three lines
    // of them fit the front of a round bauble from 100 mm up.
    settings: { kind: 'bauble', style: 'classic', size: 100, pattern: 'twist', backdrop: 'flat', font: 'pacifico', bodyColor: RED, wordsColor: WHITE, hangerColor: GOLD, hanger: 'ring' },
    // On the lines as typed, the year from the device's clock.
    words: { line1: `Merry\nChristmas\n${THIS_YEAR}` },
  },
  {
    id: 'tree',
    label: 'Little tree',
    settings: { kind: 'bauble', style: 'tree', pattern: 'twist', bodyColor: GREEN, wordsColor: GOLD, hangerColor: GOLD, hanger: 'star' },
    words: { line1: 'Noel' },
  },
  {
    id: 'name-gold',
    label: 'Name in gold',
    settings: { kind: 'bauble', style: 'drop', pattern: 'beads', backdrop: 'flat', bodyColor: GREEN, wordsColor: GOLD, hangerColor: GOLD, hanger: 'ball', font: 'luckiest-guy' },
    words: { line1: 'Olivia' },
  },
  {
    id: 'family',
    label: 'Family tree',
    // Laser Studio's tree: the names themselves stacked into it, a star on top.
    settings: { kind: 'tree', treeStyle: 'names', flatHanger: 'hole', holeSize: 3 },
    words: { line1: DEFAULT_SETTINGS.line1, names: PORTED_SAMPLES['names-tree'].names, year: PORTED_SAMPLES['names-tree'].year },
  },
  {
    id: 'ring',
    label: 'Family ring',
    settings: { kind: 'ring' },
    words: { line1: PORTED_SAMPLES['name-ring'].line1!, names: PORTED_SAMPLES['name-ring'].names },
  },
  {
    id: 'gingerbread',
    label: 'Gingerbread',
    settings: { kind: 'flat', flatShape: 'gingerbread', flatBaseColor: BROWN, flatDetailsColor: WHITE, flatWordsColor: WHITE },
    words: { line1: 'Lily' },
  },
];

const norm = (t: string) => t.normalize('NFC').trim();
/** The words as they print: each line trimmed, the empty ones left out. */
const normWords = (t: string) =>
  t
    .split(/\r?\n/)
    .map(norm)
    .filter(Boolean)
    .join('\n');
/** Words nobody typed: the first screen's, every template's, every ported design's and every flat
 *  outline's. */
const SAMPLE_LINES = new Set(
  [DEFAULT_SETTINGS.line1, ...TEMPLATES.map((t) => t.words.line1), ...Object.values(PORTED_SAMPLES).map((p) => p.line1 ?? ''), ...Object.values(FLAT_SAMPLES)].map(normWords),
);
const SAMPLE_NAMES = new Set([DEFAULT_NAMES, ...TEMPLATES.map((t) => t.words.names ?? DEFAULT_NAMES), ...Object.values(PORTED_SAMPLES).map((p) => p.names ?? DEFAULT_NAMES)].map(norm));

/** Whether a words field's value is a sample (or blank): nobody typed it. */
export function isSample(field: 'line1' | 'names', value: string): boolean {
  const v = field === 'line1' ? normWords(value) : norm(value);
  return !v || (field === 'line1' ? SAMPLE_LINES : SAMPLE_NAMES).has(v);
}

/** Whether the words on screen are the customer's own: anything but a sample, or blank. */
export function wordsTyped(s: OrnamentSettings): boolean {
  return !isSample('line1', s.line1);
}

/** Whether the tree's names are the customer's own. */
export function namesTyped(s: OrnamentSettings): boolean {
  const n = norm(s.names);
  return n.length > 0 && !SAMPLE_NAMES.has(n);
}

/**
 * The settings a template gives: everything from the template over the defaults, and its sample
 * words unless the customer has typed their own (then theirs stay, line for line). The tree's
 * names and year likewise.
 */
export function applyTemplate(current: OrnamentSettings, t: OrnamentTemplate): OrnamentSettings {
  const next = { ...(JSON.parse(JSON.stringify(DEFAULT_SETTINGS)) as OrnamentSettings), ...(JSON.parse(JSON.stringify(t.settings)) as Partial<OrnamentSettings>) };
  // A pattern comes with its own numbers, as picking its tile gives them.
  if (t.settings.pattern) {
    const own = RELIEF_DEFAULTS[t.settings.pattern];
    next.depth = t.settings.depth ?? own.depth;
    next.count = t.settings.count ?? own.count;
    next.twist = t.settings.twist ?? own.twist;
  }
  // A template that names no face takes its design's own (`defaultFontOf`).
  if (!t.settings.font) next.font = defaultFontOf(next);
  next.line1 = wordsTyped(current) ? current.line1 : t.words.line1;
  if (namesTyped(current)) {
    next.names = current.names;
    next.year = current.year;
  } else {
    next.names = t.words.names ?? DEFAULT_NAMES;
    next.year = t.words.year ?? current.year;
  }
  // Added texts were typed too: they stay where they were, upright at the new text's size, as
  // "Reset all settings" leaves them (`textsReset`).
  next.flatTexts = current.flatTexts.map((x) => ({ ...x, size: FLAT_TEXT.sizeDefault, rotate: 0 }));
  next.baubleTexts = current.baubleTexts.map((x) => ({ ...x, size: FLAT_TEXT.sizeDefault, rotate: 0 }));
  return coerceSettings(next);
}
