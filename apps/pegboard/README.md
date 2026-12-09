# Pegboard Studio

Hooks, holders and shelves for a pegboard wall, made to your size.

```bash
pnpm --filter pegboard dev --port 5330 --strictPort
```

Scaffolded from `apps/generator-template` with `pnpm new:generator`. That template's
[README](../generator-template/README.md) is still the reference for the layout, the rules
for the rail's categories and the settings in them, the numbered `main.ts` walkthrough, the
export rules and the "nothing may jump" bar — read it there rather than copying it here, so
it stays true when the kit moves.

## What is app-specific here

- `src/geometry/build.ts` — the builder. Runs in the worker with manifold-3d and hands back
  one mesh per part, each on its own filament.
- `src/worker.ts` — the geometry worker: loads manifold-3d and answers build requests.
- `src/state.ts` — the settings object; Save/Load serialise exactly this.
- `src/main.ts` — the controls, the rail's categories and what goes on the right.
- `tests/geometry.test.mts` — what the geometry promises, checked in node without a browser.
- `src/style.css` — only what is unique to this app. Anything a second generator could
  want belongs in `@vostok/ui-kit`.

The product lines that name the board it fits (subtitle and disclaimer) come from
`@vostok/brand`, never from the app.
