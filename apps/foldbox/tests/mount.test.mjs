/*
  The real mount(), driven in node: what reaches the controls, the box and the file when settings
  come from a control, a project file, undo or Reset. Once for each build the app has: the full
  one, the print-only one, and the one for MakerLab with a host that answers.

    node tests/mount.test.mjs [full|print|makerlab]

  Everything runs as it ships except the 3D view and the MakerLab host, whose stand-ins are beside
  this file. The scenarios are in mount.scenarios.ts.
*/
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { runInPage } from '../../../packages/ui-kit/tests/support/real-page.mjs';

const build = process.argv[2];
if (build) {
  process.env.FOLDBOX_BUILD = build;
  await runInPage(new URL('./mount.scenarios.ts', import.meta.url), {
    replace: {
      '@vostok/viewer': new URL('./viewer.stand-in.ts', import.meta.url),
      // The seams vite.config.ts fills: the cut exporter, and the MakerLab host.
      'virtual:cut-pack': new URL('../src/export/cutPack.ts', import.meta.url),
      'virtual:makerlab': new URL('./makerlab.stand-in.ts', import.meta.url),
    },
  });
} else {
  let failed = false;
  for (const name of ['full', 'print', 'makerlab']) {
    console.log(`\n${name}`);
    failed = spawnSync(process.execPath, [fileURLToPath(import.meta.url), name], { stdio: 'inherit' }).status !== 0 || failed;
  }
  process.exit(failed ? 1 : 0);
}
