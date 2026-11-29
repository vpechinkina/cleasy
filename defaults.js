// Generic starting settings and tasks: no personal data lives in the repository.
// Everything is set up in the app (Settings, Products, All tasks) or loaded from a backup file.
// Tasks added here in future versions appear for the user automatically (matched by id)
// unless they deleted them.

export const DEFAULT_SETTINGS = {
  age: null,
  skinType: '',
  skinZones: {}, // for combination skin: { forehead: 'oily', cheeks: 'normal', … }
  hasAllergies: false,
  allergies: '',
  notes: '',
  noBra: false,
  introDone: false, // the first-launch intro (profile questions) was shown
  planStart: null, // set to the first launch date; week-by-week plans count from it
  dayStart: '04:00', // check-offs before this time still count for the previous day
  cycleLength: 28, // approximate; replaced by the real average once there's enough data
  periodLength: 5,
};

export const SKIN_TYPES = {
  normal: 'Normal',
  dry: 'Dry',
  oily: 'Oily',
  combination: 'Combination',
  sensitive: 'Sensitive',
};

/** Face zones asked about for combination skin. */
export const SKIN_ZONES = {
  forehead: 'Forehead',
  nose: 'Nose',
  chin: 'Chin',
  cheeks: 'Cheeks',
  undereye: 'Under the eyes',
};

export const PRODUCT_TYPES = {
  cleanser: 'Cleanser',
  toner: 'Toner',
  serum: 'Serum',
  retinoid: 'Retinoid',
  exfoliant: 'Exfoliant / mask',
  moisturizer: 'Moisturizer',
  eye: 'Eye cream',
  spf: 'Sunscreen',
  shampoo: 'Shampoo',
  dandruff: 'Anti-dandruff shampoo',
  conditioner: 'Conditioner',
  bodywash: 'Shower gel / body wash',
  body: 'Body care',
  makeup: 'Makeup',
  other: 'Other',
};

/** Which routine task a new product of each type is attached to by default. */
export const PRODUCT_TASK = {
  cleanser: 'wash',
  toner: 'tonic',
  moisturizer: 'cream',
  retinoid: 'retinol',
  exfoliant: 'mask',
  spf: 'spf',
  shampoo: 'hair',
  dandruff: 'hair',
  conditioner: 'hair',
  bodywash: 'shower',
};

export const GROUPS = {
  morning: 'Morning',
  evening: 'Evening',
  daily: 'Every day',
  hair: 'Hair',
  bed: 'Bed',
  towels: 'Towels',
  clothes: 'Clothes',
  body: 'Body',
  period: 'Period',
  health: 'Health',
  other: 'Other',
};

export const KINDS = {
  daily: 'Every day',
  weekly: 'On weekdays',
  cycle: 'Every N–M days',
  uses: 'After N–M uses',
  hours: 'Every N–M hours',
  once: 'Once',
};

// productTypes: which product types a task can use ([] = no products, e.g. clothes).
export const DEFAULT_TASKS = [
  // ── Evening routine ───────────────────────────────────────────
  {
    id: 'wash',
    productTypes: ['cleanser'],
    name: 'Cleanse face',
    group: 'evening',
    kind: 'daily',
    order: 10,
    waterBefore: true,
    rinseAfter: true,
    note: 'Whole face, then pat dry with the face towel.',
  },
  {
    id: 'mask',
    productTypes: ['exfoliant'],
    name: 'Exfoliating mask',
    group: 'evening',
    kind: 'weekly',
    days: [0],
    order: 20,
    enabled: false,
    leaveMin: 10,
    rinseAfter: true,
    rules: { notSameDay: ['retinol'], notDayAfter: ['retinol'] },
    note: 'On clean skin, then moisturizer. If the skin gets irritated, pause this task.',
  },
  {
    id: 'tonic',
    productTypes: ['toner'],
    name: 'Toner',
    group: 'evening',
    kind: 'daily',
    order: 30,
    enabled: false,
    rules: { notSameDay: ['retinol', 'mask'] },
    note: 'After cleansing. An acid toner shouldn’t go on retinoid or mask evenings.',
  },
  {
    id: 'cream',
    productTypes: ['moisturizer', 'eye'],
    name: 'Moisturizer',
    group: 'evening',
    kind: 'daily',
    order: 40,
  },
  {
    id: 'retinol',
    productTypes: ['retinoid', 'serum'],
    name: 'Retinoid',
    group: 'evening',
    kind: 'weekly',
    days: [2, 5],
    order: 50,
    enabled: false,
    note:
      'Start slowly (twice a week). Some flaking and a few pimples in the first 2–4 weeks are normal. Not under the eyes at first. Not during pregnancy or when planning one. Use SPF during the day.',
  },

  // ── Morning ──────────────────────────────────────────────────
  {
    id: 'spf',
    productTypes: ['spf'],
    name: 'SPF',
    group: 'morning',
    kind: 'daily',
    optional: true,
    skipReasons: [
      { id: 'cloudy', label: 'not sunny' },
      {
        id: 'indoors',
        label: 'staying in',
        warnOnce:
          'Heads-up: UVA rays pass through window glass and drive skin aging (wrinkles, pigment spots) even indoors. If you spend the day near a window — especially while using a retinoid — SPF is still worth it. Clouds also let most UV through.',
      },
    ],
    note: 'When going outside during the day; especially while using a retinoid.',
  },

  // ── Every day ────────────────────────────────────────────────
  { id: 'underwear', name: 'Change underwear', group: 'daily', kind: 'daily', productTypes: [] },
  { id: 'socks', name: 'Change socks', group: 'daily', kind: 'daily', productTypes: [] },

  // ── Hair ─────────────────────────────────────────────────────
  {
    id: 'hair',
    productTypes: ['shampoo', 'dandruff', 'conditioner'],
    name: 'Hair wash',
    group: 'hair',
    kind: 'cycle',
    steps: [{ label: 'Wash', min: 2, max: 3 }],
    withShower: true,
    note: 'Add a second step to alternate shampoos, e.g. regular → anti-dandruff + conditioner.',
  },

  // ── Bed ──────────────────────────────────────────────────────
  {
    id: 'pillowcase',
    productTypes: [],
    name: 'Pillowcase',
    group: 'bed',
    kind: 'cycle',
    earlyBonus: true,
    steps: [
      { label: 'Flip', min: 3, max: 4 },
      { label: 'Change', min: 3, max: 4 },
    ],
    note: 'One side for 3–4 days, then flip; another 3–4 days, then change.',
  },
  {
    id: 'bedding',
    productTypes: [],
    name: 'Sheet and duvet cover',
    group: 'bed',
    kind: 'cycle',
    earlyBonus: true,
    steps: [{ label: 'Change', min: 7, max: 14 }],
    note: 'Every 1–2 weeks.',
  },

  // ── Towels ───────────────────────────────────────────────────
  {
    id: 'facetowel',
    productTypes: [],
    name: 'Face towel',
    group: 'towels',
    kind: 'cycle',
    earlyBonus: true,
    steps: [{ label: 'Change', min: 2, max: 3 }],
  },
  {
    id: 'bathtowel',
    productTypes: [],
    name: 'Bath towel',
    group: 'towels',
    kind: 'uses',
    earlyBonus: true,
    min: 3,
    max: 4,
    useLabel: 'shower',
    autoUse: 'shower',
    note: 'Counts +1 by itself when you check off a shower; tap +1 for extra uses.',
  },

  // ── Clothes ──────────────────────────────────────────────────
  {
    id: 'sleeptee',
    productTypes: [],
    name: 'Sleep T-shirt',
    group: 'clothes',
    kind: 'cycle',
    showStep: true,
    steps: [{ label: 'Put in the laundry', min: 3, max: 4 }],
    note: 'Put the worn one in the laundry and take a clean one.',
  },
  {
    id: 'daytee',
    productTypes: [],
    name: 'Day T-shirt',
    group: 'clothes',
    kind: 'cycle',
    showStep: true,
    steps: [{ label: 'Put in the laundry', min: 1, max: 2 }],
    note: 'Put the worn one in the laundry and take a clean one. A phased plan can tighten the interval week by week.',
  },
  {
    id: 'bra',
    productTypes: [],
    name: 'Bra',
    group: 'clothes',
    kind: 'uses',
    min: 2,
    max: 3,
    useLabel: 'worn',
    note: 'Tap +1 when you put it on.',
  },
  {
    id: 'jeans',
    productTypes: [],
    name: 'Jeans',
    group: 'clothes',
    kind: 'uses',
    min: 4,
    max: 6,
    useLabel: 'worn',
    note: 'Tap +1 when you put them on.',
  },

  // ── Period (shown only during a period) ───────────────────────
  {
    id: 'pad',
    productTypes: [],
    name: 'Change pad',
    group: 'period',
    kind: 'hours',
    minH: 4,
    maxH: 6,
    during: 'period',
    note: 'Every 4–6 hours, even if it seems fine. Use a night pad for sleep.',
  },
  {
    id: 'intimate',
    productTypes: ['body', 'other'],
    name: 'Intimate wash',
    group: 'period',
    kind: 'daily',
    during: 'period',
    note: 'Warm water, front to back. An intimate wash product is optional and external only.',
  },

  // ── Body ─────────────────────────────────────────────────────
  {
    id: 'shower',
    productTypes: ['bodywash', 'body'],
    name: 'Shower',
    group: 'body',
    kind: 'cycle',
    steps: [{ label: 'Shower', min: 1, max: 2 }],
    note: 'Tasks marked “do it in the shower” (hair wash, hair removal) are listed with it when they’re due, so they can be done together.',
  },
  {
    id: 'depilation',
    productTypes: ['body', 'other'],
    name: 'Hair removal',
    group: 'body',
    kind: 'cycle',
    enabled: false,
    withShower: true,
    steps: [{ label: 'Do it', min: 7, max: 14 }],
    note: 'Different areas (legs, underarms, bikini) can be separate tasks with their own intervals.',
  },
];
