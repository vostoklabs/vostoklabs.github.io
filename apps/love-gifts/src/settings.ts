// The left side: the settings a gift has, each in its category, in one order on every gift.
import {
  ICONS,
  PASTELS,
  filamentRow,
  compactFontChooser,
  segmentedControl,
  settingsRail,
  sliderRow,
  syncControls,
  toggleSwitch,
  contrastRatio,
  type CompactFontChooserHandle,
  type SettingsRailHandle,
} from '@vostok/ui-kit';
import { compactSymbolChooser } from '@vostok/ui-kit/symbol-compact';
import { fontSupportsText, toPickerFont } from '@vostok/fonts';
import { FONTS } from '@vostok/fonts/registry';
import { symbolById } from '@vostok/symbols';
import { rememberColours, type Open } from './carry';
import { FONT_CARDS, lettersIn } from './faces';
import type { Category, Gift, Values } from './gift';
import { kindsOf, spotsOf } from './kit/build';
import { PAIRS, type Pair } from './kit/palette';
import { HOUSE_SYMBOLS } from './kit/symbols';
import { cardPicture, houseDrawing, pairPicture, ringPicture } from './pictures';
import { RING_HOLE } from './kit/ring';
import { SLIDE, SYMBOL_SIZE, TEXT_SIZE, TURN, TURN_ROUND } from './project';
import { withoutSymbols } from './text-symbols';
import { lines, printedWords } from './words';

export interface Settings {
  root: SettingsRailHandle;
  /** Show the state in every control. */
  sync(): void;
  /** Take away what does not apply: the font while there are no words, a colour nothing wears. */
  tidy(worn?: Set<string>): void;
}

const SYMBOL_NAME: Record<string, string> = { heart: 'Heart', star: 'Star', paw: 'Paw', flower: 'Flower', infinity: 'Infinity', none: 'None', and: 'And' };
const SPOT_NAME = { left: 'Left', top: 'Top', right: 'Right' };
const FIT = [
  { value: 'loose', label: 'Loose' },
  { value: 'normal', label: 'Normal' },
  { value: 'tight', label: 'Tight' },
];
const CATEGORY: [Category, string, string][] = [
  ['shape', 'Shape', ICONS.heart],
  ['size', 'Size', ICONS.dimensions],
  ['text', 'Text', ICONS.text],
  ['symbol', 'Symbol', ICONS.star],
  ['pattern', 'Pattern', ICONS.pattern],
  ['ring', 'Key ring', ICONS.link],
  ['colors', 'Colors', ICONS.droplet],
  ['fit', 'Fit', ICONS.joint],
];

/** The pairs a gift offers: its own first, the next four, and one colour for all of it. A gift a
 *  phone has to read offers only the ones with contrast enough. */
export function readyPairs(g: Gift): Pair[] {
  const all = Object.values(PAIRS) as Pair[];
  const own = PAIRS[g.pair];
  const rest = all.filter((p) => p.id !== own.id && !(g.contrast && contrastRatio(p.a, p.b) < g.contrast));
  return [own, ...rest].slice(0, 5);
}

/** The word a font shows itself with: "Mia" of "For Mia", "LOVE" of "I LOVE YOU". */
const longest = (text: string) => text.split(/\s+/).reduce((best, w) => (w.length >= best.length ? w : best), '');
const ONE = 'one';

/** One font block for the whole visit: its library is long, and every gift offers the same one. */
let fonts: CompactFontChooserHandle | null = null;
let onFont: (id: string) => void = () => undefined;
const fontBlock = (): CompactFontChooserHandle =>
  (fonts ??= compactFontChooser({
    fonts: FONTS.map(toPickerFont),
    curated: FONT_CARDS,
    featuredLabel: 'Good on a gift',
    value: FONT_CARDS[0]!,
    sample: 'Abc',
    rows: 7,
    supports: (f, text) => fontSupportsText(f.id, lettersIn(text)),
    onChange: (id) => onFont(id),
  }));

/** The symbols, built once for the whole visit too: hundreds of tiles. Without None for a gift that is
 *  nothing without its symbol; `solid`: only those of one piece. */
const symbols: Record<string, ReturnType<typeof compactSymbolChooser>> = {};
let onSymbol: (id: string) => void = () => undefined;
const symbolBlock = (none: boolean, solid: boolean, and: boolean) =>
  (symbols[`${none} ${solid} ${and}`] ??= compactSymbolChooser({
    value: 'heart',
    own: [...(none ? ['none'] : []), ...(and ? ['and'] : []), ...HOUSE_SYMBOLS].map((id) => ({ id, label: SYMBOL_NAME[id]!, draw: () => houseDrawing(id) })),
    onOwn: (id) => onSymbol(id),
    onChange: (c) => onSymbol(c.id),
    featured: 'love',
    solidOnly: solid,
    rows: 7,
    caption: 'Symbol',
    title: 'Pick a symbol',
    allLabel: 'All symbols',
    allButton: 'tonal',
  }));

/** Builds the rail for one gift. `change` runs after every pick; `drag` through a slider. */
export function settingsFor(g: Gift, open: Open, change: () => void): Settings {
  const v = open.values;
  let syncing = false;
  const set = (key: string, value: Values[string]) => {
    if (syncing) return;
    v[key] = value;
    change();
  };
  const controls: Record<string, any> = {};
  const after: (() => void)[] = [];
  /** Controls that show only while something holds. */
  const when: [HTMLElement, () => boolean][] = [];
  const bodies = new Map<string, HTMLElement[]>();
  const put = (at: string, ...nodes: HTMLElement[]) => void bodies.set(at, [...(bodies.get(at) ?? []), ...nodes]);
  const slider = (at: string, key: string, label: string, [min, max]: readonly [number, number], unit: string, step = 1, help?: string) => {
    controls[key] = sliderRow({ label, min, max, step, unit, value: Number(v[key]), defaultValue: Number(g.defaults[key] ?? v[key]), help, onInput: (n) => set(key, n) });
    put(at, controls[key]);
    return controls[key] as HTMLElement;
  };
  const wordsOf = () => !!v.many || printedWords(g, v).some((t) => t.trim());

  for (const s of g.settings) {
    if (s.kind === 'shape' || s.kind === 'pattern') {
      const key = s.kind === 'shape' ? 'shape' : s.key;
      controls[key] = segmentedControl({
        label: s.label ?? 'Shape',
        variant: 'tiles',
        // The patterns of a part in one row, so those of every part are seen together.
        columns: s.kind === 'shape' ? 3 : s.options.length,
        size: 'compact',
        options: s.options.map((o) => ({ value: o.id, label: o.label, image: cardPicture(`${g.id}.${key}.${o.id}`) })),
        value: String(v[key]),
        onChange: (id) => set(key, id),
      });
      put(s.kind, controls[key]);
    } else if (s.kind === 'size') {
      const follows = s.label === 'Height' && s.key === 'size' && g.settings.some((x) => x.kind === 'font') && g.group === 'keychains';
      slider('size', s.key, s.label, [s.min, s.max], 'mm', 1, follows ? 'Width follows the name.' : undefined);
    } else if (s.kind === 'font') {
      const block = fontBlock();
      onFont = (id) => set('font', id);
      // The list first, whatever the gift asks beside it.
      bodies.set('text', [block, ...(bodies.get('text') ?? [])]);
      if (s.size) slider('text', 'textSize', 'Text size', TEXT_SIZE, '%', 5);
      if (s.turn) slider('text', 'textTurn', 'Turn', TURN, '°', 5);
      after.push(() => {
        block.setValue(String(v.font));
        v.font = block.getValue();
      });
    } else if (s.kind === 'symbol') {
      const block = symbolBlock(!s.always, !!s.solid, !!s.and);
      onSymbol = (id) => set('symbol', id);
      put('symbol', block);
      const has = () => v.symbol !== 'none';
      if (s.size) when.push([slider('symbol', 'symbolSize', 'Size', SYMBOL_SIZE, '%', 5), has]);
      if (s.turn) when.push([slider('symbol', 'symbolTurn', 'Turn', TURN_ROUND, '°', 5), has]);
      after.push(() => {
        const id = String(v.symbol);
        if (!(id in SYMBOL_NAME) && !symbolById(id)) v.symbol = String(g.defaults.symbol);
        if ((v.symbol === 'none' && s.always) || (v.symbol === 'and' && !s.and)) v.symbol = String(g.defaults.symbol);
        block.setValue(String(v.symbol));
      });
    } else if (s.kind === 'ring') {
      const [spots, kinds] = [spotsOf(s), kindsOf(s)];
      controls.ring = segmentedControl({
        label: 'Key ring',
        variant: 'tiles',
        columns: 3,
        size: 'compact',
        options: (['tab', 'hole', 'none'] as const).filter((id) => kinds.includes(id)).map((id) => ({ value: id, label: { tab: 'Tab', hole: 'Hole', none: 'None' }[id], image: ringPicture(id) })),
        value: String(v.ring),
        onChange: (id) => set('ring', id),
      });
      put('ring', controls.ring);
      if (s.fixed) continue;
      const has = () => v.ring !== 'none';
      if (spots.length > 1) {
        controls.spot = segmentedControl({
          label: 'Place',
          options: (s.places ? spots : (['left', 'top', 'right'] as const).filter((id) => spots.includes(id))).map((id) => ({ value: id, label: s.places?.[id] ?? SPOT_NAME[id] })),
          value: String(v.spot),
          onChange: (id) => {
            if (syncing) return;
            // A place is where it is best there; how far it was moved from another one says nothing here.
            v.slide = 0;
            controls.slide.setValue(0);
            set('spot', id);
          },
        });
        put('ring', controls.spot);
        when.push([controls.spot, has]);
      }
      when.push([slider('ring', 'slide', 'Move along edge', SLIDE, 'mm', 0.5), has]);
      when.push([slider('ring', 'hole', 'Hole size', s.hole ?? RING_HOLE, 'mm', 0.5), has]);
    } else if (s.kind === 'fit') {
      controls.fit = segmentedControl({ label: 'Fit', help: s.help ?? 'Parts too tight? Pick Loose. Falling apart? Pick Tight.', options: FIT, value: String(v.fit), onChange: (id) => set('fit', id) });
      put('fit', controls.fit);
      if (s.when) when.push([controls.fit, () => s.when!(v)]);
    } else {
      if (s.kind === 'slide') slider(s.in, s.key, s.label, [s.min, s.max], s.unit ?? 'mm', s.step ?? 1, s.help);
      else {
        controls[s.key] =
          s.kind === 'switch'
            ? toggleSwitch({ label: s.label, help: s.help, checked: !!v[s.key], onChange: (on) => set(s.key, on) })
            : segmentedControl({
                label: s.label,
                help: s.help,
                ...(s.pictures ? { variant: 'tiles' as const, columns: 3 as const } : {}),
                // Three to a row are cut off at the panel's own size.
                ...(s.pictures || s.options.length > 2 ? { size: 'compact' as const } : {}),
                options: s.options.map((o) => ({ value: o.id, label: o.label, ...(s.pictures ? { image: cardPicture(`${g.id}.${s.key}.${o.id}`) } : {}) })),
                value: String(v[s.key]),
                onChange: (id) => set(s.key, id),
              });
        put(s.in, controls[s.key]);
      }
      if (s.when) when.push([controls[s.key], () => s.when!(v)]);
    }
  }

  // Colours: the pairs over a row for each part. With one colour for all, one row is enough.
  const keys = g.slots.map((s) => s.key);
  const hexes = () => keys.map((key) => String(v[key]).toLowerCase());
  const isOne = () => keys.length > 1 && new Set(hexes()).size === 1;
  const pairs = readyPairs(g);
  const colour = (key: string, hex: string) => {
    if (syncing) return;
    if (isOne() && key === keys[0]) for (const k of keys) v[k] = hex;
    else v[key] = hex;
    picked();
  };
  const picked = () => {
    if (keys.length > 1) rememberColours(keys.map((k) => String(v[k])));
    lightPair();
    tidyColours();
    change();
  };
  const rows = g.slots.map((s) => filamentRow({ label: s.label, labelId: `color-${s.key}`, value: String(v[s.key]), extra: PASTELS, onChange: (hex) => colour(s.key, hex) }));
  g.slots.forEach((s, i) => (controls[s.key] = rows[i]));
  const oneOf = (hex: string) => ({ a: hex, b: hex, ...(keys.length > 2 ? { c: hex } : {}) });
  const ready =
    keys.length > 1
      ? segmentedControl({
          label: 'Ready colors',
          help: 'Sets all the colors below.',
          variant: 'tiles',
          columns: 3,
          size: 'compact',
          allowNone: true,
          options: [
            ...pairs.map((p) => ({ value: p.id, label: p.label, image: pairPicture(keys.length > 2 ? p : { a: p.a, b: p.b }) })),
            ...(g.contrast ? [] : [{ value: ONE, label: 'One color', image: pairPicture(oneOf(String(v[keys[0]!]))) }]),
          ],
          value: pairs[0]!.id,
          onChange: (id) => {
            if (syncing) return;
            const p = pairs.find((x) => x.id === id);
            const first = p?.a ?? String(v[keys[0]!]);
            keys.forEach((key, i) => {
              v[key] = p ? [p.a, p.b, p.c][i]! : first;
              rows[i]!.setValue(String(v[key]));
            });
            picked();
          },
        })
      : null;
  function lightPair() {
    if (!ready) return;
    const now = hexes();
    if (!g.contrast) ready.setOptionImage(ONE, pairPicture(oneOf(now[0]!)));
    const id = isOne() && !g.contrast ? ONE : pairs.find((p) => [p.a, p.b, p.c].slice(0, now.length).join() === now.join())?.id;
    if (id) ready.setValue(id);
    else ready.clear();
  }
  let worn: Set<string> | undefined;
  let wrote = false;
  function tidyColours() {
    const one = isOne();
    g.slots.forEach((s, i) => s.labelWhen && (rows[i]!.querySelector(`#color-${s.key}`)!.textContent = s.labelWhen(v)));
    keys.forEach((key, i) => (rows[i]!.hidden = (i > 0 && one) || (!!worn && keys.length > 1 && !worn.has(key) && !(i === 0 && one))));
  }
  after.push(lightPair, tidyColours);
  put('colors', ...(ready ? [ready] : []), ...rows);

  type Item = Parameters<typeof settingsRail>[0]['items'][number];
  const items = CATEGORY.flatMap(([id, label, icon]): Item[] => {
    const body = bodies.get(id);
    // One control with a name of its own needs no title over it as well.
    return body ? [{ id, label, icon, body, ...(id === 'size' || id === 'colors' ? {} : { title: '' }) } as Item] : [];
  });
  /** Something to set in Text whether or not a name is typed: the player numbers, the week. */
  const more = g.settings.some((s) => 'in' in s && s.in === 'text' && !s.when);
  const first = ['shape', 'text', 'colors'].find((id) => bodies.has(id))!;
  const rail = settingsRail({ items, value: first, flush: true });

  const sample = () => {
    const words = (v.many ? lines(v.names) : printedWords(g, v).flatMap((t) => lines(t))).map(withoutSymbols).filter(Boolean);
    // One letter shows nothing of a font: then all of them.
    const first = longest(words[0] ?? '').slice(0, 12);
    fonts?.setSample((first.length > 1 ? first : words.join(' ').slice(0, 12)) || 'Abc', words.join(' ') || undefined);
  };
  const tidyOwn = () => {
    for (const [node, on] of when) node.hidden = !on();
  };
  return {
    root: rail,
    sync() {
      syncing = true;
      try {
        syncControls(v as Record<string, any>, controls);
        for (const run of after) run();
      } finally {
        syncing = false;
      }
      tidyOwn();
      sample();
    },
    tidy(now) {
      worn = now ?? worn;
      sample();
      tidyOwn();
      if (bodies.has('text')) {
        // A name cleared to type another one does not close the fonts being looked at.
        wrote ||= wordsOf();
        rail.setVisible('text', more || wordsOf() || (wrote && rail.getValue() === 'text'));
      }
      tidyColours();
      rail.refresh();
    },
  };
}
