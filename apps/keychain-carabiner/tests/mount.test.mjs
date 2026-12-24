/* The real generator, driven in node: node tests/mount.test.mjs. The scenarios are in mount.scenarios.ts. */
import { runInPage } from '../../../packages/ui-kit/tests/support/real-page.mjs';

await runInPage(new URL('./mount.scenarios.ts', import.meta.url), {
  replace: { '@vostok/viewer': new URL('./viewer.stand-in.ts', import.meta.url) },
});
