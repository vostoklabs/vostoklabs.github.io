// The Symbols stop: Christmas symbols (and every other on the shelf) placed on the ornament.
//
//   Add a symbol   opens the kit's symbol chooser, on the Christmas collection; the pick goes
//                  where it has room (on a bauble: under the words, over them, or beside them)
//   the placed     a strip of picture chips, one selected, with an add tile at its end
//   the selected   Size and Turn; on a bauble also the d-pad, Around, Up / down and Repeat round;
//                  on a flat ornament one line saying it moves in the 2D view; Remove
//   your logo      brought in on the right (`logoZone`, `logo.ts`), placed as a symbol is; while
//                  it is selected, Invert and Detail (a picture's only) and Replace logo too
//
// Every change goes through the app's `changed()`, so it is one undo step per pause; adding and
// removing are a step each. The selection is this stop's own, never a setting.
import { button, dpad, dropZone, el, ICONS, pictureStrip, sliderRow, stepperRow, syncControls, toast, toggleSwitch } from '@vostok/ui-kit';
import { openSymbolChooser } from '@vostok/ui-kit/symbols';
import { symbolById, symbolPath } from '@vostok/symbols';
import type { Ring } from '@vostok/turned';
import { cleanSymbol, flatSpot, SYMBOL_REPEAT, SYMBOL_SIZE } from './prepare';
import type { BaubleSymbol, FlatSymbol, OrnamentSettings } from './state';
import type { FlatDesign } from './geometry/flatTypes';
import { isLogoId, logoIdOf, logoLook, logoPath, LOGO_DETAIL } from './logo-item';
import { importLogo, logoKind, logoReady, logoTraced, onLogos, LOGO_ACCEPT } from './logo';

export interface SymbolsUiOptions {
  /** The settings as they are now (undo hands main a new object). */
  get(): OrnamentSettings;
  /** One change: the app's `changed()`, one undo step per pause. */
  changed(): void;
  /** Close the undo step so far, so what comes next is a step of its own. */
  commit(): void;
  /** Rows were shown or hidden: the rail measures its panel again. */
  refresh(): void;
  /** A symbol was added or removed: rows elsewhere that depend on there being any show or hide. */
  listed(): void;
  /** Where a new symbol goes on a bauble, from the model on screen; null: the middle of the front. */
  spot(unit: Ring[][]): { around: number; upDown: number; size: number } | null;
  /** The flat ornament on screen as the 2D view draws it, or null: a new symbol goes clear of its
   *  words (`flatSpot`). */
  design(): FlatDesign | null;
  /** A logo was brought in: show this stop, where its rows are. */
  open?(): void;
}

export interface SymbolsUi {
  /** The stop's rows, in order. */
  body: HTMLElement[];
  /** "Your logo" on the right: the drop zone a logo is brought in by (SVG, PNG, JPG, WebP). */
  logoZone: HTMLElement;
  /** The settings into the controls (after undo, redo, a Reset, a template), each symbol held to
   *  what its controls can show. */
  sync(): void;
  /** The rows the kind on screen has, and the colours of the chips. */
  show(): void;
  /** Select one placed symbol (picked in the 2D view). */
  select(index: number): void;
}

/** The d-pad's steps, as the words': a few degrees round, a millimetre up or down. */
const NUDGE = { around: 3, upDown: 1 } as const;
/** Back into −180…180. */
const aroundOf = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180;

export function symbolsUi(o: SymbolsUiOptions): SymbolsUi {
  let selected = 0;
  const kind = () => o.get().kind;
  const list = (): (BaubleSymbol | FlatSymbol)[] => (kind() === 'flat' ? o.get().flatSymbols : kind() === 'bauble' ? o.get().symbols : []);

  /** The selected symbol changed by `patch`: a new array, never the old one changed in place (the
   *  defaults' arrays are shared by every copy of them). */
  function edit(patch: Partial<BaubleSymbol & FlatSymbol>) {
    const s = o.get();
    if (s.kind === 'bauble') s.symbols = s.symbols.map((x, i) => (i === selected ? { ...x, ...patch } : x));
    else if (s.kind === 'flat') s.flatSymbols = s.flatSymbols.map((x, i) => (i === selected ? { ...x, ...patch } : x));
    else return;
    paint(selected);
    o.changed();
  }

  const controls = {
    size: sliderRow({
      label: 'Size', min: SYMBOL_SIZE.min, max: SYMBOL_SIZE.max, step: 1, unit: 'mm', value: SYMBOL_SIZE.default,
      onInput: (v) => edit({ size: v }),
    }),
    rotate: sliderRow({
      label: 'Turn', min: -180, max: 180, step: 5, unit: '°', value: 0,
      onInput: (v) => edit({ rotate: v }),
    }),
    around: sliderRow({
      label: 'Around', min: -180, max: 180, step: 1, unit: '°', value: 0, help: '0° faces you.',
      onInput: (v) => edit({ around: v }),
    }),
    upDown: sliderRow({
      label: 'Up / down', min: -30, max: 30, step: 0.5, unit: 'mm', value: 0,
      onInput: (v) => edit({ upDown: v }),
    }),
    repeat: stepperRow({
      label: 'Repeat round', min: SYMBOL_REPEAT.min, max: SYMBOL_REPEAT.max, step: 1, value: 1,
      help: 'Copies spaced evenly round the ornament.',
      onInput: (v) => edit({ repeat: v }),
    }),
  };
  // Your logo's own two: they change what is traced, so they are settings of its own. Detail
  // traces again once it is let go of.
  const logoControls = {
    invert: toggleSwitch({
      label: 'Invert', help: 'Prints a plate with your logo cut out of it.',
      onChange: (v) => edit({ invert: v }),
    }),
    detail: sliderRow({
      label: 'Detail', min: LOGO_DETAIL.min, max: LOGO_DETAIL.max, step: LOGO_DETAIL.step, unit: '%', value: LOGO_DETAIL.default,
      help: 'Higher follows your picture more closely; lower smooths it.',
      onCommit: (v) => edit({ detail: v }),
    }),
  };

  // One press of the pad is one undo step, however long it is held.
  let lastNudge = 0;
  function nudge(dAround: number, dUp: number) {
    const now = performance.now();
    if (now - lastNudge > 350) o.commit();
    lastNudge = now;
    const sym = list()[selected] as BaubleSymbol | undefined;
    if (!sym) return;
    const next = cleanSymbol({ ...sym, around: aroundOf(sym.around + dAround), upDown: sym.upDown + dUp });
    syncControls(next, { around: controls.around, upDown: controls.upDown });
    edit({ around: next.around, upDown: next.upDown });
  }
  const pad = dpad({
    rotate: false,
    onMove: (dir) =>
      dir === 'left' ? nudge(-NUDGE.around, 0)
      : dir === 'right' ? nudge(NUDGE.around, 0)
      : dir === 'up' ? nudge(0, NUDGE.upDown)
      : nudge(0, -NUDGE.upDown),
    onReset: () => {
      o.commit();
      syncControls({ around: 0, upDown: 0 }, { around: controls.around, upDown: controls.upDown });
      edit({ around: 0, upDown: 0 });
      o.commit();
    },
  });

  // ---- adding and removing ---------------------------------------------------------------
  function add(anchor: HTMLElement) {
    openSymbolChooser({
      anchor,
      title: 'Symbols',
      // The Christmas collection first, and open on it.
      featured: 'christmas',
      onPick: (choice) => {
        if (choice.set === 'mine') return;
        const s = o.get();
        o.commit();
        if (s.kind === 'bauble') {
          const at = o.spot(choice.shapes) ?? { around: 0, upDown: 0, size: SYMBOL_SIZE.default };
          s.symbols = [...s.symbols, { id: choice.id, size: at.size, rotate: 0, around: at.around, upDown: at.upDown, repeat: 1 }];
          selected = s.symbols.length - 1;
        } else if (s.kind === 'flat') {
          // Clear of the words; the customer moves it in the 2D view.
          const at = flatSpot(o.design(), SYMBOL_SIZE.default);
          s.flatSymbols = [...s.flatSymbols, { id: choice.id, size: at.size, rotate: 0, x: at.x, y: at.y }];
          selected = s.flatSymbols.length - 1;
        } else return;
        render();
        o.listed();
        o.changed();
        o.commit();
      },
    });
  }

  const nothingPrints = () => toast('Nothing in that file prints as a shape. Try another file.', { kind: 'error' });

  /** A logo brought in: placed where a new symbol goes, Invert off and Detail at its default; or,
   *  from Replace logo, put in the selected logo's place, keeping its place, size and look. One
   *  undo step. Its outline is traced before it is placed (the spot is found from it). */
  async function addLogo(file: File | undefined, replace = false) {
    if (!file) return;
    const key = await importLogo(file);
    if (!key) return;
    const id = logoIdOf(key);
    const was = list()[selected];
    if (replace && was && isLogoId(was.id)) {
      if (!(await logoReady({ ...was, id }))) return nothingPrints();
      o.commit();
      edit({ id });
      o.commit();
      render();
      return;
    }
    const look = { invert: false, detail: LOGO_DETAIL.default };
    const unit = await logoReady({ id, ...look });
    if (!unit) return nothingPrints();
    // The settings as they are once it is traced (an undo may have handed main new ones).
    const s = o.get();
    o.commit();
    if (s.kind === 'bauble') {
      const at = o.spot(unit) ?? { around: 0, upDown: 0, size: SYMBOL_SIZE.default };
      s.symbols = [...s.symbols, { id, size: at.size, rotate: 0, around: at.around, upDown: at.upDown, repeat: 1, ...look }];
      selected = s.symbols.length - 1;
    } else if (s.kind === 'flat') {
      const at = flatSpot(o.design(), SYMBOL_SIZE.default);
      s.flatSymbols = [...s.flatSymbols, { id, size: at.size, rotate: 0, x: at.x, y: at.y, ...look }];
      selected = s.flatSymbols.length - 1;
    } else return;
    render();
    o.listed();
    o.changed();
    o.commit();
    o.open?.();
  }

  const logoZone = dropZone({
    title: 'Add your logo',
    text: 'Drop it here, or click to choose',
    note: 'SVG, PNG, JPG or WebP',
    accept: LOGO_ACCEPT,
    onFiles: (files) => void addLogo(files[0]),
  });
  // Replace logo opens a file picker of its own (a zone never shown), so closing it without a file
  // leaves nothing waiting on the right panel's zone.
  const replaceZone = dropZone({ title: 'Replace logo', accept: LOGO_ACCEPT, onFiles: (files) => void addLogo(files[0], true) });
  const replace = button({ label: 'Replace logo', icon: ICONS.upload, emphasis: 'ghost', onClick: () => replaceZone.click() });

  const addButton = button({ label: 'Add a symbol', icon: ICONS.plus, emphasis: 'ghost', onClick: () => add(addButton) });
  const strip = pictureStrip({
    items: [],
    value: '',
    size: 52,
    addLabel: 'Add a symbol',
    onAdd: () => add(strip.root),
    onSelect: (id) => {
      selected = Number(id);
      strip.setValue(id);
      showSelected();
    },
  });
  const remove = button({
    label: 'Remove symbol', icon: ICONS.trash, emphasis: 'ghost',
    onClick: () => {
      const s = o.get();
      o.commit();
      if (s.kind === 'bauble') s.symbols = s.symbols.filter((_, i) => i !== selected);
      else if (s.kind === 'flat') s.flatSymbols = s.flatSymbols.filter((_, i) => i !== selected);
      selected = Math.max(0, selected - 1);
      render();
      o.listed();
      o.changed();
      o.commit();
    },
  });
  const flatNote = el('p', { className: 'vl-hint', text: 'Drag it in the 2D view to move it.' });

  // ---- the chips: each symbol in the words' colour on the ornament's ----------------------
  const paths = new Map<string, string>();
  function picture(sym: BaubleSymbol | FlatSymbol): string | undefined {
    // Your logo as traced, in its own look.
    const traced = isLogoId(sym.id) ? logoTraced(sym) : undefined;
    const d = isLogoId(sym.id) ? (traced ? logoPath(traced) : undefined) : paths.get(sym.id);
    if (d === undefined) return undefined;
    const s = o.get();
    const ground = s.kind === 'flat' ? s.flatBaseColor : s.bodyColor;
    const ink = s.kind === 'flat' ? s.flatWordsColor : s.wordsColor;
    // The path is drawn Y down in a unit box; a turn counter-clockwise is a negative SVG rotate.
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-0.6 -0.6 1.2 1.2"><circle r="0.6" fill="${ground}"/><path d="${d}" fill="${ink}" transform="rotate(${-sym.rotate}) scale(0.78)"/></svg>`;
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
  }
  function paint(i: number) {
    const sym = list()[i];
    if (!sym) return;
    const src = picture(sym);
    if (src) strip.setImage(String(i), src);
    else if (isLogoId(sym.id))
      void logoReady(sym).then(() => {
        const now = list()[i];
        const p = now && now.id === sym.id ? picture(now) : undefined;
        if (p) strip.setImage(String(i), p);
      });
    else
      void symbolPath(sym.id).then((d) => {
        paths.set(sym.id, d);
        const now = list()[i];
        if (now && now.id === sym.id) strip.setImage(String(i), picture(now)!);
      }, () => {});
  }

  function render() {
    const items = list();
    if (selected >= items.length) selected = Math.max(0, items.length - 1);
    strip.setItems(items.map((sym, i) => ({ id: String(i), label: isLogoId(sym.id) ? 'Your logo' : symbolById(sym.id)?.label ?? 'Symbol', src: picture(sym) })));
    strip.setValue(String(selected));
    items.forEach((_, i) => paint(i));
    showSelected();
  }

  /** The selected symbol into its controls, and the rows the kind has. */
  function showSelected() {
    const s = o.get();
    const items = list();
    const any = items.length > 0;
    const bauble = s.kind === 'bauble';
    addButton.hidden = any;
    strip.root.hidden = !any;
    for (const r of [controls.size, controls.rotate, remove]) r.hidden = !any;
    for (const r of [controls.around, controls.upDown, controls.repeat, pad.root]) r.hidden = !any || !bauble;
    flatNote.hidden = !any || s.kind !== 'flat';
    const sym = items[selected];
    if (sym) {
      // Held to what the controls can show, and kept so in the state.
      const shown = { ...sym } as BaubleSymbol & FlatSymbol;
      const own = bauble ? controls : { size: controls.size, rotate: controls.rotate };
      if (syncControls(shown, own).length) {
        if (bauble) s.symbols = s.symbols.map((x, i) => (i === selected ? cleanSymbol(shown) : x));
        else s.flatSymbols = s.flatSymbols.map((x, i) => (i === selected ? { ...x, size: shown.size, rotate: shown.rotate } : x));
      }
    }
    // Your logo's own rows, while it is the one selected; Detail is a picture's only.
    const logo = !!sym && isLogoId(sym.id);
    logoControls.invert.hidden = !logo;
    logoControls.detail.hidden = !logo || logoKind(sym!) !== 'image';
    replace.hidden = !logo;
    remove.setLabel(logo ? 'Remove logo' : 'Remove symbol');
    if (logo) {
      const look = logoLook(sym!);
      syncControls(look, logoControls);
      if (sym!.invert !== look.invert || sym!.detail !== look.detail) {
        if (bauble) s.symbols = s.symbols.map((x, i) => (i === selected ? { ...x, ...look } : x));
        else s.flatSymbols = s.flatSymbols.map((x, i) => (i === selected ? { ...x, ...look } : x));
      }
    }
    o.refresh();
  }

  // A logo's outline landing paints its chip.
  onLogos(() => list().forEach((_, i) => paint(i)));

  return {
    logoZone,
    body: [addButton, strip.root, controls.size, controls.rotate, pad.root, controls.around, controls.upDown, controls.repeat, logoControls.invert, logoControls.detail, flatNote, replace, remove],
    sync() {
      const s = o.get();
      // Every bauble symbol held to its controls' ranges, not only the selected one.
      if (s.symbols.some((x) => JSON.stringify(cleanSymbol(x)) !== JSON.stringify(x))) s.symbols = s.symbols.map(cleanSymbol);
      render();
    },
    show() {
      render();
    },
    select(index) {
      if (index < 0 || index >= list().length) return;
      selected = index;
      strip.setValue(String(index));
      showSelected();
    },
  };
}
