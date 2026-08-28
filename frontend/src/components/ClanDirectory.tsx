import React, { useState } from 'react';
import { CLANS_DATA } from '../data/clansData';
import { ExternalLink, Copy, Check, Shield } from 'lucide-react';

export const ClanDirectory: React.FC = () => {
  const [copiedTag, setCopiedTag] = useState<string | null>(null);

  const handleCopyTag = (e: React.MouseEvent, tag: string) => {
    e.preventDefault();
    e.stopPropagation();
    navigator.clipboard.writeText(tag);
    setCopiedTag(tag);
    setTimeout(() => setCopiedTag(null), 2000);
  };

  return (
    <section id="clans" className="py-16 px-4 sm:px-6 lg:px-8 bg-black relative">
      <div className="max-w-7xl mx-auto">
        {/* Section Header */}
        <div className="text-center mb-16">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-neon-cyan/10 border border-neon-cyan/30 mb-3">
            <Shield className="w-3.5 h-3.5 text-neon-cyan" />
            <span className="text-xs font-bold uppercase tracking-widest text-neon-cyan">
              CLAN FAMILY DIRECTORY
            </span>
          </div>

          <h1 className="text-3xl sm:text-4xl md:text-5xl font-black text-white tracking-tight">
            Our Clan Links
          </h1>

          <p className="mt-4 text-sm sm:text-base text-zinc-400 max-w-xl mx-auto leading-relaxed">
            Click any clan badge to launch directly into Clash of Clans and inspect the in-game profile.
          </p>
          <div className="w-16 h-1 bg-neon-cyan mx-auto mt-4 rounded-full shadow-[0_0_10px_#00E0FF]"></div>
        </div>

        {/* Clan Cards Grid (Strict Equal Dimensions across 1, 2, 3 columns) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8 items-stretch">
          {CLANS_DATA.map((clan) => (
            <div
              key={clan.id}
              className="group relative rounded-2xl bg-zinc-900/60 border border-zinc-800/90 hover:border-neon-cyan/80 p-6 sm:p-7 flex flex-col justify-between h-full text-center transition-all duration-300 hover:shadow-[0_0_30px_rgba(0,224,255,0.25)] hover:-translate-y-1"
            >
              {/* Top Details & Badge */}
              <div className="flex flex-col items-center">
                {/* Badge Thumbnail (Uniform Aspect Ratio) */}
                <a
                  href={clan.profileUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="relative block w-32 h-32 sm:w-36 sm:h-36 mb-5 rounded-2xl overflow-hidden border-2 border-zinc-700/60 group-hover:border-neon-cyan/80 transition-all duration-300 shadow-lg group-hover:scale-105"
                >
                  <img
                    src={clan.badgeUrl}
                    alt={`${clan.name} Clan Badge`}
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                  <div className="absolute inset-0 bg-black/20 group-hover:bg-transparent transition-colors"></div>
                </a>

                {/* Clan Name */}
                <h2 className="text-2xl sm:text-3xl font-black text-white group-hover:text-neon-cyan transition-colors mb-2 tracking-wide">
                  {clan.name}
                </h2>

                {/* Clan Tag & Copy Action */}
                <div className="flex items-center gap-2 mb-4">
                  <span className="text-xs font-mono font-bold tracking-wider px-3 py-1 rounded-lg bg-zinc-800 text-zinc-300 border border-zinc-700/80 shadow-sm">
                    {clan.tag}
                  </span>
                  <button
                    onClick={(e) => handleCopyTag(e, clan.tag)}
                    title="Copy Clan Tag"
                    className="p-1.5 rounded-lg hover:bg-zinc-800 text-zinc-400 hover:text-white transition-colors"
                  >
                    {copiedTag === clan.tag ? (
                      <Check className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                </div>

                {/* Clan Short Bio (Equalized Spacing) */}
                <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed min-h-[40px] px-2 mb-6">
                  {clan.description}
                </p>
              </div>

              {/* Bottom In-Game Profile Button */}
              <div className="w-full pt-4 border-t border-zinc-800/80">
                <a
                  href={clan.profileUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-zinc-800/90 hover:bg-neon-cyan hover:text-black text-zinc-200 font-extrabold text-xs sm:text-sm tracking-wide transition-all duration-300 border border-zinc-700/80 hover:border-transparent shadow-sm"
                >
                  <span>View Clan Profile</span>
                  <ExternalLink className="w-4 h-4" />
                </a>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
