/*
  The real mount(), driven in node: what reaches the controls and the exported model when settings
  come from a project file, a share link, a desktop host or undo.

    node tests/mount.test.mjs

  Everything runs as it ships except the WebGL viewer. The scenarios are in mount.scenarios.ts.
*/
import { runInPage } from '../../../packages/ui-kit/tests/support/real-page.mjs';

await runInPage(new URL('./mount.scenarios.ts', import.meta.url));
