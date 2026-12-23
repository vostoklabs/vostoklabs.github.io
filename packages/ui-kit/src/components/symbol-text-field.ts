import { el, uid } from '../dom';
import {
  clampEdit,
  hasSymbol,
  insertText,
  isSymbolChar,
  moveSymbol,
  removeSymbolAt,
  snapOffset,
  textHistory,
} from '../symbols/rules';
import { textField, textareaField } from './elements';

/*
  A text with symbols in it: one line, or with `rows` several.

  The value is a plain string; a symbol is one private-use code point inside it (see
  `symbols/rules.ts`), and the app says what each one looks like through `renderSymbol`. While
  the value holds no symbol this is the kit's own text input, untouched: native caret, IME and
  undo. The first symbol swaps in a contenteditable line that draws each symbol as a token —
  click or Enter selects it, Delete or Backspace removes it, dragging moves it — and the input
  comes back when the last symbol goes. Both sit in one box that carries the field's border, so
  the swap does not move a pixel. With `rows` the plain field is the kit's textarea instead.

  The field never learns where symbols are stored or how they are traced. It reports every
  edit through `onInput`, a selected token through `onSelectSymbol`, and takes new symbols
  through `insertAtCaret` — which is what an "Add symbol" button calls once the library hands
  back a pick. Several fields can share one such button: `onFocus` says which field was last
  in use, and its caret is remembered after focus leaves for the library.

  Rules worth knowing:
  - `maxLength` counts code points, so a symbol is one character, and it is enforced on every
    path in: typing, pasting, dropping and `insertAtCaret`.
  - Pasted and dropped text arrives as plain text with each line break turned into a space;
    Enter does nothing. It is one line. With `rows` line breaks stay, and Enter makes one.
  - The value is read from the editor's own structure, never from `textContent`, so a drawing
    that carries text of its own (an SVG `<title>`) cannot leak into it.
*/

export interface SymbolTextFieldOptions {
  /** Shown above the field — or beside it with `inlineLabel` — and its accessible name. */
  label: string;
  /** The label to the LEFT of the field, on one row with it. */
  inlineLabel?: boolean;
  /** Text; symbols are code points U+F0000–U+10FFFD. */
  value: string;
  placeholder?: string;
  /** A "?" beside the label. */
  help?: string;
  /** Several lines, this many of them showing: a textarea in place of the input, its line breaks
   *  in the value as "\n". Default: one line. */
  rows?: number;
  /** With `rows`: a few words rather than a list, as `textareaField({ compact })`. */
  compact?: boolean;
  /** In code points. */
  maxLength?: number;
  /** A slot per character, such as a key per character on a row of keys: when the field is
   *  full, `insertAtCaret` puts the symbol in place of the character after the caret (the last
   *  one, at the end) instead of refusing it. */
  overwrite?: boolean;
  /** Muted text inside the field's right edge, such as a count of what the text holds. */
  hint?: string;
  /** A control beside the field, outside its box: the field's own "Add symbol" button. */
  action?: HTMLElement;
  /** Where the action stands: level with the box, taking its width from it, or at the end of the
   *  label's line, small, where it is in one place for a field of any height. Default 'side'. */
  actionAt?: 'side' | 'label';
  /** Undo, redo, copy and cut of the field's own from the first symbol on: the browser's loses its
   *  steps when the field draws a token, and copies the text without the symbols. Default: on with
   *  `rows`, else off. */
  undo?: boolean;
  /** The text as the app keeps it, asked after every edit and before it is stored: a symbol that was
   *  copied can be given a character of its own. Character for character as long as it was, so the
   *  caret and the steps to undo stay. Default: as it was typed. */
  rewrite?(value: string): string;
  /** Whether the text is only a sample: entering the field then selects all of it, so the first
   *  key replaces it. Default never. */
  isSample?(): boolean;
  /** The drawing for one symbol, about 24 px square. Null draws an empty dashed square, so a
   *  symbol the app no longer knows can still be seen and removed. */
  renderSymbol(char: string): Element | null;
  /** A symbol's name, for its tooltip and screen readers. Default "Symbol". */
  symbolLabel?(char: string): string;
  /** Every edit the person makes, and every `insertAtCaret` that went in. Never `setValue`. */
  onInput(value: string): void;
  /** The field was left with another text than it was entered with, or a symbol went in while the
   *  focus was elsewhere: one step to undo. */
  onCommit?(value: string): void;
  /** A token was selected (click, Enter, a drop, an insert), or the selected symbol left the
   *  text (null). */
  onSelectSymbol?(char: string | null): void;
  /** Focus entered the field. */
  onFocus?(): void;
}

export type SymbolTextFieldHandle = HTMLElement & {
  getValue(): string;
  /** Replace the text. Fires nothing; keeps the selection if its symbol is still there. */
  setValue(value: string): void;
  /**
   * Insert at the caret the field last had, replacing the text it had selected, cut to fit
   * `maxLength` (or, with `overwrite`, in place of the character at the caret). Fires
   * `onInput`, then — when `text` is one symbol — selects it and fires `onSelectSymbol`. False
   * when nothing fitted. With `keep` the selected text stays, and the insert goes after it.
   */
  insertAtCaret(text: string, keep?: boolean): boolean;
  setHint(text: string): void;
  /** Takes effect on the next edit; text already over the new limit is left as it is. */
  setMaxLength(n: number | undefined): void;
  /** Mark the tokens of one symbol as selected, or none. Fires nothing. */
  setSelected(char: string | null): void;
  /** Redraw every token, after the app changed what one looks like. */
  repaint(): void;
  /** Focus the field at the caret it last had. */
  focus(): void;
};

const TOKEN = 'vl-symbol-field__token';
const LINE_BREAKS = /\r\n?|\n/g;

/** A text field that holds symbols as inline tokens. */
export function symbolTextField(opts: SymbolTextFieldOptions): SymbolTextFieldHandle {
  const multi = opts.rows !== undefined;
  /** Text from outside, as a field of this many lines takes it. */
  const plain = (text: string) => text.replace(LINE_BREAKS, multi ? '\n' : ' ');
  let value = opts.value;
  let max = opts.maxLength;
  let selected: string | null = null;
  /** Whether the token editor is the one showing. */
  let rich = false;
  /** The token editor's last caret, kept for `insertAtCaret` once focus has gone elsewhere.
   *  The plain input keeps its own selection when it loses focus, so it is read directly. */
  let caret = { start: value.length, end: value.length };
  /** The offset of the token being dragged. */
  let dragFrom: number | null = null;
  let composing = false;
  /** The value when an IME composition began: `maxLength` is held against it at the end. */
  let composedFrom: string | null = null;
  /** The field's own steps, and whether they are in use yet: until the first token the plain field
   *  has the browser's. */
  const steps = opts.undo ?? multi ? textHistory(value) : null;
  let ownUndo = false;
  /** The text when the field was entered, or last reported to `onCommit`. */
  let committed = value;

  const common = { label: opts.label, value, placeholder: opts.placeholder, help: opts.help, onInput: () => plainInput() };
  const field = multi ? textareaField({ ...common, rows: opts.rows, compact: opts.compact }) : textField(common);
  const input: HTMLInputElement | HTMLTextAreaElement = field.field;
  input.autocomplete = 'off';
  input.spellcheck = false;

  const editor = el('div', {
    className: `vl-symbol-field__rich${multi ? ` vl-symbol-field__rich--lines${opts.compact ? ' vl-textarea--compact' : ''}` : ''}`,
    attrs: { contenteditable: 'true', role: 'textbox', 'aria-multiline': String(multi), spellcheck: 'false' },
  });
  if (multi) editor.style.setProperty('--rows', String(opts.rows));
  const label = field.querySelector('label');
  if (label) {
    label.id = uid('vl-symbol-label');
    editor.setAttribute('aria-labelledby', label.id);
  } else {
    editor.setAttribute('aria-label', opts.placeholder ?? 'Text');
  }
  const hint = el('span', { className: 'vl-symbol-field__hint', attrs: { id: uid('vl-symbol-hint') } });
  input.setAttribute('aria-describedby', hint.id);
  editor.setAttribute('aria-describedby', hint.id);

  const box = el('div', { className: 'vl-symbol-field__box' }, [input, editor, hint]);
  field.append(box);
  const root = el('div', {
    className: `vl-symbol-field${opts.inlineLabel ? ' vl-symbol-field--inline' : ''}`,
  }, [field]) as unknown as SymbolTextFieldHandle;
  if (opts.action && opts.actionAt === 'label') {
    field.classList.add('vl-symbol-field__headed');
    opts.action.classList.add('vl-symbol-field__corner');
    field.append(opts.action);
  } else if (opts.action) root.append(opts.action);

  /* ------------------------------------------------ reading the token editor */

  const isToken = (node: Node): node is HTMLElement => node instanceof HTMLElement && node.classList.contains(TOKEN);
  /** The line breaks a node stands for by itself. The editor holds them as "\n"; a phone's keyboard
   *  may still leave a <br>, or a <div> to a line. The last <br> only holds the last line open. */
  const breakAt = (node: Node): number => {
    if (!multi) return 0;
    if (node.nodeName === 'BR') return node.nextSibling ? 1 : 0;
    return node.nodeName === 'DIV' && node !== editor && node.previousSibling ? 1 : 0;
  };

  /** How much of the value a node stands for: its text, with a token as its one symbol and
   *  nothing else — whatever text the drawing inside it holds. */
  const lengthOf = (node: Node): number => {
    if (node.nodeType === Node.TEXT_NODE) return (node as Text).data.length;
    if (isToken(node)) return (node.dataset.char ?? '').length;
    let n = breakAt(node);
    for (const child of Array.from(node.childNodes)) n += lengthOf(child);
    return n;
  };
  const textOf = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return (node as Text).data;
    if (isToken(node)) return node.dataset.char ?? '';
    let s = '\n'.repeat(breakAt(node));
    for (const child of Array.from(node.childNodes)) s += textOf(child);
    return s;
  };

  /** A DOM position inside the editor as an offset into the value. A position inside a token
   *  counts as before it when it is at its very start, and after it otherwise. */
  const offsetOf = (container: Node, offset: number): number => {
    let node = container;
    let at = 0;
    if (node.nodeType === Node.TEXT_NODE) at = offset;
    else for (let i = 0; i < offset && i < node.childNodes.length; i++) at += lengthOf(node.childNodes[i]!);
    while (node !== editor) {
      if (isToken(node)) at = at > 0 ? lengthOf(node) : 0;
      else at += breakAt(node);
      for (let s = node.previousSibling; s; s = s.previousSibling) at += lengthOf(s);
      const parent = node.parentNode;
      if (!parent) return value.length;
      node = parent;
    }
    return at;
  };

  const tokenOffset = (token: HTMLElement): number => {
    const parent = token.parentNode!;
    return offsetOf(parent, Array.from(parent.childNodes).indexOf(token));
  };

  /** The editor's selection as value offsets, or null when the selection is elsewhere. */
  const richSelection = (): { start: number; end: number } | null => {
    const sel = window.getSelection();
    if (!sel?.rangeCount) return null;
    const r = sel.getRangeAt(0);
    if (!editor.contains(r.startContainer) || !editor.contains(r.endContainer)) return null;
    return { start: offsetOf(r.startContainer, r.startOffset), end: offsetOf(r.endContainer, r.endOffset) };
  };

  const remember = () => {
    if (!rich) return;
    const s = richSelection();
    if (s) caret = s;
  };

  /** The caret or selection an insert replaces, wherever focus is now. */
  const insertRange = (): { start: number; end: number } =>
    rich ? caret : { start: input.selectionStart ?? value.length, end: input.selectionEnd ?? value.length };

  /** Where the caret is now, when focus is in the field. */
  const caretNow = (): number =>
    rich ? (richSelection()?.end ?? caret.end) : (input.selectionEnd ?? value.length);

  const hasFocus = () => box.contains(document.activeElement);

  /** Put the caret in the editor at a value offset. */
  const placeRichCaret = (offset: number) => {
    const sel = window.getSelection();
    if (!sel) return;
    const range = document.createRange();
    let at = offset;
    let placed = false;
    for (const node of Array.from(editor.childNodes)) {
      const len = lengthOf(node);
      if (node.nodeType === Node.TEXT_NODE && at <= len) {
        range.setStart(node, Math.max(0, at));
        placed = true;
        break;
      }
      if (node.nodeType !== Node.TEXT_NODE && at <= 0) {
        range.setStartBefore(node);
        placed = true;
        break;
      }
      at -= len;
    }
    if (!placed) range.setStart(editor, editor.childNodes.length);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
  };

  /** Focus whichever editor is showing, with the caret at a value offset. */
  const focusAt = (offset: number) => {
    const at = snapOffset(value, offset);
    caret = { start: at, end: at };
    if (rich) {
      editor.focus({ preventScroll: true });
      placeRichCaret(at);
    } else {
      input.focus({ preventScroll: true });
      input.setSelectionRange(at, at);
    }
  };

  /* ------------------------------------------------------------- drawing */

  function token(ch: string): HTMLElement {
    const name = opts.symbolLabel?.(ch) || 'Symbol';
    const selectable = !!opts.onSelectSymbol;
    const art = opts.renderSymbol(ch) ?? el('span', { className: 'vl-symbol-field__missing' });
    return el('span', {
      className: TOKEN,
      attrs: {
        contenteditable: 'false',
        draggable: 'true',
        tabindex: '0',
        role: 'button',
        'aria-label': selectable ? `Edit ${name}` : name,
        'aria-pressed': String(ch === selected),
        title: `${name} — drag to move${selectable ? ', click to edit' : ''}`,
        'data-char': ch,
      },
    }, [
      // The symbol's own character, invisible, so the editor's text and its DOM positions
      // carry the token at its real width in the value.
      el('span', { className: 'vl-symbol-field__marker', text: ch }),
      art,
    ]);
  }

  /** Show the right editor for the value, and redraw the tokens. */
  function paint() {
    const was = rich;
    rich = hasSymbol(value);
    ownUndo ||= rich;
    // A textarea dragged taller stays as tall in the other editor.
    if (multi && was !== rich) (rich ? editor : input).style.height = (rich ? input : editor).style.height;
    input.hidden = rich;
    editor.hidden = !rich;
    if (input.value !== value) input.value = value;
    if (!rich) {
      editor.replaceChildren();
      return;
    }
    // Text, token, text, token, text: a text node on both sides of every token, empty or not,
    // so the caret always has somewhere to stand between two symbols and after the last.
    const nodes: Node[] = [];
    let run = '';
    for (const ch of value) {
      if (!isSymbolChar(ch)) {
        run += ch;
        continue;
      }
      nodes.push(document.createTextNode(run), token(ch));
      run = '';
    }
    nodes.push(document.createTextNode(run));
    // A line break with nothing after it draws no line: this is what the caret stands on there.
    if (multi) nodes.push(el('br'));
    editor.replaceChildren(...nodes);
  }

  function markSelection() {
    for (const t of Array.from(editor.querySelectorAll<HTMLElement>(`.${TOKEN}`))) {
      t.setAttribute('aria-pressed', String(t.dataset.char === selected));
    }
  }

  function choose(ch: string) {
    selected = ch;
    markSelection();
    opts.onSelectSymbol?.(ch);
  }

  /* -------------------------------------------------------------- editing */

  const kept = (next: string) => opts.rewrite?.(next) ?? next;

  /** An edit the person made: store it, report it, and let go of a selected symbol that is no
   *  longer in the text. */
  function edited(next: string) {
    if (next === value) return;
    value = kept(next);
    opts.onInput(value);
    if (selected !== null && !value.includes(selected)) {
      selected = null;
      opts.onSelectSymbol?.(null);
    }
  }

  /** An edit the field made itself (a drop, a paste, a removal, an insert): store it, redraw,
   *  and put the caret after it if focus was in the field. */
  function commit(next: string, at: number, focus = hasFocus()) {
    edited(next);
    steps?.note(value, at);
    caret = { start: at, end: at };
    paint();
    if (focus) focusAt(at);
    // Unfocused, the plain input still remembers a caret, and the next insert goes there.
    else if (!rich) input.setSelectionRange(at, at);
  }

  /** After a native edit: hold it to `maxLength`, report it, and swap editors if the text has
   *  just gained its first symbol or lost its last. */
  function settle(next: string, at: number | undefined) {
    if (composing) {
      edited(next);
      return;
    }
    const fixed = clampEdit(composedFrom ?? value, next, max, at);
    composedFrom = null;
    if (fixed) {
      commit(fixed.value, fixed.caret, true);
      return;
    }
    edited(next);
    const end = at ?? next.length;
    steps?.note(value, end);
    caret = { start: end, end };
    // Lines a keyboard made its own way are drawn again as this field keeps them.
    if (value !== next || hasSymbol(value) !== rich || (multi && rich && Array.from(editor.children).some((n) => !isToken(n) && n !== editor.lastChild))) {
      paint();
      focusAt(end);
    }
  }

  function plainInput() {
    settle(input.value, input.selectionEnd ?? undefined);
  }

  function richInput() {
    settle(textOf(editor), richSelection()?.end);
  }

  for (const target of [input, editor]) {
    target.addEventListener('compositionstart', () => {
      composing = true;
      composedFrom ??= value;
    });
    target.addEventListener('compositionend', () => {
      composing = false;
      if (target === input) plainInput();
      else richInput();
    });
  }

  editor.addEventListener('input', richInput);
  for (const type of ['keyup', 'mouseup', 'blur'] as const) editor.addEventListener(type, remember);

  /** Text put in by the field itself, where the caret or the selection is. */
  function put(text: string) {
    const at = richSelection() ?? caret;
    const edit = insertText(value, at.start, at.end, text, max);
    if (edit) commit(edit.value, edit.caret, true);
  }

  /** One step back or forward in the field's own history. */
  function step(back: boolean) {
    const to = back ? steps?.undo() : steps?.redo();
    if (!to) return;
    const text = kept(to.value);
    steps!.amend(text);
    commit(text, to.caret, true);
  }
  if (steps) {
    box.addEventListener('keydown', (e) => {
      if (!ownUndo || composing || e.altKey || !(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (key !== 'z' && key !== 'y') return;
      e.preventDefault();
      // On a symbol the page's own undo would take a step as well: it only leaves text alone.
      e.stopPropagation();
      step(key === 'z' && !e.shiftKey);
    });
    // The same from a phone's keyboard or a menu.
    box.addEventListener('beforeinput', (e) => {
      const type = (e as InputEvent).inputType;
      if (!ownUndo || (type !== 'historyUndo' && type !== 'historyRedo')) return;
      e.preventDefault();
      step(type === 'historyUndo');
    });
    for (const type of ['copy', 'cut'] as const) {
      editor.addEventListener(type, (e) => {
        const at = richSelection();
        if (!at || at.start === at.end) return;
        e.preventDefault();
        e.clipboardData?.setData('text/plain', value.slice(at.start, at.end));
        if (type === 'cut') put('');
      });
    }
  }

  editor.addEventListener('beforeinput', (e) => {
    const type = e.inputType;
    if (multi && (type === 'insertParagraph' || type === 'insertLineBreak')) {
      e.preventDefault();
      put('\n');
    } else if (type === 'insertParagraph' || type === 'insertLineBreak' || type.startsWith('format')) e.preventDefault();
  });

  const tokenOf = (target: EventTarget | null): HTMLElement | null => {
    const t = target instanceof Element ? target.closest<HTMLElement>(`.${TOKEN}`) : null;
    return t && editor.contains(t) ? t : null;
  };

  editor.addEventListener('click', (e) => {
    const t = tokenOf(e.target);
    if (t?.dataset.char) choose(t.dataset.char);
  });

  editor.addEventListener('keydown', (e) => {
    const t = tokenOf(e.target);
    if (!t) {
      if (e.key === 'Enter' && !multi) e.preventDefault();
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (t.dataset.char) choose(t.dataset.char);
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      const edit = removeSymbolAt(value, tokenOffset(t));
      commit(edit.value, edit.caret, true);
    }
  });

  editor.addEventListener('paste', (e) => {
    e.preventDefault();
    put(plain(e.clipboardData?.getData('text/plain') ?? ''));
  });

  /* ---------------------------------------------------------- drag to move */

  /* Selected TEXT dragged within the editor is the browser's to move, as in any text box; only
     a token drag and a drop from outside are handled here. */
  let nativeDrag = false;
  const endDrag = () => {
    dragFrom = null;
    nativeDrag = false;
    box.classList.remove('vl-symbol-field__box--dragging');
  };

  /** The value offset under a point, or null when the point is not over the editor. */
  const pointOffset = (x: number, y: number): number | null => {
    const doc = document as unknown as {
      caretPositionFromPoint?(x: number, y: number): { offsetNode: Node; offset: number } | null;
      caretRangeFromPoint?(x: number, y: number): Range | null;
    };
    let node: Node | null = null;
    let offset = 0;
    if (doc.caretPositionFromPoint) {
      const p = doc.caretPositionFromPoint(x, y);
      if (p) ({ offsetNode: node, offset } = p);
    } else if (doc.caretRangeFromPoint) {
      const r = doc.caretRangeFromPoint(x, y);
      if (r) ({ startContainer: node, startOffset: offset } = r);
    }
    return node && editor.contains(node) ? offsetOf(node, offset) : null;
  };

  editor.addEventListener('dragstart', (e) => {
    const t = tokenOf(e.target);
    if (!t) {
      nativeDrag = true;
      return;
    }
    dragFrom = tokenOffset(t);
    e.dataTransfer?.setData('text/plain', t.dataset.char ?? '');
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
  });
  editor.addEventListener('dragover', (e) => {
    if (nativeDrag) return;
    // Taken whether it is a token moving or text arriving: the drop below handles both, so
    // the browser never inserts the dragged markup itself.
    e.preventDefault();
    if (dragFrom === null) return;
    box.classList.add('vl-symbol-field__box--dragging');
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
  });
  editor.addEventListener('dragend', endDrag);
  editor.addEventListener('drop', (e) => {
    if (nativeDrag) return;
    e.preventDefault();
    const from = dragFrom;
    endDrag();
    const at = pointOffset(e.clientX, e.clientY) ?? value.length;
    if (from === null) {
      const text = plain(e.dataTransfer?.getData('text/plain') ?? '');
      const edit = text ? insertText(value, at, at, text, max) : null;
      if (edit) commit(edit.value, edit.caret);
      return;
    }
    const cp = value.codePointAt(from);
    if (cp === undefined) return;
    const edit = moveSymbol(value, from, at);
    commit(edit.value, edit.caret);
    choose(String.fromCodePoint(cp));
  });

  /* ------------------------------------------------------------- the box */

  box.addEventListener('focusin', () => opts.onFocus?.());
  if (opts.onCommit) {
    // Read after the focus has settled: one editor taking over from the other is not leaving.
    box.addEventListener('focusout', () => queueMicrotask(() => { if (!hasFocus()) report(); }));
  }
  if (opts.isSample) {
    let entering = false;
    for (const target of [input, editor]) {
      target.addEventListener('mousedown', () => {
        entering = !hasFocus();
      });
      target.addEventListener('focus', () => {
        if (opts.isSample!()) selectAll();
      });
      // The click that enters the field would put the caret in it and drop the selection; the next
      // one may.
      target.addEventListener('mouseup', (e) => {
        if (entering && opts.isSample!() && !tokenOf(e.target)) e.preventDefault();
        entering = false;
      });
    }
  }
  function selectAll() {
    if (rich) window.getSelection()?.selectAllChildren(editor);
    else input.select();
  }
  function report() {
    if (value === committed) return;
    committed = value;
    opts.onCommit?.(value);
  }
  // The padding and the hint are part of the field: a press there focuses it.
  box.addEventListener('mousedown', (e) => {
    if (e.target !== box && e.target !== hint) return;
    e.preventDefault();
    focusAt(value.length);
  });
  // The label points at the input; while the token editor is showing, it focuses that instead.
  label?.addEventListener('click', (e) => {
    if (!rich) return;
    e.preventDefault();
    focusAt(caret.end);
  });

  /* --------------------------------------------------------------- handle */

  root.getValue = () => value;
  root.setValue = (next) => {
    if (next === value) return;
    const focused = hasFocus();
    const at = focused ? caretNow() : next.length;
    value = committed = next;
    composedFrom = null;
    steps?.reset(next);
    if (selected !== null && !value.includes(selected)) selected = null;
    caret = { start: snapOffset(value, at), end: snapOffset(value, at) };
    paint();
    if (focused) focusAt(at);
  };
  root.insertAtCaret = (text, keep = false) => {
    const clean = plain(text);
    const { start, end } = insertRange();
    const range = keep ? { start: Math.max(start, end), end: Math.max(start, end) } : { start, end };
    let edit = insertText(value, range.start, range.end, clean, max);
    if (!edit && opts.overwrite && range.start === range.end && value) {
      // Full: the character after the caret gives up its slot, or the last one at the end.
      const at = snapOffset(value, range.start);
      const after = Array.from(value.slice(at))[0];
      const before = Array.from(value.slice(0, at)).pop() ?? '';
      edit = after ? insertText(value, at, at + after.length, clean, max) : insertText(value, at - before.length, at, clean, max);
    }
    if (!edit) return false;
    commit(edit.value, edit.caret);
    if (!hasFocus()) report();
    if (isSymbolChar(clean)) choose(Array.from(value.slice(0, edit.caret)).pop()!);
    return true;
  };
  root.setHint = (text) => {
    hint.textContent = text;
    hint.hidden = !text;
  };
  root.setMaxLength = (n) => {
    max = n;
  };
  root.setSelected = (ch) => {
    selected = ch;
    markSelection();
  };
  root.repaint = () => {
    const focused = hasFocus();
    const at = focused ? caretNow() : caret.end;
    paint();
    if (focused) focusAt(at);
  };
  root.focus = () => {
    focusAt(rich ? caret.end : (input.selectionEnd ?? value.length));
    if (opts.isSample?.()) selectAll();
  };

  root.setHint(opts.hint ?? '');
  paint();
  return root;
}
