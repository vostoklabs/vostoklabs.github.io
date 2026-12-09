#!/usr/bin/env node
/*
  ALLOW_CHROME=1 node scripts/render-box-onboarding.mjs [--only=<style>,...]

  Pre-renders the 10 guided-onboarding box previews as WebP sprite sheets in
  apps/box-generator/public/onboarding/<style>.webp so Step 1 opens instantaneously
  with silky-smooth turntable rotation and hover-to-open animation and zero runtime
  CPU/WebGL load.

  Layout of each sprite sheet (6 columns):
    - Frames 0..35  (rows 0..5): 36 closed turntable frames (every 10 deg)
    - Frames 36..47 (rows 6..7): 12 smooth open frames (for lidded styles only)
*/

import { mkdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launchChrome } from './lib/headless-chrome.mjs';
import { loadSharp } from './lib/sharp.mjs';

if (!process.env.ALLOW_CHROME) {
  console.error('BLOCKED: this starts a headless Chrome with software WebGL. Run it with ALLOW_CHROME=1.');
  process.exit(3);
}

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const APP = join(ROOT, 'apps', 'box-generator');
const OUT = join(APP, 'public', 'onboarding');

const FRAME_W = 180;
const FRAME_H = 150;
const COLS = 6;
const SPIN_COUNT = 36;
const OPEN_COUNT = 12;

const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');
const sharp = loadSharp(ROOT);
const { createServer } = await import(pathToFileURL(createRequire(join(APP, 'package.json')).resolve('vite')).href);

const HELPER_ID = '/__onboarding_helper.ts';
const HELPER_SRC = `
import { createViewer } from '@vostok/viewer';
import Module from 'manifold-3d';
import { buildBox } from '/src/geometry/build.ts';
import { defaultSettings } from '/src/state.ts';
import { BOX_STYLES, styleMeta } from '/src/geometry/spec.ts';
import { boxPartsAtT, styleTileDirection } from '/src/tiles.ts';
import { GUIDED_PALETTE } from '/src/onboarding.ts';

let wasmPromise = null;
let viewer = null;

export function getStyles() {
  return BOX_STYLES.map((s) => ({ id: s.id, hasLid: s.hasLid }));
}

export async function renderStyle(id, frameW, frameH, spinCount, openCount) {
  if (!wasmPromise) {
    wasmPromise = Module().then((w) => { w.setup(); return w; });
  }
  const wasm = await wasmPromise;
  if (!viewer) {
    viewer = createViewer(document.getElementById('host'), { alpha: true });
  }
  const m = styleMeta(id);
  const def = defaultSettings(id);
  const input = {
    style: id,
    dimMode: 'inside',
    length: def.length,
    width: def.width,
    height: def.height,
    baseHeight: def.baseHeight,
    lidHeight: def.lidHeight,
    wall: def.wall,
    cornerRadius: def.cornerRadius,
    fit: 'standard',
    cols: 1,
    rows: 1,
    dividerLayout: null,
    dividerHeightRatio: 0.9,
    floorScoop: true,
    grips: true,
    tread: true,
    badgeRecess: true,
    latchCount: 'auto',
    pose: 'closed',
    bodyColor: GUIDED_PALETTE.body,
    lidColor: m.hasLid ? GUIDED_PALETTE.lid : GUIDED_PALETTE.body,
    latchColor: GUIDED_PALETTE.latch,
    plateWidth: 256,
    plateDepth: 256,
    decoration: null,
    watermark: false,
    forExport: false,
  };
  const output = buildBox(wasm, input);
  const baseDir = styleTileDirection(id);
  const radius = Math.hypot(baseDir[0], baseDir[1]);
  const baseAng = Math.atan2(baseDir[1], baseDir[0]);
  const closedParts = boxPartsAtT(output, 0);
  const frames = [];
  for (let i = 0; i < spinCount; i++) {
    const a = baseAng + (i * 2 * Math.PI) / spinCount;
    const dir = [Math.cos(a) * radius, Math.sin(a) * radius, baseDir[2]];
    frames.push(viewer.renderThumbnail(frameW, closedParts, { direction: dir, height: frameH }));
  }
  if (m.hasLid) {
    for (let i = 1; i <= openCount; i++) {
      const t = i / openCount;
      frames.push(viewer.renderThumbnail(frameW, boxPartsAtT(output, t), { direction: baseDir, height: frameH }));
    }
  }
  return frames;
}
`;

const blankPage = {
  name: 'onboarding-render-page',
  resolveId(id) {
    if (id === HELPER_ID) return '\0' + HELPER_ID;
  },
  load(id) {
    if (id === '\0' + HELPER_ID) return HELPER_SRC;
  },
  configureServer(server) {
    server.middlewares.use('/__onboarding', (_req, res) => {
      res.setHeader('Content-Type', 'text/html');
      res.end('<!doctype html><meta charset="utf-8"><title>onboarding-render</title><div id="host" style="width:240px;height:200px"></div>');
    });
  },
};

const server = await createServer({
  root: APP,
  configFile: join(APP, 'vite.config.ts'),
  logLevel: 'warn',
  plugins: [blankPage],
  server: { port: 0, host: '127.0.0.1' },
});
await server.listen();
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
const chrome = await launchChrome({ width: 640, height: 480 });

try {
  await chrome.open(`${origin}/__onboarding`);
  const styles = await chrome.evaluate(`import('${HELPER_ID}').then((m) => m.getStyles())`);

  mkdirSync(OUT, { recursive: true });
  let totalBytes = 0;

  for (const s of styles) {
    if (only && !only.includes(s.id)) continue;
    const t0 = Date.now();
    const dataUrls = JSON.parse(
      await chrome.evaluate(`import('${HELPER_ID}').then((m) => m.renderStyle(${JSON.stringify(s.id)}, ${FRAME_W}, ${FRAME_H}, ${SPIN_COUNT}, ${OPEN_COUNT})).then((f) => JSON.stringify(f))`),
    );

    const rows = Math.ceil(dataUrls.length / COLS);
    const composites = dataUrls.map((url, idx) => ({
      input: Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'),
      left: (idx % COLS) * FRAME_W,
      top: Math.floor(idx / COLS) * FRAME_H,
    }));

    const outPath = join(OUT, `${s.id}.webp`);
    await sharp({
      create: {
        width: COLS * FRAME_W,
        height: rows * FRAME_H,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      },
    })
      .composite(composites)
      .webp({ quality: 82, alphaQuality: 90, effort: 5 })
      .toFile(outPath);

    const size = statSync(outPath).size;
    totalBytes += size;
    console.log(`  ${s.id.padEnd(20)} ${dataUrls.length} frames -> ${(size / 1024).toFixed(1)} KB (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  }

  console.log(`\nDone: ${(totalBytes / 1024).toFixed(1)} KB total across ${OUT}`);
} finally {
  await chrome.close();
  await server.close();
}
