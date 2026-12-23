// Message ideas: texts that fill a gift's fields with one click. Plain things people really write to
// each other: no wordplay on the gift, no punch lines. None is a line from a song, a film or a book,
// and each fits its gift.
export interface Idea {
  /** What its button says, when that is not the text itself. */
  label?: string;
  /** The text of each field it fills, in the order of `fields`. `{them|Mia}`: the typed name. */
  fill: string[];
}
export interface Ideas {
  /** The keys of the fields an idea fills. */
  fields: string[];
  ideas: Idea[];
}

const say = (...texts: string[]): Idea[] => texts.map((t) => ({ fill: [t] }));
const set = (label: string, ...rows: string[]): Idea => ({ label, fill: [rows.join('\n')] });
const both = (...rows: string[][]): Idea[] => rows.map((fill) => ({ fill }));

export const IDEAS: Record<string, Ideas> = {
  'love-you-more': {
    fields: ['front', 'top', 'bottom'],
    ideas: both(
      ['For {them|Mia}', 'I love you more', 'The end. I win. ♥'],
      ['For Mom', 'Thanks for picking up', 'every time I call'],
      ['For {them|Mia}', 'Happy anniversary', 'Love, {you|Leo}'],
      ['For {them|Mia}', 'Happy birthday', 'Love, {you|Leo}'],
      ['For {them|Mia}', 'No special reason', 'I just love you'],
      ["I'm sorry", 'I was wrong', "Don't get used to it"],
      ['For {them|Mia}', 'Ten years', "I'd do it all again"],
    ),
  },
  'heart-box': {
    fields: ['inside'],
    ideas: say('With all\nmy love', 'I love you', 'Happy\nanniversary', 'Thank you\nfor everything', 'Happy\nbirthday', 'Sorry I was\nsuch a pain', 'Get well\nsoon'),
  },
  'chocolate-box': {
    fields: ['name'],
    ideas: say('For {them|Mia}', 'Happy anniversary', 'For a long week', 'Happy birthday', 'Thank you, Mom', 'Get well soon', 'Hands off'),
  },
  'open-heart': {
    fields: ['inside'],
    ideas: say('You are my\nfavorite person', 'Happy\nanniversary', 'I love you', 'Glad I\nmet you', 'Thank you for\nputting up\nwith me', 'Come home\nsoon'),
  },
  'bow-box': {
    fields: ['tag'],
    ideas: say('For\n{them|Mia}', 'Happy\nbirthday', 'Thank\nyou', 'Open\nme first', 'From\n{you|Leo}', 'Not\nsocks'),
  },
  matchbox: {
    fields: ['top', 'inside'],
    ideas: both(
      ['A little\nsomething', 'I love you'],
      ['For\n{them|Mia}', 'Happy\nanniversary'],
      ['For Mom', 'Thank you\nfor everything'],
      ['Happy\nbirthday', 'Love,\n{you|Leo}'],
      ['Gas money', 'Come home\nsometimes'],
      ['Spare key', 'Come over\nany time'],
      ['Emergency\nchocolate', 'Do not\nshare'],
      ['Thank you', 'I owe you\ndinner'],
    ),
  },
  'little-sign': {
    fields: ['front'],
    ideas: say('CAUTION\nI LOVE\nYOU', 'CLOSED\nGO ASK\nDAD', 'CAUTION\n{them|MIA} IS\nHUNGRY', 'NOTICE\nDAD IS\nRESTING\nHIS EYES', 'NOTICE\nMOM IS\nOFF DUTY', 'NOTICE\nI STILL\nLIKE YOU', 'WARNING\nTALKS\nDURING\nMOVIES', 'CAUTION\nFORTY\nTODAY'),
  },
  'names-heart': {
    fields: ['base'],
    ideas: say('Since 2024', 'June 14, 2025', 'Just married', 'Our first home', '50 years together'),
  },
  'ring-box': {
    fields: ['inside'],
    ideas: say('Love, {you|Leo}', 'Happy anniversary', 'Saw it, thought of you', 'Happy birthday', 'Thank you, Mom', "This was Grandma's", 'You earned it'),
  },
  'keychain-box': {
    fields: ['inside'],
    ideas: say('I love you', 'Drive safe', 'See you at home', 'Call your mother', 'Text me when you land', 'Welcome home', 'Proud of you', 'Emergency cash'),
  },
  'story-book': {
    fields: ['title', 'inside'],
    ideas: both(
      ['Our\nStory', 'For {them|Mia}\nwith love,\n{you|Leo}'],
      ['Ten\nYears', 'And I still\nlike you'],
      ['Happy\nAnniversary', 'I love you'],
      ['For\nMom', 'Thank you\nfor everything'],
      ['Best\nFriends', 'Since\nthird grade'],
      ['Our\nWedding', 'June 14, 2025'],
      ['Pack\nYour Bags', 'We leave\non Friday'],
    ),
  },
  'pocket-hug': {
    fields: ['title', 'word', 'message'],
    ideas: both(
      ['A little', 'hug', "for when I can't be there"],
      ['See you', 'at 3', "I'll be by the gate"],
      ['Good', 'luck', 'Call me after'],
      ['I miss', 'you', 'See you soon'],
      ['So', 'proud', 'of you'],
      ['Thank you', 'Dad', 'for every ride to practice'],
      ['Get well', 'soon', 'We all miss you'],
    ),
  },
  'candy-hearts': {
    fields: ['list'],
    ideas: [
      set('Classic', 'BE MINE', 'HUG ME', 'CUTIE PIE', 'KISS ME', 'MISS YOU', 'LOVE YOU'),
      set('Together for years', 'STILL CUTE', 'BUY MILK', 'YOU DRIVE', 'NAP FIRST', 'BED BY TEN', 'LOVE YOU'),
      set('Our names', '{you|LEO}', '{them|MIA}', 'SINCE 2024'),
      set('For friends', 'BEST FRIEND', 'CALL ME', 'TEXT BACK', 'LUNCH ON ME', 'TOLD YOU SO'),
      set('For kids', 'GOOD JOB', 'SO PROUD', 'HIGH FIVE', 'BIG HUG'),
    ],
  },
  'best-friends': {
    fields: ['left_word', 'right_word'],
    ideas: both(
      ['BEST', 'FRIENDS'],
      ['{you|LEO}', '{them|MIA}'],
      ['EARLY', 'LATE'],
      ['BIG', 'LITTLE'],
      ['MOM', 'ME'],
      ['DAD', 'ME'],
      ['DRIVER', 'DJ'],
      ['SINCE', '2012'],
    ),
  },
  'our-date': {
    fields: ['top'],
    ideas: say('The day we met', 'Our first date', 'Our wedding day', 'We got engaged', 'Moved in together', 'You were born', 'Graduation day'),
  },
  'candy-clicker': {
    fields: ['words'],
    ideas: say('HUG ME', 'LOVE YOU', 'KISS ME', 'CUTIE PIE', 'BE MINE', '{them|MIA}', 'DO NOT PRESS'),
  },
  coupons: {
    fields: ['title', 'who', 'list'],
    ideas: [
      { label: 'For my partner', fill: ['Love coupons', '{them|Mia}', 'Back rub\nBreakfast in bed\nMovie, your choice\nMorning to sleep in\nHome-cooked dinner\nNight off from dishes'] },
      { label: 'For peace at home', fill: ['Household coupons', '{them|Mia}', 'Argument, you win\nThermostat, your way\nParty we leave early\nErrand, no questions\nSpider removal\nReal apology'] },
      { label: 'For Mom', fill: ['Thank-you coupons', 'Mom', 'Breakfast in bed\nClean kitchen\nQuiet afternoon\nCar wash\nHour of phone help\nLoad of laundry'] },
      { label: 'For Dad', fill: ['Thank-you coupons', 'Dad', 'Mowed lawn\nCar wash\nNap, no interruptions\nHour with the remote\nCold drink, delivered\nTrip to the dump'] },
      { label: 'For kids', fill: ['Kid coupons', '{them|Mia}', 'Dinner, you pick\nExtra bedtime story\nLate bedtime\nIce cream trip\nSkipped chore\nMovie night'] },
      { label: 'For a friend', fill: ['I owe you', '{them|Mia}', 'Coffee\nRide to the airport\nHonest opinion\nDinner at my place\nWeek of cat sitting\nNight out, I drive'] },
      { label: 'For new parents', fill: ['I owe you', 'you two', 'Night of babysitting\nHome-cooked dinner\nTwo-hour nap\nLoad of laundry\nGrocery run\nLong shower'] },
    ],
  },
  reasons: {
    fields: ['title', 'list'],
    ideas: [
      { label: 'For my partner', fill: ['Why I love {them|Mia}', 'Your laugh\nYou make the coffee\nYou talk to the dog\nYou find my keys\nYou let me sleep in\nYou warm up the car\nYou kill the spiders\nYou laugh at my jokes\nYou wait up for me\nYou still hold my hand'] },
      { label: 'After many years', fill: ['After all these years', 'You save me a seat\nYou know my order\nYou ask how it went\nYou let me be wrong\nYou pretend I can sing\nYou fold the laundry\nYou still make me laugh\nYou still hold my hand'] },
      { label: 'For Mom', fill: ['Thank you, Mom', 'Your soup\nYou always call back\nYou kept my drawings\nYou drove me everywhere\nYou fed all my friends\nYou packed my lunches\nYou let me be wrong\nYou waited up for me'] },
      { label: 'For Dad', fill: ['Thank you, Dad', 'Your pancakes\nYou taught me to drive\nYou came to every game\nYou check my tires\nYou fix what I break\nYou lent me the car\nYou answered at 2 a.m.\nYour bad jokes'] },
      { label: 'For a friend', fill: ['Why I like {them|Mia}', 'You show up\nYou tell me the truth\nYou pick up the phone\nYou helped me move\nYou share your fries\nYou know my order\nYou laugh too loud\nYou keep secrets'] },
      { label: 'For Grandma', fill: ['Why we love Grandma', 'Your cookies\nYou slip us money\nYou win at cards\nYou tell old stories\nYou let us stay up late\nYou come to everything\nYou spoil us'] },
      { label: 'For my child', fill: ['Why we love {them|Mia}', 'Your questions\nYou sing in the car\nYou share your snacks\nYou make up dances\nYou try again\nYou tell long stories\nYou are a good friend\nYour hugs'] },
      { label: 'For a teacher', fill: ['From all of us', 'You are patient\nYou explain it twice\nYou say good morning\nYou learned our names\nYou laugh with us\nYou stay after school'] },
    ],
  },
  'class-cards': {
    fields: ['message'],
    ideas: say('You rock!', "Happy Valentine's", 'Save me a seat', 'See you at recess', 'Best teacher', 'High five!'),
  },
  'naughty-pass': {
    fields: ['title', 'small'],
    ideas: both(
      ['Naughty pass', 'Valid tonight'],
      ['Date night', 'Sitter is booked'],
      ['Massage pass', 'Thirty minutes, no rush'],
      ['Night off', 'I put the kids to bed'],
      ['Day in bed', 'Phones off'],
      ['Birthday pass', 'You decide, all day'],
      ['Stay-home pass', 'Skip one family event'],
    ),
  },
};
