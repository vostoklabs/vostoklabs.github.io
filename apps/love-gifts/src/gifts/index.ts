// Every gift, in the order the gallery shows them.
import type { Gift } from '../gift';
import { gift as nameAndHeart } from './name-and-heart';
import { gift as nameHeart } from './name-heart';
import { gift as twoNames } from './two-names';
import { gift as lowPoly } from './low-poly';
import { gift as ourDate } from './our-date';
import { gift as ourSong } from './our-song';
import { gift as candyHearts } from './candy-hearts';
import { gift as puzzleHeart } from './puzzle-heart';
import { gift as brokenHeart } from './broken-heart';
import { gift as puzzlePieces } from './puzzle-pieces';
import { gift as heartAndTag } from './heart-and-tag';
import { gift as pixelHearts } from './pixel-hearts';
import { gift as bestFriends } from './best-friends';
import { gift as heartClicker } from './heart-clicker';
import { gift as nameClicker } from './name-clicker';
import { gift as loveClicker } from './love-clicker';
import { gift as candyClicker } from './candy-clicker';
import { gift as fidgetHeart } from './fidget-heart';
import { gift as ticTacToe } from './tic-tac-toe';
import { gift as ringBox } from './ring-box';
import { gift as heartBox } from './heart-box';
import { gift as keychainBox } from './keychain-box';
import { gift as bowBox } from './bow-box';
import { gift as openHeart } from './open-heart';
import { gift as storyBook } from './story-book';
import { gift as chocolateBox } from './chocolate-box';
import { gift as matchbox } from './matchbox';
import { gift as giftCard } from './gift-card';
import { gift as loveYouMore } from './love-you-more';
import { gift as coupons } from './coupons';
import { gift as reasons } from './reasons';
import { gift as classCards } from './class-cards';
import { gift as pocketHug } from './pocket-hug';
import { gift as naughtyPass } from './naughty-pass';
import { gift as littleSign } from './little-sign';
import { gift as namesHeart } from './names-heart';
import { gift as cakeTopper } from './cake-topper';
import { gift as bookmark } from './bookmark';
import { gift as ringDish } from './ring-dish';

export const GIFTS: Gift[] = [
  nameAndHeart,
  nameHeart,
  twoNames,
  lowPoly,
  ourDate,
  ourSong,
  candyHearts,
  puzzleHeart,
  brokenHeart,
  puzzlePieces,
  heartAndTag,
  pixelHearts,
  bestFriends,
  heartClicker,
  nameClicker,
  loveClicker,
  candyClicker,
  fidgetHeart,
  ticTacToe,
  ringBox,
  heartBox,
  keychainBox,
  bowBox,
  openHeart,
  storyBook,
  chocolateBox,
  matchbox,
  giftCard,
  loveYouMore,
  coupons,
  reasons,
  classCards,
  pocketHug,
  naughtyPass,
  littleSign,
  namesHeart,
  cakeTopper,
  bookmark,
  ringDish,
];
export const giftById = (id: string): Gift | undefined => GIFTS.find((g) => g.id === id);
