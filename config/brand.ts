// Single source of truth for every Vostok Labs URL, price, and license string.
// Rule: NOTHING in any app hardcodes these - always import from @vostok/brand.
// A price or link change is one edit here.

export const BRAND = {
  name: 'Vostok Labs',
  urls: {
    // TODO(ian): replace with the real hub URL once deployed (and later, the custom domain)
    hub: 'https://vostoklabs.github.io',
    buyMeACoffee: 'https://buymeacoffee.com/vostoklabs',
    // The clicker's lifetime commercial licence, sold on Buy Me a Coffee.
    clickerLifetimeLicence: 'https://buymeacoffee.com/vostoklabs/e/584226',
    // The keycap generator's lifetime commercial licence, sold on Buy Me a Coffee.
    keycapLifetimeLicence: 'https://buymeacoffee.com/vostoklabs/e/584242',
    // Laser Box's lifetime commercial licence, sold on Buy Me a Coffee.
    laserBoxLifetimeLicence: 'https://buymeacoffee.com/vostoklabs/e/584245',
    // Ornament Studio's lifetime commercial licence, sold on Buy Me a Coffee.
    ornamentStudioLifetimeLicence: 'https://buymeacoffee.com/vostoklabs/e/608392',
    // 3D Box Generator's lifetime commercial licence, sold on Buy Me a Coffee.
    boxGeneratorLifetimeLicence: 'https://buymeacoffee.com/vostoklabs/e/608390',
    // Pegboard Studio's lifetime commercial licence, sold on Buy Me a Coffee.
    pegboardLifetimeLicence: 'https://buymeacoffee.com/vostoklabs/e/608485',
    makerworld: 'https://makerworld.com/en/@Vostok_Labs',
    makerworldModel: 'https://makerworld.com/en/models/',
    // The same commercial membership, sold on Buy Me a Coffee as well as on MakerWorld.
    buyMeACoffeeMembership: 'https://buymeacoffee.com/vostoklabs/membership',
    // The "Get commercial license" target (from the live clicker topbar):
    mwCommercial: 'https://makerworld.com/en/@Vostok_Labs#commercial-membership-open',
    github: 'https://github.com/vostoklabs',
    // Each app as one HTML file ("Download HTML file" on its hub page): the assets of the
    // site repo's "app-files" release, which the deploy rebuilds on every push. The site itself
    // has no room for them (GitHub Pages caps a site at 1 GB). A file name follows the slash.
    appFiles: 'https://github.com/vostoklabs/vostoklabs.github.io/releases/download/app-files/',
    // TODO(ian): verify — assumed from the repo name vostoklabs/Clicker-Generator
    clickerApp: 'https://vostoklabs.github.io/Clicker-Generator/',
    // The MakerWorld listing itself — the clicker links to it for the print profiles. It was
    // hardcoded in the app's sidebar copy, which is exactly what invariant #4 exists to stop.
    clickerListing: 'https://makerworld.com/en/models/2980346',
    keycapApp: 'https://vostoklabs.github.io/SVG-keycap-generator/',
    // The keycap generator's own MakerWorld listing, where the print profile and the
    // printing instructions live. It was written into the app's markup by hand, which is
    // exactly what this file exists to stop.
    keycapListing: 'https://makerworld.com/en/models/2959969',
    licenseTerms: 'https://vostoklabs.github.io/licences/terms/',
    licenseTermsPath: '/licences/terms/',
  },
  pricing: {
    currency: 'USD',
    subscription: {
      month: 15,
      quarter: 40,
      year: 150,
      covers: 'the entire catalog',
      note: 'valid while the membership is active',
    },
    // Sold per generator on Buy Me a Coffee: Clicker, Keycap, Laser Box, Ornament Studio, 3D Box Generator and Pegboard Studio.
    lifetime: {
      one: 99,
      covers: 'one generator',
      note: 'one-time payment, yours forever',
    },
  },
  stats: {
    generators: 15,
    makerworldModels: '107',
    makerworldSplit: '95 3D · 12 Laser',
    printProfiles: '180',
    totalDownloads: '100k+',
    boxSeriesDownloads: '50k+',
  },
  freeTierLine:
    'Free for personal use. Selling prints requires a commercial license.',
  // Pegboard Studio's lines that name the board it fits. The board's maker never appears in the
  // product's name, title or logo: only here, in the subtitle and the disclaimer under it.
  pegboard: {
    subtitle: 'Hooks, holders and shelves that fit IKEA SKÅDIS pegboards.',
    disclaimer:
      'Independent product, not affiliated with, sponsored or endorsed by IKEA. IKEA and SKÅDIS are trademarks of their respective owners.',
  },
} as const;

export type Brand = typeof BRAND;
