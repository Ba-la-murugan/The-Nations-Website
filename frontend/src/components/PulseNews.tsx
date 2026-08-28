import React from 'react';
import { NEWS_DATA } from '../data/newsData';
import { Radio } from 'lucide-react';

export const PulseNews: React.FC = () => {
  return (
    <section id="pulse" className="py-16 px-4 sm:px-6 lg:px-8 bg-zinc-950/80 relative">
      <div className="max-w-7xl mx-auto">
        {/* Section Header */}
        <div className="text-center mb-16">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-neon-red/10 border border-neon-red/30 mb-3">
            <Radio className="w-3.5 h-3.5 text-neon-red animate-pulse" />
            <span className="text-xs font-extrabold uppercase tracking-widest text-neon-red">
              LIVE DISPATCHES
            </span>
          </div>

          <h1 className="text-3xl sm:text-4xl md:text-5xl font-black text-transparent bg-clip-text bg-gradient-to-r from-red-500 via-neon-red to-orange-400 tracking-tight">
            The Pulse of the Village
          </h1>

          <p className="mt-4 text-sm sm:text-base text-zinc-300 max-w-2xl mx-auto leading-relaxed">
            Stay synced with the latest sneak-peeks, Tactical meta, community milestones, and upcoming clan events.
          </p>
          <div className="w-16 h-1 bg-neon-red mx-auto mt-4 rounded-full shadow-[0_0_10px_#ED0909]"></div>
        </div>

        {/* 3-Column Strict Equal Height Responsive Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 sm:gap-8 items-stretch">
          {NEWS_DATA.map((item) => (
            <div
              key={item.id}
              className="group rounded-2xl overflow-hidden bg-zinc-900/50 border border-zinc-800/90 hover:border-neon-red/60 transition-all duration-300 hover:shadow-[0_0_25px_rgba(237,9,9,0.2)] flex flex-col justify-between h-full"
            >
              {/* Media Thumbnail (Standardized 16:9 Aspect Ratio) */}
              <div>
                <div className="relative aspect-video w-full overflow-hidden bg-zinc-950 border-b border-zinc-800/60">
                  <img
                    src={item.imageUrl}
                    alt={item.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 opacity-85 group-hover:opacity-100"
                    loading="lazy"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-zinc-900 via-transparent to-transparent"></div>

                  {/* Badge Overlay */}
                  <div className="absolute top-3 right-3">
                    <span className="px-3 py-1 rounded-full bg-neon-red/90 text-white font-bold text-xs tracking-wider shadow-lg">
                      {item.badge}
                    </span>
                  </div>
                </div>

                {/* Card Body */}
                <div className="p-6">
                  <h3 className="text-lg sm:text-xl font-bold text-white group-hover:text-red-400 transition-colors leading-snug mb-2">
                    {item.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                    Tactical updates, war layouts, and balance notes curated by clan leadership.
                  </p>
                </div>
              </div>

              {/* Bottom Footer Info */}
              <div className="px-6 pb-6 pt-3 border-t border-zinc-800/80 flex items-center justify-between text-xs text-zinc-400 font-medium">
                <span>The Nations Editorial</span>
                <span className="text-neon-cyan font-semibold">Upcoming</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
