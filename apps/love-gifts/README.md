# Love Gift Studio

Personal love gifts to print: pick one, type your names, download. Everything runs in the browser.

```bash
pnpm --filter love-gifts dev      # the app
pnpm --filter love-gifts test     # the page's rules, then every gift (about a minute)
```

The layout, the rail's rules, the export rules and the "nothing may jump" bar are the template's:
[generator-template/README.md](../generator-template/README.md).

## How it is put together

A gift is one file in `src/gifts/` that fills in the `Gift` type (`src/gift.ts`): the words it asks
for, its settings, its colours, its views and how it is built. The page, the worker and the picture
maker all read that one file. To add a gift: write the file, add it to `src/gifts/index.ts`, its
message ideas (if any) to `src/ideas.ts`, then make its picture.

| | |
|---|---|
| `src/kit/` | The toolbox gifts are built with: outlines, solids, letters, key rings, colour pairs, and `check.ts`, which slices a gift and says what would not print |
| `src/engines/` | What several gifts share: joints, hinges, clicker sockets, tickets |
| `src/worker.ts`, `src/builds.ts` | Builds off the page; a list of forty names rebuilds only the name that changed |
| `src/gallery.ts` | The front page |
| `src/main.ts` | The editor: one shell for every gift |
| `src/settings.ts`, `src/fields.ts` | The rail on the left and the fields on the right, made from the gift |
| `src/status.ts` | The line under the model, and what stops a download |
| `src/carry.ts` | Names and colours that come along from one gift to the next |
| `src/plate.ts`, `src/file.ts`, `src/project.ts` | The plates, the 3MF, and Save and Load |

## Tools (development only)

```bash
node tools/check.mjs <id>          # build with hard values, slice, say what would not print
node tools/shoot.mjs <id>          # a sheet of studio pictures of the real geometry
node tools/cards.mjs [<id>,…]      # the pictures the page shows; a test fails when one is out of date
node tools/symbols.mjs             # the small symbol drawings on the page
node tools/hub.mjs                 # the hub's pictures of the app and its icons
```
