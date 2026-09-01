import React from 'react';
import { MessageCircle } from 'lucide-react';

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

        {/* Action Buttons styled like Farm X Family & Clash Cyberpunk */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 sm:gap-4 w-full max-w-lg px-4">
          {/* Join our BAND (Styled exactly like farmxfamily.vercel.app) */}
          <a
            href="https://band.us/n/a7a8b3E6ico8g"
            target="_blank"
            rel="noopener noreferrer"
            className="group inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-xl bg-[#00c73c] hover:bg-[#00b336] text-white font-semibold text-sm sm:text-[15px] tracking-wide transition-all duration-300 shadow-[0_0_20px_rgba(0,199,60,0.35)] hover:shadow-[0_0_30px_rgba(0,199,60,0.6)] hover:-translate-y-0.5 active:translate-y-0"
          >
            {/* Band Official Logo Icon */}
            <div className="w-[20px] h-[20px] rounded-[5px] bg-white flex items-center justify-center p-0.5 shadow-sm group-hover:scale-110 transition-transform">
              <svg viewBox="0 0 48 48" className="w-full h-full">
                <path
                  fill="#00C73C"
                  d="M24 4C12.95 4 4 12.95 4 24s8.95 20 20 20 20-8.95 20-20S35.05 4 24 4zm4.2 26.8c-1.3 1.3-3.1 2-5 2H16c-.6 0-1-.4-1-1V16.2c0-.6.4-1 1-1h7.2c1.9 0 3.7.7 5 2 1.3 1.3 2 3.1 2 5 0 1.4-.4 2.7-1.1 3.8.7 1.1 1.1 2.4 1.1 3.8 0 1.9-.7 3.7-2 5zM22.2 20H19v-2.8h3.2c1 0 1.8.8 1.8 1.8s-.8 1.8-1.8 1.8zm1 8H19v-3.5h4.2c1.1 0 2 .9 2 2s-.9 1.5-2 1.5z"
                />
              </svg>
            </div>
            <span className="text-white font-semibold">Join our BAND</span>
          </a>

          {/* Global Chat (In-Game) */}
          <a
            href="https://link.clashofclans.com/?action=OpenGlobalChat&chatId=P708ef7eed8094b55bdbdccee89900b8f"
            target="_blank"
            rel="noopener noreferrer"
            className="group inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-xl bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-700/90 hover:border-neon-cyan/80 text-zinc-100 hover:text-white font-semibold text-sm sm:text-[15px] tracking-wide transition-all duration-300 shadow-md hover:shadow-[0_0_20px_rgba(0,224,255,0.25)] hover:-translate-y-0.5 active:translate-y-0"
          >
            <MessageCircle className="w-[18px] h-[18px] text-neon-cyan transition-transform duration-300 group-hover:scale-110" />
            <span>GLOBAL CHAT (IN-GAME) 🌎</span>
          </a>
        </div>
      </div>
    </section>
  );
};
