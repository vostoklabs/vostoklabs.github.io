# Pen Topper Generator

Snap-on pen and pencil toppers with names, symbols and a socket that fits your pen.

```bash
pnpm --filter pen-topper dev
```

The [template's README](../generator-template/README.md) is the reference for the layout, the
export rules and the "nothing may jump" bar.

## What is app-specific here

- `src/state.ts`: the settings, the pens they start from, and `readSettings()`, the one way a
  file, a link or a host's project comes in. Save writes exactly this object.
- `src/mount.ts`: the screen. The text is laid out here, where the fonts are.
- `src/geometry/buildTopper.ts`: the solids, one part per color; `noAms.ts` has the heights the
  colors start at and where the printer pauses. Both run in `src/workers/geometry.worker.ts`.
- `src/diagnose.ts`: what a build has to say about the topper, in the customer's words.
- `src/batch.ts`: a set of names: the list, the layout on the plates, one object for each name.
- `src/export.ts`: the 3MF.

`pnpm --filter pen-topper test` builds real toppers and drives the real screen, in node.
