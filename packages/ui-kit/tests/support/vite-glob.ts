// Imported first by a test that loads @vostok/fonts (the symbol library reads its symbol names
// there). `import.meta.glob` exists only under Vite; the test's esbuild line defines it as this,
// which finds no font files, so the module loads in node.
(globalThis as { __viteGlob?: () => Record<string, never> }).__viteGlob = () => ({});
