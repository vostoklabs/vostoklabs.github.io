// Under node there is no Vite: `import.meta.glob` (the font files' URL table in @vostok/fonts) is
// defined to this, which finds nothing. Import it first, before anything that reaches the fonts.
(globalThis as { __viteGlob?: () => object }).__viteGlob = () => ({});
export {};
