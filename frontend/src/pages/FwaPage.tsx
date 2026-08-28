import React from 'react';
import { ArrowUpRight, Shield, Award, Sparkles, Gem } from 'lucide-react';

interface FwaPageProps {
  onNavigate: (path: string) => void;
}

export const FwaPage: React.FC<FwaPageProps> = ({ onNavigate }) => {
  return (
    <div className="pt-24 pb-20 px-4 sm:px-6 lg:px-8 max-w-5xl mx-auto">
      {/* Page Breadcrumb */}
      <div className="flex items-center gap-2 text-xs font-semibold text-zinc-400 mb-8">
        <button
          onClick={() => onNavigate('/')}
          className="hover:text-neon-cyan transition-colors"
        >
          Home
        </button>
        <span>/</span>
        <span className="text-neon-cyan">FWA 💎</span>
      </div>

      {/* Main Container Card with Glowing Cyber Border */}
      <div className="relative rounded-3xl bg-zinc-950/80 border border-zinc-800 p-8 sm:p-12 lg:p-16 shadow-[0_0_40px_rgba(0,224,255,0.15)] overflow-hidden">
        {/* Ambient Top Glow */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-3/4 h-32 bg-neon-cyan/10 blur-3xl pointer-events-none"></div>

        {/* Diamond Header Emblem */}
        <div className="flex items-center justify-center mb-6">
          <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-gradient-to-br from-neon-cyan/20 to-blue-600/20 border border-neon-cyan/50 flex items-center justify-center text-neon-cyan shadow-[0_0_25px_rgba(0,224,255,0.4)]">
            <Gem className="w-8 h-8 sm:w-10 sm:h-10 animate-pulse" />
          </div>
        </div>

        {/* Title */}
        <h1 className="text-4xl sm:text-5xl lg:text-6xl font-black text-center text-white tracking-tight mb-6">
          FWA <span className="text-neon-cyan drop-shadow-[0_0_20px_rgba(0,224,255,0.8)]">💎</span>
        </h1>

        <div className="w-20 h-1 bg-neon-cyan mx-auto rounded-full mb-10 shadow-[0_0_12px_#00E0FF]"></div>

        {/* Core Content Block (Exact text from source site) */}
        <div className="max-w-3xl mx-auto space-y-6 text-center">
          <p className="text-lg sm:text-xl md:text-2xl text-zinc-200 font-medium leading-relaxed">
            <strong className="text-neon-cyan">FWA</strong> stands for{' '}
            <strong className="text-white font-extrabold">Farm War Alliance</strong> where a group of
            hundreds of clans whose primary goal is to match against each other in arranged wars.
          </p>

          <p className="text-base sm:text-lg text-zinc-400 leading-relaxed">
            The focus of an FWA clan is to be able to harvest the{' '}
            <span className="text-white font-semibold">free loot</span>,{' '}
            <span className="text-white font-semibold">easy war stars</span>, and{' '}
            <span className="text-white font-semibold">generous clan XP</span> generated from the
            Clash of Clans War System.
          </p>

          {/* Value Props Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-6 pb-4">
            <div className="p-4 rounded-xl bg-zinc-900/60 border border-zinc-800 flex flex-col items-center justify-center">
              <Sparkles className="w-6 h-6 text-amber-400 mb-2" />
              <span className="text-sm font-bold text-white">Maximized Loot</span>
              <span className="text-xs text-zinc-400 mt-1">Effortless Resources</span>
            </div>
            <div className="p-4 rounded-xl bg-zinc-900/60 border border-zinc-800 flex flex-col items-center justify-center">
              <Award className="w-6 h-6 text-neon-cyan mb-2" />
              <span className="text-sm font-bold text-white">Guaranteed Stars</span>
              <span className="text-xs text-zinc-400 mt-1">High War Star Count</span>
            </div>
            <div className="p-4 rounded-xl bg-zinc-900/60 border border-zinc-800 flex flex-col items-center justify-center">
              <Shield className="w-6 h-6 text-neon-red mb-2" />
              <span className="text-sm font-bold text-white">Rapid Clan XP</span>
              <span className="text-xs text-zinc-400 mt-1">Fast Clan Leveling</span>
            </div>
          </div>

          {/* Action Button linking to official FWA site */}
          <div className="pt-6">
            <a
              href="https://www.farmwaralliance.org/"
              target="_blank"
              rel="noreferrer noopener"
              className="group inline-flex items-center justify-center gap-3 px-8 py-4 rounded-xl bg-gradient-to-r from-neon-cyan to-cyan-500 hover:from-cyan-400 hover:to-cyan-300 text-black font-black text-base tracking-wide transition-all duration-300 shadow-[0_0_25px_rgba(0,224,255,0.4)] hover:shadow-[0_0_35px_rgba(0,224,255,0.7)] hover:-translate-y-0.5"
            >
              <span>For more.....</span>
              <ArrowUpRight className="w-5 h-5 transition-transform duration-300 group-hover:translate-x-1 group-hover:-translate-y-1" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
