import { defineConfig } from 'vite';
import { readdirSync, existsSync, rmSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { leaveOutFonts } from '@vostok/fonts/vite';

// Our CSP-safe manifold rebuild (see packages/manifold-noeval/README.md).
const MANIFOLD_NOEVAL = resolve(__dirname, '../../packages/manifold-noeval');

// Pretty-print a file name for the gallery: "googlecalendar.svg" -> "Googlecalendar"
function pretty(file) {
  const base = file.replace(/\.svg$/i, '').replace(/[-_]+/g, ' ').trim();
  return base.charAt(0).toUpperCase() + base.slice(1);
}

// The brand icons the embedded build omits.
const TRADEMARKED_ICONS = new Set([
  'discord.svg', 'gmail.svg', 'google.svg', 'googlechrome.svg',
  'googledrive.svg', 'googlesheets.svg', 'instagram.svg',
  'twitch.svg', 'x.svg', 'youtube.svg'
]);

// The face the embedded build leaves out, to keep its package small: 7 MB of rarer Chinese
// characters. The common ones are in Noto Sans SC, which stays.
const EMBEDDED_LEAVES_OUT = ['source-han-sans-cn-light'];

// Lists public/icons/*.svg so the gallery updates whenever you drop new icons in, minus the
// brand icons the embedded build omits.
function iconsManifestPlugin(isMakerWorld) {
  const iconsDir = resolve(__dirname, 'public', 'icons');
  const list = () =>
    readdirSync(iconsDir)
      .filter((f) => /\.svg$/i.test(f))
      .filter((f) => !isMakerWorld || !TRADEMARKED_ICONS.has(f.toLowerCase()))
      .sort()
      .map((f) => ({ name: pretty(f), file: `icons/${f}` }));

  return {
    name: 'icons-manifest',
    configureServer(server) {
      // Live listing in dev: drop an SVG into public/icons and refresh.
      server.middlewares.use('/icons-manifest.json', (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(list()));
      });
    },
    generateBundle(_options, bundle) {
      // Static manifest for `npm run build`.
      this.emitFile({
        type: 'asset',
        fileName: 'icons-manifest.json',
        source: JSON.stringify(list()),
      });

      // In MakerWorld build mode, strip third-party trademarked SVG files from dist/
      if (isMakerWorld) {
        for (const fileName of Object.keys(bundle)) {
          const basename = fileName.split('/').pop()?.toLowerCase();
          if (basename && TRADEMARKED_ICONS.has(basename)) {
            delete bundle[fileName];
          }
        }
      }
    },
    closeBundle() {
      // Clean up public directory copy of trademarked icons in dist/icons/ when building for MakerWorld
      if (isMakerWorld) {
        const distIconsDir = resolve(__dirname, 'dist', 'icons');
        if (existsSync(distIconsDir)) {
          for (const file of readdirSync(distIconsDir)) {
            if (TRADEMARKED_ICONS.has(file.toLowerCase())) {
              try { rmSync(join(distIconsDir, file), { force: true }); } catch {}
            }
          }
        }
      }
    },
  };
}

// `virtual:makerlab` — the MakerLab integration seam. In the MakerWorld build
// (`vite --mode makerworld`) it resolves to the gitignored host glue. In every other build
// it resolves to an inline no-op stub, so the public site never depends on the host glue
// and builds fine without those gitignored files.
//
// `virtual:pro-pack` is the same seam for the paid features (src/pro/). Both the host glue and
// those sources are gitignored, so this indirection is what keeps `pnpm build` working
// in a fresh public clone: without it, mount.js's static `./pro/panel.js` import is an
// unresolved module and the build dies before the MAKERLAB dead-code pass ever runs.
function makerlabPlugin(enabled) {
  const VIRTUAL_ID = 'virtual:makerlab';
  const STUB_ID = '\0virtual:makerlab-stub';
  const PRO_ID = 'virtual:pro-pack';
  const PRO_STUB_ID = '\0virtual:pro-pack-stub';
  const gluePath = resolve(__dirname, 'src/makerlab/glue.js');
  const proPath = resolve(__dirname, 'src/pro/panel.js');
  return {
    name: 'makerlab',
    resolveId(id) {
      if (id === VIRTUAL_ID) return enabled ? gluePath : STUB_ID;
      // Only reach for the real panel when it is actually present: the MakerWorld build is
      // run from the full working tree, a public clone has no src/pro/ at all.
      if (id === PRO_ID) return enabled && existsSync(proPath) ? proPath : PRO_STUB_ID;
      return null;
    },
    load(id) {
      if (id === PRO_STUB_ID) {
        // Same shape as the real module so the call sites need no null checks. It is never
        // called in the public build (the branch is fenced behind MAKERLAB) — this exists so
        // the module graph resolves.
        return 'export function mountProFeatures() {\n'
          + '  return { refresh() {}, destroy() {}, goToSingle: () => true, async handleExport() { return false; } };\n'
          + '}\n'
          // No paid Updates entries in a build without the paid features.
          + 'export const PRO_CHANGELOG = [];\n';
      }
      if (id === STUB_ID) {
        return [
          'export const MAKERLAB = false;',
          'export const isEmbedded = () => false;',
          'export async function initMakerlab() { return null; }',
          'export const isReady = () => false;',
          'export const can = () => false;',
          'export async function sdkExport() { throw new Error("Not available in this build"); }',
          'export const isExportCancelled = () => false;',
          'export const needsUpdate = () => false;',
          'export async function sdkToast() {}',
          // Paid features are MakerWorld-only: the public build never mounts their UI (it is
          // fenced behind MAKERLAB), so these exist purely to keep the module shape identical
          // and are hard-locked. Nothing here can grant access.
          'export const PRO_PACK = "pro_pack";',
          'export const SELLER_PACK = "seller_pack";',
          'export const isUnlocked = () => false;',
          'export const paymentInfo = () => null;',
          'export const isUserCancelled = () => false;',
          'export async function ensureAccess() { return false; }',
          'export const formatPrice = () => "";',
          'export const currentPrice = () => null;',
        ].join('\n');
      }
      return null;
    },
    transformIndexHtml(html) {
      if (!enabled) return html;
      // The embedded build strips inline <script> blocks (those without a src). The only
      // one is the theme bootstrap; the ui-kit sidebar footer re-applies the saved/system
      // theme on mount, so nothing is lost. The external module <script src> is kept.
      let result = html.replace(/[ \t]*<script(?![^>]*\bsrc=)[^>]*>[\s\S]*?<\/script>\s*/gi, '\n');
      // Drop markup fenced by <!-- mw:strip:start --> … <!-- mw:strip:end -->: web-only
      // blocks that stay out of the MakerWorld build (the quality callout).
      // main.js also removes it at runtime, but stripping here avoids a flash before the
      // module loads and keeps the copy out of the shipped file.
      result = result.replace(/[ \t]*<!--\s*mw:strip:start[\s\S]*?mw:strip:end\s*-->\s*/gi, '\n');
      return result;
    },
  };
}

export default defineConfig(({ mode }) => ({
  // Relative asset URLs so the build works under any subpath (e.g. GitHub Pages
  // serves this app at /<repo-name>/, not at the domain root).
  base: './',
  plugins: [
    iconsManifestPlugin(mode === 'makerworld'),
    makerlabPlugin(mode === 'makerworld'),
    ...(mode === 'makerworld' ? [leaveOutFonts(EMBEDDED_LEAVES_OUT)] : []),
  ],
  /*
    Build-time feature flag, `false` in every mode. Code fenced with `if (__KEYCAP_ARTWORK__)`
    folds to `if (false)` and those branches drop out of the bundle.
  */
  define: { __KEYCAP_ARTWORK__: JSON.stringify(false) },
  server: { open: true },
  // manifold-3d ships its own WASM; let it load the asset directly instead of prebundling.
  optimizeDeps: { exclude: ['manifold-3d'] },
  // Swap manifold's RUNTIME for our -sDYNAMIC_EXECUTION=0 rebuild. The npm package stays
  // installed (it still provides the TypeScript types), but its glue calls `new Function()`
  // via Embind, which needs 'unsafe-eval' in the CSP.
  // See packages/manifold-noeval/README.md. Subpath rule must come first so
  // `manifold-3d/manifold.wasm?url` resolves to the vendored .wasm.
  resolve: {
    alias: [
      { find: /^manifold-3d\//, replacement: MANIFOLD_NOEVAL + '/' },
      { find: /^manifold-3d$/, replacement: MANIFOLD_NOEVAL + '/manifold.js' },
    ],
  },
}));
