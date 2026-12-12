/*
  pnpm --filter @vostok/fonts test

  fontsOnce (vite.js) keeps every face once in a single-file offline build: fonts.css is emptied
  and the offline prelude declares the faces instead. What this guards:
   - fonts.css itself is emptied, and a fonts.css with no rules (moved, renamed) fails the build;
   - an app stylesheet that brings fonts.css in with @import loses that @import and nothing else,
     because Vite would inline it without ever showing fonts.css to the plugin;
   - every other stylesheet and script is left alone;
   - a build that never met fonts.css by either road fails, rather than carry every face twice.
*/
import { readFileSync } from 'node:fs';
import { fontsOnce } from '../vite.js';

let failed = 0;
const ok = (cond, msg) => {
  if (!cond) {
    failed++;
    console.error(`  FAIL  ${msg}`);
  }
};
const throws = (fn, re, msg) => {
  try {
    fn();
    ok(false, `${msg}: did not throw`);
  } catch (e) {
    ok(re.test(e.message), `${msg}: ${e.message}`);
  }
};

const css = readFileSync(new URL('../src/fonts.css', import.meta.url), 'utf8');
const CSS = 'C:\\repo\\packages\\fonts\\src\\fonts.css';

// fonts.css itself, imported from a script.
const fromScript = fontsOnce();
const emptied = fromScript.transform(css, CSS);
const RULE = /@font-face\s*\{/;
ok(RULE.test(css) && !RULE.test(emptied), 'fonts.css: every rule taken out');
throws(() => fontsOnce().transform('/* nothing */', CSS), /no @font-face rules/, 'fonts.css with no rules');
fromScript.buildEnd();

// An app stylesheet that @imports it, in each way it can be written.
for (const line of [
  "@import '@vostok/fonts/fonts.css';",
  '@import "@vostok/fonts/fonts.css";',
  "@import url('@vostok/fonts/fonts.css');",
  '@import url("@vostok/fonts/fonts.css") layer(fonts);',
]) {
  const plugin = fontsOnce();
  const style = `${line}\n@import '@vostok/plates/plates.css';\n.app { color: red; }\n`;
  const out = plugin.transform(style, '/repo/apps/magnet-generator/src/style.css?direct');
  ok(typeof out === 'string' && !out.includes('@vostok/fonts/fonts.css'), `@import taken out: ${line}`);
  ok(out?.includes("@import '@vostok/plates/plates.css';") && out?.includes('.app { color: red; }'), `the rest kept: ${line}`);
  plugin.buildEnd();
}

// Anything else is not touched, and a build that never met fonts.css fails.
const other = fontsOnce();
ok(other.transform(".app { font-family: 'VL-anton'; }", '/repo/apps/x/src/style.css') === null, 'another stylesheet: untouched');
ok(other.transform("import '@vostok/fonts/fonts.css';", '/repo/apps/x/src/main.ts') === null, 'a script: untouched (its import reaches fonts.css itself)');
ok(other.transform("/* see @vostok/fonts/fonts.css */\n.a {}", '/repo/apps/x/src/style.css') === null, 'a comment naming it: untouched');
throws(() => other.buildEnd(), /never transformed/, 'fonts.css never met');

if (failed) {
  console.error(`fonts-once: ${failed} failed`);
  process.exit(1);
}
console.log('fonts-once: all passed');
