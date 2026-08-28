import React from 'react';
import { ArrowUpRight, MessageCircle } from 'lucide-react';

interface HeroProps {
  onNavigate?: (path: string) => void;
}

export const Hero: React.FC<HeroProps> = ({ onNavigate }) => {
  return (
    <section className="relative min-h-[90vh] md:min-h-screen flex items-center justify-center pt-24 pb-16 px-4 sm:px-6 lg:px-8 overflow-hidden">
      {/* Background with dark overlay & subtle gradient */}
      <div className="absolute inset-0 z-0">
        <img
          src="https://static.wixstatic.com/media/d4294f_8320b90ec4cf497280d4db071807cb96~mv2.jpg/v1/fill/w_1920,h_1080,al_c,q_85/d4294f_8320b90ec4cf497280d4db071807cb96~mv2.jpg"
          alt="Clash of Clans Theme Background"
          className="w-full h-full object-cover object-center filter brightness-[0.38] contrast-125 scale-105 transition-transform duration-1000 ease-out"
        />
        {/* Vignette gradients */}
        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-black/80"></div>
        <div className="absolute inset-0 bg-radial-vignette opacity-70"></div>
      </div>

      {/* Hero Content Container */}
      <div className="relative z-10 max-w-5xl mx-auto text-center flex flex-col items-center justify-center">
        {/* Top Tagline */}
        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full border border-neon-cyan/30 bg-neon-cyan/10 backdrop-blur-md mb-6 animate-pulse-slow">
          <span className="w-2 h-2 rounded-full bg-neon-cyan shadow-[0_0_8px_#00E0FF]"></span>
          <span className="text-xs sm:text-sm font-bold tracking-widest text-neon-cyan uppercase">
            UNITE. COMPETE. CONQUER.
          </span>
        </div>

        {/* Main Title */}
        <h1 className="text-4xl sm:text-6xl md:text-7xl lg:text-8xl font-black text-white tracking-tight leading-none mb-6 drop-shadow-2xl">
          The Nations ✧
          {onNavigate ? (
            <button
              onClick={() => onNavigate('/fwa')}
              className="inline-block text-neon-cyan hover:scale-110 transition-transform duration-300 ml-2 drop-shadow-[0_0_20px_rgba(0,224,255,0.8)] focus:outline-none"
              title="Official FWA Family Alliance"
            >
              『💎』
            </button>
          ) : (
            <span className="inline-block text-neon-cyan ml-2 drop-shadow-[0_0_20px_rgba(0,224,255,0.8)]">
              『💎』
            </span>
          )}
        </h1>

        {/* Subtitle / Value proposition */}
        <p className="max-w-2xl text-base sm:text-lg md:text-xl text-zinc-300 font-normal leading-relaxed mb-10 px-2">
          An elite family of Clash of Clans war &amp; farming clans. Synchronized CWL, weekly Farm Wars,
          and a thriving global community united under one banner.
        </p>

        {/* Action Buttons with Interactive Animated Icons */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-4 w-full max-w-lg px-4">
          {/* Join Community (Band) */}
          <a
            href="https://band.us/n/a7a8b3E6ico8g"
            target="_blank"
            rel="noreferrer noopener"
            className="group relative inline-flex items-center justify-center gap-3 px-6 py-4 rounded-xl bg-gradient-to-r from-neon-cyan to-cyan-500 hover:from-cyan-400 hover:to-cyan-300 text-black font-extrabold text-sm sm:text-base tracking-wide transition-all duration-300 shadow-[0_0_25px_rgba(0,224,255,0.4)] hover:shadow-[0_0_35px_rgba(0,224,255,0.7)] hover:-translate-y-0.5 active:translate-y-0"
          >
            <span>JOIN THE COMMUNITY (Band)</span>
            <ArrowUpRight className="w-5 h-5 transition-transform duration-300 group-hover:translate-x-1 group-hover:-translate-y-1" />
          </a>

          {/* Global Chat (In-Game) */}
          <a
            href="https://link.clashofclans.com/?action=OpenGlobalChat&chatId=P708ef7eed8094b55bdbdccee89900b8f"
            target="_blank"
            rel="noreferrer noopener"
            className="group relative inline-flex items-center justify-center gap-3 px-6 py-4 rounded-xl bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-700 hover:border-neon-cyan/80 text-white font-extrabold text-sm sm:text-base tracking-wide transition-all duration-300 shadow-md hover:shadow-[0_0_20px_rgba(0,224,255,0.25)] hover:-translate-y-0.5 active:translate-y-0"
          >
            <MessageCircle className="w-5 h-5 text-neon-cyan transition-transform duration-300 group-hover:scale-110" />
            <span>GLOBAL CHAT (IN-GAME) 🌎</span>
          </a>
        </div>
      </div>
    </section>
  );
};
