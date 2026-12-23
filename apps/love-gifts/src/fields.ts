// The right side: only what the customer types. Nothing is cut and nothing is counted; words that
// do not fit are said on the status line.
import { symbolById } from '@vostok/symbols';
import { ICONS, button, dialog, el, iconButton, numberField, section, selectField, symbolInspector, symbolTextField, syncControls, textField } from '@vostok/ui-kit';
import { openSymbolChooser, symbolDrawing } from '@vostok/ui-kit/symbols';
import { fillIn, fillSample, holdSymbol, ownIn, recall, remember, setSymbol, symbolOf, takeIdea, typeWord, type Open } from './carry';
import type { Gift, Word } from './gift';
import { IDEAS, type Idea } from './ideas';
import { RANGE } from './project';
import { SIZE_IN_TEXT, withoutSymbols } from './text-symbols';
import { asked, isPrinted, lines, manyWord } from './words';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export interface Fields {
  root: HTMLElement;
  /** Show the state in every field. */
  sync(): void;
  /** Take away the fields that do not apply. */
  tidy(): void;
  /** Ready to type: the first field, its sample selected. */
  focus(): void;
}

export interface FieldEvents {
  /** The words changed, letter by letter. */
  change(): void;
  /** A field was left, an idea picked, a list opened: one step to undo. */
  commit(): void;
}

interface Row {
  root: HTMLElement;
  show(): void;
  /** Ready to type, its sample selected. */
  focus?(): void;
  /** What stands under it. */
  more?: HTMLElement[];
}

/** The library's drawings for the fields, by id, kept for the visit. */
const drawings = new Map<string, SVGSVGElement>();
async function drawingOf(id: string): Promise<void> {
  if (!drawings.has(id)) drawings.set(id, await symbolDrawing(id));
}

export function fieldsFor(g: Gift, open: Open, on: FieldEvents): Fields {
  const v = open.values;
  const many = manyWord(g);
  const rows: Row[] = [];

  /** Closes the controls of the symbol picked last: one symbol at a time, in all the fields. */
  let letGo = () => {};

  const typed = (w: Word, text: string) => {
    typeWord(open, w, text);
    const before = { ...v };
    fillIn(g, open);
    // A field that writes itself follows the one being typed in.
    if (g.words.some((x) => x !== w && v[x.key] !== before[x.key])) for (const r of rows) r.show();
    on.change();
  };

  /** A field for words that are printed: letters, and symbols of the library among them. A symbol
   *  clicked in it has its size and turn under it. */
  function wordsField(o: { key: string; label: string; help?: string; hint?: string; rows?: number; compact?: boolean; own(): boolean; text(): string; type(t: string): void }): Row {
    const nameOf = (c: string) => symbolById(symbolOf(c)?.id)?.label ?? 'Symbol';
    const pick = (c: string | null) => {
      letGo();
      const s = c && symbolOf(c);
      if (!s) return;
      const look = symbolInspector({
        label: nameOf(c),
        values: { scale: s.size / 100, rotation: -s.turn, dx: 0, dy: 0, flip: false },
        sizeRange: SIZE_IN_TEXT,
        turn: true,
        offset: false,
        flip: false,
        onChange: ({ scale, rotation }) => {
          const now = symbolOf(c)!;
          setSymbol(c, { ...now, ...(scale === undefined ? {} : { size: scale * 100 }), ...(rotation === undefined ? {} : { turn: -rotation }) });
          on.change();
        },
        onRemove: () => {
          letGo();
          o.type(o.text().split(c).join(''));
          f.setValue(o.text());
          on.commit();
        },
      });
      // Dragged and let go, or typed: one step to undo.
      look.addEventListener('change', () => on.commit());
      f.setSelected(c);
      root.append(look);
      letGo = () => {
        look.remove();
        f.setSelected(null);
        letGo = () => {};
      };
    };
    const add = iconButton({
      icon: ICONS.smilePlus,
      label: 'Add a symbol',
      emphasis: 'secondary',
      onClick: () =>
        openSymbolChooser({
          anchor: add,
          title: 'Add a symbol',
          featured: 'love',
          onPick: async ({ id }) => {
            await drawingOf(id);
            const c = holdSymbol({ id, size: 100, turn: 0 });
            f.insertAtCaret(c, true);
            // On to the next word; not where that would bring up a keyboard over the gift.
            if (!window.matchMedia('(pointer: fine)').matches) return;
            f.focus();
            pick(c);
          },
        }),
    });
    const f = symbolTextField({
      label: o.label,
      value: o.text(),
      help: o.help,
      placeholder: o.hint,
      rows: o.rows,
      compact: o.compact,
      undo: true,
      action: add,
      actionAt: 'label',
      isSample: () => !o.own(),
      rewrite: (t) => ownIn(g, v, o.key, t),
      renderSymbol: (c) => {
        const id = symbolOf(c)?.id;
        const art = id && drawings.get(id);
        if (art) return art.cloneNode(true) as SVGSVGElement;
        // Carried here or loaded: drawn as soon as its piece of the library is in.
        if (id) void drawingOf(id).then(() => f.repaint(), () => {});
        return id ? el('span') : null;
      },
      symbolLabel: nameOf,
      onInput: (t) => {
        letGo();
        o.type(t);
      },
      onCommit: () => on.commit(),
      onSelectSymbol: pick,
    });
    // Back to the letters, in this field or another.
    f.addEventListener('focusin', (e) => {
      const at = e.target as HTMLElement;
      if (at !== add && !at.hasAttribute('aria-pressed')) letGo();
    });
    const root = el('div', { className: 'lg-words' }, [f]);
    return { root, focus: () => f.focus(), show: () => f.setValue(o.text()) };
  }

  function rowFor(w: Word): Row {
    const text = () => String(v[w.key] ?? '');
    if (w.kind === 'day' || w.kind === 'year') {
      const [min, max] = RANGE[w.kind]!;
      // A day counts as it is typed; a year only when it is whole.
      const live = w.kind === 'day';
      const f = numberField({ label: w.label, value: Number(v[w.key]), min, max, step: 1, live, onInput: (n) => { typed(w, String(n)); if (!live) on.commit(); } });
      if (live) f.field.addEventListener('change', () => on.commit());
      return { root: f, show: () => f.setValue(Number(v[w.key])) };
    }
    if (w.kind === 'month') {
      const f = selectField({ label: w.label, options: MONTHS.map((label, i) => ({ value: String(i + 1), label })), value: text(), onChange: (m) => { typed(w, m); on.commit(); } });
      return { root: f, show: () => f.setValue(text()) };
    }
    const own = () => open.own.has(w.key);
    if (isPrinted(w)) {
      const rows = w.kind === 'list' ? 6 : w.kind === 'lines' ? Math.max(2, w.rows ?? 2) : undefined;
      return wordsField({ key: w.key, label: w.label, help: w.help, hint: w.hint, rows, compact: w.kind === 'lines', own, text, type: (t) => typed(w, t) });
    }
    const f = textField({ label: w.label, value: text(), placeholder: w.hint, help: w.help, onInput: (t) => typed(w, t) });
    const input = f.field;
    // A sample is replaced by the first key pressed: entering its field selects it.
    input.addEventListener('focus', () => {
      if (!own()) input.select();
    });
    // The click that enters the field would put the caret in it and drop the selection.
    input.addEventListener('mouseup', (e) => {
      if (!own() && input.selectionStart === 0 && input.selectionEnd === input.value.length) e.preventDefault();
    });
    input.addEventListener('change', () => on.commit());
    // A field shows what the state says even while the caret is in it.
    return { root: f, focus: () => input.focus({ preventScroll: true }), show: () => input.value !== text() && void syncControls({ text: text() }, { text: f }) };
  }
  rows.push(...g.words.map(rowFor));

  // One name, or a list of them: one more of the gift for each line.
  const extra: HTMLElement[] = [];
  let showMany = () => {};
  if (many) {
    const single = rows[g.words.indexOf(many)]!;
    const list = wordsField({
      key: 'names',
      label: 'Names, one per line',
      rows: 8,
      own: () => true,
      text: () => String(v.names ?? ''),
      type: (t) => {
        v.names = t;
        remember({ role: 'names' }, t);
        on.change();
      },
    });
    const more = button({ label: 'Add more names', icon: ICONS.plus, emphasis: 'tonal', block: true, onClick: () => turn(true) });
    const one = button({ label: 'Just one name', emphasis: 'tonal', block: true, onClick: () => turn(false) });
    showMany = () => {
      const on = !!v.many;
      list.show();
      list.root.hidden = one.hidden = !on;
      single.root.hidden = more.hidden = on;
    };
    const turn = (to: boolean) => {
      letGo();
      v.many = to;
      if (to) {
        // The other names of this list, else the ones typed on another gift; a sample is not one.
        const name = String(v[many.key] ?? '').trim();
        const kept = lines(v.names).slice(1);
        const rest = kept.length ? kept : lines(recall('names')).filter((n) => n !== name);
        v.names = ownIn(g, v, 'names', [...(rest.length && !open.own.has(many.key) ? [] : [name]), ...rest, ''].join('\n'));
      } else {
        // The other lines are kept: the next Add more names brings them back. The name as it was is
        // not typed again: it may be a sample.
        const [first = ''] = lines(v.names);
        if (first !== v[many.key]) typeWord(open, many, first);
      }
      showMany();
      on.change();
      on.commit();
      (to ? list : single).focus!();
    };
    // Right under the name they add to.
    single.more = [list.root, more, one];
    showMany();
  }

  const ideas = IDEAS[g.id];
  if (ideas) {
    const use = (idea: Idea) => {
      letGo();
      takeIdea(g, open, Object.fromEntries(idea.fill.map((t, i) => [ideas.fields[i]!, t])));
      for (const r of rows) r.show();
      on.change();
      on.commit();
    };
    extra.push(
        button({
          label: 'Message ideas',
          icon: ICONS.list,
          emphasis: 'tonal',
          block: true,
          onClick: () => {
            const box = dialog({
              title: 'Message ideas',
              content: el(
                'div',
                { className: 'lg-ideas' },
                ideas.ideas.map((idea) =>
                  button({
                    label: idea.label ?? idea.fill.map((t) => withoutSymbols(lines(fillSample(t)).join(' '))).join(' · '),
                    emphasis: 'secondary',
                    onClick: () => {
                      box.close();
                      use(idea);
                    },
                  }),
                ),
              ),
            });
          },
        }),
    );
  }

  // Day, month and year are one date: side by side.
  const date = rows.filter((_, i) => ['day', 'month', 'year'].includes(g.words[i]!.kind ?? ''));
  const body = rows.flatMap((r) => (date.length > 1 && date.includes(r) ? (r === date[0] ? [el('div', { className: 'lg-date' }, date.map((d) => d.root))] : []) : [r.root, ...(r.more ?? [])]));
  if (!rows.length) body.push(el('p', { className: 'lg-nothing', text: 'Nothing to type. Pick a size and a color.' }));
  const root = section({ title: '', body: [...body, ...extra] });
  const tidy = () => {
    rows.forEach((r, i) => {
      if (g.words[i]!.when) r.root.hidden = !asked(g.words[i]!, v);
    });
  };
  return {
    root,
    tidy,
    sync() {
      for (const r of rows) r.show();
      showMany();
      tidy();
    },
    focus() {
      rows.find((r) => r.focus && !r.root.hidden)?.focus!();
    },
  };
}
