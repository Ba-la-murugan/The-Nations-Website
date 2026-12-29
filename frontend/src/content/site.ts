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
    title: 'Keep it chill and respectful',
    text: 'Treat clanmates, guests, and opposing clans with respect. No drama, harassment, hate speech, or personal attacks in clan chat, BAND, or Discord.',
    details: [
      'If something bugs you, message a leader privately instead of starting an argument in chat.',
      'Never trash-talk opposing clans or FWA partners during wars.',
    ],
  },
  {
    number: '02',
    title: 'Stay active and give a heads-up',
    text: 'Get your war hits in, pitch in on Clan Games and Raid Weekends, and let a leader know in BAND whenever real life gets busy.',
    details: [
      'Check clan mail before attacking and get your hits done on time.',
      'Real life always comes first: a quick heads-up in BAND saves your spot.',
    ],
  },
  {
    number: '03',
    title: 'Follow FWA and CWL calls',
    text: 'Keep an approved FWA war base active for farm wars, follow win or loss clan mail, and hop into your CWL clan when league week kicks off.',
    details: [
      'Never leave a regular war base up in an FWA match.',
      'During CWL, switch to a real war base, bring your strongest army, and follow your CWL leader’s calls.',
    ],
  },
  {
    number: '04',
    title: 'Play fair',
    text: 'Stick to Supercell’s Fair Play rules. No bots, mods, hacks, or bought accounts.',
    details: [
      'Only play accounts that are genuinely yours.',
      'Cheating puts the whole family at risk and means an instant kick.',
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
      'Everything you need to know to settle in, farm smooth FWA wars, and crush monthly CWL with The Nations.',
    sections: [],
  },
  {
    slug: 'family-rules',
    route: '/family-rules',
    title: 'Family Rules',
    group: 'Start Here',
    summary: 'Simple ground rules that keep all six clans chill, active, and drama-free.',
    sections: [
      { id: 'rules', title: 'The Basics' },
      { id: 'handling', title: 'How Leaders Handle Issues' },
    ],
  },
  {
    slug: 'how-to-join',
    route: '/rules/how-to-join',
    title: 'How to Join',
    group: 'Start Here',
    summary:
      'Pick a clan with an open spot, request in-game, say hi in BAND, and set up your FWA base.',
    sections: [
      {
        id: 'pick',
        title: 'Pick a Home Clan',
        paragraphs: [
          'Check out the Home Clans page and pick any clan with an open spot. All six clans share the same BAND group, FWA war schedule, and monthly CWL pool, so you cannot pick wrong.',
        ],
      },
      {
        id: 'request',
        title: 'Jump In',
        steps: [
          'Tap the clan tag on the Home Clans page to open the clan straight in Clash of Clans.',
          'Send a join request. If one clan is full, just try another home clan with room.',
          'Join our shared BAND group and drop a quick hello so a leader can welcome you and check your FWA base.',
        ],
      },
      {
        id: 'fwa-prep',
        title: 'Set Your FWA Base',
        paragraphs: [
          'Before your first war starts, copy an approved FWA layout for your Town Hall and set it as your active war base. Keep your in-game war badge green so leaders can put you in every 50v50 search.',
        ],
      },
      {
        id: 'after',
        title: 'Once You Are In',
        paragraphs: [
          'Sign in on this site with Google, BAND, or Discord (and add a passkey in Profile if you like), then link your Clash tag using your in-game API token. That unlocks the CWL board, FWA base links, and Help Desk.',
        ],
      },
    ],
  },
  {
    slug: 'faq',
    route: '/rules/faq',
    title: 'FAQ',
    group: 'Start Here',
    summary: 'Quick answers about joining, FWA wars, CWL, and using this site.',
    sections: [
      {
        id: 'accounts',
        title: 'Do I need to log in to browse the site?',
        paragraphs: [
          'Nope. All the public pages are open to everyone. You only need to sign in if you want to use the dashboard, CWL board, FWA base links, or Help Desk. Sign in with Google, BAND, Discord, or a passkey, with no passwords needed.',
        ],
      },
      {
        id: 'linking',
        title: 'Why link my Clash of Clans tag?',
        paragraphs: [
          'Linking proves which Clash account is yours so you can use the CWL board, FWA base links, and Help Desk. Your in-game API token is checked once and never saved.',
        ],
      },
      {
        id: 'dual-wars',
        title: 'Can I do both FWA wars and CWL at the same time?',
        paragraphs: [
          'Yes! We run CWL in separate throwaway clans every month, so you can play all seven CWL days and still stay in your home clan’s 50v50 FWA wars at the same time.',
        ],
      },
      {
        id: 'heroes',
        title: 'Do my heroes need to be up for FWA wars?',
        paragraphs: [
          'Not at all. Keep your heroes upgrading non-stop during FWA farm wars. Just read clan mail and drop both attacks.',
        ],
      },
      {
        id: 'help',
        title: 'Need a hand or want to message a leader?',
        paragraphs: [
          'Open a private thread on the Help Desk inside your dashboard (only you and the admins can see it), or ping a leader in BAND.',
        ],
      },
    ],
  },
  {
    slug: 'cwl-rules',
    route: '/rules/cwl-rules',
    title: 'CWL Rules',
    group: 'Clan War Leagues',
    summary: 'How monthly Clan War Leagues work across The Nations.',
    sections: [
      {
        id: 'how-we-run',
        title: 'CWL + FWA Together',
        paragraphs: [
          'Every month we spin up separate throwaway clans just for CWL. That way you can fight all seven CWL days and still farm 50v50 FWA wars in your home clan at the same time.',
        ],
      },
      {
        id: 'signup',
        title: 'Rosters & Spots',
        bullets: [
          'The CWL team sorts everyone into throwaway clans matched by Town Hall strength and activity.',
          'Confirm your spot before rosters lock; late signups go on the waitlist in case a spot opens up.',
          'One main account per player in CWL unless a leader asks for an alt to fill a roster.',
        ],
      },
      {
        id: 'attacks',
        title: 'Battle Day Rules',
        bullets: [
          'Get your hit in every war day. Missed attacks are tracked by the CWL team.',
          'Follow the targets called by your CWL clan leader and do not steal a base someone else called.',
          'Switch to a real war base and bring your best army for CWL (do not leave an FWA base active).',
          'If real life pops up, message a leader before the war day ends so we can cover for you.',
        ],
      },
      {
        id: 'fairplay',
        title: 'Medals & Bonuses',
        paragraphs: [
          'CWL is where we play to win. Everyone who attacks earns league medals based on stars and clan rank, and bonus medals go to active, reliable hitters who followed the plan. All Family Rules still apply.',
        ],
      },
    ],
  },
  {
    slug: 'monthly-cwl-schedule',
    route: '/rules/monthly-cwl-schedule',
    title: 'Monthly CWL Schedule',
    group: 'Clan War Leagues',
    summary: 'How each monthly CWL week runs from signups to medals.',
    sections: [
      {
        id: 'before',
        title: 'Before CWL Starts',
        paragraphs: [
          'CWL runs for one week at the start of each month. A few days before signup opens, the CWL team sorts players into throwaway league clans matched to their Town Hall level.',
          'Try to have your heroes awake if you can, and keep a real defensive layout ready in one of your war base slots.',
        ],
      },
      {
        id: 'during',
        title: 'During League Week',
        paragraphs: [
          'Each CWL clan fights one war a day for seven days. Since CWL runs in throwaway clans, you can hop over to drop your CWL hit, jump back to your home clan for your FWA attacks, and stack loot and medals from both.',
        ],
      },
      {
        id: 'after',
        title: 'After the Final War',
        paragraphs: [
          'Final standings decide league medals and bonus payouts. Once Day 7 wraps up, everyone heads back full-time to their home clans until next month.',
        ],
      },
    ],
  },
  {
    slug: 'bot-commands',
    route: '/rules/bot-commands',
    title: 'Bot Commands',
    group: 'Members',
    summary: 'Handy commands supported by The Nations bot.',
    membersOnly: true,
    sections: [
      {
        id: 'commands',
        title: 'Using the Bot',
        paragraphs: [
          'The Nations bot answers commands for family members. Sign in and link your Clash tag to see the live list of commands and CWL updates.',
        ],
      },
    ],
  },
  {
    slug: 'terms-of-use',
    route: '/terms-of-use',
    title: 'Terms of Use',
    group: 'Legal',
    summary: 'The short, plain-English rules for using The Nations site.',
    sections: [],
  },
  {
    slug: 'privacy-policy',
    route: '/privacy-policy',
    title: 'Privacy Policy',
    group: 'Legal',
    summary: 'What this site saves, why we need it, and how you can wipe it anytime.',
    sections: [],
  },
]

export const TERMS_SECTIONS: DocSection[] = [
  {
    id: 'service',
    title: 'About This Site',
    paragraphs: [
      'The Nations site is a free, fan-run community site for The Nations Clash of Clans family. It is unofficial and not affiliated with or endorsed by Supercell.',
    ],
  },
  {
    id: 'account',
    title: 'Your Account',
    paragraphs: [
      'You sign in with Google, BAND, Discord, or a device passkey. Keep your login safe, and remember you can delete your profile and all your data here anytime.',
    ],
  },
  {
    id: 'content',
    title: 'What You Post',
    paragraphs: [
      'Anything you write stays yours. Just keep it clean: no illegal, hateful, or harassing posts, and never share someone else’s private info.',
    ],
  },
]

export const PRIVACY_SECTIONS: DocSection[] = [
  {
    id: 'what-we-keep',
    title: 'What We Save',
    paragraphs: [
      'We only keep what the site needs to work: your sign-in provider ID (Google, BAND, or Discord), display name, avatar, any passkey public keys you add, linked Clash tags, Help Desk posts, and notification settings. We never store emails or passwords.',
    ],
  },
  {
    id: 'cookies',
    title: 'Cookies & Storage',
    paragraphs: [
      'One secure session cookie keeps you logged in (plus a short-lived cookie during passkey sign-in). Local storage only remembers your dark or light theme. Zero ads, zero analytics, zero tracking.',
    ],
  },
  {
    id: 'retention',
    title: 'How Long We Keep It',
    paragraphs: [
      'Sessions expire after 30 days idle or 90 days total, and old notifications clear after 30 days. Deleting your account wipes your logins, passkeys, Clash links, notifications, and Help Desk threads right away.',
    ],
  },
]
