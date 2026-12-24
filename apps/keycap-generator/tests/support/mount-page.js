/*
  The page the keycap generator runs in, for a node test of the real mount(): the kit's stand-in
  document, taught what the template and the browser's own controls need, and handles to press what
  a customer presses.

    const page = openPage(mount);
    await page.load({ profile: 'low-profile', ... });
    const { name, data } = await page.download();

  Bundled by mount.test.mjs with the app; the files on disk (public/) and what the exports hand
  over come from app-bundle.mjs.
*/
import { installMiniDom, MiniElement, MiniText, miniDocument, mediaQueries } from '../../../../packages/ui-kit/tests/support/mini-dom';

const g = globalThis;
installMiniDom();
g.__viteGlob = () => ({}); // the shared font library's files: none, the keycap's own faces are enough

// ------------------------------------------------------------------ what node has not got
g.requestAnimationFrame = g.window.requestAnimationFrame = (fn) => setTimeout(() => fn(Date.now()), 15);
g.cancelAnimationFrame = g.window.cancelAnimationFrame = (id) => clearTimeout(id);
g.MutationObserver = g.ResizeObserver = g.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
g.Event = g.CustomEvent = class { constructor(type, init) { Object.assign(this, init, { type }); } };
g.devicePixelRatio = 1;
g.window.location = g.location = { hash: '', search: '', href: 'http://localhost/' };
g.FontFace = class { load() { return Promise.resolve(this); } };
miniDocument.fonts = { add() {}, delete() {}, ready: Promise.resolve() };

const proto = MiniElement.prototype;
proto.getRootNode = () => miniDocument;
proto.setPointerCapture = proto.releasePointerCapture = () => {};
proto.animate = () => ({ finished: Promise.resolve(), cancel() {} });
proto.scrollIntoView = proto.scrollTo = () => {};
// A fragment gives its children, not itself.
miniDocument.createDocumentFragment = () => new MiniElement('#fragment');
const appendNodes = proto.append;
proto.append = function (...nodes) {
  appendNodes.apply(this, nodes.flatMap((n) => (n.localName === '#fragment' ? [...n.childNodes] : [n])));
};
proto.after = function (...nodes) {
  for (const n of nodes) this.parentNode.insertBefore(n, this.parentNode.childNodes[this.parentNode.childNodes.indexOf(this) + 1] ?? null);
};
proto.before = function (...nodes) { for (const n of nodes) this.parentNode.insertBefore(n, this); };

/* The two controls whose own rules decide what a loaded project comes out as: a slider keeps its
   value inside its limits, also when the limits move, and a dropdown takes only a value it lists. */
const mirror = (node, name) => Object.defineProperty(node, name, {
  get: () => node.getAttribute(name) ?? '',
  set: (v) => node.setAttribute(name, v),
});
function likeBrowser(node) {
  let value = '';
  if (node.localName === 'input') {
    for (const name of ['min', 'max', 'step']) mirror(node, name);
    const limited = () => {
      if (node.type !== 'range') return value;
      const min = parseFloat(node.min || 0), max = parseFloat(node.max || 100);
      const v = parseFloat(value);
      return String(Math.max(min, Math.min(max, Number.isFinite(v) ? v : (min + max) / 2)));
    };
    const set = node.setAttribute;
    node.setAttribute = function (k, v) {
      set.call(this, k, v);
      if (k === 'value') value = String(v);
      if ((k === 'min' || k === 'max') && value !== '') value = limited();
    };
    Object.defineProperty(node, 'value', { get: limited, set: (v) => { value = String(v); value = limited(); } });
  }
  if (node.localName === 'select') {
    const options = () => node.querySelectorAll('option');
    const valueOf = (o) => o.getAttribute('value') ?? (o.value || o.textContent);
    let picked = null;
    const chosen = () => options().find((o) => o === picked) ?? options().find((o) => o.selected) ?? options()[0];
    Object.defineProperty(node, 'options', { get: options });
    Object.defineProperty(node, 'value', {
      get: () => (chosen() ? valueOf(chosen()) : ''),
      set: (v) => { const o = options().find((x) => valueOf(x) === String(v)); if (o) { for (const x of options()) x.selected = false; picked = o; } },
    });
  }
  return node;
}
miniDocument.createElement = (tag) => likeBrowser(new MiniElement(tag));

/** Markup into nodes, as innerHTML does: enough HTML for the app's own template. */
function parseInto(parent, markup) {
  const open = [parent];
  for (const [, comment, close, tag, attrs, text] of markup.matchAll(/(<!--[\s\S]*?-->)|<\/([\w-]+)>|<([\w-]+)((?:"[^"]*"|[^>])*)>|([^<]+)/g)) {
    const top = open[open.length - 1];
    if (comment) continue;
    if (close) open.pop();
    else if (text) top.append(new MiniText(text));
    else {
      const node = miniDocument.createElement(tag);
      for (const [, name, , value = ''] of attrs.matchAll(/([\w-]+)(="([^"]*)")?/g)) {
        node.setAttribute(name, value);
        if (name === 'checked') node.checked = true;
      }
      top.append(node);
      if (!/^(input|img|br|hr)$/.test(tag) && !attrs.trim().endsWith('/')) open.push(node);
    }
  }
}

// -------------------------------------------------------------------------- the page itself
export const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
/** Wait for something to be so. */
export async function until(is, what) {
  for (const tooLong = Date.now() + 120000; !is(); await wait(5)) if (Date.now() > tooLong) throw new Error(`never happened: ${what}`);
}
/** Files stop arriving until the returned function is called. */
export function holdFiles() {
  const { fetch } = g;
  let release;
  const gate = new Promise((r) => { release = r; });
  g.fetch = async (...args) => { await gate; return fetch(...args); };
  return () => { g.fetch = fetch; release(); };
}

/** The camera as last drawn from, rounded: where it is and what it looks at. */
export async function camera() {
  await wait(40);
  const { camera: c } = g.__drawn;
  return [...c.position.toArray(), ...c.quaternion.toArray()].map((v) => Math.round(v * 1e3) / 1e3).join(' ');
}
export const setPhone = (on) => { for (const [q, mq] of mediaQueries) if (/900px/.test(q)) mq.set(on); };

export function openPage(mount, host) {
  const container = miniDocument.createElement('div');
  miniDocument.body.append(container);
  // The template is the one piece of markup that has to become nodes.
  Object.defineProperty(container, 'innerHTML', { set: (v) => parseInto(container, v) });
  const unmount = mount(container, host);
  // In this page first: a test can have had another one open. On <body> are the dialogs, the toasts
  // and a phone's settings.
  const all = (selector) => [...new Set([...container.querySelectorAll(selector), ...miniDocument.body.querySelectorAll(selector)])];
  const page = {
    container,
    unmount,
    find: (selector) => all(selector)[0] ?? null,
    all,
    /** The first button showing (or named) this. */
    button: (label) => all('button').find((b) => b.textContent.trim() === label || b.getAttribute('aria-label') === label) ?? null,
    /** Can the customer get to it: neither it nor anything around it hidden? A settings category
     *  that is not the open one counts, since its button opens it. */
    shows(node) {
      for (let n = node; n; n = n.parentNode) {
        if (n === miniDocument.body) return true;
        if (n.hidden && !n.classList.contains('vl-settings-rail__panel')) return false;
      }
      return false;
    },
    status: () => page.find('.vl-stage-status')?.textContent ?? '',
    toasts: () => all('.vl-toast').map((t) => t.textContent),
    /** Nothing loading, carving or saying it is ("…"). */
    idle: () => !page.shows(page.find('.vl-busy')) && !page.find('#unitSelect').disabled && !page.status().endsWith('…'),
    /** Wait until the app is idle and stays so for longer than its longest timer (a step of undo is
     *  taken half a second after the last carve), however slow the computer is. */
    async settle() {
      const tooLong = Date.now() + 120000;
      for (let quiet = 0; quiet < 20; quiet = page.idle() ? quiet + 1 : 0) {
        if (Date.now() > tooLong) throw new Error(`never settled: ${page.status()}`);
        await wait(50);
      }
    },
    /** A slider by its label, for the kit's rows that have no id. */
    slider: (label) => all('input[type="range"]').find((n) => page.find(`#${n.getAttribute('aria-labelledby')}`)?.textContent.trim() === label) ?? null,
    input(where, value) {
      const node = typeof where === 'string' ? page.find(where) : where;
      node.value = String(value);
      node.dispatchEvent({ type: 'input' });
      node.dispatchEvent({ type: 'change' });
    },
    /** Open a project file. `settled: false` hands back at once, with the cap still on its way. */
    async load(project, { settled = true } = {}) {
      const node = page.find('.vl-sidebar-footer input[type="file"]') ?? all('input[type="file"]').find((n) => /json/.test(n.getAttribute('accept') ?? ''));
      node.files = [new File([typeof project === 'string' ? project : JSON.stringify(project)], 'keycap-project.json')];
      node.dispatchEvent({ type: 'change' });
      if (settled) await page.settle();
      else await wait(1);
    },
    /** What Save writes. */
    async save() {
      const before = (g.__downloads ??= []).length;
      page.button('Save').click();
      await wait(5);
      return JSON.parse(String(g.__downloads.splice(before)[0].data));
    },
    /** Press Download and wait for the file. */
    async download(button = page.find('.vl-export .vl-btn--primary')) {
      const before = (g.__downloads ??= []).length;
      button.click();
      for (const tooLong = Date.now() + 60000; g.__downloads.length === before && Date.now() < tooLong;) await wait(25);
      return g.__downloads.splice(before)[0] ?? null;
    },
  };
  return page;
}
