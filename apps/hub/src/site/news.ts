// "New this month" on the home page. Newest first; the first three are shown.

export interface NewsItem {
  /** Month, as YYYY-MM. */
  date: string;
  kind: 'New' | 'Update';
  /** A generator id from generators.json; the item links to its page. */
  generator: string;
  text: string;
}

export const NEWS: NewsItem[] = [
  { date: '2026-12', kind: 'New', generator: 'love-gifts', text: '39 personal love and Valentine gifts: keychains, boxes, cards and clickers with your names on them.' },
  { date: '2026-12', kind: 'New', generator: 'box-generator', text: 'Ten 3D-printable box mechanisms with custom compartment layouts, 330+ lid patterns, text, icons and image tracing.' },
  { date: '2026-12', kind: 'New', generator: 'pegboard', text: 'Hooks, bins, shelves and holders for your pegboard, sized to what hangs on them.' },
  { date: '2026-11', kind: 'New', generator: 'ornament-studio', text: 'Christmas baubles and ornaments with your names on them, with a hanger that screws in.' },
  { date: '2026-10', kind: 'New', generator: 'business-card', text: 'Business cards in two or three colours, with a QR code and a pocket for an NFC tag.' },
  { date: '2026-10', kind: 'New', generator: 'photo-frame', text: 'Photo frames, holders and song plaques for your prints, from Instant mini to A5.' },
  { date: '2026-10', kind: 'New', generator: 'laser-box', text: 'Laser-cut boxes: lift-off and hinged lids, open trays and chests of drawers.' },
  { date: '2026-10', kind: 'Update', generator: 'laser-studio', text: 'Keychain bases for the keychain templates.' },
  { date: '2026-10', kind: 'Update', generator: 'clicker', text: 'Symbols and more fonts for text caps.' },
  { date: '2026-10', kind: 'Update', generator: 'foldbox', text: 'Tray and lid on a plate each when one plate is too small for both, and the mailer’s tuck flap keeps its layers.' },
];
