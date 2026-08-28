import React from 'react';
import { RULES_DATA } from '../data/rulesData';
import { BookOpen } from 'lucide-react';

export const CodeOfNations: React.FC = () => {
  return (
    <section id="rules" className="py-16 px-4 sm:px-6 lg:px-8 bg-black relative">
      <div className="max-w-7xl mx-auto">
        {/* Section Header */}
        <div className="text-center mb-16">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-zinc-900 border border-zinc-700 mb-3">
            <BookOpen className="w-3.5 h-3.5 text-neon-cyan" />
            <span className="text-xs font-bold uppercase tracking-widest text-zinc-300">
              COMMUNITY CONSTITUTION
            </span>
          </div>

          <h1 className="text-3xl sm:text-4xl md:text-5xl font-black text-white tracking-tight uppercase">
            THE CODE OF THE NATIONS
          </h1>

          <p className="mt-4 text-sm sm:text-base text-zinc-400 max-w-xl mx-auto leading-relaxed">
            Our established guidelines for maintaining a respectful, competitive, and legendary community.
          </p>
          <div className="w-16 h-1 bg-neon-cyan mx-auto mt-4 rounded-full shadow-[0_0_10px_#00E0FF]"></div>
        </div>

        {/* 4-Card Equal Height Responsive Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 items-stretch">
          {RULES_DATA.map((rule) => (
            <div
              key={rule.number}
              className="group relative rounded-2xl bg-zinc-900/40 border border-zinc-800/80 hover:border-neon-cyan/80 p-6 sm:p-7 flex flex-col justify-between h-full transition-all duration-300 hover:shadow-[0_0_25px_rgba(0,224,255,0.2)] hover:-translate-y-1"
            >
              <div>
                {/* Number Accent */}
                <div className="flex items-center justify-between mb-4">
                  <span className="text-4xl sm:text-5xl font-black font-mono text-zinc-700 group-hover:text-neon-cyan transition-colors">
                    {rule.number}
                  </span>
                  <div className="w-8 h-0.5 bg-zinc-800 group-hover:bg-neon-cyan transition-colors"></div>
                </div>

                {/* Rule Title */}
                <h2 className="text-base sm:text-lg font-black text-zinc-100 group-hover:text-white transition-colors mb-3 tracking-wide min-h-[48px] flex items-center">
                  {rule.title}
                </h2>

                {/* Rule Body */}
                <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed group-hover:text-zinc-300 transition-colors">
                  {rule.description}
                </p>
              </div>

              {/* Bottom indicator bar */}
              <div className="mt-6 pt-4 border-t border-zinc-800/60 flex items-center justify-between text-[11px] text-zinc-400 font-mono">
                <span>TENET {rule.number}</span>
                <span className="text-neon-cyan font-bold tracking-wider group-hover:underline">
                  MANDATORY
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
