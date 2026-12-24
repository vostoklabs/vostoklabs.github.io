/*
  What this app needs of the page beyond the kit's (packages/ui-kit/tests/support/real-page.ts):
  the build being tested, an XML reader for SVG logos, font faces, and a dropdown whose value is
  one of its options, as a browser's is. Import it before the app.
*/
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import '../../../packages/ui-kit/tests/support/real-page';
import { miniDocument } from '../../../packages/ui-kit/tests/support/mini-dom';

/** Which build this is: `full`, `print` or `makerlab`. */
export const BUILD = process.env.FOLDBOX_BUILD ?? 'full';

const g = globalThis as Record<string, any>;
// The flag vite.config.ts sets when it builds.
g.__FOLDBOX_CUT__ = BUILD !== 'print';

const xmldom = createRequire(resolve('../../packages/trace/package.json'))('@xmldom/xmldom');
g.DOMParser = xmldom.DOMParser;
g.XMLSerializer = xmldom.XMLSerializer;
g.FontFace = class { load() { return Promise.resolve(this); } };
(miniDocument as any).fonts ??= { add() {}, delete() {} };
// The stand-in document fills in an event's target, which node's own Event will not have written.
g.Event = class { constructor(public type: string) {} };

const picked = new WeakMap<object, string>();
const make = miniDocument.createElement.bind(miniDocument);
miniDocument.createElement = ((tag: string) => {
  const node = make(tag) as any;
  if (tag === 'select') {
    const options = (): any[] => [...node.querySelectorAll('option')];
    Object.defineProperty(node, 'value', {
      get() {
        const values = options().map((o) => o.getAttribute('value'));
        const now = picked.get(node) ?? options().find((o) => o.selected)?.getAttribute('value');
        return values.includes(now) ? now : values[0] ?? '';
      },
      set: (v: string) => void picked.set(node, v),
    });
  }
  return node;
}) as typeof miniDocument.createElement;

