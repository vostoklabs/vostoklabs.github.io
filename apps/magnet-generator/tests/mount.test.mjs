/* The real app, driven in node: node tests/mount.test.mjs. The scenarios are in mount.scenarios.ts. */
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { runInPage } from '../../../packages/ui-kit/tests/support/real-page.mjs';

const here = (file) => new URL(file, import.meta.url);
// The document has no SVG parser of its own; the tracing package's is the one node tests use.
const xml = createRequire(here('../../../packages/trace/package.json')).resolve('@xmldom/xmldom');

await runInPage(here('./mount.scenarios.ts'), {
  replace: {
    '@vostok/viewer': here('./viewer.stand-in.ts'),
    '@vostok/viewer/markers': here('./viewer.stand-in.ts'),
    // Pictures are decoded by the browser. Here they are drawn by hand.
    './decode': here('./pictures.stand-in.ts'),
    '@xmldom/xmldom': pathToFileURL(xml),
  },
});
