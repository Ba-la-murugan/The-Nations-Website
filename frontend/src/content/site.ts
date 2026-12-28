// Site copy. No emoji, no em dashes, and no "in plain words" phrasing.

export type ClanSeed = {
  tag: string
  name: string
  description: string
}

// The six home clans (LEGACY_MAP section 6). The tags are the setting the live
// data uses (S3); the site builds every join link from the tag.
export const HOME_CLANS: ClanSeed[] = [
  { tag: '#QPGPQ0RP', name: 'Blast', description: 'Focused on clean war attacks and high-tier CWL.' },
  { tag: '#CYPJC0PJ', name: 'Blood', description: 'Active attackers focused on war strategy and steady farming.' },
  { tag: '#220QRJLLY', name: 'Metal', description: 'Strong defense and solid base layouts for consistent war logs.' },
  { tag: '#VCGQYJP2', name: 'Storm', description: 'High-activity clan pushing Raid Weekends and Clan Games.' },
  { tag: '#C0GCU2CC', name: 'Ice', description: 'Steady, organized play built for smooth FWA farm wars.' },
  { tag: '#220RPYV8R', name: 'Zen', description: 'Relaxed farming, solid strategy, and steady clan progress.' },
]

export const RULES = [
  {
    number: '01',
    title: 'Respect everyone',
    text: 'Treat members, opponents, and guests with respect. Harassment, hate speech, and personal attacks are not tolerated in clan chat, BAND, or Discord.',
    details: [
      'Keep disagreements constructive and bring personal disputes to a leader privately.',
      'Do not provoke or trash-talk opposing clans or FWA partners during arranged matches.',
    ],
  },
  {
    number: '02',
    title: 'Stay active and communicate',
    text: 'Use your war attacks on schedule, contribute to Clan Games and Raid Weekends, and notify a leader whenever real life keeps you away.',
    details: [
      'Follow pinned war mail and complete your hits within the announced window.',
      'Real life comes first: a quick heads-up in BAND keeps your roster spot secure.',
    ],
  },
  {
    number: '03',
    title: 'Follow war and CWL plans',
    text: 'Maintain an approved FWA war base for farm wars, follow win/loss instructions, and move to your assigned CWL clan on schedule.',
    details: [
      'Do not bring a standard war base into an FWA match without checking with a leader.',
      'During CWL, use your strongest armies and follow your clan leader’s target assignments.',
    ],
  },
  {
    number: '04',
    title: 'Fair play',
    text: 'Comply with Supercell’s Terms of Service at all times. Hacks, mods, bots, purchased accounts, and unauthorized third-party tools are strictly prohibited.',
    details: [
      'Only play accounts you personally own and control.',
      'Any fair-play violation puts the family at risk and results in immediate removal.',
    ],
  },
]

export type DocSection = {
  id: string
  title: string
  paragraphs?: string[]
  bullets?: string[]
  steps?: string[]
}

export type DocPage = {
  slug: string
  route: string
  title: string
  group: 'Start Here' | 'Clan War Leagues' | 'Members' | 'Legal'
  summary: string
  sections: DocSection[]
  membersOnly?: boolean
}

export const DOCS: DocPage[] = [
  {
    slug: '',
    route: '/rules',
    title: 'Rules Overview',
    group: 'Start Here',
    summary:
      'Standards and guides for members of The Nations. Start with the Family Rules and Joining Guide, then review the CWL policies.',
    sections: [],
  },
  {
    slug: 'code',
    route: '/code',
    title: 'Family Rules',
    group: 'Start Here',
    summary: 'Core expectations for every member across all six clans.',
    sections: [
      { id: 'rules', title: 'Core Standards' },
      { id: 'handling', title: 'Enforcement' },
    ],
  },
  {
    slug: 'how-to-join',
    route: '/rules/how-to-join',
    title: 'How to Join',
    group: 'Start Here',
    summary:
      'Choose a clan with open spots, send an in-game request, check in on BAND, and link your Clash account.',
    sections: [
      {
        id: 'pick',
        title: 'Pick a Clan',
        paragraphs: [
          'Open the Home Clans page and choose a clan with open spots. All six clans share the same BAND group, the same FWA war schedule, and the same CWL pool, so you can pick whichever home clan has room for you.',
        ],
      },
      {
        id: 'request',
        title: 'Send a Request',
        steps: [
          'Click the clan tag on the Home Clans page to open it directly in Clash of Clans.',
          'Send an in-game join request. If a clan happens to be full, pick another home clan with open spots.',
          'Join our shared BAND group and say hello so a leader can welcome you and verify your base.',
        ],
      },
      {
        id: 'fwa-prep',
        title: 'Prepare Your FWA Base',
        paragraphs: [
          'Before your first war starts, copy an approved FWA base layout for your Town Hall level and set it as your active war base. Make sure your in-game war preference stays green so leaders can include you in every 50v50 search.',
        ],
      },
      {
        id: 'after',
        title: 'After You Join',
        paragraphs: [
          'Log in on this site with Google, BAND, or Discord (and optionally add a device passkey in your Profile), then link your Clash of Clans account using your in-game API token. Linking unlocks the CWL board, base links, and Help Desk.',
          'Your access level comes directly from the game: a Co-Leader in a home clan gets the leaders area, and every other member gets the members pages. It refreshes automatically whenever your in-game rank changes.',
        ],
      },
    ],
  },
  {
    slug: 'faq',
    route: '/rules/faq',
    title: 'FAQ',
    group: 'Start Here',
    summary: 'Answers to common questions about joining, wars, and site access.',
    sections: [
      {
        id: 'accounts',
        title: 'Do I need an account to browse the site?',
        paragraphs: [
          'No. Every public page is open to everyone without logging in. An account is only needed for the dashboard, CWL board, base links, and Help Desk. You can sign in with Google, BAND, Discord, or a passkey. The site never asks for a password.',
        ],
      },
      {
        id: 'linking',
        title: 'Why link my Clash of Clans account?',
        paragraphs: [
          'Linking proves which in-game account is yours and automatically unlocks the CWL board, FWA base links, and your member or Co-Leader access level. Your in-game API token is checked once and never saved.',
        ],
      },
      {
        id: 'dual-wars',
        title: 'Can I play both FWA wars and CWL at the same time?',
        paragraphs: [
          'Yes. We run monthly CWL in separate throwaway clans so you can get all seven CWL war days while still staying in your home clan’s 50v50 FWA wars.',
        ],
      },
      {
        id: 'access-level',
        title: 'Why did my access level change?',
        paragraphs: [
          'Your access level follows your in-game clan and rank. If you leave a home clan, access stays active for 7 more days before returning to Guest. Rejoining restores it automatically at the next refresh.',
        ],
      },
      {
        id: 'heroes',
        title: 'Do my heroes need to be awake for FWA wars?',
        paragraphs: [
          'No. You can keep all of your heroes upgrading non-stop during FWA farm wars. Just follow clan mail and use both attacks.',
        ],
      },
      {
        id: 'help',
        title: 'Where do I ask for help or report an issue?',
        paragraphs: [
          'Open a private thread on the Help Desk inside your dashboard (visible only to you and the admins), or message a leader in BAND.',
        ],
      },
    ],
  },
  {
    slug: 'cwl-rules',
    route: '/rules/cwl-rules',
    title: 'CWL Rules',
    group: 'Clan War Leagues',
    summary: 'Guidelines for monthly Clan War Leagues across the family.',
    sections: [
      {
        id: 'how-we-run',
        title: 'Dual War Setup',
        paragraphs: [
          'We spin up separate throwaway clans each month specifically for Clan War Leagues. That way you can play all seven CWL war days and still stay in your home clan’s 50v50 FWA wars at the same time.',
        ],
      },
      {
        id: 'signup',
        title: 'Rosters & Placement',
        bullets: [
          'The CWL team assigns players into throwaway clans matched by Town Hall strength and activity.',
          'Confirm your spot before the roster locks; late entries are placed on the waiting list if spots open up.',
          'One main account per person in CWL unless a leader requests an alt to round out a roster.',
        ],
      },
      {
        id: 'attacks',
        title: 'Attack Rules',
        bullets: [
          'Use your attack every war day. Missed attacks are tracked by the CWL team.',
          'Follow targets called by your CWL clan leader. Do not hit a base already claimed by a clanmate.',
          'Bring a real war base and your strongest army during CWL (do not leave an FWA layout active in CWL).',
          'If real life comes up, tell a leader before the war day ends so someone can cover or adjust.',
        ],
      },
      {
        id: 'fairplay',
        title: 'Fair Play & Medals',
        paragraphs: [
          'CWL is competitive play. Every member who hits earns league medals based on stars and clan standing, and bonus medals go to active, reliable attackers who followed the plan. All Family Rules apply in full.',
        ],
      },
    ],
  },
  {
    slug: 'how-cwl-works',
    route: '/rules/how-cwl-works',
    title: 'Monthly CWL Schedule',
    group: 'Clan War Leagues',
    summary: 'What to expect before, during, and after each Clan War Leagues season.',
    sections: [
      {
        id: 'before',
        title: 'Before the Season',
        paragraphs: [
          'Clan War Leagues run for one week at the start of every month. A few days ahead of time, the CWL team opens placement and sorts players into throwaway league clans matched to their Town Hall level.',
          'Make sure your heroes are ready if possible, and switch one of your war layout slots to a real defensive base for CWL attacks.',
        ],
      },
      {
        id: 'during',
        title: 'During the Week',
        paragraphs: [
          'Each CWL clan fights one war per day for seven days. Because CWL runs inside separate throwaway clans, you can hop over for your CWL attack, swap back to your home clan for your FWA hits, and earn loot and medals from both.',
        ],
      },
      {
        id: 'after',
        title: 'After the Week',
        paragraphs: [
          'Final standings decide league medals and bonus distributions. Once the final war wraps up, everyone returns full-time to their home clans until the next month begins.',
        ],
      },
    ],
  },
  {
    slug: 'bot-commands',
    route: '/rules/bot-commands',
    title: 'Bot Commands',
    group: 'Members',
    summary: 'Commands supported by The Nations bot in clan chat.',
    membersOnly: true,
    sections: [
      {
        id: 'commands',
        title: 'Clan Chat Commands',
        paragraphs: [
          'The Nations bot answers commands in clan chat for verified family members. Sign in and link your Clash of Clans account to view live commands and CWL updates.',
        ],
      },
    ],
  },
  {
    slug: 'terms',
    route: '/terms',
    title: 'Terms of Use',
    group: 'Legal',
    summary: 'The rules and expectations for using this site.',
    sections: [],
  },
  {
    slug: 'privacy',
    route: '/privacy',
    title: 'Privacy Policy',
    group: 'Legal',
    summary: 'What the site keeps, why, and how to remove it.',
    sections: [],
  },
]

export const TERMS_SECTIONS: DocSection[] = [
  {
    id: 'service',
    title: 'The Service',
    paragraphs: [
      'The Nations website is a free, unofficial community site for The Nations Clash of Clans family. It is not affiliated with or endorsed by Supercell.',
    ],
  },
  {
    id: 'account',
    title: 'Your Account',
    paragraphs: [
      'You sign in with Google, BAND, Discord, or a device passkey. You are responsible for keeping that account secure, and you may delete your profile and all personal data at any time.',
    ],
  },
  {
    id: 'content',
    title: 'Content You Post',
    paragraphs: [
      'You keep ownership of what you write. Do not post unlawful, hateful, or harassing content, or anyone else’s private information.',
    ],
  },
]

export const PRIVACY_SECTIONS: DocSection[] = [
  {
    id: 'what-we-keep',
    title: 'What We Keep',
    paragraphs: [
      'Your sign-in provider (Google, BAND, or Discord) user ID, display name, avatar, any passkey public keys you choose to add, linked Clash tags, Help Desk posts, and notification preferences. No email or password is stored.',
    ],
  },
  {
    id: 'cookies',
    title: 'Cookies & Storage',
    paragraphs: [
      'One HttpOnly, Secure session cookie keeps you signed in (plus a short-lived cookie during passkey sign-in). Local storage keeps only your chosen theme. There are no advertising or analytics trackers.',
    ],
  },
  {
    id: 'retention',
    title: 'Retention & Deletion',
    paragraphs: [
      'Sessions end after 30 days idle or 90 days total. Notifications clear after 30 days. Deleting your account wipes your logins, passkeys, Clash links, notifications, and Help Desk threads immediately.',
    ],
  },
]
