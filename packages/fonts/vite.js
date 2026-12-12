// Build-time helpers for the apps that bundle this package, loaded by Node from an app's
// vite.config.ts (`import { keepOnlyFonts } from '@vostok/fonts/vite'`). Plain JavaScript,
// because Vite hands a config's bare imports to Node as they are. They rewrite this package's
// own files on their way into a build, so they live beside them.
import { existsSync } from 'node:fs';
import { FONTS } from '@vostok/fonts/registry';

/** The glob in src/index.ts, as written there: the TrueType faces and the OpenType ones. */
const GLOB = "['./fonts/*.ttf', './fonts/*.otf']";

/** The file a face is in: its .otf when it has one (a face shipped as its maker released it),
 *  else its .ttf. */
const fileOf = (id) => (existsSync(new URL(`./src/fonts/${id}.otf`, import.meta.url)) ? `${id}.otf` : `${id}.ttf`);

/** Faces with no rule in fonts.css: each is declared from its own file once that has loaded
 *  (`FontChoice.preview`), so a build keeping one finds no rule for it, rightly. */
const declaredOnLoad = new Set(FONTS.filter((f) => f.preview).map((f) => f.id));

/** Keep only the named fonts in a build.
 *
 *  `@vostok/fonts` ships every face and hands them out two ways: an eager
 *  `import.meta.glob` of `./fonts/*.ttf` and `*.otf` (the URL map `getFont` reads) and one
 *  `@font-face` rule per face in `fonts.css` (the HTML previews). Offline,
 *  `assetsInlineLimit` is Infinity — so BOTH become base64 and 25 MB of TTF lands
 *  in the page twice. The carabiner uses exactly one face and its first offline
 *  build came out at 67 MB, of which 66 were fonts it never names.
 *
 *  An app with a font picker keeps them all and simply does not call this. An app
 *  that puts one fixed face on the model names it and gets a page 30x smaller. An
 *  app whose build has a size budget names the faces it offers, as the fold-up box
 *  does in its normal build too.
 *
 *  Both rewrites run at `enforce: 'pre'`, ahead of `vite:import-glob` and
 *  `vite:css`, so the dropped files are never resolved, never read, never inlined.
 *
 *  `opts.css: false` for an app that does NOT import `@vostok/fonts/fonts.css` at all.
 *  There are two independent copies of every face in play — the `@font-face` rules and
 *  the glob's asset URLs — and offline BOTH become base64, so an app that needs a face in
 *  the DOM as well as in the geometry pays for it twice. The fold-up box injects its own
 *  `@font-face` rules from `getFontUrl` instead, which is one copy for both jobs and 1.4
 *  MB off its single-file page. Then fonts.css is legitimately absent from the graph, and
 *  the guard below has to be told so rather than failing the build.
 */
export function keepOnlyFonts(keep, opts = {}) {
  const wanted = [...new Set(keep)];
  const wantCss = opts.css !== false;
  if (!wanted.length) throw new Error('keepOnlyFonts: no fonts named');
  const norm = (id) => id.replace(/\\/g, '/').split('?')[0];
  let hitIndex = false;
  let hitCss = false;

  return {
    name: 'vostok:keep-only-fonts',
    enforce: 'pre',

    transform(code, id) {
      const p = norm(id);

      // The URL map. Narrow the glob rather than filtering what it returned: by then
      // it has already emitted an asset for every file it named.
      if (p.endsWith('packages/fonts/src/index.ts')) {
        if (!code.includes(GLOB)) {
          throw new Error(`keepOnlyFonts: ${GLOB} is not in fonts/src/index.ts — the glob moved`);
        }
        hitIndex = true;
        return code.replace(GLOB, JSON.stringify(wanted.map((f) => `./fonts/${fileOf(f)}`)));
      }

      // The @font-face rules — one per line, family `VL-<id>`.
      if (p.endsWith('packages/fonts/src/fonts.css')) {
        const seen = new Set();
        const out = code.replace(/@font-face\s*\{[^}]*\}/g, (block) => {
          const fam = /font-family:\s*VL-([\w-]+)/.exec(block)?.[1];
          if (!fam) return block;
          if (!wanted.includes(fam)) return '';
          seen.add(fam);
          return block;
        });
        const missing = wanted.filter((f) => !seen.has(f) && !declaredOnLoad.has(f));
        if (missing.length) throw new Error(`keepOnlyFonts: no @font-face for ${missing.join(', ')}`);
        hitCss = true;
        return out;
      }
      return null;
    },

    // The failure mode this guards is a rewrite that silently never fires: the build
    // succeeds, nothing complains, and the page is 67 MB again.
    buildEnd() {
      if (!hitIndex) throw new Error('keepOnlyFonts: fonts/src/index.ts was never transformed');
      if (wantCss && !hitCss) throw new Error('keepOnlyFonts: fonts.css was never transformed');
      // The other way round is just as bad, and only reachable by declaring `css: false`
      // and then importing the stylesheet anyway: the narrowing WOULD have fired, so the
      // page is correct but every face is in it twice and nothing says so.
      if (!wantCss && hitCss) {
        throw new Error('keepOnlyFonts: css: false, but fonts.css is in the graph — every face is inlined twice');
      }
    },
  };
}

/** The line in src/index.ts that `leaveOutFonts` rewrites, as written there. */
const LEFT_OUT_LINE = 'const LEFT_OUT: readonly string[] = [];';

/** Leave the named faces out of a build that keeps the rest of the library.
 *
 *  The opposite of `keepOnlyFonts`, for an app with a font picker whose package has to stay
 *  small: the clicker's MakerLab build keeps a choice of faces rather than the whole library.
 *  Unlike `keepOnlyFonts` it leaves every file it does not name, the symbol font included, and
 *  the pickers keep working off `FONTS`. Three rewrites, at `enforce: 'pre'` like
 *  `keepOnlyFonts`: the glob in src/index.ts gains a negative pattern per face, so the file is
 *  never emitted; its `@font-face` rule, if it has one, leaves fonts.css; and `LEFT_OUT` in
 *  src/index.ts names it, so `FONTS` and `fallbackFaces` stop offering a face whose file is not
 *  there (offered, it would load nothing and the text would come out as "?").
 */
export function leaveOutFonts(drop) {
  const ids = [...new Set(drop)];
  if (!ids.length) throw new Error('leaveOutFonts: no fonts named');
  const unknown = ids.filter((id) => !FONTS.some((f) => f.id === id));
  if (unknown.length) throw new Error(`leaveOutFonts: not in the library: ${unknown.join(', ')}`);
  const norm = (id) => id.replace(/\\/g, '/').split('?')[0];
  let hitIndex = false;

  return {
    name: 'vostok:leave-out-fonts',
    enforce: 'pre',

    transform(code, id) {
      const p = norm(id);
      if (p.endsWith('packages/fonts/src/index.ts')) {
        if (!code.includes(GLOB)) throw new Error(`leaveOutFonts: ${GLOB} is not in fonts/src/index.ts — the glob moved`);
        if (!code.includes(LEFT_OUT_LINE)) throw new Error(`leaveOutFonts: "${LEFT_OUT_LINE}" is not in fonts/src/index.ts`);
        hitIndex = true;
        const glob = JSON.stringify(['./fonts/*.ttf', './fonts/*.otf', ...ids.map((f) => `!./fonts/${fileOf(f)}`)]);
        return code
          .replace(GLOB, glob)
          .replace(LEFT_OUT_LINE, `const LEFT_OUT: readonly string[] = ${JSON.stringify(ids)};`);
      }
      if (p.endsWith('packages/fonts/src/fonts.css')) {
        return code.replace(/@font-face\s*\{[^}]*\}/g, (block) => {
          const fam = /font-family:\s*VL-([\w-]+)/.exec(block)?.[1];
          return fam && ids.includes(fam) ? '' : block;
        });
      }
      return null;
    },

    buildEnd() {
      if (!hitIndex) throw new Error('leaveOutFonts: fonts/src/index.ts was never transformed');
    },
  };
}

/** Every face ONCE in a single-file offline build that keeps the whole library (an app whose
 *  font picker offers every face). Left to the shared offline overrides, each face lands in the
 *  page TWICE: once as the glob's `?url` import (inlined as base64 for `getFont`), once inside
 *  the `@font-face` rules of `fonts.css` (inlined again for the HTML previews). So, with this
 *  plugin and `assetsInlineLimit: (file) => !isLibraryFont(file)`:
 *
 *  - the `.ttf` files under `packages/fonts/src/fonts/` are NOT inlined: they are emitted as
 *    files, and `scripts/offline.mjs` folds each into its asset map exactly once, where the
 *    prelude's `fetch` hook serves them to `getFont`;
 *  - `fonts.css` is emptied at build time, and the prelude re-creates its `@font-face` rules
 *    at runtime from the same map (family `VL-<file stem>`, this package's own convention).
 *
 *  Only for an app that imports `fonts.css`: one that declares its faces with
 *  `installFontFaces` points them at the emitted paths, which the prelude does not serve.
 *
 *  An app's stylesheet may bring `fonts.css` in with `@import` instead of a script import. Vite
 *  inlines an `@import` itself and never shows the imported file to a plugin, so the `@import`
 *  is taken out of the stylesheet here, before Vite reads it. */
export function fontsOnce() {
  let hitCss = false;
  const norm = (id) => id.replace(/\\/g, '/').split('?')[0];
  return {
    name: 'vostok:fonts-once',
    enforce: 'pre',
    transform(code, id) {
      const file = norm(id);
      if (file.endsWith('.css') && !file.endsWith('packages/fonts/src/fonts.css')) {
        const out = code.replace(FONTS_CSS_IMPORT, '/* fonts.css: its @font-face rules come from the offline prelude */');
        if (out === code) return null;
        hitCss = true;
        return out;
      }
      if (!file.endsWith('packages/fonts/src/fonts.css')) return null;
      if (!/@font-face/.test(code)) throw new Error('fonts-once: fonts.css has no @font-face rules — the file moved?');
      hitCss = true;
      return '/* @font-face rules are injected at runtime by the offline prelude (scripts/offline.mjs) */\n';
    },
    buildEnd() {
      if (!hitCss) throw new Error('fonts-once: fonts.css was never transformed — every face would be in the page twice');
    },
  };
}

/** `@import '@vostok/fonts/fonts.css';` in a stylesheet, quoted or as `url(...)`. */
const FONTS_CSS_IMPORT = /@import\s+(?:url\(\s*)?(['"])@vostok\/fonts\/fonts\.css\1\s*\)?[^;]*;/g;

/** A face of the library: what `fontsOnce()` leaves out of `assetsInlineLimit`. The .ttf faces
 *  and the .otf one shipped as its maker released it: the .otf has no rule in fonts.css and gets
 *  none from the prelude either, the package declares it from its own bytes once getFont has
 *  loaded it, as it does online. */
export const isLibraryFont = (file) => /[\\/]packages[\\/]fonts[\\/]src[\\/]fonts[\\/][^\\/]+\.(?:ttf|otf)$/.test(file);
