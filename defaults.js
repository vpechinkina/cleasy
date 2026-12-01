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
  braMode: 'sometimes', // 'daily' | 'sometimes' | 'none' (hidden)
  planStart: null, // set to the first launch date; week-by-week plans count from it
  dayStart: '04:00', // check-offs before this time still count for the previous day
  // Parts of the day: routine groups of later parts stay folded until their time comes
  morningStart: '06:00',
  middayOn: true, // off: just morning and evening
  middayStart: '12:00',
  eveningStart: '18:00',
  theme: 'system', // 'system' | 'light' | 'dark'
  emojiTone: '', // skin tone modifier for people emoji ('' = the default yellow)
  emojiGender: 'neutral', // 'neutral' (person) | 'female' | 'male'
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
  toothpaste: 'Toothpaste / mouth care',
  body: 'Body care',
  makeup: 'Makeup',
  other: 'Other',
};

/** Which routine task(s) a new product of each type is attached to by default. */
export const PRODUCT_TASK = {
  toothpaste: ['teeth-am', 'teeth-pm'],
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

/** When a daily or weekly task is done. Other tasks (every N–M days, counters) come up when they're due. */
export const TIMES_OF_DAY = {
  morning: 'Morning',
  midday: 'Midday',
  evening: 'Evening',
  anytime: 'Any time',
};

/**
 * Areas of life the tasks belong to. The user adds, renames, reorders and deletes them in Settings.
 * Inside an area, a task's optional `group` (free text: Face, Teeth, Hair, …) groups it in All tasks.
 */
export const DEFAULT_AREAS = [
  { id: 'hygiene', name: 'Hygiene', icon: '🧼' },
  { id: 'other', name: 'Other', icon: '📌' },
];

export const REPEATS = {
  daily: 'Every day',
  weekly: 'On weekdays',
  cycle: 'Every N–M days',
  uses: 'After N–M uses',
  hours: 'Every N–M hours',
  once: 'Once',
};

// productTypes: which product types a task can use ([] = no products, e.g. clothes).
// Names say what you do (Moisturizing); the attached products are shown under the name.
const TASKS = [
  // ── Evening routine ───────────────────────────────────────────
  {
    id: 'wash',
    icon: '🫧',
    productTypes: ['cleanser'],
    name: 'Cleansing',
    area: 'hygiene', group: 'Face', timeOfDay: 'evening',
    repeat: 'daily',
    order: 10,
    waterBefore: true,
    rinseAfter: true,
    note: 'Whole face, then pat dry with the face towel.',
  },
  {
    id: 'mask',
    icon: '🎭',
    productTypes: ['exfoliant'],
    name: 'Exfoliation',
    area: 'hygiene', group: 'Face', timeOfDay: 'evening',
    repeat: 'weekly',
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
    icon: '💦',
    productTypes: ['toner'],
    name: 'Toning',
    area: 'hygiene', group: 'Face', timeOfDay: 'evening',
    repeat: 'daily',
    order: 30,
    enabled: false,
    rules: { notSameDay: ['retinol', 'mask'] },
    note: 'After cleansing. An acid toner shouldn’t go on retinoid or mask evenings.',
  },
  {
    id: 'cream',
    icon: '💧',
    productTypes: ['moisturizer', 'eye'],
    name: 'Moisturizing',
    area: 'hygiene', group: 'Face', timeOfDay: 'evening',
    repeat: 'daily',
    order: 40,
  },
  {
    id: 'retinol',
    icon: '🧪',
    productTypes: ['retinoid', 'serum'],
    name: 'Retinoid treatment',
    area: 'hygiene', group: 'Face', timeOfDay: 'evening',
    repeat: 'weekly',
    days: [2, 5],
    order: 50,
    enabled: false,
    note:
      'Start slowly (twice a week). Some flaking and a few pimples in the first 2–4 weeks are normal. Not under the eyes at first. Not during pregnancy or when planning one. Use SPF during the day.',
  },

  {
    id: 'teeth-pm',
    icon: '🦷',
    productTypes: ['toothpaste'],
    name: 'Brush teeth',
    area: 'hygiene', group: 'Teeth', timeOfDay: 'evening',
    repeat: 'daily',
    order: 5,
    note: 'Two minutes. Another brushing (e.g. after lunch) can be its own task in Midday.',
  },

  // ── Morning ──────────────────────────────────────────────────
  {
    id: 'teeth-am',
    icon: '🦷',
    productTypes: ['toothpaste'],
    name: 'Brush teeth',
    area: 'hygiene', group: 'Teeth', timeOfDay: 'morning',
    repeat: 'daily',
    order: 5,
    note: 'Two minutes.',
  },
  {
    id: 'spf',
    icon: '🕶️',
    productTypes: ['spf'],
    name: 'Sun protection',
    area: 'hygiene', group: 'Face', timeOfDay: 'morning',
    repeat: 'daily',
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
  { id: 'underwear', icon: '🩲', name: 'Change underwear', area: 'hygiene', group: 'Clothes', timeOfDay: 'anytime', repeat: 'daily', productTypes: [] },
  { id: 'socks', icon: '🧦', name: 'Change socks', area: 'hygiene', group: 'Clothes', timeOfDay: 'anytime', repeat: 'daily', productTypes: [] },

  // ── Hair ─────────────────────────────────────────────────────
  {
    id: 'hair',
    icon: '👩',
    productTypes: ['shampoo', 'dandruff', 'conditioner'],
    name: 'Hair wash',
    area: 'hygiene', group: 'Hair', timeOfDay: 'anytime',
    repeat: 'cycle',
    steps: [{ label: 'Wash', min: 2, max: 3 }],
    withShower: true,
    note: 'Add a second step to alternate shampoos, e.g. regular → anti-dandruff + conditioner.',
  },
  {
    id: 'hairbrush',
    icon: '🪮',
    productTypes: [],
    name: 'Wash hairbrush and combs',
    area: 'hygiene', group: 'Hair', timeOfDay: 'anytime',
    repeat: 'cycle',
    steps: [{ label: 'Wash', min: 7, max: 14 }],
    note: 'Pull out the hair, then wash in warm water with a little shampoo, rinse and let dry bristles down.',
  },
  {
    id: 'haircut',
    icon: '💇',
    productTypes: [],
    name: 'Haircut',
    area: 'hygiene', group: 'Hair', timeOfDay: 'anytime',
    repeat: 'cycle',
    steps: [{ label: 'Haircut', min: 42, max: 84 }],
    note: 'Trimming the ends every 6–12 weeks keeps split ends away; set your own interval.',
  },

  // ── Health ───────────────────────────────────────────────────
  {
    id: 'toothbrush',
    icon: '🪥',
    productTypes: [],
    name: 'Toothbrush',
    area: 'hygiene', group: 'Teeth', timeOfDay: 'anytime',
    repeat: 'cycle',
    showStep: true,
    afterIllness: true, // due again once you mark you're better
    steps: [{ label: 'Change', min: 60, max: 90 }],
    note: 'Every 2–3 months, sooner if the bristles splay out, and after being ill: it comes up by itself once you tap “Feeling better”.',
  },

  // ── Bed ──────────────────────────────────────────────────────
  {
    id: 'pillowcase',
    icon: '☁️',
    productTypes: [],
    name: 'Pillowcase',
    area: 'hygiene', group: 'Bed', timeOfDay: 'anytime',
    repeat: 'cycle',
    earlyBonus: true,
    steps: [
      { label: 'Flip', min: 3, max: 4 },
      { label: 'Change', min: 3, max: 4 },
    ],
    note: 'One side for 3–4 days, then flip; another 3–4 days, then change.',
  },
  {
    id: 'bedding',
    icon: '🛏️',
    productTypes: [],
    name: 'Sheet and duvet cover',
    area: 'hygiene', group: 'Bed', timeOfDay: 'anytime',
    repeat: 'cycle',
    earlyBonus: true,
    steps: [{ label: 'Change', min: 7, max: 14 }],
    note: 'Every 1–2 weeks.',
  },

  // ── Towels ───────────────────────────────────────────────────
  {
    id: 'facetowel',
    icon: '😌',
    order: 10,
    productTypes: [],
    name: 'Face towel',
    area: 'hygiene', group: 'Towels', timeOfDay: 'anytime',
    repeat: 'cycle',
    earlyBonus: true,
    steps: [{ label: 'Change', min: 2, max: 3 }],
  },
  {
    id: 'handtowel',
    icon: '🤲',
    order: 20,
    productTypes: [],
    name: 'Hand towel',
    area: 'hygiene', group: 'Towels', timeOfDay: 'anytime',
    repeat: 'cycle',
    earlyBonus: true,
    steps: [{ label: 'Change', min: 2, max: 4 }],
    note: 'Hands get dried on it many times a day, so it gets damp and dirty quickly.',
  },
  {
    id: 'bathtowel',
    icon: '🛁',
    order: 30,
    productTypes: [],
    name: 'Bath towel',
    area: 'hygiene', group: 'Towels', timeOfDay: 'anytime',
    repeat: 'uses',
    earlyBonus: true,
    min: 3,
    max: 4,
    useLabel: 'showers',
    autoUse: 'shower',
    note: 'Counts by itself when you check off a shower and shows up when it’s time to change. Used it without a shower? Tap “+1 extra use”.',
  },

  // ── Clothes ──────────────────────────────────────────────────
  {
    id: 'sleeptee',
    icon: '🌙',
    order: 20,
    productTypes: [],
    name: 'Sleep T-shirt',
    area: 'hygiene', group: 'Clothes', timeOfDay: 'anytime',
    repeat: 'cycle',
    showStep: true,
    steps: [{ label: 'Put in the laundry', min: 3, max: 4 }],
    note: 'Put the worn one in the laundry and take a clean one.',
  },
  {
    id: 'daytee',
    icon: '☀️',
    order: 10,
    productTypes: [],
    name: 'Day T-shirt',
    area: 'hygiene', group: 'Clothes', timeOfDay: 'anytime',
    repeat: 'cycle',
    showStep: true,
    steps: [{ label: 'Put in the laundry', min: 1, max: 2 }],
    note: 'Put the worn one in the laundry and take a clean one. A phased plan can tighten the interval week by week.',
  },
  {
    id: 'bra',
    icon: '👙',
    order: 30,
    productTypes: [],
    name: 'Bra',
    area: 'hygiene', group: 'Clothes', timeOfDay: 'anytime',
    repeat: 'uses',
    wear: true, // listed in the daily routine: checked off on days it's worn
    min: 2,
    max: 3,
    useLabel: 'wears',
    note: 'Check it off on days you wear it; after 2–3 wears put it in the laundry. Settings: every day, some days, or not at all.',
  },

  // ── Period (shown only during a period) ───────────────────────
  {
    id: 'pad',
    icon: '🩸',
    productTypes: [],
    name: 'Change pad',
    area: 'hygiene', group: 'Period', timeOfDay: 'anytime',
    repeat: 'hours',
    minH: 4,
    maxH: 6,
    during: 'period',
    note: 'Every 4–6 hours, even if it seems fine. Use a night pad for sleep.',
  },
  {
    id: 'intimate',
    icon: '🌸',
    productTypes: ['body', 'other'],
    name: 'Intimate wash',
    area: 'hygiene', group: 'Period', timeOfDay: 'anytime',
    repeat: 'daily',
    during: 'period',
    note: 'Warm water, front to back. An intimate wash product is optional and external only.',
  },

  // ── Body ─────────────────────────────────────────────────────
  {
    id: 'shower',
    icon: '🚿',
    productTypes: ['bodywash', 'body'],
    name: 'Shower',
    area: 'hygiene', group: 'Body', timeOfDay: 'anytime',
    repeat: 'cycle',
    steps: [{ label: 'Shower', min: 1, max: 2 }],
    note: 'Tasks marked “do it in the shower” (hair wash, hair removal) are listed with it when they’re due, so they can be done together.',
  },
  // Hair removal, one task per area: all off by default; turn on the ones you do and set your own interval
  ...[
    ['depil-legs', '🪒🦵', 'legs', 7, 14],
    ['depil-underarms', '🪒👕', 'underarms', 3, 7],
    ['depil-bikini', '🪒👙', 'bikini area', 14, 28],
    ['depil-arms', '🪒💪', 'arms', 14, 28],
    ['depil-face', '🪒👄', 'face', 14, 28],
  ].map(([id, icon, area, min, max], i) => ({
    id,
    icon,
    productTypes: ['body', 'other'],
    name: `Hair removal: ${area}`,
    area: 'hygiene', group: 'Body', timeOfDay: 'anytime',
    repeat: 'cycle',
    order: 50 + i,
    enabled: false,
    steps: [{ label: 'Do it', min, max }],
  })),
];

// How much each task weighs in the score: missing an important one costs more; the rest are normal.
// The user can change it in the task editor.
export const IMPORTANCE_LEVELS = { low: 'Nice to have', normal: 'Normal', high: 'Important' };
const IMPORTANT = new Set([
  'teeth-am', 'teeth-pm', 'pad',
  'health-pills-am', 'health-pills-pm', 'health-empty', 'health-lenses',
  'pets-feed-am', 'pets-feed-pm', 'pets-water', 'pets-fleas', 'pets-worms',
]);
const MINOR = new Set([
  'haircut', 'hairbrush', 'depil-legs', 'depil-underarms', 'depil-bikini', 'depil-arms', 'depil-face',
  'health-eyes', 'home-fridge', 'home-kettle', 'home-floors', 'pets-claws',
]);
const withImportance = (t) => ({ ...t, importance: IMPORTANT.has(t.id) ? 'high' : MINOR.has(t.id) ? 'low' : 'normal' });

export const DEFAULT_TASKS = TASKS.map(withImportance);

/** When to take something relative to a meal (supplements, pills); shown under the task's name. */
export const FOOD = {
  empty: 'on an empty stomach',
  before: 'before food',
  with: 'with food',
  after: 'after food',
};

// ── Ready-made areas ─────────────────────────────────────────────
// Offered in Settings → Areas; nothing here is added on its own. The user ticks the tasks they want
// (pick: ticked to start with), and they're added to the area of that id, which is created if needed.
// Adding a set again only adds the tasks that aren't there yet.
const cycle = (id, icon, name, group, min, max, extra = {}) => ({
  id, icon, name, group, repeat: 'cycle', timeOfDay: 'anytime', productTypes: [],
  steps: [{ label: 'Do it', min, max }], ...extra,
});
const daily = (id, icon, name, group, timeOfDay, extra = {}) => ({
  id, icon, name, group, repeat: 'daily', timeOfDay, productTypes: [], ...extra,
});

export const AREA_SETS = ([
  {
    area: { id: 'health', name: 'Health', icon: '💊' },
    tasks: [
      daily('health-pills-am', '💊', 'Morning supplements', 'Supplements', 'morning', { food: 'with', pick: true,
        note: 'Write what you take here. Fat-soluble vitamins (D, A, E, K) and omega-3 go with a meal that has some fat.' }),
      daily('health-pills-pm', '💊', 'Evening supplements', 'Supplements', 'evening', { food: 'after',
        note: 'Write what you take here. Magnesium is often taken in the evening.' }),
      daily('health-empty', '💧', 'Pill on an empty stomach', 'Medication', 'morning', { food: 'empty',
        note: 'For medication taken before breakfast (e.g. thyroid hormone): usually 30–60 minutes before food and coffee. Follow your doctor’s instructions.' }),
      cycle('health-dentist', '🦷', 'Dentist check-up and cleaning', 'Check-ups', 150, 180, { pick: true }),
      cycle('health-checkup', '🩺', 'Check-up and blood tests', 'Check-ups', 330, 365, { pick: true }),
      cycle('health-eyes', '👁️', 'Eye test', 'Check-ups', 365, 730),
      cycle('health-lenses', '👁️', 'Contact lenses', 'Eyes', 14, 14, {
        note: 'Set the interval your lenses are made for: daily, two-weekly or monthly.' }),
      cycle('health-lens-case', '🧴', 'Lens case', 'Eyes', 90, 90),
      cycle('health-firstaid', '🩹', 'First-aid kit: check expiry dates', 'At home', 180, 365),
    ],
  },
  {
    area: { id: 'home', name: 'Home', icon: '🏠' },
    tasks: [
      cycle('home-plants', '🪴', 'Water the plants', 'Plants', 3, 5, { pick: true }),
      cycle('home-sponge', '🧽', 'Kitchen sponge', 'Kitchen', 7, 14, { pick: true,
        steps: [{ label: 'Change', min: 7, max: 14 }] }),
      cycle('home-fridge', '🧊', 'Clean the fridge', 'Kitchen', 30, 60),
      cycle('home-kettle', '🫖', 'Descale the kettle', 'Kitchen', 30, 60),
      cycle('home-filter', '🚰', 'Water filter cartridge', 'Kitchen', 30, 60, {
        steps: [{ label: 'Change', min: 30, max: 60 }], note: 'Check the cartridge box for how long it lasts.' }),
      cycle('home-vacuum', '🧹', 'Vacuum', 'Cleaning', 3, 7, { pick: true }),
      cycle('home-floors', '🪣', 'Mop the floors', 'Cleaning', 7, 14),
      cycle('home-bathroom', '🛁', 'Clean the bathroom', 'Cleaning', 7, 14, { pick: true }),
      cycle('home-washer', '🌀', 'Washing machine: hot empty cycle', 'Laundry', 30, 60,
        { note: 'Wipe the door seal and the detergent drawer too.' }),
      cycle('home-smoke', '🚨', 'Test the smoke alarm', 'Safety', 180, 365),
    ],
  },
  {
    area: { id: 'pets', name: 'Pets', icon: '🐾' },
    tasks: [
      daily('pets-feed-am', '🥣', 'Feed in the morning', 'Food', 'morning', { pick: true }),
      daily('pets-feed-pm', '🥣', 'Feed in the evening', 'Food', 'evening', { pick: true }),
      daily('pets-water', '💧', 'Fresh water', 'Food', 'anytime', { pick: true }),
      cycle('pets-litter', '🧺', 'Litter box', 'Care', 1, 2),
      cycle('pets-walk', '🦮', 'Long walk', 'Care', 1, 2),
      cycle('pets-fleas', '🐜', 'Flea and tick treatment', 'Health', 28, 30, { pick: true }),
      cycle('pets-worms', '💊', 'Deworming', 'Health', 90, 90, { pick: true }),
      cycle('pets-vet', '🩺', 'Vet check-up and vaccines', 'Health', 330, 365, { pick: true }),
      cycle('pets-claws', '✂️', 'Trim the claws', 'Care', 14, 28),
    ],
  },
]).map((set) => ({ ...set, tasks: set.tasks.map(withImportance) }));
