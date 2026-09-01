import React from 'react';
import { Hero } from '../components/Hero';
import { Shield, Swords, Users, Gem, BookOpen, Radio, ArrowRight, MessageSquare } from 'lucide-react';

interface HomePageProps {
  onNavigate: (path: string) => void;
}

export const HomePage: React.FC<HomePageProps> = ({ onNavigate }) => {
  const explorePages = [
    {
      title: 'About Our Alliance',
      tag: 'Overview & Story',
      description: 'Discover the heritage of The Nations, our FWA background, and monthly event schedules (CWL, CG, RW).',
      path: '/about',
      icon: Shield,
      accent: 'border-neon-cyan/50 hover:border-neon-cyan shadow-glow-cyan-sm',
      iconColor: 'text-neon-cyan',
      btnText: 'Read Story'
    },
    {
      title: 'Clan Family Directory',
      tag: '6 Clan Branches',
      description: 'Browse all 6 clan branches (Blast, Blood, Metal, Storm, Ice, Zen) with direct in-game profile links.',
      path: '/clans',
      icon: Swords,
      accent: 'border-neon-red/50 hover:border-neon-red shadow-glow-red-sm',
      iconColor: 'text-neon-red',
      btnText: 'Explore Clans'
    },
    {
      title: 'The Pulse of the Village',
      tag: 'Live Dispatches',
      description: 'Stay updated with upcoming sneak peeks, tactical war meta, and community milestones.',
      path: '/pulse',
      icon: Radio,
      accent: 'border-amber-400/50 hover:border-amber-400',
      iconColor: 'text-amber-400',
      btnText: 'View Pulse'
    },
    {
      title: 'The Code of the Nations',
      tag: 'Community Constitution',
      description: 'The 4 fundamental tenets ensuring fair play, active participation, and brotherhood.',
      path: '/rules',
      icon: BookOpen,
      accent: 'border-emerald-400/50 hover:border-emerald-400',
      iconColor: 'text-emerald-400',
      btnText: 'Read Rules'
    },
    {
      title: 'FWA Alliance 💎',
      tag: 'Farm War Alliance',
      description: 'Learn how our arranged 50v50 war matchmaking maximizes loot, stars, and clan XP.',
      path: '/fwa',
      icon: Gem,
      accent: 'border-blue-400/50 hover:border-blue-400',
      iconColor: 'text-blue-400',
      btnText: 'Discover FWA'
    }
  ];

  return (
    <div>
      {/* Hero Banner Section */}
      <Hero onNavigate={onNavigate} />

      {/* Quick Stats & Badges Ribbon */}
      <section className="border-y border-zinc-800/80 bg-zinc-950/90 py-8 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto grid grid-cols-2 md:grid-cols-4 gap-6 text-center">
          <div className="flex flex-col items-center">
            <div className="flex items-center gap-2 text-2xl sm:text-3xl font-black text-neon-cyan">
              <Shield className="w-5 h-5 text-neon-cyan" />
              <span>6</span>
            </div>
            <span className="text-xs text-zinc-400 font-semibold uppercase tracking-wider mt-1">
              Active Clan Branches
            </span>
          </div>

          <div className="flex flex-col items-center">
            <div className="flex items-center gap-2 text-2xl sm:text-3xl font-black text-neon-red">
              <Swords className="w-5 h-5 text-neon-red" />
              <span>50v50</span>
            </div>
            <span className="text-xs text-zinc-400 font-semibold uppercase tracking-wider mt-1">
              Synchronized Farm Wars
            </span>
          </div>

          <div className="flex flex-col items-center">
            <div className="flex items-center gap-2 text-2xl sm:text-3xl font-black text-amber-400">
              <Gem className="w-5 h-5 text-amber-400" />
              <span>100%</span>
            </div>
            <span className="text-xs text-zinc-400 font-semibold uppercase tracking-wider mt-1">
              Official FWA Verified
            </span>
          </div>

          <div className="flex flex-col items-center">
            <div className="flex items-center gap-2 text-2xl sm:text-3xl font-black text-emerald-400">
              <Users className="w-5 h-5 text-emerald-400" />
              <span>2017</span>
            </div>
            <span className="text-xs text-zinc-400 font-semibold uppercase tracking-wider mt-1">
              Established Community
            </span>
          </div>
        </div>
      </section>

      {/* Explore Dedicated Pages Hub (Equal Dimensions & Neat Grid) */}
      <section className="py-20 px-4 sm:px-6 lg:px-8 bg-black relative">
        <div className="max-w-7xl mx-auto">
          <div className="text-center mb-16">
            <h2 className="text-xs sm:text-sm font-bold uppercase tracking-widest text-neon-cyan mb-2">
              PORTAL NAVIGATION
            </h2>
            <h3 className="text-3xl sm:text-4xl md:text-5xl font-black text-white tracking-tight">
              Explore The Nations Hub
            </h3>
            <p className="mt-4 text-sm sm:text-base text-zinc-400 max-w-xl mx-auto leading-relaxed">
              Select a section below to visit its dedicated page with complete information, clan links, rules, and dispatches.
            </p>
            <div className="w-16 h-1 bg-neon-cyan mx-auto mt-4 rounded-full shadow-[0_0_10px_#00E0FF]"></div>
          </div>

          {/* Equal Sized Portal Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8 items-stretch">
            {explorePages.map((page) => {
              const IconComponent = page.icon;
              return (
                <div
                  key={page.path}
                  onClick={() => onNavigate(page.path)}
                  className={`group cursor-pointer rounded-2xl bg-zinc-900/60 border ${page.accent} p-7 flex flex-col justify-between h-full transition-all duration-300 hover:-translate-y-1 hover:shadow-2xl`}
                >
                  <div>
                    {/* Top Tag & Icon */}
                    <div className="flex items-center justify-between mb-5">
                      <span className="text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-zinc-800 text-zinc-300 border border-zinc-700">
                        {page.tag}
                      </span>
                      <div className={`p-2.5 rounded-xl bg-zinc-800/80 ${page.iconColor}`}>
                        <IconComponent className="w-5 h-5" />
                      </div>
                    </div>

                    {/* Title */}
                    <h4 className="text-xl sm:text-2xl font-black text-white group-hover:text-neon-cyan transition-colors mb-3">
                      {page.title}
                    </h4>

                    {/* Description */}
                    <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed min-h-[44px]">
                      {page.description}
                    </p>
                  </div>

                  {/* Action Link */}
                  <div className="mt-6 pt-4 border-t border-zinc-800/80 flex items-center justify-between text-xs sm:text-sm font-bold text-zinc-300 group-hover:text-neon-cyan transition-colors">
                    <span>{page.btnText}</span>
                    <ArrowRight className="w-4 h-4 transition-transform duration-300 group-hover:translate-x-1.5" />
                  </div>
                </div>
              );
            })}

            {/* Community HQ Card with Discord & Band Buttons */}
            <div className="rounded-2xl bg-gradient-to-br from-zinc-900 via-indigo-950/40 to-zinc-900 border border-indigo-500/40 p-7 flex flex-col justify-between h-full">
              <div>
                <div className="flex items-center justify-between mb-5">
                  <span className="text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                    Community HQ
                  </span>
                  <div className="p-2.5 rounded-xl bg-indigo-500/20 text-indigo-400">
                    <MessageSquare className="w-5 h-5" />
                  </div>
                </div>

                <h4 className="text-xl sm:text-2xl font-black text-white mb-3">
                  Discord &amp; Band Server
                </h4>

                <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed min-h-[44px]">
                  Join 1,000+ active Clashers across our official BAND community and Discord server online 24/7.
                </p>
              </div>

              <div className="mt-6 pt-4 border-t border-zinc-800/80 space-y-2.5">
                {/* Band Button Styled matching farmxfamily */}
                <a
                  href="https://band.us/n/a7a8b3E6ico8g"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="w-full inline-flex items-center justify-center gap-2.5 py-3 rounded-xl bg-[#00c73c] hover:bg-[#00b336] text-white font-semibold text-xs sm:text-sm tracking-wide transition-all shadow-[0_0_15px_rgba(0,199,60,0.35)] hover:shadow-[0_0_25px_rgba(0,199,60,0.6)]"
                >
                  <div className="w-[18px] h-[18px] rounded-[4px] bg-white flex items-center justify-center p-0.5 shadow-sm">
                    <svg viewBox="0 0 48 48" className="w-full h-full">
                      <path
                        fill="#00C73C"
                        d="M24 4C12.95 4 4 12.95 4 24s8.95 20 20 20 20-8.95 20-20S35.05 4 24 4zm4.2 26.8c-1.3 1.3-3.1 2-5 2H16c-.6 0-1-.4-1-1V16.2c0-.6.4-1 1-1h7.2c1.9 0 3.7.7 5 2 1.3 1.3 2 3.1 2 5 0 1.4-.4 2.7-1.1 3.8.7 1.1 1.1 2.4 1.1 3.8 0 1.9-.7 3.7-2 5zM22.2 20H19v-2.8h3.2c1 0 1.8.8 1.8 1.8s-.8 1.8-1.8 1.8zm1 8H19v-3.5h4.2c1.1 0 2 .9 2 2s-.9 1.5-2 1.5z"
                      />
                    </svg>
                  </div>
                  <span>Join our BAND</span>
                </a>

                {/* Discord Button */}
                <a
                  href="https://discord.gg/DwaMjnR8Jg"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-[#5865F2] hover:bg-[#4752C4] text-white font-semibold text-xs sm:text-sm tracking-wide transition-all shadow-[0_0_15px_rgba(88,101,242,0.35)]"
                >
                  <span>Connect on Discord</span>
                  <ArrowRight className="w-4 h-4" />
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
