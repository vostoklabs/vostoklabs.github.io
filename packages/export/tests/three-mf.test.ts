/*
  The 3MF writer, pinned.

    pnpm --filter @vostok/export check

  Every app that exports through `buildThreeMF` gets exactly these entries for these parts and
  options, so a change to what the writer puts in a file shows up here first, entry by entry.
  The clock is frozen, which fixes CreationDate and the date in the provenance text.

  The zip container itself is not hashed: each entry carries a timestamp in local time, so the
  same file zips to different bytes in another time zone. What is pinned is what a slicer reads:
  the entry names, their order, and every entry byte for byte.

  A deliberate change to the file changes these hashes, and the failure prints the new table.
  Paste it in the same commit, and say in the commit message what changed in the file.
*/
import { createHash } from 'node:crypto';
import { unzipSync, strFromU8 } from 'fflate';
import {
  buildThreeMF, buildStl, buildObj, buildObjMtl, exportPartOf, pauseForPocket,
  type ExportMeta, type ExportPart, type RGB,
} from '../src/index';
import { BAMBU_BASE } from '../src/bambuProfile.generated';

let pass = 0;
const fails: string[] = [];
const check = (name: string, ok: boolean) => {
  if (ok) pass++;
  else fails.push(name);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`);
};

/* ------------------------------------------------------------------ a frozen clock */

const FROZEN = Date.UTC(2026, 0, 2, 12);
const RealDate = Date;
class FrozenDate extends RealDate {
  constructor(...args: unknown[]) {
    super(...((args.length ? args : [FROZEN]) as [number]));
  }
  static now(): number {
    return FROZEN;
  }
}
globalThis.Date = FrozenDate as DateConstructor;

/* ------------------------------------------------------------------ fixtures */

/** A tetrahedron with its corner at (x, y, z) and edge `s`; off-grid numbers, so the rounding
 *  the writer does is pinned too. */
const tetra = (x: number, y: number, z: number, s: number) => ({
  positions: new Float32Array([x, y, z, x + s, y, z, x, y + s, z, x, y, z + s]),
  indices: new Uint32Array([0, 2, 1, 0, 1, 3, 1, 2, 3, 0, 3, 2]),
});
const part = (name: string, color: RGB, at: [number, number, number, number], extra: Partial<ExportPart> = {}): ExportPart => ({
  name,
  color,
  ...tetra(...at),
  ...extra,
});

/** One group, the usual "one object, N parts"; two parts share a colour, so share a slot. */
const ONE_GROUP: ExportPart[] = [
  part('body', [22, 22, 22], [-20.12345, -7.5, 0.25, 30]),
  part('inlay', [200, 16, 46], [-15.5, -3.25, 1.75, 12.3456]),
  part('inlay 2', [22, 22, 22], [2.5, 1.125, 1.75, 6]),
];
/** Two slicer objects, a forced slot that leaves a hole in the palette, and names that need
 *  escaping. Lowest point below zero, so the drop onto the bed is pinned. */
const TWO_GROUPS: ExportPart[] = [
  part('lid & <top>', [247, 247, 245], [-40.1, 2.2, -1.5, 18], { group: 'lid "A"' }),
  part('lid inlay', [0, 174, 66], [-35.2, 4.4, 1, 6], { group: 'lid "A"', extruder: 4 }),
  part('base', [22, 22, 22], [10.75, -12.5, -1.5, 22.5], { group: 'base' }),
];

const META: ExportMeta = {
  title: 'Golden',
  generator: 'golden-test',
  application: 'Vostok Labs Golden Test',
  buildId: 'golden-build',
};
const COVER = new TextEncoder().encode('PNG-STAND-IN');
const COVER_SMALL = new TextEncoder().encode('SMALL-PNG-STAND-IN');

const CASES: Record<string, [ExportPart[], ExportMeta]> = {
  defaults: [ONE_GROUP, { title: 'Golden', generator: 'golden-test' }],
  'one group': [ONE_GROUP, META],
  'plate size': [ONE_GROUP, { ...META, plateSize: [184.23, 183.5] }],
  cover: [ONE_GROUP, { ...META, cover: COVER }],
  'cover and small cover': [ONE_GROUP, { ...META, cover: COVER, coverSmall: COVER_SMALL }],
  process: [ONE_GROUP, { ...META, process: { initial_layer_print_height: '0.12', wall_loops: ['2', '3'] } }],
  'two groups': [TWO_GROUPS, { ...META, title: 'Golden & <co> "x"', plateSize: [355, 346] }],
  'two plates': [TWO_GROUPS.map((p) => (p.group === 'base' ? p : { ...p, plate: 2 })), { ...META, plateSize: [180, 180] }],
  'no parts': [[], META],
  'source model': [ONE_GROUP, { ...META, sourceModel: 'dragon & <co>.stl' }],
};

/* ------------------------------------------------------------------ the golden */

/** Entry name -> first 16 hex digits of its sha256, in the order the zip holds them. */
const GOLDEN: Record<string, Record<string, string>> = {
  defaults: {
    '[Content_Types].xml': 'a1ed066344e85390',
    '_rels/.rels': '465f67e7a55f044d',
    '3D/3dmodel.model': 'a7497e958de36005',
    'Metadata/model_settings.config': '5b4bbbe9fe11f12d',
    'Metadata/project_settings.config': '8bc45ad392059413',
    'Metadata/vostok_labs.txt': 'a5a4e761f7366c98',
  },
  'one group': {
    '[Content_Types].xml': 'a1ed066344e85390',
    '_rels/.rels': '465f67e7a55f044d',
    '3D/3dmodel.model': '9515befff96b3351',
    'Metadata/model_settings.config': '5b4bbbe9fe11f12d',
    'Metadata/project_settings.config': '8bc45ad392059413',
    'Metadata/vostok_labs.txt': 'a3cc714246fb7238',
  },
  'plate size': {
    '[Content_Types].xml': 'a1ed066344e85390',
    '_rels/.rels': '465f67e7a55f044d',
    '3D/3dmodel.model': '99b81eefd2614dc9',
    'Metadata/model_settings.config': '5b4bbbe9fe11f12d',
    'Metadata/project_settings.config': '8bc45ad392059413',
    'Metadata/vostok_labs.txt': 'a3cc714246fb7238',
  },
  cover: {
    '[Content_Types].xml': '0f6f00c642b1b578',
    '_rels/.rels': '115a1c1124d2978f',
    '3D/3dmodel.model': '9515befff96b3351',
    'Metadata/model_settings.config': '5b4bbbe9fe11f12d',
    'Metadata/project_settings.config': '8bc45ad392059413',
    'Metadata/vostok_labs.txt': 'a3cc714246fb7238',
    'Metadata/plate_1.png': '7716abaa1eaf3e10',
    'Metadata/plate_1_small.png': '7716abaa1eaf3e10',
  },
  'cover and small cover': {
    '[Content_Types].xml': '0f6f00c642b1b578',
    '_rels/.rels': '115a1c1124d2978f',
    '3D/3dmodel.model': '9515befff96b3351',
    'Metadata/model_settings.config': '5b4bbbe9fe11f12d',
    'Metadata/project_settings.config': '8bc45ad392059413',
    'Metadata/vostok_labs.txt': 'a3cc714246fb7238',
    'Metadata/plate_1.png': '7716abaa1eaf3e10',
    'Metadata/plate_1_small.png': '2e8e9bd9bb9b39c0',
  },
  process: {
    '[Content_Types].xml': 'a1ed066344e85390',
    '_rels/.rels': '465f67e7a55f044d',
    '3D/3dmodel.model': '9515befff96b3351',
    'Metadata/model_settings.config': '5b4bbbe9fe11f12d',
    'Metadata/project_settings.config': 'c45eea60a5c2ebf8',
    'Metadata/vostok_labs.txt': 'a3cc714246fb7238',
  },
  'two groups': {
    '[Content_Types].xml': 'a1ed066344e85390',
    '_rels/.rels': '465f67e7a55f044d',
    '3D/3dmodel.model': '137bae879b3912ec',
    'Metadata/model_settings.config': '8bd91d09d63907ad',
    'Metadata/project_settings.config': 'e599fe61f0a327ba',
    'Metadata/vostok_labs.txt': 'd5fb8e26c1cf74b7',
  },
  'two plates': {
    '[Content_Types].xml': 'a1ed066344e85390',
    '_rels/.rels': '465f67e7a55f044d',
    '3D/3dmodel.model': '96eb7c89c9ba1530',
    'Metadata/model_settings.config': 'a4b8647daaddb428',
    'Metadata/project_settings.config': 'e599fe61f0a327ba',
    'Metadata/vostok_labs.txt': 'a3cc714246fb7238',
  },
  'no parts': {
    '[Content_Types].xml': 'a1ed066344e85390',
    '_rels/.rels': '465f67e7a55f044d',
    '3D/3dmodel.model': 'bd0bc9fb2c5cbf90',
    'Metadata/model_settings.config': '4a3995904aa531c8',
    'Metadata/project_settings.config': 'bd7879159992c427',
    'Metadata/vostok_labs.txt': 'a3cc714246fb7238',
  },
  'source model': {
    '[Content_Types].xml': 'a1ed066344e85390',
    '_rels/.rels': '465f67e7a55f044d',
    '3D/3dmodel.model': 'f7a95bf5d14bd46c',
    'Metadata/model_settings.config': '5b4bbbe9fe11f12d',
    'Metadata/project_settings.config': '8bc45ad392059413',
    'Metadata/vostok_labs.txt': '9b121fae3e3153be',
  },
};

const entriesOf = (bytes: Uint8Array): Record<string, string> =>
  Object.fromEntries(
    Object.entries(unzipSync(bytes)).map(([name, data]) => [name, createHash('sha256').update(data).digest('hex').slice(0, 16)]),
  );

check('the clock is frozen', new Date().toISOString() === '2026-01-02T12:00:00.000Z' && Date.now() === FROZEN);

const actual: Record<string, Record<string, string>> = {};
for (const [name, [parts, meta]] of Object.entries(CASES)) {
  const got = entriesOf(buildThreeMF(parts, meta));
  actual[name] = got;
  const want = GOLDEN[name] ?? {};
  check(`${name}: the same entries, in the same order`, JSON.stringify(Object.keys(got)) === JSON.stringify(Object.keys(want)));
  for (const entry of Object.keys(want)) check(`${name}: ${entry} unchanged`, got[entry] === want[entry]);
}

/* ------------------------------------------------------------------ the options */

const same = (a: Record<string, string>, b: Record<string, string> | undefined) => JSON.stringify(a) === JSON.stringify(b);
const textOf = (bytes: Uint8Array, entry: string) => strFromU8(unzipSync(bytes)[entry]!);

// sourceModel: the mark stops claiming the shape, and nothing else in the file moves.
{
  const bytes = buildThreeMF(...CASES['source model']!);
  const model = textOf(bytes, '3D/3dmodel.model');
  const text = textOf(bytes, 'Metadata/vostok_labs.txt');
  check('sourceModel: the model is named, escaped, as its creator\'s', model.includes('The shape is from dragon &amp; &lt;co&gt;.stl and belongs to its creator.'));
  check('sourceModel: no copyright or CC licence is claimed over it', !model.includes('©') && !model.includes('CC BY-NC-ND') && !text.includes('CC BY-NC-ND'));
  check('sourceModel: the text file names it too', text.includes('This file was made from an uploaded model: dragon & <co>.stl.'));
  const plain = actual['one group']!;
  const sourced = actual['source model']!;
  check(
    'sourceModel: only the model metadata and the text file change',
    Object.keys(plain).every((e) => (e === '3D/3dmodel.model' || e === 'Metadata/vostok_labs.txt' ? plain[e] !== sourced[e] : plain[e] === sourced[e])),
  );
}

// Positions as any array of numbers: Float64 copies of Float32 values write the same file.
const as64 = (parts: ExportPart[]): ExportPart<Float64Array>[] => parts.map((p) => ({ ...p, positions: Float64Array.from(p.positions) }));
check('Float64 positions: the same 3MF entries', same(entriesOf(buildThreeMF(as64(ONE_GROUP), META)), GOLDEN['one group']));
check('Float64 positions: the same 3MF entries, two groups', same(entriesOf(buildThreeMF(as64(TWO_GROUPS), CASES['two groups']![1])), GOLDEN['two groups']));
check('Float64 positions: the same STL', Buffer.from(buildStl(as64(TWO_GROUPS))).equals(Buffer.from(buildStl(TWO_GROUPS))));
check('Float64 positions: the same OBJ', buildObj(as64(TWO_GROUPS)) === buildObj(TWO_GROUPS));
check('Float64 positions: the same OBJ + MTL', JSON.stringify(buildObjMtl(as64(TWO_GROUPS))) === JSON.stringify(buildObjMtl(TWO_GROUPS)));
{
  // 1.00005 rounds up to 1.0001 at the file's four decimals; as a Float32 it is 1.0000499..., which
  // rounds down. Written from a Float64Array it must arrive as 1.0001: the writer keeps the precision.
  const at = (positions: ArrayLike<number>) => textOf(
    buildThreeMF([{ name: 'p', color: [1, 2, 3], positions, indices: new Uint32Array([0, 1, 2]) }], META),
    '3D/3dmodel.model',
  );
  const xyz = [1.00005, 0, 0, 2, 0, 0, 1.5, 1, 0];
  check('Float64 positions: written at full precision', at(Float64Array.from(xyz)).includes('<vertex x="1.0001" y="0" z="0"/>'));
  check('Float32 positions: rounded as before', at(Float32Array.from(xyz)).includes('<vertex x="1" y="0" z="0"/>'));
}

// exportPartOf: a manifold mesh, as a part.
{
  const t = tetra(1.5, -2.25, 0.5, 4);
  const mesh = { numProp: 3, vertProperties: t.positions, triVerts: t.indices };
  const p = exportPartOf(mesh, { name: 'n', color: [9, 8, 7], group: 'g', extruder: 2 });
  check('exportPartOf: at numProp 3 the mesh arrays are used, not copied', p.positions === mesh.vertProperties && p.indices === mesh.triVerts);
  check('exportPartOf: carries name, colour, group and slot', p.name === 'n' && p.color.join() === '9,8,7' && p.group === 'g' && p.extruder === 2);

  // The same parts with two extra floats per vertex: de-strided, they write the same file.
  const strided = ONE_GROUP.map((q) => {
    const n = q.positions.length / 3;
    const vertProperties = new Float32Array(n * 5);
    for (let i = 0; i < n; i++) vertProperties.set([q.positions[i * 3]!, q.positions[i * 3 + 1]!, q.positions[i * 3 + 2]!, 1000 + i, -7], i * 5);
    return exportPartOf({ numProp: 5, vertProperties, triVerts: q.indices }, { name: q.name, color: q.color });
  });
  check('exportPartOf: past numProp 3 only the xyz are kept', strided.every((q, i) => Buffer.from(q.positions.buffer).equals(Buffer.from(ONE_GROUP[i]!.positions.buffer))));
  check('exportPartOf: a de-strided mesh writes the same 3MF', same(entriesOf(buildThreeMF(strided, META)), GOLDEN['one group']));
}

/* ------------------------------------------------------------------ plates */

/** The translation of each build item, by object id. */
const itemsOf = (bytes: Uint8Array): Map<string, [number, number]> =>
  new Map(
    [...textOf(bytes, '3D/3dmodel.model').matchAll(/<item objectid="(\d+)" transform="([^"]+)"/g)].map((m) => {
      const t = m[2]!.split(' ').map(Number);
      return [m[1]!, [t[9]!, t[10]!]] as [string, [number, number]];
    }),
  );
/** The object ids on each plate, as model_settings.config lists them. */
const platesOf = (bytes: Uint8Array): string[][] =>
  textOf(bytes, 'Metadata/model_settings.config')
    .split('<plate>')
    .slice(1)
    .map((b) => [...b.matchAll(/<metadata key="object_id" value="(\d+)"\/>/g)].map((m) => m[1]!));
/** Where a group's footprint lands, once its item's translation is applied. */
const landsAt = (bytes: Uint8Array, id: string, of: ExportPart[]): [number, number] => {
  const b = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  for (const p of of) {
    for (let i = 0; i < p.positions.length; i += 3) {
      b.minX = Math.min(b.minX, p.positions[i]!);
      b.maxX = Math.max(b.maxX, p.positions[i]!);
      b.minY = Math.min(b.minY, p.positions[i + 1]!);
      b.maxY = Math.max(b.maxY, p.positions[i + 1]!);
    }
  }
  const [tx, ty] = itemsOf(bytes).get(id)!;
  return [tx + (b.minX + b.maxX) / 2, ty + (b.minY + b.maxY) / 2];
};
const near = (a: [number, number], b: [number, number]) => Math.abs(a[0] - b[0]) < 1e-3 && Math.abs(a[1] - b[1]) < 1e-3;

// Plate 1 asked for by name is no plate asked for: the same bytes, for every case above.
for (const [name, [parts, meta]] of Object.entries(CASES)) {
  if (parts.some((p) => p.plate)) continue;
  check(`plate: 1 on every part writes the same entries, ${name}`, same(entriesOf(buildThreeMF(parts.map((p) => ({ ...p, plate: 1 })), meta)), GOLDEN[name]));
}

// Two plates on an A1 mini: the lid on plate 2, each piece centred on its own plate, plate 2 a
// fifth of a bed to the right of plate 1, as Studio lays them out.
{
  const lid = TWO_GROUPS.slice(0, 2).map((p) => ({ ...p, plate: 2 }));
  const base = TWO_GROUPS.slice(2);
  const bytes = buildThreeMF([...lid, ...base], { ...META, plateSize: [180, 180] });
  // Leaves 2..4, then the wrappers: the lid's is 5, the base's 6.
  check('two plates: two plate blocks, the base on plate 1 and the lid on plate 2', JSON.stringify(platesOf(bytes)) === '[["6"],["5"]]');
  check('two plates: the base is centred on plate 1', near(landsAt(bytes, '6', base), [90, 90]));
  check('two plates: the lid is centred on plate 2, 216 mm along', near(landsAt(bytes, '5', lid), [216 + 90, 90]));
  const xml = textOf(bytes, 'Metadata/model_settings.config');
  check('two plates: numbered from 1, each instance 0', /<metadata key="plater_id" value="1"\/>.*<metadata key="plater_id" value="2"\/>/.test(xml) && !/instance_id" value="[1-9]/.test(xml));
  check('two plates: the objects are listed before the plates', xml.indexOf('<object id="6">') < xml.indexOf('<plate>'));
  // No plate size: the profile's own bed, an A1.
  const onA1 = buildThreeMF([...lid, ...base], META);
  check('two plates, no plate size: plate 2 is 307.2 mm along an A1', near(landsAt(onA1, '5', lid), [307.2 + 128, 128]) && near(landsAt(onA1, '6', base), [128, 128]));
}

// Three plates fill two columns, and the third starts a row below, the way Studio does it.
{
  const three = TWO_GROUPS.map((p, i) => ({ ...p, group: `g${i}`, plate: i + 1 }));
  const bytes = buildThreeMF(three, { ...META, plateSize: [180, 180] });
  check('three plates: three plate blocks, one object each', JSON.stringify(platesOf(bytes)) === '[["5"],["6"],["7"]]');
  check('three plates: plate 3 is a row down, 216 mm', near(landsAt(bytes, '7', [three[2]!]), [90, 90 - 216]));
  check('three plates: plate 2 is beside plate 1', near(landsAt(bytes, '6', [three[1]!]), [216 + 90, 90]));
}

/* ------------------------------------------------------------------ plate names */

// The option sets GOLDEN does not pin, written by the writer as it was before plate names existed:
// pauses, three plates on the profile's own bed, and plates 1 and 3 (2 left empty) with groups, a
// forced slot, a process, pauses, a cover and a plate size all at once. With GOLDEN, these are the
// files that a name must leave as they were.
const THREE_PLATES = TWO_GROUPS.map((p, i) => ({ ...p, group: `g${i}`, plate: i + 1 }));
const UNNAMED_CASES: Record<string, [ExportPart[], ExportMeta]> = {
  pauses: [ONE_GROUP, { ...META, pauseAt: [0.6, 1.2] }],
  'three plates, profile bed': [THREE_PLATES, META],
  'plates 1 and 3, everything': [
    TWO_GROUPS.map((p) => (p.group === 'base' ? { ...p, plate: 3 } : p)),
    { ...META, plateSize: [256, 256], process: { layer_height: '0.16' }, pauseAt: [1], cover: COVER, coverSmall: COVER_SMALL },
  ],
};
const UNNAMED: Record<string, Record<string, string>> = {
  pauses: {
    '[Content_Types].xml': 'a1ed066344e85390',
    '_rels/.rels': '465f67e7a55f044d',
    '3D/3dmodel.model': '9515befff96b3351',
    'Metadata/model_settings.config': '5b4bbbe9fe11f12d',
    'Metadata/project_settings.config': '8bc45ad392059413',
    'Metadata/custom_gcode_per_layer.xml': '152279c2bf4ce200',
    'Metadata/vostok_labs.txt': 'a3cc714246fb7238',
  },
  'three plates, profile bed': {
    '[Content_Types].xml': 'a1ed066344e85390',
    '_rels/.rels': '465f67e7a55f044d',
    '3D/3dmodel.model': 'd9fd6bfbb6f2ecee',
    'Metadata/model_settings.config': 'f6bc76df6ca82165',
    'Metadata/project_settings.config': 'e599fe61f0a327ba',
    'Metadata/vostok_labs.txt': 'a3cc714246fb7238',
  },
  'plates 1 and 3, everything': {
    '[Content_Types].xml': '0f6f00c642b1b578',
    '_rels/.rels': '115a1c1124d2978f',
    '3D/3dmodel.model': 'c28364c4ca6e0748',
    'Metadata/model_settings.config': '4fc4f33747698de7',
    'Metadata/project_settings.config': '64f69a5717d60664',
    'Metadata/custom_gcode_per_layer.xml': 'da8a04268144c7c2',
    'Metadata/vostok_labs.txt': 'a3cc714246fb7238',
    'Metadata/plate_1.png': '7716abaa1eaf3e10',
    'Metadata/plate_1_small.png': '2e8e9bd9bb9b39c0',
  },
};

const unnamedActual: Record<string, Record<string, string>> = {};
for (const [name, [parts, meta]] of Object.entries(UNNAMED_CASES)) {
  unnamedActual[name] = entriesOf(buildThreeMF(parts, meta));
  check(`plateNames: ${name}, without names, is the file it was`, same(unnamedActual[name]!, UNNAMED[name]));
}

// No names, or none for a plate the file has, writes the file as it was, for every case. A file of
// one plate has no plate block, so a name for it changes nothing either.
{
  const all = { ...CASES, ...UNNAMED_CASES };
  const pinned = { ...GOLDEN, ...UNNAMED };
  for (const [name, [parts, meta]] of Object.entries(all)) {
    const plates = Math.max(1, ...parts.map((p) => p.plate ?? 1));
    // A name only past the last plate; every plate the file has is a hole or undefined.
    const noneThatApply: string[] = [];
    noneThatApply[1] = undefined as unknown as string;
    noneThatApply[plates] = 'No such plate';
    const variants: [string, ExportMeta][] = [
      ['undefined', { ...meta, plateNames: undefined }],
      ['[]', { ...meta, plateNames: [] }],
      ['a name only past the last plate', { ...meta, plateNames: noneThatApply }],
    ];
    if (plates === 1) variants.push(['a name for the one plate', { ...meta, plateNames: ['Plate & <one>'] }]);
    for (const [what, m] of variants) check(`plateNames: ${what} writes the same entries, ${name}`, same(entriesOf(buildThreeMF(parts, m)), pinned[name]));
  }
}

// Named: each name, escaped, on its own plate, and nothing else in the file moves.
{
  /** Each plate block's name and object ids, in order. */
  const namedPlates = (bytes: Uint8Array) =>
    textOf(bytes, 'Metadata/model_settings.config')
      .split('<plate>')
      .slice(1)
      .map((b) => ({
        id: b.match(/<metadata key="plater_id" value="(\d+)"\/>/)?.[1],
        name: b.match(/<metadata key="plater_name" value="([^"]*)"\/>/)?.[1],
        objects: [...b.matchAll(/<metadata key="object_id" value="(\d+)"\/>/g)].map((m) => m[1]!).join(),
      }));
  const meta: ExportMeta = { ...META, plateSize: [180, 180] };
  const plain = buildThreeMF(THREE_PLATES, meta);
  const names: string[] = ['Body'];
  names[2] = 'Cap & <"lid">';
  const named = buildThreeMF(THREE_PLATES, { ...meta, plateNames: names });
  check(
    'plateNames: each name on its own plate, a plate without one left empty',
    JSON.stringify(namedPlates(named)) ===
      JSON.stringify([
        { id: '1', name: 'Body', objects: '5' },
        { id: '2', name: '', objects: '6' },
        { id: '3', name: 'Cap &amp; &lt;&quot;lid&quot;&gt;', objects: '7' },
      ]),
  );
  check('plateNames: the plates are otherwise as they were', JSON.stringify(namedPlates(plain).map((p) => ({ ...p, name: '' }))) === JSON.stringify(namedPlates(named).map((p) => ({ ...p, name: '' }))));
  const before = entriesOf(plain);
  const after = entriesOf(named);
  check(
    'plateNames: only model_settings.config changes',
    JSON.stringify(Object.keys(before)) === JSON.stringify(Object.keys(after)) &&
      Object.keys(before).every((e) => (e === 'Metadata/model_settings.config') === (before[e] !== after[e])),
  );
  check(
    'plateNames: the names change nothing but the name',
    textOf(named, 'Metadata/model_settings.config').replace(/plater_name" value="[^"]*"/g, 'plater_name" value=""') === textOf(plain, 'Metadata/model_settings.config'),
  );
}

/* ------------------------------------------------------------------ an object's own settings */

// Left out or empty, every pinned file is as it was; given, the object's block carries them (its
// group's first part's), escaped, and nothing else in the file moves.
{
  const all = { ...CASES, ...UNNAMED_CASES };
  const pinned = { ...GOLDEN, ...UNNAMED };
  for (const [name, [parts, meta]] of Object.entries(all))
    check(`settings: empty writes the same entries, ${name}`, same(entriesOf(buildThreeMF(parts.map((p) => ({ ...p, settings: {} })), meta)), pinned[name]));
  const meta: ExportMeta = { ...META, plateSize: [180, 180] };
  const plain = buildThreeMF(THREE_PLATES, meta);
  const own = buildThreeMF(THREE_PLATES.map((p, i) => (i === 1 ? { ...p, settings: { brim_type: 'no_brim', 'a&b': '<1>' } } : p)), meta);
  const cfg = textOf(own, 'Metadata/model_settings.config');
  const objects = cfg.split('<object ').slice(1);
  check(
    'settings: written in its own object only, escaped',
    objects.length === 3 &&
      !objects[0]!.includes('brim_type') &&
      objects[1]!.includes('<metadata key="extruder" value="4"/><metadata key="brim_type" value="no_brim"/><metadata key="a&amp;b" value="&lt;1&gt;"/><part ') &&
      !objects[2]!.includes('brim_type'),
  );
  const before = entriesOf(plain);
  const after = entriesOf(own);
  check(
    'settings: only model_settings.config changes',
    JSON.stringify(Object.keys(before)) === JSON.stringify(Object.keys(after)) &&
      Object.keys(before).every((e) => (e === 'Metadata/model_settings.config') === (before[e] !== after[e])),
  );
  check('settings: the settings change nothing else', cfg.replace(/<metadata key="brim_type" value="no_brim"\/><metadata key="a&amp;b" value="&lt;1&gt;"\/>/, '') === textOf(plain, 'Metadata/model_settings.config'));
}

/* ------------------------------------------------------------------ an object's filament */

// An object's filament is its first part's slot. Bambu Studio prints an object of one part in the
// object's filament, so a bauble's gold hanger alone on plate 2 has to say gold's slot on the object
// as well as on the part: a fixed 1 printed it in the body's red.
{
  const parts: ExportPart[] = [
    part('body', [200, 16, 46], [-20, -20, 0, 40], { group: 'Bauble' }),
    part('words', [247, 247, 245], [-10, -10, 20, 8], { group: 'Bauble' }),
    part('hanger', [212, 175, 55], [-5, -5, 0, 10], { group: 'Hanger', plate: 2 }),
  ];
  const cfg = textOf(buildThreeMF(parts, { ...META, plateSize: [180, 180] }), 'Metadata/model_settings.config');
  /** Each object's name, its own filament, and its parts' filaments. */
  const objects = [...cfg.matchAll(/<object id="\d+">(.*?)<\/object>/g)].map((m) => {
    const [head, ...partBlocks] = m[1]!.split('<part ');
    return {
      name: head!.match(/<metadata key="name" value="([^"]*)"\/>/)?.[1],
      extruder: head!.match(/<metadata key="extruder" value="(\d+)"\/>/)?.[1],
      parts: partBlocks.map((b) => b.match(/<metadata key="extruder" value="(\d+)"\/>/)?.[1]).join(),
    };
  });
  check(
    "object filament: a one-part object says its part's slot, and so does the part",
    JSON.stringify(objects) ===
      JSON.stringify([
        { name: 'Bauble', extruder: '1', parts: '1,2' },
        { name: 'Hanger', extruder: '3', parts: '3' },
      ]),
  );
}

/* ------------------------------------------------------------------ print pauses */

const PAUSE_FILE = 'Metadata/custom_gcode_per_layer.xml';
const bytesEqual = (a: Uint8Array, b: Uint8Array) => Buffer.from(a).equals(Buffer.from(b));
const pauseXml = (bytes: Uint8Array) => strFromU8(unzipSync(bytes)[PAUSE_FILE] ?? new Uint8Array());

/** Well-formed, for the small XML the pause file is: the prolog, then elements with attributes and
 *  nothing between them but line breaks, every element closed in order, one root, no attribute
 *  twice, no `&` that is not one of the five entities. */
const wellFormed = (xml: string): boolean => {
  const prolog = '<?xml version="1.0" encoding="utf-8"?>';
  if (!xml.startsWith(prolog)) return false;
  const body = xml.slice(prolog.length);
  const open: string[] = [];
  let roots = 0;
  let at = 0;
  for (const m of body.matchAll(/<(\/?)([A-Za-z_][\w.-]*)((?:\s+[A-Za-z_][\w.:-]*="[^"<]*")*)\s*(\/?)>/g)) {
    if (body.slice(at, m.index).trim() !== '') return false;
    at = m.index! + m[0].length;
    const [, close, name, attrs = '', self] = m;
    const names = [...attrs.matchAll(/([A-Za-z_][\w.:-]*)=/g)].map((a) => a[1]);
    if (new Set(names).size !== names.length || /&(?!(amp|lt|gt|quot|apos);)/.test(attrs)) return false;
    if (close) {
      if (self || attrs || open.pop() !== name) return false;
    } else {
      if (!open.length) roots++;
      if (!self) open.push(name!);
    }
  }
  return body.slice(at).trim() === '' && open.length === 0 && roots === 1;
};

// Left out or empty, every case above writes the same bytes as without the option, so the same
// entries as GOLDEN, and no pause file.
for (const [name, [parts, meta]] of Object.entries(CASES)) {
  const plain = buildThreeMF(parts, meta);
  check(
    `pauseAt: absent, undefined and [] write the same bytes, ${name}`,
    bytesEqual(buildThreeMF(parts, { ...meta, pauseAt: undefined }), plain) && bytesEqual(buildThreeMF(parts, { ...meta, pauseAt: [] }), plain),
  );
  check(`pauseAt: no pause file unless asked for, ${name}`, !(PAUSE_FILE in unzipSync(plain)));
}

// Asked for: the file Bambu Studio itself saves for pauses on plate 1, line for line (the shape was
// checked against one Studio wrote). Sorted, a height the file would write twice written once, and
// nothing else in the 3MF moves.
{
  const STUDIO_TWO_PAUSES =
    '<?xml version="1.0" encoding="utf-8"?>\n' +
    '<custom_gcodes_per_layer>\n' +
    '<plate>\n' +
    '<plate_info id="1"/>\n' +
    '<layer top_z="0.6" type="1" extruder="1" color="" extra="" gcode="M400 U1"/>\n' +
    '<layer top_z="1.2" type="1" extruder="1" color="" extra="" gcode="M400 U1"/>\n' +
    '<mode value="MultiAsSingle"/>\n' +
    '</plate>\n' +
    '</custom_gcodes_per_layer>';
  const bytes = buildThreeMF(ONE_GROUP, { ...META, pauseAt: [1.2, 0.6000000000000001, 1.2, 1.20004] });
  const xml = pauseXml(bytes);
  check('pauseAt: the pause file is written', PAUSE_FILE in unzipSync(bytes));
  check('pauseAt: well-formed XML', wellFormed(xml));
  check('pauseAt: the file Studio saves, sorted, each height once', xml === STUDIO_TWO_PAUSES);
  const without = entriesOf(buildThreeMF(ONE_GROUP, META));
  const withPauses = entriesOf(bytes);
  check(
    'pauseAt: every other entry unchanged, in the same order',
    JSON.stringify(Object.keys(withPauses).filter((e) => e !== PAUSE_FILE)) === JSON.stringify(Object.keys(without)) &&
      Object.keys(without).every((e) => without[e] === withPauses[e]),
  );
}

// `mode` follows the project's filament count, as Studio writes it.
{
  const modeOf = (parts: ExportPart[]) => pauseXml(buildThreeMF(parts, { ...META, pauseAt: [1] })).match(/<mode value="(\w+)"\/>/)?.[1];
  check('pauseAt: one filament is SingleExtruder', modeOf([ONE_GROUP[0]!]) === 'SingleExtruder');
  check('pauseAt: one colour on two parts is still one filament', modeOf([ONE_GROUP[0]!, ONE_GROUP[2]!]) === 'SingleExtruder');
  check('pauseAt: more than one filament is MultiAsSingle', modeOf(ONE_GROUP) === 'MultiAsSingle' && modeOf(TWO_GROUPS) === 'MultiAsSingle');
}

// The pause command is the profile's, read from it (not typed again) and escaped.
{
  const base = BAMBU_BASE as Record<string, unknown>;
  const real = base.machine_pause_gcode;
  check("pauseAt: the bundled printer's pause command is M400 U1", real === 'M400 U1');
  base.machine_pause_gcode = 'M601 ; "wait" & <go>';
  try {
    const xml = pauseXml(buildThreeMF(ONE_GROUP, { ...META, pauseAt: [1] }));
    check("pauseAt: the pause command comes from the profile, escaped", xml.includes('gcode="M601 ; &quot;wait&quot; &amp; &lt;go&gt;"') && wellFormed(xml));
  } finally {
    base.machine_pause_gcode = real;
  }
}

// A height that is not above the bed is a mistake, refused rather than written.
for (const bad of [0, -0.2, Number.NaN, Number.POSITIVE_INFINITY]) {
  let threw = false;
  try {
    buildThreeMF(ONE_GROUP, { ...META, pauseAt: [1.2, bad] });
  } catch (e) {
    threw = e instanceof RangeError;
  }
  check(`pauseAt: ${bad} is refused`, threw);
}

/* ------------------------------------------------------------------ pauseForPocket */

check(
  'pauseForPocket: the profile slices a 0.2 mm first layer, then 0.2 mm layers',
  Number(BAMBU_BASE.initial_layer_print_height) === 0.2 && Number(BAMBU_BASE.layer_height) === 0.2,
);
const POCKETS: [what: string, ceiling: number, pause: number, process?: ExportMeta['process']][] = [
  ['a ceiling on the first layer: the second layer', 0.2, 0.4],
  ['a ceiling on a boundary: the layer that starts there', 1, 1.2],
  ['float noise below a boundary is on it', 0.9999999999999999, 1.2],
  ['float noise above a boundary is on it', 0.6000000000000001, 0.8],
  ['a ceiling low inside a layer: that layer', 1.05, 1.2],
  ['a ceiling high inside a layer: that layer', 1.15, 1.2],
  ['a ten-thousandth below a boundary is on it', 1.19995, 1.4],
  ["a 0.12 mm first layer from the export's process", 0.12, 0.32, { initial_layer_print_height: '0.12' }],
  ['a 0.12 mm first layer, higher up', 0.52, 0.72, { initial_layer_print_height: '0.12' }],
  ["0.16 mm layers from the export's process", 1, 1.16, { layer_height: '0.16' }],
];
for (const [what, ceiling, pause, process] of POCKETS) {
  const got = pauseForPocket(ceiling, process);
  check(`pauseForPocket: ${what}: ${ceiling} -> ${got}`, got === pause);
}
for (const bad of [0.1, 0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
  let threw = false;
  try {
    pauseForPocket(bad);
  } catch (e) {
    threw = e instanceof RangeError;
  }
  check(`pauseForPocket: a ceiling of ${bad} is refused`, threw);
}
check(
  'pauseForPocket: its height is what the file writes',
  pauseXml(buildThreeMF(ONE_GROUP, { ...META, pauseAt: [pauseForPocket(1)] })).includes('<layer top_z="1.2" type="1" '),
);

/* ------------------------------------------------------------------ report */

console.log(`\nthree-mf: ${pass} passed, ${fails.length} failed`);
if (fails.length) {
  console.log('\nThe writer now produces (paste over GOLDEN only if the change is deliberate):\n');
  console.log(`const GOLDEN: Record<string, Record<string, string>> = ${JSON.stringify(actual, null, 2)};`);
  console.log(`const UNNAMED: Record<string, Record<string, string>> = ${JSON.stringify(unnamedActual, null, 2)};`);
  process.exit(1);
}
