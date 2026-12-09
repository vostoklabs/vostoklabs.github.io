// The pegboard lattice, pinned to the boards as they are made: slot counts, rows, the empty corner,
// the parity rule, and where the engine puts clips on every module size the Bin offers.
//
// Run: pnpm --filter @vostok/pegboard test
import {
  BOARDS,
  CLIP,
  DIAGONAL_HEIGHT,
  EDGE,
  FITS,
  MIN_CLIPS,
  SLOT,
  backSlots,
  boardSlots,
  clipColumns,
  clipFloorHeight,
  fitFor,
  fitsLattice,
  hangOptions,
  isSlot,
  onBoard,
  placeClips,
  placeGrid,
  placeHooks,
  slotsIn,
  spotsIn,
  type Clip,
  type Placement,
} from '../src/index';
import { HOOK, SHIFT_RANGE, fitsBack, hangersIn, hangersOf, placeMounts, type Back } from '../src/solids/index';

let failures = 0;
let checks = 0;
function check(ok: boolean, what: string) {
  checks++;
  if (!ok) {
    failures++;
    if (failures <= 30) console.error('FAIL', what);
  }
}

// ---- the three boards: 229 / 364 / 499 slots, 27 rows, short rows top and bottom ---------------
const COUNTS: Record<string, { slots: number; short: number; long: number }> = {
  '360x560': { slots: 229, short: 8, long: 9 },
  '560x560': { slots: 364, short: 13, long: 14 },
  '760x560': { slots: 499, short: 18, long: 19 },
};
for (const board of BOARDS) {
  const want = COUNTS[board.id]!;
  const slots = boardSlots(board);
  check(slots.length === want.slots, `${board.id}: ${slots.length} slots, want ${want.slots}`);
  const rows = new Map<number, number>();
  for (const s of slots) rows.set(s.y, (rows.get(s.y) ?? 0) + 1);
  const ys = [...rows.keys()].sort((a, b) => a - b);
  check(ys.length === 27, `${board.id}: ${ys.length} rows, want 27`);
  check(ys.every((y, i) => y === 20 + 20 * i), `${board.id}: rows every 20 mm from y = 20`);
  const per = ys.map((y) => rows.get(y)!);
  check(per.every((n, i) => n === (i % 2 === 0 ? want.short : want.long)), `${board.id}: rows alternate ${want.short} / ${want.long}, short first and last: ${per.join(',')}`);

  // The empty corner, and 20 mm from every edge to the nearest slot centre.
  check(!slots.some((s) => s.x === 20 && s.y === 20), `${board.id}: no slot at the corner position (20, 20)`);
  check(slots.some((s) => s.x === 40 && s.y === 20), `${board.id}: the top row starts 40 mm in`);
  check(slots.some((s) => s.x === 20 && s.y === 40), `${board.id}: the second row starts 20 mm in`);
  const xs = slots.map((s) => s.x);
  const yy = slots.map((s) => s.y);
  check(Math.min(...xs) === EDGE && board.w - Math.max(...xs) === EDGE && Math.min(...yy) === EDGE && board.h - Math.max(...yy) === EDGE, `${board.id}: 20 mm from every edge to the nearest slot centre`);
  // Whole slots only: none is cut by an edge.
  check(slots.every((s) => s.x - SLOT.w / 2 > 0 && s.x + SLOT.w / 2 < board.w && s.y - SLOT.h / 2 > 0 && s.y + SLOT.h / 2 < board.h), `${board.id}: every slot whole`);
  // The x = 40 column holds 14 slots, the x = 20 column 13.
  check(slots.filter((s) => s.x === 40).length === 14 && slots.filter((s) => s.x === 20).length === 13, `${board.id}: 14 slots in the x = 40 column, 13 in the x = 20 one`);

  // The other phase is the printed board's: 230 / 365 / 500 and a slot in the corner.
  const other = boardSlots(board, 'long-first');
  check(other.length === want.slots + 1 && other.some((s) => s.x === 20 && s.y === 20), `${board.id}: the long-first phase has ${other.length} slots and a corner slot`);
}

// ---- parity: which slots can carry one part together -------------------------------------------
{
  const slots = boardSlots(BOARDS[0]!);
  let nearest = Infinity;
  let allLegal = true;
  for (let i = 0; i < slots.length; i++)
    for (let j = i + 1; j < slots.length; j++) {
      const a = slots[i]!;
      const b = slots[j]!;
      if (!fitsLattice(b.x - a.x, b.y - a.y)) allLegal = false;
      nearest = Math.min(nearest, Math.hypot(b.x - a.x, b.y - a.y));
    }
  check(allLegal, 'parity: every pair of slots on a board is a legal offset');
  check(Math.abs(nearest - 20 * Math.SQRT2) < 1e-9, `parity: the nearest two slots are 20 and 20 apart (${nearest.toFixed(2)} mm)`);
  check(fitsLattice(40, 0) && fitsLattice(0, 40) && fitsLattice(20, 20) && fitsLattice(-20, 20) && fitsLattice(80, -40), 'parity: 40 across, 40 down, the diagonals and their sums are legal');
  check(!fitsLattice(20, 0) && !fitsLattice(0, 20) && !fitsLattice(0, 0) && !fitsLattice(40, 20) && !fitsLattice(10, 10), 'parity: 20 straight, nothing, 40 + 20 and half steps are not');
  check(isSlot(40, 20) && !isSlot(20, 20) && isSlot(20, 40) && !isSlot(40, 40) && !isSlot(30, 20), 'parity: isSlot agrees with the recipe');
  // A piece of endless board agrees with the whole board where they overlap.
  const piece = slotsIn(100, 100, 260, 300);
  const all = new Set(boardSlots(BOARDS[1]!).map((s) => `${s.x},${s.y}`));
  check(piece.length > 0 && piece.every((s) => all.has(`${s.x},${s.y}`)), 'slotsIn: a piece of board is the board');
  check(slotsIn(-60, -60, 0, 0).every((s) => isSlot(s.x, s.y)), 'slotsIn: the lattice carries on past the corner');
}

// ---- clips on every Bin size: widths 30–240, heights 15–200 ------------------------------------
{
  const board = BOARDS[1]!;
  const real = new Set(boardSlots(board).map((s) => `${s.x},${s.y}`));
  // A slot near the board's middle for the first clip: every other clip must land on a slot too.
  const at = { x: 280, y: 300 };
  check(isSlot(at.x, at.y), 'the anchor is a slot');
  const pairsOk = (cs: readonly Clip[]) => cs.every((a, i) => cs.slice(i + 1).every((b) => fitsLattice(b.u - a.u, b.v - a.v) && Math.hypot(b.u - a.u, b.v - a.v) >= 20 * Math.SQRT2 - 1e-9));
  let swept = 0;
  for (let w = 30; w <= 240; w++) {
    check(clipFloorHeight(w) === (w < 60 ? DIAGONAL_HEIGHT : 0), `floor: width ${w} needs ${clipFloorHeight(w)} mm of height`);
    check(clipColumns(w) === Math.floor((w - 20) / 40) + 1, `columns at width ${w}`);
    for (let h = Math.max(15, clipFloorHeight(w)); h <= 200; h++) {
      swept++;
      const p = placeClips(w, h);
      const name = `${w} x ${h}`;
      check(p.clips.length >= MIN_CLIPS, `${name}: ${p.clips.length} clips, at least ${MIN_CLIPS}`);
      check(p.clips.every((c) => Math.abs(c.u) + CLIP.w / 2 <= w / 2 + 1e-9 && c.v >= 0 && c.v + CLIP.h <= h + 1e-9), `${name}: every clip on the back`);
      check(pairsOk(p.clips), `${name}: every two clips a legal lattice offset, never closer than the lattice allows`);
      check(p.clips.some((c) => c.v === 0), `${name}: the lowest clip stands on the bed`);
      check(onBoard(p.clips, at).every((s) => real.has(`${s.x},${s.y}`)), `${name}: on a real board every clip is in a real slot`);
      if (p.diagonal) {
        check(clipColumns(w) === 1 && h >= 32 && h < 52, `${name}: the diagonal only for one column, 32–51 tall`);
        check(p.clips.length === 2 && p.clips[1]!.u - p.clips[0]!.u === 20 && p.clips[1]!.v - p.clips[0]!.v === 20, `${name}: the diagonal pair is 20 across and 20 up`);
      } else {
        check(p.columns === clipColumns(w), `${name}: one column per 40 mm`);
        const row0 = p.clips.filter((c) => c.v === 0);
        check(Math.abs(row0.reduce((s, c) => s + c.u, 0)) < 1e-9, `${name}: columns centred`);
        const vs = [...new Set(p.clips.map((c) => c.v))].sort((a, b) => a - b);
        const top = vs.at(-1)!;
        if (h < 52) check(vs.length === 1, `${name}: one row under 52 mm`);
        else {
          check(vs.length >= 2 && top + 40 + CLIP.h > h, `${name}: the top row as high as the lattice allows (${top})`);
          check((vs.length === 3) === (h > 120), `${name}: a middle row only above 120 mm (${vs.join(',')})`);
        }
      }
      // The Board view's targets hold every clip the engine placed.
      const free = backSlots(w, h, p.clips[0]!);
      const keys = new Set(free.map((c) => `${c.u},${c.v}`));
      check(p.clips.every((c) => keys.has(`${c.u},${c.v}`)), `${name}: backSlots holds the engine's clips`);
      check(pairsOk(free) && free.every((c) => Math.abs(c.u) + CLIP.w / 2 <= w / 2 + 1e-9 && c.v >= 0 && c.v + CLIP.h <= h + 1e-9), `${name}: backSlots are legal and on the back`);
    }
  }
  check(swept > 30000, `swept ${swept} sizes`);
  // Spot checks against the rule as written.
  check(placeClips(30, 32).diagonal && placeClips(30, 31.9).clips.length === 1, '30 mm wide: the diagonal from 32 mm tall, one clip under it');
  check(placeClips(80, 60).clips.length === 4 && placeClips(240, 200).clips.length === 18, '80 x 60 gets 2 x 2; 240 x 200 gets 6 x 3');
  check(JSON.stringify(placeClips(80, 200).clips.map((c) => c.v)) === '[0,0,80,80,160,160]', `200 tall: rows at 0, 80 and 160 (${placeClips(80, 200).clips.map((c) => c.v)})`);
  check(placeClips(80, 100, { heavy: true }).rows === 3 && placeClips(80, 100).rows === 2, 'a heavy part gets the middle row when there is room for one');
  check(placeClips(80, 60, { heavy: true }).rows === 2, 'no middle row without a lattice row between top and bottom');
}

// ---- a chosen count: hangOptions and placeGrid on every size up to 400 x 400 ---------------------
{
  // The lattice is a group: when every clip is a legal offset from the first and no two are the
  // same, every pair is a legal offset, and so never closer than the lattice's shortest step.
  const onLattice = (cs: readonly Clip[]) =>
    new Set(cs.map((c) => `${c.u},${c.v}`)).size === cs.length && cs.slice(1).every((c) => fitsLattice(c.u - cs[0]!.u, c.v - cs[0]!.v));
  const onBack = (cs: readonly Clip[], w: number, h: number) => cs.every((c) => Math.abs(c.u) + CLIP.w / 2 <= w / 2 + 1e-9 && c.v >= 0 && c.v + CLIP.h <= h + 1e-9);
  /** A placement of `a` x `r` as the rules say: the diagonal pair for 1 x 1 when it fits, else a
   *  centred grid with its rows on the bed, 40 apart steps, the top one as high as fits. */
  const shaped = (p: Placement, w: number, h: number, a: number, r: number) => {
    if (p.diagonal) return a === 1 && r === 1 && p.clips.length === 2 && p.clips[1]!.u - p.clips[0]!.u === 20 && p.clips[1]!.v - p.clips[0]!.v === 20 && p.clips[0]!.v === 0;
    const vs = [...new Set(p.clips.map((c) => c.v))].sort((x, y) => x - y);
    const us = [...new Set(p.clips.map((c) => c.u))].sort((x, y) => x - y);
    return p.columns === a && p.rows === r && p.clips.length === a * r && vs.length === r && us.length === a &&
      vs[0] === 0 && vs.every((v) => v % 40 === 0) && Math.abs(us[0]! + us.at(-1)!) < 1e-9 && us.every((u, i) => i === 0 || u - us[i - 1]! === 40) &&
      (r === 1 || vs.at(-1)! + 40 + CLIP.h > h);
  };
  let sized = 0;
  for (let w = 30; w <= 400; w++) {
    for (let h = 15; h <= 400; h++) {
      sized++;
      const name = `${w} x ${h}`;
      const o = hangOptions(w, h);
      const auto = placeClips(w, h);
      check(o.auto.across === auto.columns && o.auto.rows === auto.rows, `${name}: auto is placeClips' choice`);
      check(JSON.stringify(placeGrid(w, h, o.auto.across, o.auto.rows)) === JSON.stringify(auto), `${name}: placeGrid at the auto count is placeClips`);
      check(o.max.across === clipColumns(w) && o.max.rows === Math.floor((h - CLIP.h) / 40) + 1, `${name}: max ${o.max.across} x ${o.max.rows}`);
      const two = w >= 60 || h >= DIAGONAL_HEIGHT;
      check(o.min.rows === 1 && o.min.across === (h >= DIAGONAL_HEIGHT ? 1 : two ? 2 : 1), `${name}: min ${o.min.across} x ${o.min.rows}`);
      check(o.min.across <= o.auto.across && o.auto.across <= o.max.across && o.min.rows <= o.auto.rows && o.auto.rows <= o.max.rows, `${name}: min <= auto <= max`);
      // The corners of the range, and asks outside it, which are held to it.
      for (const [a, r, ha, hr] of [
        [o.min.across, o.min.rows, o.min.across, o.min.rows], [o.max.across, o.max.rows, o.max.across, o.max.rows],
        [o.min.across, o.max.rows, o.min.across, o.max.rows], [o.max.across, o.min.rows, o.max.across, o.min.rows],
        [0, -3, o.min.across, o.min.rows], [99, 99, o.max.across, o.max.rows],
      ] as const) {
        const p = placeGrid(w, h, a, r);
        check(p.clips.length >= MIN_CLIPS || !two, `${name} at ${a} x ${r}: ${p.clips.length} clips, never under two`);
        check(onBack(p.clips, w, h) && onLattice(p.clips), `${name} at ${a} x ${r}: every clip on the back and on the lattice`);
        check(two ? shaped(p, w, h, ha, hr) : p.clips.length === 1 && p.clips[0]!.u === 0 && p.clips[0]!.v === 0, `${name} at ${a} x ${r}: held to ${ha} x ${hr}, placed by the rules`);
      }
    }
  }
  check(sized === 371 * 386, `swept ${sized} sizes for a chosen count`);
  // Every count in the range, on a coarser grid of sizes.
  for (let w = 30; w <= 400; w += 7) {
    for (let h = 15; h <= 400; h += 7) {
      const o = hangOptions(w, h);
      for (let a = o.min.across; a <= o.max.across; a++) {
        for (let r = o.min.rows; r <= o.max.rows; r++) {
          const p = placeGrid(w, h, a, r);
          const name = `${w} x ${h} at ${a} x ${r}`;
          check(p.clips.length >= MIN_CLIPS || (w < 60 && h < DIAGONAL_HEIGHT), `${name}: never under two clips`);
          check(onBack(p.clips, w, h) && onLattice(p.clips) && onBoard(p.clips, { x: 300, y: 520 }).every((s) => isSlot(s.x, s.y)), `${name}: on the back, on the lattice, every clip in a slot`);
          check(shaped(p, w, h, a, r) || (w < 60 && h < DIAGONAL_HEIGHT), `${name}: placed by the rules`);
        }
      }
    }
  }
  // Spot checks.
  check(placeGrid(80, 60, 1, 1).diagonal && placeGrid(80, 31, 1, 1).clips.length === 2 && !placeGrid(80, 31, 1, 1).diagonal, 'one across: the diagonal pair from 32 mm tall, two across below it');
  check(JSON.stringify(placeGrid(80, 200, 2, 2).clips.map((c) => c.v)) === '[0,0,160,160]', 'two rows on a 200 back: the bed and 160');
  check(JSON.stringify(placeGrid(80, 200, 1, 4).clips.map((c) => c.v)) === '[0,40,120,160]', 'four rows on a 200 back: 0, 40, 120 and 160');
  check(JSON.stringify(placeGrid(80, 200, 1, 9).clips.map((c) => c.v)) === '[0,40,80,120,160]', 'nine rows on a 200 back are held to the five that fit');
  check(JSON.stringify(placeGrid(200, 60, 3, 1).clips.map((c) => c.u)) === '[-40,0,40]', 'three across on 200 mm: centred, 40 apart');
}

// ---- spots on a back of any shape ---------------------------------------------------------------
{
  const key = (c: Clip) => `${c.u},${c.v}`;
  const same = (a: Clip[], b: Clip[]) => JSON.stringify(a.map(key)) === JSON.stringify(b.map(key));
  // A rectangle standing on the bed: spotsIn is backSlots.
  for (const w of [26, 30, 61, 80, 140, 240]) {
    for (const h of [12, 20, 44, 60, 150]) {
      for (const anchor of [{ u: 0, v: 0 }, { u: 20, v: 0 }, { u: -10, v: 0 }, { u: -8, v: 11 }]) {
        check(same(spotsIn(anchor, { u0: -w / 2, u1: w / 2, v0: 0, v1: h }), backSlots(w, h, anchor)), `spotsIn ${w}x${h} @${key(anchor)}: backSlots`);
      }
    }
  }
  // A back that starts above the bed, with a hole in it: every spot inside, on the anchor's lattice.
  const box = { u0: -50, u1: 50, v0: 10, v1: 90 };
  const hole = (c: Clip) => !(Math.abs(c.u) < 15 && c.v > 30 && c.v < 60);
  const spots = spotsIn({ u: 0, v: 0 }, box, CLIP, hole);
  check(spots.length > 0 && spots.every((c) => c.u - CLIP.w / 2 >= box.u0 && c.u + CLIP.w / 2 <= box.u1 && c.v >= box.v0 && c.v + CLIP.h <= box.v1), 'spotsIn: every spot inside the box');
  check(spots.every((c) => (c.u === 0 && c.v === 0) || fitsLattice(c.u, c.v)) && spots.every(hole), 'spotsIn: on the lattice, none in the hole');
  check(spots.length === spotsIn({ u: 0, v: 0 }, box).filter(hole).length && spots.length < spotsIn({ u: 0, v: 0 }, box).length, 'spotsIn: the hole turns down only its own spots');
  check(spots.every((c, i) => i === 0 || c.v > spots[i - 1]!.v || (c.v === spots[i - 1]!.v && c.u > spots[i - 1]!.u)), 'spotsIn: bottom row first, left to right');
}

// ---- mounts picked by the customer, and slid ---------------------------------------------------
{
  const key = (c: Clip) => `${c.u},${c.v}`;
  const same = (a: Clip[], b: Clip[]) => JSON.stringify(a.map(key)) === JSON.stringify(b.map(key));
  const rect = (w: number, h: number): Back => ({ u0: -w / 2, u1: w / 2, v0: 0, v1: h });
  const onOneLattice = (cs: Clip[]) => cs.every((c) => cs.every((d) => (c.u === d.u && c.v === d.v) || fitsLattice(c.u - d.u, c.v - d.v)));
  for (const hang of ['clips', 'hooks'] as const) {
    for (const w of [26, 30, 60, 80, 140, 240]) {
      for (const h of [40, 60, 100, 200]) {
        const name = `${hang} ${w}x${h}`;
        const plain = placeMounts(rect(w, h), hang);
        // Unpicked and unslid: exactly the engine's, as every accessory has always built it.
        check(same(plain.hangers, hangersOf(w, h, hang)), `${name}: Auto is the engine's own`);
        check(same(placeMounts(rect(w, h), hang, { across: 1, rows: 2 }).hangers, hangersOf(w, h, hang, { across: 1, rows: 2 })), `${name}: a count is the engine's own`);
        // The free spots: legal, clear of the mounts, on their lattice.
        const taken = new Set(plain.hangers.map(key));
        check(plain.spots.every((c) => !taken.has(key(c)) && fitsBack(rect(w, h), hang, c)), `${name}: free spots fit and are free`);
        check(onOneLattice([...plain.hangers, ...plain.spots]), `${name}: mounts and spots on one lattice`);
        // Every spot the back has is a mount or a free spot.
        const all = spotsIn(plain.hangers[0]!, rect(w, h), CLIP, (c) => fitsBack(rect(w, h), hang, c));
        check(all.length === plain.spots.length + plain.hangers.filter((c) => fitsBack(rect(w, h), hang, c)).length, `${name}: nothing lost`);
        // Picking every spot there is: every one is built.
        const every = placeMounts(rect(w, h), hang, null, { at: [...plain.hangers, ...plain.spots] });
        check(every.spots.length === 0 && every.hangers.length === all.length, `${name}: picking every spot builds every spot`);
        // One picked spot: built alone, the rest free.
        if (plain.spots.length) {
          const one = placeMounts(rect(w, h), hang, null, { at: [plain.spots[0]!] });
          check(same(one.hangers, [plain.spots[0]!]) && one.spots.length === all.length - 1, `${name}: one picked spot`);
        }
        // Slid: the same mounts moved, those still on the back.
        for (const shift of [[-8, 11], [SHIFT_RANGE, 0], [0, -SHIFT_RANGE], [-SHIFT_RANGE, SHIFT_RANGE]] as const) {
          const slid = placeMounts(rect(w, h), hang, null, { shift });
          const want = plain.hangers.map((c) => ({ u: c.u + shift[0], v: c.v + shift[1] })).filter((c) => fitsBack(rect(w, h), hang, c));
          check(same(slid.hangers, want), `${name}: slid ${shift}`);
          check(slid.spots.every((c) => fitsBack(rect(w, h), hang, c)) && onOneLattice([...slid.hangers, ...slid.spots]), `${name}: slid ${shift}, spots legal`);
        }
      }
    }
  }
  // Hooks: no lip below the bed, so a hook never slides lower than its drop.
  check(placeMounts(rect(80, 100), 'hooks', null, { shift: [0, -4] }).hangers.every((c) => c.v - HOOK.drop >= 0), 'hooks slid down: lips stay on or above the bed');
  check(placeMounts(rect(80, 100), 'clips', null, { shift: [0, -4] }).hangers.every((c) => c.v >= 0), 'clips slid down: the bottom row leaves');
  // Every mount taken away: none built, every spot offered.
  const none = placeMounts(rect(80, 60), 'clips', null, { at: [] });
  check(none.hangers.length === 0 && none.spots.length === backSlots(80, 60, hangersOf(80, 60, 'clips')[0]!).length, 'none picked: every spot free');
  // A pick off the first one's lattice is dropped; a pick made twice is built once.
  const odd = placeMounts(rect(200, 100), 'clips', null, { at: [{ u: 0, v: 0 }, { u: 20, v: 0 }, { u: 40, v: 0 }, { u: 40, v: 0 }] });
  check(same(odd.hangers, [{ u: 0, v: 0 }, { u: 40, v: 0 }]), 'off the lattice: dropped; twice: once');
  // A back that starts above the bed: the engine's lowest row at its foot; a hook's at its lip's height.
  check(hangersIn(80, 15, 100, 'clips').every((c) => c.v >= 15) && hangersIn(80, 15, 100, 'clips')[0]!.v === 15, 'a raised back: clips from its foot');
  // Hooks: the whole set lifted to the back's top, no lip below the bed or the back's foot.
  const raised = (v0: number) => hangersIn(80, v0, 100, 'hooks');
  check([3, 12].every((v0) => raised(v0).every((c) => c.v >= Math.max(v0, HOOK.drop)) && Math.max(...raised(v0).map((c) => c.v)) === 100 - CLIP.h), `a raised back: hooks as high as it goes (${raised(12).map((c) => c.v)})`);
  // A back that is not a rectangle turns some of the engine's spots down: they are left out.
  const arch: Back = { ...rect(120, 100), fits: (c) => Math.abs(c.u) > 35 || c.v > 30 };
  const archMounts = placeMounts(arch, 'clips');
  check(archMounts.hangers.length >= 2 && archMounts.hangers.every((c) => arch.fits!(c)), 'an arch: every mount where it fits');
  // ...and when it turns every one of them down, it hangs by its two lowest free ones.
  const band: Back = { ...rect(120, 100), fits: (c) => c.v >= 40 && c.v <= 70 };
  const bandMounts = placeMounts(band, 'clips');
  check(same(bandMounts.hangers, [{ u: -40, v: 40 }, { u: 40, v: 40 }]), `a back flat only in a band: its two lowest spots, far apart (${JSON.stringify(bandMounts.hangers)})`);
  // ...and when it leaves one, the free spot farthest from that one joins it.
  const narrow: Back = { ...rect(120, 100), fits: (c) => (c.u === 0 && c.v === 80) || (Math.abs(c.u) <= 20 && c.v <= 20) };
  const narrowMounts = placeMounts(narrow, 'clips');
  check(narrowMounts.hangers.length === 2 && narrowMounts.hangers.some((c) => c.u === 0 && c.v === 80) && narrowMounts.hangers.every((c) => narrow.fits!(c)), `one left: a second, far from it (${JSON.stringify(narrowMounts.hangers)})`);
  check(placeMounts({ ...rect(120, 100), fits: (c) => c.u === 0 && c.v === 80 }, 'clips').hangers.length === 1, 'one spot in all: one mount, the most there is');
  // Slid until nothing is left, it stays empty: the slide is the customer's.
  check(placeMounts(band, 'clips', null, { shift: [0, 20] }).hangers.length === 0, 'a band slid off: nothing chosen for them');
}

// ---- fit ---------------------------------------------------------------------------------------
// Hooks: the whole top row as high as the back goes, one at each end of the bottom row; one column,
// one on the bed and one as high as fits.
for (const w of [20, 26.1, 30, 40, 59, 60, 80, 86, 100, 120, 126.1, 140, 200, 320]) {
  for (const h of [5, 12, 20, 31.9, 32, 51.9, 52, 62, 72, 82, 92, 100, 200, 300]) {
    const p = placeHooks(w, h), name = `hooks ${w} x ${h}`;
    const cols = clipColumns(w), n = Math.floor((h - CLIP.h) / 20 + 1e-9);
    const vs = [...new Set(p.clips.map((c) => c.v))].sort((a, b) => a - b);
    const us = (v: number) => p.clips.filter((c) => c.v === v).map((c) => c.u);
    check(p.clips.every((c) => Math.abs(c.u) + CLIP.w / 2 <= w / 2 + 1e-9 && c.v >= 0 && c.v + CLIP.h <= Math.max(h, CLIP.h) + 1e-9), `${name}: every hook on the back`);
    check(p.clips.slice(1).every((c) => fitsLattice(c.u - p.clips[0]!.u, c.v - p.clips[0]!.v)), `${name}: on the lattice`);
    const highest = vs[vs.length - 1]!;
    if (cols >= 2 && n >= 2) {
      // The top row as high as fits: one more step of 20 would not.
      check(vs.length === 2 && vs[0] === 0 && highest === n * 20 && highest + 20 + CLIP.h > h, `${name}: a bottom row and a top row as high as fits (${vs})`);
      check(us(highest).length === cols, `${name}: every column in the top row (${us(highest).length} of ${cols})`);
      const low = us(0);
      check(low.length === 2 || (low.length === 1 && low[0] === 0), `${name}: one at each end of the bottom row, or the middle one (${low})`);
      // The bottom ends are the widest the row's slots allow.
      check(low.length < 2 || Math.abs(low[0]!) + 40 > w / 2 - 10, `${name}: the bottom ends as far out as fit (${low})`);
    } else if (cols === 1 && n >= 2) {
      // One on the bed, one as high as fits: straight above for an even lift, 20 across for an odd one,
      // or a step lower on a back too narrow for that.
      const lift = highest / 20;
      const across = Math.abs(p.clips[1]!.u - p.clips[0]!.u);
      check(p.clips.length === 2 && vs[0] === 0 && (highest === n * 20 || (n % 2 === 1 && w < 26.1 && highest === (n - 1) * 20)) && across === (lift % 2 ? 20 : 0), `${name}: one on the bed and one as high as fits (${vs}, ${across} across)`);
    } else if (cols === 1 && p.diagonal) {
      check(p.clips.length === 2 && n === 1 && highest === 20 && vs[0] === 0, `${name}: the diagonal pair, the back too short for more (${vs})`);
    } else {
      check(vs.length === 1 && us(0).length === cols, `${name}: one row, every column`);
    }
  }
}
check(JSON.stringify(placeHooks(140, 62).clips) === JSON.stringify([{ u: -60, v: 0 }, { u: 60, v: 0 }, { u: -60, v: 40 }, { u: -20, v: 40 }, { u: 20, v: 40 }, { u: 60, v: 40 }]), `hooks 140 x 62: four on top, the two ends below (${JSON.stringify(placeHooks(140, 62).clips)})`);
check(JSON.stringify(placeHooks(40, 60).clips) === JSON.stringify([{ u: 0, v: 0 }, { u: 0, v: 40 }]), 'hooks on a thin part: one on the bed, one 40 straight above');
check(JSON.stringify(placeHooks(40, 75).clips) === JSON.stringify([{ u: -10, v: 0 }, { u: 10, v: 60 }]), `hooks on a thin part 75 tall: one on the bed, one 60 up and 20 across (${JSON.stringify(placeHooks(40, 75).clips)})`);
check(JSON.stringify(placeHooks(20, 75).clips) === JSON.stringify([{ u: 0, v: 0 }, { u: 0, v: 40 }]), 'hooks on a part too thin for 20 across, 75 tall: the top a step lower, straight above');
check(JSON.stringify(placeHooks(40, 40).clips) === JSON.stringify([{ u: -10, v: 0 }, { u: 10, v: 20 }]), 'hooks on a thin part with room for one step: the diagonal pair');
check(JSON.stringify(placeHooks(20, 60).clips) === JSON.stringify([{ u: 0, v: 0 }, { u: 0, v: 40 }]), 'hooks on a part too thin for the diagonal: one above the other');
check(JSON.stringify(placeHooks(80, 82).clips) === JSON.stringify([{ u: 0, v: 0 }, { u: -20, v: 60 }, { u: 20, v: 60 }]), `hooks 80 x 82: two on top at 60, the middle one below (${JSON.stringify(placeHooks(80, 82).clips)})`);
check(JSON.stringify(placeHooks(140, 85).clips) === JSON.stringify([{ u: -40, v: 0 }, { u: 40, v: 0 }, { u: -60, v: 60 }, { u: -20, v: 60 }, { u: 20, v: 60 }, { u: 60, v: 60 }]), `hooks 140 x 85: four on top at 60, the ends 20 in below (${JSON.stringify(placeHooks(140, 85).clips)})`);
// The rule's rows from the lowest lip on the bed, the whole set lifted until the top row's root meets
// the top of the back: 70 - 12 - (8 + 40) = 10 mm.
check(JSON.stringify(hangersIn(140, 0, 70, 'hooks')) === JSON.stringify(placeHooks(140, 62).clips.map((c) => ({ u: c.u, v: c.v + HOOK.drop + 10 }))), 'hangersIn takes the hooks rule, lifted to the top of the back');
check(JSON.stringify(hangersIn(140, 0, 60, 'hooks')) === JSON.stringify(placeHooks(140, 52).clips.map((c) => ({ u: c.u, v: c.v + HOOK.drop }))), 'hangersIn: a back the rows fill exactly, the lowest lip on the bed');
check(JSON.stringify(hangersIn(140, 0, 70, 'clips')) === JSON.stringify(placeClips(140, 70).clips), 'clips keep their own rule');

check(FITS.snug.gap === 5.0 && FITS.standard.gap === 5.1 && FITS.loose.gap === 5.2, 'fit: gaps 5.0 / 5.1 / 5.2');
check(FITS.snug.grip === 4.95 && FITS.standard.grip === 5.05 && FITS.loose.grip === 5.15, 'fit: the hook bar grip moves with the gap');
check(JSON.stringify(fitFor('snug', 3)) === '{"fit":"snug","loosened":false}', 'fit: three clips keep the fit asked for');
check(JSON.stringify(fitFor('snug', 4)) === '{"fit":"standard","loosened":true}', 'fit: four clips loosen one step');
check(JSON.stringify(fitFor('standard', 6)) === '{"fit":"loose","loosened":true}', 'fit: Standard becomes Loose at six clips');
check(JSON.stringify(fitFor('loose', 6)) === '{"fit":"loose","loosened":false}', 'fit: Loose stays Loose and says nothing');

if (failures) {
  console.error(`${failures} of ${checks} checks failed`);
  process.exit(1);
}
console.log(`pegboard: ${checks} checks passed`);
