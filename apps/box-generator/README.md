# 3D Box Generator

Design custom 3D-printable boxes with compartments, patterns, text, symbols, SVGs and images.

```bash
pnpm --filter box-generator dev
```

Scaffolded from `apps/generator-template` with `pnpm new:generator`. That template's
[README](../generator-template/README.md) is still the reference for the layout, the rules
for the rail's categories and the settings in them, the numbered `main.ts` walkthrough, the
export rules and the "nothing may jump" bar — read it there rather than copying it here, so
it stays true when the kit moves.

## What is app-specific here

- `src/geometry.ts` — the builder. Emits `{ name, positions, indices, color }` parts.
- `src/state.ts` — the settings object; Save/Load serialise exactly this.
- `src/main.ts` — the controls, the rail's categories and what goes on the right.
- `tests/geometry.test.mts` — what the geometry promises, checked without a browser.
- `src/style.css` — only what is unique to this app. Anything a second generator could
  want belongs in `@vostok/ui-kit`.
