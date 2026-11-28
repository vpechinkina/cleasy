// Starting settings and tasks. Everything can be changed in the app (All tasks, Settings).
// Tasks added here in future versions appear for the user automatically (matched by id)
// unless they deleted them.

export const DEFAULT_SETTINGS = {
  age: 26,
  skin: 'Combination: forehead and nose get oily, the rest is normal',
  skinNotes:
    'No allergies noticed. An alcohol-based Nivea toner used to dry the skin out. Thin skin under the eyes; nasolabial folds are starting to show.',
  planStart: '2026-11-28',
  cycleLength: 28, // average cycle length until there's enough own data
  periodLength: 5,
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

export const DEFAULT_TASKS = [
  // ── Evening routine ───────────────────────────────────────────
  {
    id: 'wash',
    name: 'Wash face with Lierac',
    group: 'evening',
    kind: 'daily',
    order: 10,
    note: 'Lierac cleansing foam. Whole face, then pat dry with the face towel.',
  },
  {
    id: 'mask',
    name: 'Uriage Hyséac mask',
    group: 'evening',
    kind: 'weekly',
    days: [0],
    order: 20,
    rules: { notSameDay: ['retinol'], notDayAfter: ['retinol'] },
    note:
      'Uriage Hyséac Masque gommant (kaolin + malic acid). Forehead and nose only, ~10 minutes, rinse off, then moisturizer. If the skin gets irritated, pause this task.',
  },
  {
    id: 'tonic',
    name: 'Sébium toner on forehead and nose',
    group: 'evening',
    kind: 'daily',
    order: 30,
    rules: { notSameDay: ['retinol', 'mask'] },
    note:
      'Bioderma Sébium Lotion (salicylic acid). After cleansing, T-zone only. Not on retinol or mask evenings: those already have an active. When the bottle runs out, turn this task off in All tasks.',
  },
  {
    id: 'cream',
    name: 'CeraVe moisturizer',
    group: 'evening',
    kind: 'daily',
    order: 40,
    note: 'CeraVe Oil Control gel-cream. While finishing the old CeraVe cream, that one is fine too.',
  },
  {
    id: 'retinol',
    name: 'CeraVe retinol',
    group: 'evening',
    kind: 'weekly',
    days: [2, 5],
    startDate: '2026-12-22',
    order: 50,
    note:
      'CeraVe Resurfacing Retinol Serum. After the moisturizer. Not under the eyes at first. Some flaking and a couple of pimples in the first 2–4 weeks are normal. After a month it can be more often (change the days). Not during pregnancy or when planning one. Daytime SPF is needed while on retinol.',
  },

  // ── Morning ──────────────────────────────────────────────────
  {
    id: 'spf',
    name: 'SPF',
    group: 'morning',
    kind: 'daily',
    optional: true,
    note: 'When going outside during the day. Especially important once retinol has started.',
  },

  // ── Every day ────────────────────────────────────────────────
  { id: 'underwear', name: 'Clean underwear', group: 'daily', kind: 'daily', note: 'Every day.' },
  { id: 'socks', name: 'Clean socks', group: 'daily', kind: 'daily', note: 'Every day.' },

  // ── Hair ─────────────────────────────────────────────────────
  {
    id: 'hair',
    name: 'Hair wash',
    group: 'hair',
    kind: 'cycle',
    steps: [
      { label: 'Regular shampoo', min: 2, max: 3 },
      { label: 'Shampoo + Mycoseb + conditioner', min: 2, max: 3 },
    ],
    note:
      'Wash → 1–2 rest days → next wash. Alternates: regular shampoo, then regular + Mycoseb + conditioner. Mycoseb (Hemofarm) is an anti-dandruff shampoo; check the package for how long to leave it on the scalp. Conditioner on the lengths only, not the scalp. If a shower happens later than planned, that’s fine: the order doesn’t get lost.',
  },

  // ── Bed ──────────────────────────────────────────────────────
  {
    id: 'pillowcase',
    name: 'Pillowcase',
    group: 'bed',
    kind: 'cycle',
    earlyBonus: true,
    lastDate: '2026-11-28',
    steps: [
      { label: 'Flip', min: 3, max: 4 },
      { label: 'Change', min: 3, max: 4 },
    ],
    note: 'One side for 3–4 days, then flip; another 3–4 days, then change.',
  },
  {
    id: 'legpillow',
    name: 'Knee pillow case',
    group: 'bed',
    kind: 'cycle',
    earlyBonus: true,
    lastDate: '2026-11-28',
    steps: [{ label: 'Change', min: 7, max: 14 }],
    note: 'The pillow between the knees for side sleeping. Default interval, same as the bedding; change it if you like.',
  },
  {
    id: 'bedding',
    name: 'Sheet and duvet cover',
    group: 'bed',
    kind: 'cycle',
    earlyBonus: true,
    lastDate: '2026-11-28',
    steps: [{ label: 'Change', min: 7, max: 14 }],
    note: 'Every 1–2 weeks.',
  },

  // ── Towels ───────────────────────────────────────────────────
  {
    id: 'facetowel',
    name: 'Face towel',
    group: 'towels',
    kind: 'cycle',
    earlyBonus: true,
    steps: [{ label: 'Change', min: 2, max: 3 }],
    note: 'Every 2–3 days.',
  },
  {
    id: 'bathtowel',
    name: 'Bath towel',
    group: 'towels',
    kind: 'uses',
    earlyBonus: true,
    min: 3,
    max: 4,
    useLabel: 'shower',
    note: 'Change after 3–4 uses. Tap +1 after a shower.',
  },

  // ── Clothes ──────────────────────────────────────────────────
  {
    id: 'sleeptee',
    name: 'Sleep T-shirt',
    group: 'clothes',
    kind: 'cycle',
    steps: [{ label: 'Change', min: 3, max: 4 }],
    note: 'A separate T-shirt for sleeping, changed every 3–4 nights.',
  },
  {
    id: 'daytee',
    name: 'Day T-shirt',
    group: 'clothes',
    kind: 'cycle',
    steps: [{ label: 'Change', min: 2, max: 3 }],
    phases: [
      { fromDay: 0, min: 2, max: 3 },
      { fromDay: 14, min: 1, max: 2 },
      { fromDay: 28, min: 1, max: 1 },
    ],
    note:
      'Step-by-step plan: weeks 1–2 every 2–3 days; weeks 3–4 every 1–2 days; after that, after each day if you were outside or sweaty. The interval switches automatically.',
  },
  {
    id: 'bra',
    name: 'Bra',
    group: 'clothes',
    kind: 'uses',
    min: 2,
    max: 3,
    useLabel: 'worn',
    note: 'Into the wash after 2–3 wears. Tap +1 when you put it on.',
  },
  {
    id: 'jeans',
    name: 'Jeans',
    group: 'clothes',
    kind: 'uses',
    min: 4,
    max: 6,
    useLabel: 'worn',
    note: 'Into the wash after 4–6 wears. Tap +1 when you put them on.',
  },

  // ── Period (shown only during a period) ───────────────────────
  {
    id: 'pad',
    name: 'Change pad',
    group: 'period',
    kind: 'hours',
    minH: 4,
    maxH: 6,
    during: 'period',
    note: 'Every 4–6 hours, even if it seems fine. Use a night pad for sleep. Tap “changed” and the app shows when the next one is due.',
  },
  {
    id: 'intimate',
    name: 'Intimate wash',
    group: 'period',
    kind: 'daily',
    during: 'period',
    note: 'Warm water, front to back. An intimate wash product is optional and external only. Regular soap dries the skin.',
  },

  // ── Body ─────────────────────────────────────────────────────
  {
    id: 'depilation',
    name: 'Hair removal',
    group: 'body',
    kind: 'cycle',
    enabled: false,
    steps: [{ label: 'Do it', min: 7, max: 14 }],
    note: 'Off for now. Turn it on and set your own interval. Different areas (legs, underarms, bikini) can be separate tasks with their own intervals.',
  },

  // ── Health ───────────────────────────────────────────────────
  {
    id: 'ferritin',
    name: 'Blood test: ferritin and hemoglobin',
    group: 'health',
    kind: 'once',
    note: 'Iron deficiency makes under-eye circles worse. Also: 7–8 hours of sleep. To hide the blue tint: peach color corrector + concealer.',
  },
];
