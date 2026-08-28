import React from 'react';
import { ArrowUpRight, Shield, Award, Users, Swords } from 'lucide-react';

interface AboutProps {
  onNavigate?: (path: string) => void;
}

export const About: React.FC<AboutProps> = ({ onNavigate }) => {
  return (
    <section id="about" className="py-20 px-4 sm:px-6 lg:px-8 bg-zinc-950/60 border-t border-zinc-900 relative">
      <div className="max-w-7xl mx-auto">
        {/* Section Header */}
        <div className="text-center mb-16">
          <h2 className="text-xs sm:text-sm font-bold uppercase tracking-widest text-neon-cyan mb-2">
            WHO WE ARE
          </h2>
          <h3 className="text-3xl sm:text-4xl md:text-5xl font-black text-white tracking-tight">
            ABOUT US
          </h3>
          <div className="w-16 h-1 bg-neon-cyan mx-auto mt-4 rounded-full shadow-[0_0_10px_#00E0FF]"></div>
        </div>

        {/* 2-Column Responsive Layout with Equal Height Balance */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          {/* Left Text Column */}
          <div className="lg:col-span-7 flex flex-col justify-between space-y-6">
            <div className="space-y-5">
              <h4 className="text-2xl sm:text-3xl font-extrabold text-zinc-100">
                Welcome to <span className="text-transparent bg-clip-text bg-gradient-to-r from-neon-cyan to-white">『✧ The Nations ✧』</span>
              </h4>

              <p className="text-base sm:text-lg text-zinc-300 leading-relaxed">
                We are <strong className="text-white">The Nations</strong>, a powerhouse dedicated exclusively to the Clash of Clans community.
              </p>

              <div className="p-4 sm:p-5 rounded-xl bg-neon-red/10 border-l-4 border-neon-red backdrop-blur-sm">
                <p className="text-base sm:text-lg font-bold text-red-400">
                  A proud Family part of{' '}
                  {onNavigate ? (
                    <button
                      onClick={() => onNavigate('/fwa')}
                      className="underline text-white hover:text-neon-cyan transition-colors font-bold"
                    >
                      💎 FWA (Farm War Alliance) 💎
                    </button>
                  ) : (
                    <a
                      href="https://astropasif.wixsite.com/my-site-1/blank"
                      target="_blank"
                      rel="noreferrer noopener"
                      className="underline text-white hover:text-neon-cyan transition-colors"
                    >
                      💎 FWA (Farm War Alliance) 💎
                    </a>
                  )}{' '}
                  who does Farm Wars.
                </p>
              </div>

              <p className="text-sm sm:text-base text-zinc-300 leading-relaxed">
                Providing monthly updates &amp; participating in major in-game events (
                <span className="text-neon-cyan font-bold italic">CWL, CG, RW</span>), a thriving forum for strategic interaction, and a set of established rules that ensure every clash is legendary. We foster growth through competition and unity among clans worldwide.
              </p>
            </div>

            {/* Feature Highlights Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4">
              <div className="p-3.5 rounded-xl bg-zinc-900/70 border border-zinc-800 text-center flex flex-col items-center justify-center">
                <Shield className="w-6 h-6 text-neon-cyan mb-1.5" />
                <span className="text-xs font-bold text-zinc-200 block">FWA Alliance</span>
              </div>
              <div className="p-3.5 rounded-xl bg-zinc-900/70 border border-zinc-800 text-center flex flex-col items-center justify-center">
                <Swords className="w-6 h-6 text-neon-red mb-1.5" />
                <span className="text-xs font-bold text-zinc-200 block">Monthly CWL</span>
              </div>
              <div className="p-3.5 rounded-xl bg-zinc-900/70 border border-zinc-800 text-center flex flex-col items-center justify-center">
                <Award className="w-6 h-6 text-neon-cyan mb-1.5" />
                <span className="text-xs font-bold text-zinc-200 block">Clan Games</span>
              </div>
              <div className="p-3.5 rounded-xl bg-zinc-900/70 border border-zinc-800 text-center flex flex-col items-center justify-center">
                <Users className="w-6 h-6 text-neon-red mb-1.5" />
                <span className="text-xs font-bold text-zinc-200 block">Raid Weekends</span>
              </div>
            </div>
          </div>

          {/* Right Card / Discord Invite Card */}
          <div className="lg:col-span-5 flex flex-col">
            <div className="relative group rounded-2xl overflow-hidden bg-gradient-to-b from-zinc-800/80 to-zinc-900/80 border border-zinc-700/80 hover:border-indigo-500/60 transition-all duration-500 shadow-2xl p-6 sm:p-8 flex flex-col justify-between h-full">
              {/* Artwork Banner */}
              <div>
                <div className="w-full aspect-video rounded-xl overflow-hidden mb-6 border border-zinc-800 relative shadow-inner">
                  <img
                    src="https://static.wixstatic.com/media/d4294f_41c97bdc12b94765aab6a6b0391a55fb~mv2.jpg/v1/fill/w_800,h_450,al_c,q_85/d4294f_41c97bdc12b94765aab6a6b0391a55fb~mv2.jpg"
                    alt="The Nations Discord Community"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent"></div>
                  <div className="absolute bottom-3 left-3 flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse"></span>
                    <span className="text-xs font-bold tracking-wider text-white uppercase drop-shadow">
                      Official Discord Server
                    </span>
                  </div>
                </div>

                <h5 className="text-xl font-bold text-white text-center mb-2">
                  Join The Nations Headquarters
                </h5>
                <p className="text-xs sm:text-sm text-zinc-300 text-center mb-6 leading-relaxed">
                  Connect with clan leaders, discuss attack strategies, coordinate CWL lineups, and claim your member roles.
                </p>
              </div>

              {/* Discord CTA Button */}
              <a
                href="https://discord.gg/DwaMjnR8Jg"
                target="_blank"
                rel="noreferrer noopener"
                className="w-full inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-xl bg-[#5865F2] hover:bg-[#4752C4] text-white font-bold text-sm tracking-wide transition-all duration-300 shadow-[0_0_20px_rgba(88,101,242,0.4)] hover:shadow-[0_0_30px_rgba(88,101,242,0.7)] group-hover:-translate-y-0.5 mt-2"
              >
                <span>Join Our Server</span>
                <ArrowUpRight className="w-4 h-4 transition-transform duration-300 group-hover:translate-x-1 group-hover:-translate-y-1" />
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
