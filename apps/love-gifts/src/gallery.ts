// The front page: every gift as a picture of itself, in the groups a person would look in.
import { galleryCard, galleryPage, themeToggleButton, topbarLinks, type GalleryPage } from '@vostok/ui-kit';
import { knowsName } from './carry';
import type { Gift, GroupId } from './gift';
import { GIFTS } from './gifts/index';
import { cardPicture } from './pictures';

const GROUPS: { id: GroupId; label: string }[] = [
  { id: 'keychains', label: 'Keychains' },
  { id: 'couples', label: 'Couple keychains' },
  { id: 'games', label: 'Games & fidgets' },
  { id: 'boxes', label: 'Boxes & wrapping' },
  { id: 'cards', label: 'Cards & coupons' },
  { id: 'signs', label: 'Signs' },
  { id: 'home', label: 'Home & desk' },
];

export interface Gallery {
  root: HTMLElement;
  /** Shown again: the line under the title says what comes along. */
  refresh(): void;
}

export function giftGallery(onPick: (g: Gift) => void): Gallery {
  const page: GalleryPage = galleryPage({
    title: 'Love Gift Studio',
    description: 'Pick a gift, type your names, 3D print it.',
    topbar: topbarLinks({ themeToggle: false }),
    railFoot: [themeToggleButton({ storageKey: 'love-gifts-theme', applyOnInit: false, variant: 'action' })],
    allLabel: 'All gifts',
    grid: { dense: true, minPx: 200, phoneMinPx: 150, aspect: '1 / 1' },
    groups: GROUPS.map(({ id, label }) => ({
      id,
      label,
      cards: GIFTS.filter((g) => g.group === id).map((g) => galleryCard({ name: g.name, blurb: g.line, compact: true, photo: true, thumb: cardPicture(g.id), onClick: () => onPick(g) })),
    })).filter((g) => g.cards.length),
  });
  return {
    root: page.root,
    refresh: () => page.setDescription(knowsName() ? 'Your names come along. Pick another gift.' : 'Pick a gift, type your names, 3D print it.'),
  };
}
