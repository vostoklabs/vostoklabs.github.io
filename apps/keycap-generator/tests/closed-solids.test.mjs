/*
  Every keycap file is made of closed solids.

    node apps/keycap-generator/tests/closed-solids.test.mjs            (part of pnpm test)
    node apps/keycap-generator/tests/closed-solids.test.mjs --icons    every icon in the picker, not the sample
    … --icons --part=1/3                                               a third of them, to run side by side

  Two faults this holds off, both found in files people had downloaded:

  - a blank cap was written with every face on vertices of its own, so the file held a shell of
    loose faces (448 to 2780 open edges, whichever size);
  - an icon's lines were cut as hundreds of triangles that did not quite meet, and pixel letters
    touch corner to corner. The mesh was closed by its vertex numbers, but edges lay on top of each
    other, and a program that joins points by position (an STL export, an OBJ import) read them as
    errors.

  So each part is read the way the file is written, to 0.0001 mm, and every edge has to be shared
  by exactly two triangles, once each way round: by vertex number, and again by position.
*/
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { APP, bundleApp } from './support/app-bundle.mjs';

const EVERY_ICON = process.argv.includes('--icons');
const [PART, PARTS] = (process.argv.find((a) => a.startsWith('--part='))?.slice(7) ?? '1/1').split('/').map(Number);

const app = await bundleApp([
  "export { loadKeycap } from './src/keycap.js';",
  "export { parseLogo } from './src/logo.js';",
  "export { parseLetter, loadBundledFonts } from './src/letter.js';",
  "export { LUCIDE_ICONS, buildSvg } from './src/lucideIcons.js';",
  "export { buildBodies } from './src/geometry.js';",
  "export { initManifold, getManifoldApi } from './src/manifold.js';",
  "export { extraProfiles } from './src/shapes/profiles.js';",
  "export { trimCap } from './src/capHeight.js';",
  "export { blankParts, shelfPart } from './src/exportParts.js';",
], `closed-solids-${PART}`);
await app.initManifold();

let pass = 0;
let failures = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; return; }
  failures++;
  console.log(`FAIL ${name}${detail ? `: ${detail}` : ''}`);
};

/** A coordinate as the 3MF and the OBJ write it. */
const written = (n) => Math.round(n * 1e4);

/** Edges not shared by exactly two triangles, once each way round, by vertex number and by position. */
function badEdges(geom) {
  const { positions, indices } = app.shelfPart({ name: '', color: '#000000', extruder: 1, geom });
  const at = new Map();
  const place = [];
  for (let i = 0; i < positions.length; i += 3) {
    const key = `${written(positions[i])},${written(positions[i + 1])},${written(positions[i + 2])}`;
    if (!at.has(key)) at.set(key, at.size);
    place.push(at.get(key));
  }
  const count = (idOf) => {
    const ways = new Map();
    for (let t = 0; t < indices.length; t += 3) {
      const [a, b, c] = [idOf(indices[t]), idOf(indices[t + 1]), idOf(indices[t + 2])];
      // Two corners on one point: the triangle has no surface, and its two long sides cancel out.
      if (a === b || b === c || c === a) continue;
      for (const [p, q] of [[a, b], [b, c], [c, a]]) {
        const key = p < q ? `${p}_${q}` : `${q}_${p}`;
        const way = ways.get(key) ?? [0, 0];
        way[p < q ? 0 : 1]++;
        ways.set(key, way);
      }
    }
    let bad = 0;
    for (const [there, back] of ways.values()) if (there !== 1 || back !== 1) bad++;
    return bad;
  };
  return { byNumber: count((i) => i), byPosition: count((i) => place[i]), triangles: indices.length / 3 };
}
const closed = (r) => r.byNumber === 0 && r.byPosition === 0;
const said = (r) => `${r.byNumber} bad edges by vertex number, ${r.byPosition} by position`;

function volumeOf(geom) {
  const p = geom.getAttribute('position').array;
  const t = geom.getIndex().array;
  let v = 0;
  for (let i = 0; i < t.length; i += 3) {
    const [a, b, c] = [t[i] * 3, t[i + 1] * 3, t[i + 2] * 3];
    v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1])
      - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c])
      + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  return v / 6;
}

const { profiles } = JSON.parse(readFileSync(join(APP, 'public', 'keycaps', 'index.json'), 'utf8'));

// ------------------------------------------------------------------ blank caps, every size
if (!EVERY_ICON) {
  let sizes = 0;
  for (const profile of profiles) {
    for (const size of profile.keycaps) {
      const { shellGeometry } = await app.loadKeycap(size.file);
      const [blank] = app.blankParts(shellGeometry, null, '#161616');
      const r = badEdges(blank.geom);
      check(`blank ${profile.id} ${size.id} is closed`, closed(r), said(r));
      const moved = Math.abs(volumeOf(blank.geom) - volumeOf(shellGeometry));
      check(`blank ${profile.id} ${size.id} keeps its shape`, moved < 0.001, `${moved} mm3`);
      sizes++;
    }
  }
  check('every size was read', sizes >= 36, `${sizes}`);
}

// ------------------------------------------------------------------ legends, on a Standard 1u
const { shellGeometry: shell, meta } = await app.loadKeycap('keycaps/standard-profile/1u.json');
/** Carve a legend with the panel's defaults and hold both bodies to it. */
async function legendCheck(name, legend, more = {}) {
  const opts = {
    widthMM: Math.round(Math.min(...meta.topExtent) * 0.5 * 10) / 10,
    depth: 0.5,
    centerX: meta.center[0],
    centerY: meta.center[1],
    rotationDeg: 0,
    ...more,
  };
  const bodies = await app.buildBodies(shell, meta, legend, opts);
  for (const [part, geom] of [['cap', bodies.keycapGeometry], ['legend', bodies.logoGeometry]]) {
    if (!geom) continue;
    const r = badEdges(geom);
    check(`${name}: the ${part} is closed`, closed(r) && r.triangles > 0, r.triangles ? said(r) : 'nothing in it');
  }
  // Legend and pocket are the same outline: together they are the cap again.
  if (bodies.logoGeometry && !more.raisedMM) {
    const off = Math.abs(volumeOf(bodies.keycapGeometry) + volumeOf(bodies.logoGeometry) - volumeOf(shell));
    check(`${name}: the legend fills its pocket`, off < 0.01, `${off} mm3`);
  }
  return bodies;
}
const icon = (node) => app.parseLogo(app.buildSvg(node));

if (EVERY_ICON) {
  const icons = app.LUCIDE_ICONS.filter((_, i) => i % PARTS === PART - 1);
  for (const { name, node } of icons) {
    try {
      await legendCheck(name, icon(node));
    } catch (err) {
      check(`${name}: carves`, false, err.message);
    }
  }
  console.log(`${icons.length} icons`);
} else {
  // The ones that were worst, the ones people had downloaded, and a few plain ones.
  const ICONS = [
    'copy', 'heart', 'files', 'mic-off', 'notebook-pen', 'book-copy', 'mouse-pointer-ban', 'bow-arrow',
    'a-arrow-down', 'letter-text', 'power', 'delete', 'pause', 'mail', 'command', 'keyboard',
  ];
  for (const name of ICONS) {
    const found = app.LUCIDE_ICONS.find((x) => x.name === name);
    if (!found) { check(`${name}: an icon of that name`, false); continue; }
    await legendCheck(name, icon(found.node));
  }
  const worst = app.LUCIDE_ICONS.find((x) => x.name === 'book-copy');
  for (const [how, more] of [
    ['turned and mirrored', { rotationDeg: 33, mirror: true }],
    ['bolder', { boldMM: 0.1 }],
    ['thinner', { boldMM: -0.1 }],
    ['small', { widthMM: 4 }],
    ['shine-through', { through: true }],
    ['raised', { raisedMM: 0.6 }],
    ['single colour', { singleColor: true }],
  ]) await legendCheck(`book-copy, ${how}`, icon(worst.node), more);

  // Fills and lines in one drawing, crossing each other.
  await legendCheck('a filled shape under crossing lines', app.parseLogo(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect x="10" y="10" width="20" height="20" fill="#000"/>'
    + '<path d="M4 24H44M24 4V44" fill="none" stroke="#000" stroke-width="3"/><circle cx="30" cy="30" r="9" fill="none" stroke="#000" stroke-width="3"/></svg>',
  ));
  // Two squares that touch at one corner, as a pixel face draws a diagonal.
  await legendCheck('two squares corner to corner', app.parseLogo(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><path fill="#000" d="M0 0H10V10H0Z"/><path fill="#000" d="M10 10H20V20H10Z"/></svg>',
  ));

  // A legend thinned away to nothing leaves a whole, plain cap, not an empty one.
  {
    const power = icon(app.LUCIDE_ICONS.find((x) => x.name === 'power').node);
    for (const singleColor of [false, true]) {
      const { keycapGeometry } = await app.buildBodies(shell, meta, power, {
        widthMM: 3, depth: 0.5, centerX: meta.center[0], centerY: meta.center[1], rotationDeg: 0, boldMM: -0.15, singleColor,
      });
      const r = badEdges(keycapGeometry);
      const off = Math.abs(volumeOf(keycapGeometry) - volumeOf(shell));
      check(`a legend thinned to nothing${singleColor ? ', single colour' : ''}: the cap stays whole`, closed(r) && r.triangles > 0 && off < 0.001, `${r.triangles} triangles, ${off} mm3 off`);
    }
    const flat = app.parseLogo('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#000" d="M2 12H22L2 12Z"/></svg>');
    const refused = await app.buildBodies(shell, meta, flat, {
      widthMM: 7, depth: 0.5, centerX: meta.center[0], centerY: meta.center[1], rotationDeg: 0,
    }).then(() => null, (e) => e);
    check('a drawing with no area is refused', refused instanceof Error, 'it carved');
  }
  // Closing the lines must not make them wider.
  {
    const logo = app.parseLogo(readFileSync(join(APP, 'public', 'icons', 'instagram.svg'), 'utf8'));
    const { logoGeometry } = await app.buildBodies(shell, meta, logo, {
      widthMM: 7.6, depth: 0.5, centerX: meta.center[0], centerY: meta.center[1], rotationDeg: 0,
    });
    logoGeometry.computeBoundingBox();
    const wide = logoGeometry.boundingBox.max.x - logoGeometry.boundingBox.min.x;
    check('instagram is as wide as it was asked to be', Math.abs(wide - 7.6) < 0.003, `${wide} mm`);
  }

  await app.loadBundledFonts();
  // The homing bump under a legend, on caps whose tops sit at different heights.
  {
    const bump = (await app.loadKeycap('keycaps/homing-bump.json')).shellGeometry;
    for (const profile of [...profiles, ...app.extraProfiles()].filter((p) => p.homingBump !== false)) {
      const kc = await app.loadKeycap(profile.keycaps[0].file);
      for (const lowerMM of [0, 1.5]) {
        const cap = lowerMM ? app.trimCap(app.getManifoldApi(), kc, { lowerMM, recessMM: 0, wallMM: null }) : kc;
        for (const text of ['F', 'J']) {
          for (const raisedMM of [0, 0.6]) {
            const { keycapGeometry, logoGeometry } = await app.buildBodies(cap.shellGeometry, cap.meta, await app.parseLetter(text, 'helvetiker-regular', 6), {
              widthMM: 8, depth: 0.5, centerX: cap.meta.center[0], centerY: cap.meta.center[1], rotationDeg: 0, raisedMM, homingBump: true, homingBumpGeom: bump,
            });
            const [c, l] = [badEdges(keycapGeometry), badEdges(logoGeometry)];
            check(`${profile.id}${lowerMM ? ' lowered' : ''}, homing bump, ${raisedMM ? 'raised ' : ''}"${text}"`, closed(c) && closed(l), `cap ${said(c)}; legend ${said(l)}`);
          }
        }
      }
    }
  }
  // A second raised legend over the first is what the first leaves of it, with no film on top.
  for (const profile of [...profiles, ...app.extraProfiles()]) {
    const kc = await app.loadKeycap(profile.keycaps[0].file);
    const opts = {
      widthMM: Math.min(...kc.meta.topExtent) / 2, depth: 0.5, centerX: kc.meta.center[0], centerY: kc.meta.center[1], rotationDeg: 0, raisedMM: 0.6,
    };
    const first = await app.buildBodies(kc.shellGeometry, kc.meta, await app.parseLetter('8', 'bundled-press-start-2p', 6), opts);
    const second = await app.buildBodies(first.keycapGeometry, kc.meta, icon(worst.node), { ...opts, avoid: [first.logoGeometry] });
    const r = badEdges(second.logoGeometry);
    check(`${profile.id}, one raised legend over another`, closed(r), said(r));
  }
  for (const font of ['bundled-press-start-2p', 'bundled-vt323']) {
    for (const text of ['8', 'Q', '&', 'S', 'X', 'Shift', 'Esc']) await legendCheck(`${font} "${text}"`, await app.parseLetter(text, font, 6));
  }
  for (const font of ['helvetiker-regular', 'bundled-pacifico']) {
    for (const text of ['A', 'Q', '&', 'Shift']) await legendCheck(`${font} "${text}"`, await app.parseLetter(text, font, 6));
  }
}

console.log(failures ? `\n${failures} FAILED, ${pass} passed` : `\nall ${pass} closed-solid checks passed`);
process.exit(failures ? 1 : 0);
