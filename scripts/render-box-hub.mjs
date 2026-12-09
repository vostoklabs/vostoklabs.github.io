#!/usr/bin/env node
/*
  ALLOW_CHROME=1 node scripts/render-box-hub.mjs

  Renders the 4:3 hub card thumbnail (apps/hub/public/thumbs/box-generator.png)
  and product page gallery renders (apps/hub/public/media/box-generator/*.jpg)
  using the app's own Manifold geometry and Three.js viewer.
*/

import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launchChrome } from './lib/headless-chrome.mjs';
import { loadSharp } from './lib/sharp.mjs';

if (!process.env.ALLOW_CHROME) {
  console.error('BLOCKED: run with ALLOW_CHROME=1.');
  process.exit(3);
}

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const APP = join(ROOT, 'apps', 'box-generator');
const THUMB_OUT = join(ROOT, 'apps', 'hub', 'public', 'thumbs', 'box-generator.png');
const MEDIA_OUT = join(ROOT, 'apps', 'hub', 'public', 'media', 'box-generator');

const sharp = loadSharp(ROOT);
const { createServer } = await import(pathToFileURL(createRequire(join(APP, 'package.json')).resolve('vite')).href);

const HELPER_ID = '/__hub_render_helper.ts';
const HELPER_SRC = `
import { createViewer } from '@vostok/viewer';
import Module from 'manifold-3d';
import { makeGrid, splitSection } from '@vostok/layout';
import { buildBox } from '/src/geometry/build.ts';
import { defaultSettings } from '/src/state.ts';
import { decorFaceSize, styleMeta } from '/src/geometry/spec.ts';
import { buildLidDecoration } from '/src/artwork.ts';
import { boxPartsAtT, styleTileDirection, styleTileParts } from '/src/tiles.ts';

let wasmPromise = null;
let viewer = null;

async function ensure() {
  if (!wasmPromise) wasmPromise = Module().then((w) => { w.setup(); return w; });
  const wasm = await wasmPromise;
  if (!viewer) viewer = createViewer(document.getElementById('host'), { alpha: true });
  return { wasm, viewer };
}

function inputFrom(s) {
  const m = styleMeta(s.style);
  return {
    style: s.style,
    dimMode: s.dimMode,
    length: s.length,
    width: s.width,
    height: s.height,
    baseHeight: s.baseHeight,
    lidHeight: s.lidHeight,
    wall: s.wall,
    cornerRadius: s.cornerRadius,
    fit: s.fit,
    cols: s.cols,
    rows: s.rows,
    dividerLayout: s.dividerLayout,
    dividerHeightRatio: s.dividerHeightRatio,
    floorScoop: s.floorScoop,
    grips: s.grips,
    tread: s.tread,
    badgeRecess: s.badgeRecess,
    latchCount: s.latchCount,
    pose: 'closed',
    bodyColor: s.bodyColor,
    lidColor: s.colorMode === 'one' ? s.bodyColor : s.lidColor,
    latchColor: s.colorMode === 'one' ? s.bodyColor : s.latchColor,
    plateWidth: 256,
    plateDepth: 256,
    colorLayers: s.colorMode === 'layers' ? { color: s.layerColor } : null,
    decoration: null,
    watermark: false,
    forExport: false,
  };
}

export async function renderTile(style, w, h, withDecor = true) {
  const { wasm, viewer } = await ensure();
  const s = defaultSettings(style);
  const input = inputFrom(s);
  if (withDecor) {
    const face = decorFaceSize(input);
    input.decoration = await buildLidDecoration(s, face);
  }
  const output = buildBox(wasm, input);
  return viewer.renderThumbnail(w, styleTileParts(style, output), {
    direction: styleTileDirection(style),
    height: h,
  });
}

export async function renderHero(kind, w, h) {
  const { wasm, viewer } = await ensure();
  if (kind === 'rugged') {
    const s = defaultSettings('pip-rugged');
    const input = inputFrom(s);
    input.decoration = await buildLidDecoration(s, decorFaceSize(input));
    const output = buildBox(wasm, input);
    return viewer.renderThumbnail(w, boxPartsAtT(output, 0), { direction: [0.95, -1.05, 0.78], height: h });
  }
  if (kind === 'compartments') {
    const s = {
      ...defaultSettings('simple-lid'),
      length: 100,
      width: 68,
      height: 26,
      dividerLayout: splitSection(makeGrid(2, 1), 1, 'y'),
      bodyColor: '#3b4454',
      lidColor: '#e2e6ec',
      patternEnabled: false,
      lidItems: [],
    };
    const input = inputFrom(s);
    const output = buildBox(wasm, input);
    return viewer.renderThumbnail(w, boxPartsAtT(output, 0.85), { direction: [0.85, -1.05, 0.92], height: h });
  }
  if (kind === 'slide') {
    const s = defaultSettings('slide-body-squared');
    const input = inputFrom(s);
    input.decoration = await buildLidDecoration(s, decorFaceSize(input));
    const output = buildBox(wasm, input);
    return viewer.renderThumbnail(w, boxPartsAtT(output, 0.58), { direction: [0.95, -1.05, 0.76], height: h });
  }
  throw new Error('unknown hero ' + kind);
}
`;

const blankPage = {
  name: 'hub-render-page',
  resolveId(id) {
    if (id === HELPER_ID) return '\0' + HELPER_ID;
  },
  load(id) {
    if (id === '\0' + HELPER_ID) return HELPER_SRC;
  },
  configureServer(server) {
    server.middlewares.use('/__hub', (_req, res) => {
      res.setHeader('Content-Type', 'text/html');
      res.end('<!doctype html><meta charset="utf-8"><div id="host" style="width:900px;height:675px"></div>');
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
const chrome = await launchChrome({ width: 1000, height: 760 });

const toBuf = (url) => Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');

try {
  await chrome.open(`${origin}/__hub`);
  mkdirSync(MEDIA_OUT, { recursive: true });

  // 1. 6-box showcase grid (3 across x 2 down) for hub card thumb (800x600) + gallery (1200x900)
  const GRID_STYLES = [
    'pip-rugged',
    'pip-rugged-volume',
    'pip-clean',
    'slide-body-squared',
    'slide-lid-rail',
    'simple-lid',
  ];
  const cellW = 400;
  const cellH = 450;
  const composites = [];
  for (let i = 0; i < GRID_STYLES.length; i++) {
    const id = GRID_STYLES[i];
    const url = await chrome.evaluate(`import('${HELPER_ID}').then((m) => m.renderTile(${JSON.stringify(id)}, ${cellW}, ${cellH}, true))`);
    composites.push({
      input: toBuf(url),
      left: (i % 3) * cellW,
      top: Math.floor(i / 3) * cellH,
    });
  }

  const bg = { r: 23, g: 30, b: 42, alpha: 1 }; // matches kit --panel dark
  const gridPng = await sharp({ create: { width: 1200, height: 900, channels: 4, background: bg } })
    .composite(composites)
    .png()
    .toBuffer();

  await sharp(gridPng).resize(800, 600).png().toFile(THUMB_OUT);
  await sharp(gridPng).jpeg({ quality: 88 }).toFile(join(MEDIA_OUT, 'showcase-grid.jpg'));
  console.log('Wrote thumb + showcase-grid.jpg');

  // 2. Individual hero shots
  for (const [kind, file] of [
    ['rugged', 'rugged-case.jpg'],
    ['compartments', 'open-compartments.jpg'],
    ['slide', 'slide-sleeve.jpg'],
  ]) {
    const url = await chrome.evaluate(`import('${HELPER_ID}').then((m) => m.renderHero(${JSON.stringify(kind)}, 1200, 900))`);
    await sharp({ create: { width: 1200, height: 900, channels: 4, background: bg } })
      .composite([{ input: toBuf(url), left: 0, top: 0 }])
      .jpeg({ quality: 88 })
      .toFile(join(MEDIA_OUT, file));
    console.log(`Wrote ${file}`);
  }
} finally {
  await chrome.close();
  await server.close();
}
