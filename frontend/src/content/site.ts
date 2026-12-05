// Site copy. The old site's real text carried over (LEGACY_MAP section 4) and
// the pages that have no old version written fresh. No emoji anywhere.

export type ClanSeed = {
  tag: string
  name: string
  description: string
}

// The six home clans (LEGACY_MAP section 6). The tags are the setting the live
// data uses (S3); the site builds every join link from the tag.
export const HOME_CLANS: ClanSeed[] = [
  { tag: '#QPGPQ0RP', name: 'Blast', description: 'Premier war clan focused on flawless attacks and high-tier CWL execution.' },
  { tag: '#CYPJC0PJ', name: 'Blood', description: 'Relentless attackers specialising in advanced war strategies and farming.' },
  { tag: '#220QRJLLY', name: 'Metal', description: 'Heavy defence and structured base layouts built for unshakeable war logs.' },
  { tag: '#VCGQYJP2', name: 'Storm', description: 'Fast-paced, high activity clan dominating Raid Weekends and Clan Games.' },
  { tag: '#C0GCU2CC', name: 'Ice', description: 'Calculated precision and calm play, maximising FWA war efficiency.' },
  { tag: '#220RPYV8R', name: 'Zen', description: 'Mastery of strategy, peaceful farming, and consistent clan progression.' },
]

export const PORTAL_CARDS = [
  {
    to: '/about',
    tag: 'Who we are',
    title: 'About The Nations',
    text: 'A family of Clash of Clans clans built around one banner, one calendar and one standard of play.',
  },
  {
    to: '/clans',
    tag: 'Directory',
    title: 'Clan family',
    text: 'Six home clans, each with its own character, and a join link that opens the clan in the game.',
  },
  {
    to: '/pulse',
    tag: 'News',
    title: 'The Pulse',
    text: 'Announcements from the leaders: CWL plans, war calls and everything the family needs to know.',
  },
  {
    to: '/code',
    tag: 'Rules',
    title: 'Code of the Nations',
    text: 'The four rules every member agrees to: respect, participation, strategy and clean play.',
  },
  {
    to: '/fwa',
    tag: 'FWA',
    title: 'Farm War Alliance',
    text: 'How our farm wars work, and why arranged wars mean more loot and more clan XP for everyone.',
  },
  {
    to: '/docs',
    tag: 'Guides',
    title: 'Docs',
    text: 'CWL rules, how a CWL month works, how to join, and the answers to the questions we hear most.',
  },
]

export const ABOUT = {
  opening:
    'We are The Nations, a community built exclusively for the Clash of Clans player who wants a serious home without losing the fun.',
  events:
    'Our calendar runs on monthly CWL, Clan Games and Raid Weekends, with farm wars in between. Everything is announced on Pulse and organised in BAND and Discord.',
  fwa: 'The Nations is a proud part of the Farm War Alliance, the group of clans that run arranged farm wars for steady loot and clan XP.',
  tiles: [
    { title: 'FWA alliance', text: 'Arranged farm wars with partner clans, so every war is useful.' },
    { title: 'Monthly CWL', text: 'Synchronised CWL across the family, with a place for every Town Hall.' },
    { title: 'Clan Games', text: 'A shared push for the top reward tier every month.' },
    { title: 'Raid weekends', text: 'Capital raids every weekend, with a plan posted before the first attack.' },
  ],
}

export const RULES = [
  {
    number: '01',
    title: 'Respect the alliance',
    text: 'Treat every member, opponent and visitor with respect. No harassment, no hate, no drama in chat or in war.',
  },
  {
    number: '02',
    title: 'Take part',
    text: 'Use your war attacks, join Clan Games and Raid Weekends, and tell a leader when real life keeps you away.',
  },
  {
    number: '03',
    title: 'Share the strategy',
    text: 'Post your layouts and attack plans in Discord, and help the next member learn the base you just beat.',
  },
  {
    number: '04',
    title: 'Play clean',
    text: 'Follow Supercell’s Terms of Service. No hacks, no mods, no bought accounts, no third-party tools that play for you.',
  },
]

export const FWA = {
  paragraphs: [
    'FWA stands for Farm War Alliance: a group of hundreds of clans whose main goal is to match against each other in arranged wars.',
    'Those wars are planned so both sides can harvest free loot, easy war stars and generous clan XP without the pressure of a random matchup.',
  ],
  tiles: [
    { title: 'Maximised loot', text: 'Every arranged war is a reliable source of loot for every Town Hall.' },
    { title: 'Guaranteed stars', text: 'Clear instructions before each war, so both sides get the result they planned.' },
    { title: 'Rapid clan XP', text: 'Frequent wars mean faster clan levels and stronger perks for everyone.' },
  ],
}

export type DocSection = {
  id: string
  title: string
  paragraphs?: string[]
  bullets?: string[]
  steps?: string[]
}

export type DocPage = {
  slug: string
  title: string
  group: 'Start here' | 'CWL' | 'Members'
  summary: string
  sections: DocSection[]
  membersOnly?: boolean
}

export const DOCS: DocPage[] = [
  {
    slug: '',
    title: 'Docs home',
    group: 'Start here',
    summary: 'Everything you need to play with The Nations.',
    sections: [
      {
        id: 'where-to-start',
        title: 'Where to start',
        paragraphs: [
          'New here? Read how to join, then pick a clan from the directory. Once you are in a home clan, log in and link your Clash account so the site knows which clan you play in.',
          'Leaders post plans on Pulse. The CWL pages open automatically once your account is proven and your clan is in a home clan.',
        ],
      },
      {
        id: 'what-is-here',
        title: 'What is in these docs',
        bullets: [
          'The CWL rules and a walkthrough of a CWL month.',
          'How to join The Nations, and what we ask of a new member.',
          'The FAQ, with the answers leaders give most often.',
          'The bot commands page, for members of a home clan.',
        ],
      },
    ],
  },
  {
    slug: 'how-to-join',
    title: 'How to join',
    group: 'Start here',
    summary: 'The short version: find a clan, request, then say hello.',
    sections: [
      {
        id: 'pick-a-clan',
        title: 'Pick a clan',
        paragraphs: [
          'Open the clan directory and choose the clan that matches how you play. Each card shows the clan tag, its member count and its current war state. The join button opens the clan in Clash of Clans.',
        ],
      },
      {
        id: 'request',
        title: 'Send a request',
        steps: [
          'Open the clan in the game with the join button.',
          'Send a join request. If the clan is full, try another home clan.',
          'Say hello in BAND or Discord so a leader knows who you are.',
        ],
      },
      {
        id: 'after-joining',
        title: 'After you join',
        paragraphs: [
          'Log in with Discord or Google, then link your Clash account on your profile. Linking is what gives you the members’ pages and the CWL board.',
          'Your level comes from the game: a Co-Leader in a home clan gets the leaders’ area, and every other member gets the members’ pages. It refreshes automatically.',
        ],
      },
    ],
  },
  {
    slug: 'cwl-rules',
    title: 'CWL rules',
    group: 'CWL',
    summary: 'How we run Clan War Leagues across the family.',
    sections: [
      {
        id: 'sign-up',
        title: 'Sign-up',
        bullets: [
          'The CWL team posts the sign-up window on Pulse before each season.',
          'Every home clan runs its own CWL roster. You play for the clan you are in when the season starts.',
          'Leaders confirm the roster before the first war; a late sign-up goes on the waiting list.',
          'One account per person in CWL. Alts stay out unless a leader asks for one.',
        ],
      },
      {
        id: 'attacks',
        title: 'Attacks',
        bullets: [
          'Use both attacks in every war. A missed attack is reported to the CWL team.',
          'Follow the target called in chat. Do not take a base that is already planned for someone else.',
          'If you cannot attack, tell a leader before the war day ends, not after.',
          'A mirror attack is the default only when no target has been called.',
        ],
      },
      {
        id: 'fair-play',
        title: 'Fair play',
        paragraphs: [
          'CWL is the one place where results matter more than farming. No arranged results, no account sharing, and no third-party tools. The Code of the Nations applies in full.',
        ],
      },
      {
        id: 'rewards',
        title: 'Rewards',
        paragraphs: [
          'League medals are earned by the roster that played. Leaders may move a player who missed attacks to the bench for the next season; that decision is posted, never private.',
        ],
      },
    ],
  },
  {
    slug: 'how-cwl-works',
    title: 'How a CWL month works',
    group: 'CWL',
    summary: 'From sign-up to medals, in the order it happens.',
    sections: [
      {
        id: 'before',
        title: 'Before the season',
        paragraphs: [
          'Clan War Leagues run for one week each month. Sign-up opens a few days before, and each clan’s leaders choose the roster and the war size.',
        ],
      },
      {
        id: 'during',
        title: 'During the week',
        paragraphs: [
          'Each clan plays one war a day for seven days against clans in the same league. Every war has its own preparation and battle day. Use both attacks.',
        ],
      },
      {
        id: 'after',
        title: 'After the week',
        paragraphs: [
          'The final standings decide the league medals and whether the clan is promoted, stays, or is demoted. The CWL team reviews the week on Pulse and opens the next sign-up.',
        ],
      },
    ],
  },
  {
    slug: 'faq',
    title: 'FAQ',
    group: 'Start here',
    summary: 'The questions leaders answer most often.',
    sections: [
      {
        id: 'login',
        title: 'Do I need an account?',
        paragraphs: [
          'You can read every public page without one. An account is only needed for the members’ pages, the dashboard and the Help Desk. We use Discord or Google; the site never asks for a password.',
        ],
      },
      {
        id: 'link',
        title: 'Why link my Clash account?',
        paragraphs: [
          'Linking proves which account is yours in the game. That is what unlocks the CWL board, the base links and your level. The in-game token is used once and never stored.',
        ],
      },
      {
        id: 'level',
        title: 'Why did my level change?',
        paragraphs: [
          'Your level follows the game. If you leave a home clan, your access lasts seven more days and then returns to Guest. Rejoining a home clan restores it at the next refresh.',
        ],
      },
      {
        id: 'help',
        title: 'Where do I ask for help?',
        paragraphs: [
          'Use the Help Desk in your dashboard, or ask in BAND or Discord. The Help Desk is public to the leaders who answer it, and only you and the admins can read your thread.',
        ],
      },
      {
        id: 'contact',
        title: 'How do I contact the leaders?',
        paragraphs: [
          'The BAND and Discord links are in the top bar and the footer. For anything about your account, open a Help Desk post so the conversation stays in one place.',
        ],
      },
    ],
  },
  {
    slug: 'bot-commands',
    title: 'Bot commands',
    group: 'Members',
    summary: 'The commands the Nations bot answers in clan chat.',
    membersOnly: true,
    sections: [
      {
        id: 'basics',
        title: 'The basics',
        paragraphs: [
          'The bot listens in clan chat. Commands start with an exclamation mark. The list below is live: the CWL team can add commands without a release.',
        ],
      },
    ],
  },
]

export const TERMS_SECTIONS: DocSection[] = [
  {
    id: 'the-service',
    title: 'The service',
    paragraphs: [
      'The Nations website is a free, unofficial community site for the Clash of Clans family called The Nations. It is not affiliated with or endorsed by Supercell.',
      'We may change, pause or close any part of the site. Where a change affects your account, we will say so on Pulse.',
    ],
  },
  {
    id: 'your-account',
    title: 'Your account',
    bullets: [
      'You sign in with Discord or Google. You are responsible for keeping that account secure.',
      'Do not share your account, impersonate another member, or attempt to access a page or record that is not yours.',
      'You may delete your account at any time from your profile. Deleting it removes your personal data as the privacy page describes.',
    ],
  },
  {
    id: 'content',
    title: 'Content you post',
    paragraphs: [
      'You keep ownership of what you write. By posting, you allow the site to show it to the people the page allows. Do not post unlawful, hateful or harassing content, or anyone else’s private information.',
      'Leaders may remove content that breaks the Code of the Nations or these terms.',
    ],
  },
  {
    id: 'availability',
    title: 'Availability and liability',
    paragraphs: [
      'The site is provided as it is, without a promise that it will always be available or free of mistakes. To the extent the law allows, The Nations is not liable for losses caused by using the site.',
      'Nothing here limits rights you have under the law that cannot be limited.',
    ],
  },
  {
    id: 'changes',
    title: 'Changes to these terms',
    paragraphs: [
      'We will post a material change on Pulse before it takes effect. Continuing to use the site after that means you accept the new terms.',
    ],
  },
]

export const PRIVACY_SECTIONS: DocSection[] = [
  {
    id: 'what-we-keep',
    title: 'What we keep',
    bullets: [
      'Your login: the provider (Discord or Google) and the provider’s user ID. No email is requested.',
      'Your display name and picture, as the provider gives them, so the site can show who wrote a post.',
      'Your Clash accounts: the tag, the name, the Town Hall, the clan and the in-game rank, refreshed while you use the site.',
      'Your posts and comments on the Help Desk, and the announcements written by leaders.',
      'Your notification settings and, if you turn on push, the device’s push address and keys.',
      'A change record of actions such as role changes, kept for 12 months.',
    ],
  },
  {
    id: 'why',
    title: 'Why we keep it',
    paragraphs: [
      'To run the members’ pages and the levels, to show your posts, to send the notifications you asked for, and to keep the community safe. We do not sell data and we do not use advertising trackers.',
    ],
  },
  {
    id: 'who-sees',
    title: 'Who can see it',
    paragraphs: [
      'Public pages show only clan data from the game. Your profile is visible to you. Help Desk posts are visible to you and the admins. Leaders see the rosters and marks of the home clans, which are public in the game.',
    ],
  },
  {
    id: 'cookies',
    title: 'Cookies and local storage',
    paragraphs: [
      'One cookie keeps you signed in. It is HttpOnly, Secure and SameSite. The only local setting is the theme you choose. There are no advertising or analytics cookies.',
    ],
  },
  {
    id: 'keeping',
    title: 'How long we keep it',
    bullets: [
      'Sessions end after 30 days idle or 90 days in total.',
      'Notifications are removed after 30 days; the change record after 12 months.',
      'A closed Help Desk post is removed with its thread 12 months after it closed.',
      'Deleting your account removes your logins, sessions, Clash accounts, villages, notifications, push subscriptions, Help Desk posts and comments at once.',
    ],
  },
  {
    id: 'your-choices',
    title: 'Your choices',
    paragraphs: [
      'You can unlink a login, unlink a Clash account, turn notifications off, or delete your account from your profile. For any other request, open a Help Desk post or contact a leader on BAND or Discord.',
    ],
  },
  {
    id: 'contact',
    title: 'Contact',
    paragraphs: [
      'The Nations is run by its leaders. The BAND and Discord links in the top bar and footer reach them. This draft is reviewed before the site goes public.',
    ],
  },
]
