import type { ItemCategory, ItemType } from '../types/detective';

export interface DemoItemTemplate {
  type: ItemType;
  title: string;
  category: ItemCategory;
  description: string;
  primaryColor: string;
  brandOrModel: string;
  locationZone: string;
  locationDetail: string;
  hoursAgo: number;
  imageUrl: string;
  aiTags: string[];
  privateClues?: {
    distinctiveMarks: string[];
    finderNotes: string;
  };
}

export const DEMO_SAMPLE_CASES: DemoItemTemplate[] = [
  {
    type: 'found',
    title: 'Black Wireless Over-Ear Headphones in Zip Case',
    category: 'Electronics',
    description:
      'Found resting on an oak study table near the west window bays in Alder Main Library. Headphones were stored inside a dark fabric hard-shell zip case.',
    primaryColor: 'Matte Black',
    brandOrModel: 'Sony WH-1000XM Series',
    locationZone: 'Alder Main Library',
    locationDetail: '2nd Floor Quiet Reading Room, West Window Table',
    hoursAgo: 3,
    imageUrl: '/src/assets/images/item_headphones_case_1796895737137.jpg',
    aiTags: ['headphones', 'wireless', 'black', 'hard-case', 'library'],
    privateClues: {
      distinctiveMarks: [
        'Small blue geometric diamond sticker on front lower edge of the fabric case',
        'Visible silver scratch marks near the left earcup hinge arm',
        'Sony logo printed on the headband hinge',
      ],
      finderNotes: 'Turned in to Alder Library Ground Circulation Desk right after afternoon study block.',
    },
  },
  {
    type: 'lost',
    title: 'Noise-Cancelling Headphones in Travel Case',
    category: 'Electronics',
    description:
      'Left my matte black over-ear wireless headphones in their dark zippered case while studying philosophy books on the 2nd floor of Alder Main Library before my afternoon seminar.',
    primaryColor: 'Black',
    brandOrModel: 'Sony',
    locationZone: 'Alder Main Library',
    locationDetail: '2nd Floor Reading Room near the windows',
    hoursAgo: 5,
    imageUrl: '',
    aiTags: ['headphones', 'sony', 'black', 'case', 'library'],
  },
  {
    type: 'found',
    title: 'Charcoal Wool-Felt 14-Inch Laptop Sleeve',
    category: 'Bags & Sleeves',
    description:
      'Found on a wooden cafe table in Westgate Student Union with a laptop inside. Handed over safely to the Student Union Info Desk.',
    primaryColor: 'Heather Charcoal',
    brandOrModel: 'Hearth & Home',
    locationZone: 'Westgate Student Union',
    locationDetail: 'Main Cafe Seating Area, Table near North Windows',
    hoursAgo: 2,
    imageUrl: '/src/assets/images/item_laptop_sleeve_1796895740546.jpg',
    aiTags: ['laptop-sleeve', 'charcoal', 'felt', 'zipper', 'student-union'],
    privateClues: {
      distinctiveMarks: [
        'Tan leather zipper pull tab embossed with "HEARTH & HOME"',
        'Small antique brass compass charm clipped onto the zipper ring',
        'Heather gray speckled wool felt exterior with silver aluminum laptop inside',
      ],
      finderNotes: 'Secured behind the Student Union Room 104 counter.',
    },
  },
  {
    type: 'lost',
    title: 'Gray Felt Laptop Sleeve with 14" MacBook',
    category: 'Bags & Sleeves',
    description:
      'Forgot my dark gray felt laptop sleeve on one of the wooden coffee tables at Westgate Student Union after grabbing lunch between lectures.',
    primaryColor: 'Dark Gray',
    brandOrModel: '14-inch Laptop Sleeve',
    locationZone: 'Westgate Student Union',
    locationDetail: 'Student Union Cafe tables',
    hoursAgo: 4,
    imageUrl: '',
    aiTags: ['laptop', 'sleeve', 'felt', 'gray', 'cafe'],
  },
  {
    type: 'found',
    title: 'Forest Green Insulated Stainless Water Bottle',
    category: 'Bottles & Gear',
    description:
      'Matte green 32oz wide-mouth stainless water bottle with black carrying loop cap left on the concrete stairwell landing inside Meridian Lecture Hall.',
    primaryColor: 'Forest Green',
    brandOrModel: 'Insulated Flask 32oz',
    locationZone: 'Meridian Lecture Hall',
    locationDetail: 'Central Concrete Stairwell Landing',
    hoursAgo: 4,
    imageUrl: '/src/assets/images/item_water_bottle_1796895741377.jpg',
    aiTags: ['water-bottle', 'green', 'insulated', 'stainless', 'lecture-hall'],
    privateClues: {
      distinctiveMarks: [
        'Minimalist white mountain peaks line-art sticker centered near lower third',
        'Noticeable circular dent along the bottom front rim',
        'Black flexible handle loop cap',
      ],
      finderNotes: 'Picked up after 11am physics lecture and logged at Campus Safety.',
    },
  },
  {
    type: 'lost',
    title: 'Matte Green Insulated Water Bottle',
    category: 'Bottles & Gear',
    description:
      'Dropped or left my dark green stainless steel water bottle with a black loop handle somewhere on the stairs exiting Meridian Lecture Hall.',
    primaryColor: 'Green',
    brandOrModel: 'Wide-Mouth Flask',
    locationZone: 'Meridian Lecture Hall',
    locationDetail: 'Main stairwell after morning lecture',
    hoursAgo: 6,
    imageUrl: '',
    aiTags: ['bottle', 'green', 'stainless', 'meridian'],
  },
  {
    type: 'found',
    title: 'Worn Cognac Brown Bifold Leather Wallet',
    category: 'Wallets & IDs',
    description:
      'Distressed brown leather bifold wallet found sitting on a granite stone bench along the walkway in Founders Stone Courtyard.',
    primaryColor: 'Cognac Brown',
    brandOrModel: 'Full-Grain Leather Bifold',
    locationZone: 'Founders Stone Courtyard',
    locationDetail: 'East Granite Bench facing Archway',
    hoursAgo: 7,
    imageUrl: '/src/assets/images/item_leather_wallet_1796895739020.jpg',
    aiTags: ['wallet', 'leather', 'brown', 'bifold', 'courtyard'],
    privateClues: {
      distinctiveMarks: [
        'Rounded leather clasp tab with an antique brass snap button on right edge',
        'Heavy vertical wear patina along the center fold',
        'Contrast stitched perimeter',
      ],
      finderNotes: 'Turned in to Student Union Info Desk without opening card pockets.',
    },
  },
  {
    type: 'found',
    title: 'Navy Campus Lanyard with Keys and USB Drive',
    category: 'Keys & Lanyards',
    description:
      'Woven dark navy fabric lanyard with a clear vertical card holder sleeve and metal keyring found on the ground floor terrazzo hallway of Barton Science Hall.',
    primaryColor: 'Navy Blue',
    brandOrModel: 'Campus Lanyard + Keyset',
    locationZone: 'Barton Science Hall',
    locationDetail: '1st Floor Terrazzo Corridor outside Lab 112',
    hoursAgo: 8,
    imageUrl: '/src/assets/images/item_keys_lanyard_1796895739631.jpg',
    aiTags: ['lanyard', 'keys', 'usb', 'navy', 'science-hall'],
    privateClues: {
      distinctiveMarks: [
        'Two brass Yale keys on the split ring',
        'Silver brushed metal Kingston 16GB USB flash drive attached to keyring',
        'Sewn dark tag reading "UNIVERSITY A." on the navy strap',
      ],
      finderNotes: 'Stored at Barton Hall Atrium Security Kiosk.',
    },
  },
];
