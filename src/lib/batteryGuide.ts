/**
 * Steps that stop a phone's own battery saver from closing Nova, which
 * would end the wake word (spec §9.3). Phone makers add their own limits
 * on top of Android's; dontkillmyapp.com tracks them. Menu names vary a
 * little between versions, so the steps describe where to look.
 */
export interface BatteryGuide {
  /** The phone maker's name as people know it. */
  name: string;
  steps: string[];
}

const LOCK_IN_RECENTS = 'Open recent apps, then press and hold Nova (or pull it down) and choose Lock, so clearing recent apps doesn’t close it.';

const GUIDES: { brands: string[]; guide: BatteryGuide }[] = [
  {
    brands: ['xiaomi', 'redmi', 'poco'],
    guide: {
      name: 'Xiaomi',
      steps: [
        'Settings → Apps → Manage apps → Nova → turn on Autostart.',
        'In the same place, Battery saver → No restrictions.',
        LOCK_IN_RECENTS,
      ],
    },
  },
  {
    brands: ['samsung'],
    guide: {
      name: 'Samsung',
      steps: [
        'Settings → Apps → Nova → Battery → Unrestricted.',
        'Settings → Battery → Background usage limits: make sure Nova isn’t under Sleeping or Deep sleeping apps, and add it to Never sleeping apps.',
      ],
    },
  },
  {
    brands: ['oppo', 'realme', 'oneplus'],
    guide: {
      name: 'OPPO, realme and OnePlus',
      steps: [
        'Settings → Apps → App management → Nova → Battery usage: turn on Allow background activity and Allow auto launch.',
        LOCK_IN_RECENTS,
      ],
    },
  },
  {
    brands: ['vivo', 'iqoo'],
    guide: {
      name: 'vivo and iQOO',
      steps: [
        'Settings → Battery → Background power consumption management → Nova → Allow.',
        'Settings → Apps → Autostart (or App management → Nova) → turn on Autostart.',
        LOCK_IN_RECENTS,
      ],
    },
  },
  {
    brands: ['huawei', 'honor'],
    guide: {
      name: 'Huawei and Honor',
      steps: ['Settings → Battery → App launch → Nova → Manage manually, then turn on Auto-launch, Secondary launch and Run in background.'],
    },
  },
];

/** The guide for this phone's maker, or null when turning battery optimisation off is enough (Pixel, Motorola, Nokia…). */
export function batteryGuideFor(brand: string | null | undefined): BatteryGuide | null {
  const key = (brand ?? '').toLowerCase().trim();
  if (!key) return null;
  return GUIDES.find((entry) => entry.brands.some((b) => key.includes(b)))?.guide ?? null;
}
