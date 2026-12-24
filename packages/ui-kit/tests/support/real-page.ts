/*
  The page an app runs in under node, for scenarios run by `runInPage` (real-page.mjs): a document,
  the fonts package's fonts as files, a geometry worker that answers on this thread, and downloads
  that are kept instead of saved. Import it before the app.

  Unlike mounted.mjs, which records the kit's chrome, everything here is the kit as it ships, so a
  scenario presses the buttons and reads the words a customer does.
*/
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { installMiniDom, MiniElement, miniDocument } from './mini-dom';
import { FakeWorker, installWorker } from './worker';
import { encodeParamsToHash } from '../../src/components/preset-share';

const g = globalThis as Record<string, any>;

let root = resolve('.');
while (!existsSync(join(root, 'pnpm-workspace.yaml'))) root = dirname(root);
const FONTS = join(root, 'packages/fonts/src');

// What Vite does with the fonts package's `import.meta.glob`: each face's path, to its file.
g.__viteGlob = (patterns: string | string[]) => {
  const found: Record<string, string> = {};
  for (const pattern of [patterns].flat()) {
    const [, dir, ext] = /^(.*)\/[^/]*(\.\w+)$/.exec(pattern)!;
    if (!dir!.startsWith('./fonts')) continue;
    for (const f of readdirSync(join(FONTS, dir!))) if (f.endsWith(ext!)) found[`${dir}/${f}`] = join(FONTS, dir!, f);
  }
  return found;
};
g.fetch = async (file: string) => {
  const b = readFileSync(file);
  return { ok: true, status: 200, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) };
};

installMiniDom();
installWorker();
g.window.location = g.location = { hash: '', search: '' };
g.window.requestAnimationFrame = g.requestAnimationFrame = () => 0;
g.cancelAnimationFrame = () => {};
g.MutationObserver = g.ResizeObserver = g.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
g.navigator ??= {};
(miniDocument as any).getElementById ??= (id: string) => miniDocument.body.querySelector(`#${id}`);

/* ------------------------------------------------------------ the worker */

/** Every request the app's worker was sent, oldest first. */
export const asked: any[] = [];
/** The next this-many builds fail, as a kernel that gave up does. */
export const failing = { next: 0 };

/** Answer the app's worker requests (`workerClient`) with `build`, a moment later. */
export function answerWith(build: (request: any) => unknown): void {
  FakeWorker.onPost = (worker, { __vlId, ...request }) => {
    asked.push(request);
    setTimeout(() => {
      if (failing.next > 0) {
        failing.next--;
        worker.reply({ __vlId, ok: false, message: 'the kernel gave up' });
      } else worker.reply({ __vlId, ok: true, value: build(request) });
    }, 1);
  };
}

/* ------------------------------------------------------------ downloads */

/** What was downloaded, oldest first. */
export const files: { name: string; bytes: Uint8Array }[] = [];
const blobs = new Map<string, Blob>();
let made = 0;
g.URL.createObjectURL = (b: Blob) => {
  const url = `blob:${made++}`;
  blobs.set(url, b);
  return url;
};
g.URL.revokeObjectURL = () => {};
(MiniElement.prototype as any).click = function (this: any) {
  const name = this.download ?? this.getAttribute?.('download');
  const blob = blobs.get(this.href ?? this.getAttribute?.('href'));
  if (this.tagName?.toLowerCase() === 'a' && name && blob) {
    void blob.arrayBuffer().then((b) => files.push({ name, bytes: new Uint8Array(b) }));
  } else this.dispatchEvent({ type: 'click' });
};
// A <select>'s options, which the stand-in document keeps as plain children.
if (!('options' in MiniElement.prototype)) {
  Object.defineProperty(MiniElement.prototype, 'options', {
    get(this: any) {
      return [...this.querySelectorAll('option')].map((o: any) => ({ value: o.value || o.getAttribute('value') }));
    },
  });
}
(MiniElement.prototype as any).setSelectionRange ??= function (this: any, a: number, b: number) {
  this.selectionStart = a;
  this.selectionEnd = b;
};

/* ------------------------------------------------------------ the customer */

export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** `ms`, for the app's own short waits to pass, and then until no build is under way: the busy chip
 *  is down. A fixed wait alone is a guess, and a busy machine takes longer. */
export async function settled(ms: number) {
  const stop = Date.now() + 60_000;
  await wait(ms);
  while (all('.vl-busy').some((chip) => !chip.hidden) && Date.now() < stop) {
    while (all('.vl-busy').some((chip) => !chip.hidden) && Date.now() < stop) await wait(25);
    // What a finished build sets off waits its own moment too.
    await wait(ms);
  }
}
export const body = () => miniDocument.body as any;

/** Put settings in the address, as a share link does, or take them out. */
export function setHash(settings: Record<string, unknown> | null) {
  g.window.location.hash = settings ? encodeParamsToHash(settings) : '';
}

export const all = (sel: string): any[] => [...body().querySelectorAll(sel)];
const named = (sel: string, label: string) => {
  const found = all(sel).find((e) => e.textContent.startsWith(label));
  if (!found) throw new Error(`nothing on the page is called "${label}" (${sel})`);
  return found;
};
/** A slider's track, by its label. */
export const slider = (label: string) => named('.vl-slider-row', label).querySelector('.vl-slider');
/** A field's input or dropdown, by its label. */
export const field = (label: string) => named('.vl-field', label).querySelector('input, select');
/** Press a button by its word, or by how its accessible name starts. */
export function press(label: string) {
  const buttons = all('button');
  const button = buttons.find((b) => b.textContent.trim() === label)
    ?? buttons.find((b) => b.getAttribute('aria-label')?.startsWith(label));
  if (!button) throw new Error(`no button is called "${label}"`);
  button.click();
}
export function drag(label: string, value: number) {
  slider(label).value = String(value);
  slider(label).dispatchEvent({ type: 'input' });
}
export function type(label: string, value: string) {
  field(label).value = value;
  field(label).dispatchEvent({ type: 'input' });
}
/** Hand a project file to Load. */
export function load(project: unknown) {
  const input = all('input').find((i) => i.getAttribute('type') === 'file' && /json/.test(i.getAttribute('accept') ?? ''));
  input.files = [new File([JSON.stringify(project)], 'p.json')];
  input.dispatchEvent({ type: 'change' });
}
/** Every toast on screen, and the status line. */
export const said = () => all('.vl-toast').map((t) => t.textContent).join(' | ');
export const status = () => all('.vl-stage-status')[0].textContent as string;

/* ------------------------------------------------------------ the score */

let pass = 0;
const fails: string[] = [];
export function check(name: string, ok: boolean, detail: unknown = '') {
  if (ok) pass++;
  else fails.push(name);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || detail === '' ? '' : ` (${JSON.stringify(detail)})`}`);
}
export function finish(): never {
  console.log(`\n${pass} passed, ${fails.length} failed`);
  process.exit(fails.length ? 1 : 0);
}
