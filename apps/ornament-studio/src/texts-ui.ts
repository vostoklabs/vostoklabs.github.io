// The texts a customer adds (+ Add text, under the words), as the screen shows them, on the flat
// ornament and on the bauble alike: each its own item with its own place, size and turn. Adapted
// from the clicker's "words on a picture" (its fields with a remove button, Add text under them,
// and Lettering's Line picker with the picked line's own rows); the clicker is untouched.
//
//   Text stop     a field a text ("Text 1"…), each with its remove button, under the words, and
//                 Add text under them (what is typed sits at the top of the rail);
//                 further down, which text (with two or more), its size and its turn; on a bauble also its
//                 Around and Up / down. It moves with the mouse: on the bauble itself, and in the
//                 flat ornament's 2D view
//
// A new text says "Text" until it is typed over: it lands in the first clear spot on the ornament
// (`textSpot`, `baubleTextSpot`), and its field takes the caret with the word selected, so typing
// replaces it. Adding and removing are an undo step each; typing and the rows go through the app's
// `changed()`, one step a pause. Which text the rows edit is this block's own, never a setting.
// Every control is a kit component.
import { button, el, iconButton, ICONS, segmentedControl, sliderRow, syncControls, textField, type TextFieldHandle } from '@vostok/ui-kit';
import { getFont } from '@vostok/fonts';
import { BAUBLE_TEXT, FLAT_TEXT, spacingOf, type BaubleText, type FlatText, type OrnamentSettings } from './state';
import type { Face } from './words';
import { baubleTextSpot, cleanText, minCapOf, type Prepared } from './prepare';
import { measureText, newTextSize, NEW_TEXT, textSpot } from './flat-texts';
import type { FlatDesign } from './geometry/flatTypes';

/** The ornaments that take added texts: a flat ornament's outlines, and the bauble. */
export type TextsKind = 'flat' | 'bauble';

export interface TextsUiOptions {
  /** The settings as they are now (undo hands main a new object). */
  get(): OrnamentSettings;
  /** Which texts the ornament on screen takes, or null for none (the tree, the ported designs). */
  kind(): TextsKind | null;
  /** One change: the app's `changed()`, one undo step per pause. */
  changed(): void;
  /** Close the undo step so far, so what comes next is a step of its own. */
  commit(): void;
  /** Rows were shown or hidden: the rail measures its panel again. */
  refresh(): void;
  /** A text was added or removed: rows elsewhere that depend on there being any show or hide. */
  listed(): void;
  /** What was typed changed: the font block's sample and its check. */
  typed(): void;
  /** The flat ornament on screen as the 2D view draws it, or null: a new text goes clear of it. */
  design(): FlatDesign | null;
  /** The bauble on screen as laid out, or null: a new text goes clear of its words and symbols. */
  bauble(): Prepared | null;
  /** A text was added, or picked here: pick it in the 2D view too. */
  picked(index: number): void;
}

export interface TextsUi {
  /** The fields, for the right panel under the words. */
  list: HTMLElement;
  /** Add text, under them. */
  addButton: HTMLElement;
  /** The Text stop's rows for one added text: which text, its size, its turn, and on a bauble where it is. */
  rows: HTMLElement[];
  /** The settings into the fields and rows (after undo, redo, a Reset, a template, a drag). */
  sync(): void;
  /** What the ornament on screen shows. */
  show(): void;
  /** The rows edit this text (picked in the 2D view, or dragged on the bauble). */
  select(index: number): void;
  /** The caret in this text's field, its words selected (Enter or a double-click in the 2D view). */
  focus(index: number): void;
}

/** The picker's values: the text's index, as a string. */
type Pick3 = '0' | '1' | '2';

type AnyText = FlatText | BaubleText;

export function textsUi(o: TextsUiOptions): TextsUi {
  let selected = 0;
  const texts = (): AnyText[] => {
    const k = o.kind();
    return k === 'flat' ? o.get().flatTexts : k === 'bauble' ? o.get().baubleTexts : [];
  };
  const limits = () => (o.kind() === 'bauble' ? BAUBLE_TEXT : FLAT_TEXT);

  /** One text changed by `patch`: a new array, never the old one changed in place (the defaults'
   *  arrays are shared by every copy of them). */
  function edit(index: number, patch: Partial<FlatText & BaubleText>) {
    const s = o.get();
    const k = o.kind();
    if (k === 'flat' && s.flatTexts[index]) s.flatTexts = s.flatTexts.map((t, i) => (i === index ? { ...t, ...patch } : t));
    else if (k === 'bauble' && s.baubleTexts[index]) s.baubleTexts = s.baubleTexts.map((t, i) => (i === index ? { ...t, ...patch } : t));
    else return;
    o.changed();
  }

  // ---- the fields, under the words ----------------------------------------------------------
  // A `display: contents` box: its rows sit in the section's own column, with its gaps.
  const list = el('div', { className: 'os-texts' });
  let fields: TextFieldHandle[] = [];
  /** Which list the fields were made for: another kind's list of the same length still makes them
   *  again, so each field writes to the texts on screen. */
  let fieldsFor: TextsKind | null = null;
  function renderFields() {
    const items = texts();
    if (fields.length !== items.length || fieldsFor !== o.kind()) {
      fieldsFor = o.kind();
      const rows: HTMLElement[] = [];
      fields = items.map((t, i) => {
        const field = textField({
          label: `Text ${i + 1}`,
          value: t.text,
          placeholder: 'Type your text',
          onInput: (v) => {
            edit(i, { text: v });
            o.typed();
          },
        });
        field.field.maxLength = limits().chars;
        // Typing in one picks it for the rows, and in the 2D view.
        field.field.addEventListener('focus', () => {
          if (selected === i) return;
          selected = i;
          showSelected();
          o.picked(i);
        });
        const remove = iconButton({ icon: ICONS.close, label: `Remove text ${i + 1}`, onClick: () => removeText(i) });
        rows.push(el('div', { className: 'os-line' }, [field, remove]));
        return field;
      });
      list.replaceChildren(...rows);
    }
    items.forEach((t, i) => fields[i]!.setValue(t.text));
  }

  async function add() {
    const kind = o.kind();
    if (!kind || texts().length >= limits().max) return;
    // Measured in the face it prints in, so it lands where it fits.
    const font = o.get().font;
    const face = await getFont(font).then((f) => f as Face, () => null);
    const s = o.get();
    if (o.kind() !== kind || texts().length >= limits().max) return;
    const minCap = face ? minCapOf(face) : limits().sizeMin;
    const measure = (cap: number) => (face ? measureText(face, NEW_TEXT, cap, spacingOf(s, font)) : { w: cap * 2.6, h: cap * 1.05 });
    const size = Math.min(limits().sizeMax, newTextSize(minCap));
    o.commit();
    if (kind === 'flat') {
      const at = textSpot(o.design(), size, minCap, measure);
      s.flatTexts = [...s.flatTexts, { text: NEW_TEXT, size: at.size, rotate: 0, x: at.x, y: at.y }];
    } else {
      const prep = o.bauble();
      const at = prep ? baubleTextSpot(prep, size, minCap, measure) : { around: 0, upDown: 0, size };
      s.baubleTexts = [...s.baubleTexts, cleanText({ text: NEW_TEXT, size: at.size, rotate: 0, around: at.around, upDown: at.upDown })];
    }
    selected = texts().length - 1;
    render();
    o.listed();
    o.changed();
    o.commit();
    o.typed();
    o.picked(selected);
    focusText(selected);
  }

  function removeText(index: number) {
    const s = o.get();
    const k = o.kind();
    if (!texts()[index]) return;
    o.commit();
    if (k === 'flat') s.flatTexts = s.flatTexts.filter((_, i) => i !== index);
    else s.baubleTexts = s.baubleTexts.filter((_, i) => i !== index);
    if (selected >= index) selected = Math.max(0, selected - 1);
    render();
    o.listed();
    o.changed();
    o.commit();
    o.typed();
  }

  const addButton = button({ label: 'Add text', icon: ICONS.plus, emphasis: 'secondary', onClick: () => void add() });

  // ---- its rows: which text, its size, its turn, and on a bauble where it is ------------------
  const pick = segmentedControl<Pick3>({
    label: 'Text',
    options: [
      { value: '0', label: '1' },
      { value: '1', label: '2' },
      { value: '2', label: '3' },
    ],
    value: '0',
    onChange: (v) => {
      selected = Number(v);
      showSelected();
      o.picked(selected);
    },
  });
  const controls = {
    size: sliderRow({
      label: 'Text 1 size', min: FLAT_TEXT.sizeMin, max: FLAT_TEXT.sizeMax, step: 0.1, unit: 'mm', value: FLAT_TEXT.sizeDefault,
      help: 'How tall its capitals are.',
      onInput: (v) => edit(selected, { size: v }),
    }),
    rotate: sliderRow({
      label: 'Text 1 turn', min: -180, max: 180, step: 1, unit: '°', value: 0,
      onInput: (v) => edit(selected, { rotate: v }),
    }),
    // The bauble's: where it is, as the words' Around and Up / down.
    around: sliderRow({
      label: 'Text 1 around', min: -180, max: 180, step: 1, unit: '°', value: 0,
      help: '0° faces you.',
      onInput: (v) => edit(selected, { around: v }),
    }),
    upDown: sliderRow({
      label: 'Text 1 up / down', min: -30, max: 30, step: 0.5, unit: 'mm', value: 0,
      onInput: (v) => edit(selected, { upDown: v }),
    }),
  };

  /** The selected text into its rows, and the rows the list has. */
  function showSelected() {
    const s = o.get();
    const items = texts();
    const bauble = o.kind() === 'bauble';
    if (selected >= items.length) selected = Math.max(0, items.length - 1);
    const any = items.length > 0;
    pick.hidden = items.length < 2;
    pick.setOptionVisible('2', items.length >= 3);
    pick.setValue(String(selected) as Pick3);
    controls.size.hidden = !any;
    controls.rotate.hidden = !any;
    controls.around.hidden = !any || !bauble;
    controls.upDown.hidden = !any || !bauble;
    const t = items[selected];
    if (t) {
      const n = selected + 1;
      const lim = limits();
      controls.size.setBounds(lim.sizeMin, lim.sizeMax, `Text ${n} size`);
      controls.rotate.setBounds(-180, 180, `Text ${n} turn`);
      controls.around.setBounds(-180, 180, `Text ${n} around`);
      controls.upDown.setBounds(-30, 30, `Text ${n} up / down`);
      // Held to what the rows can show, and kept so in the state.
      if (bauble) {
        const shown = { ...(t as BaubleText) };
        if (syncControls(shown, controls).length) s.baubleTexts = s.baubleTexts.map((x, i) => (i === selected ? { ...x, size: shown.size, rotate: shown.rotate, around: shown.around, upDown: shown.upDown } : x));
      } else {
        const shown = { ...(t as FlatText) };
        if (syncControls(shown, { size: controls.size, rotate: controls.rotate }).length) s.flatTexts = s.flatTexts.map((x, i) => (i === selected ? { ...x, size: shown.size, rotate: shown.rotate } : x));
      }
    }
    o.refresh();
  }

  function render() {
    renderFields();
    const on = o.kind() !== null;
    list.hidden = !on;
    addButton.hidden = !on || texts().length >= limits().max;
    showSelected();
  }

  function focusText(index: number) {
    const f = fields[index];
    if (!f || !o.kind()) return;
    f.field.focus();
    f.field.select();
  }

  return {
    list,
    addButton,
    rows: [pick, controls.size, controls.rotate, controls.around, controls.upDown],
    sync: render,
    show: render,
    select(index) {
      if (index < 0 || index >= texts().length) return;
      selected = index;
      showSelected();
    },
    focus: focusText,
  };
}
