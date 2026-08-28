import React from 'react';
import { ArrowUp, Mail, ShieldCheck, Heart } from 'lucide-react';

interface FooterProps {
  onNavigate?: (path: string) => void;
}

export const Footer: React.FC<FooterProps> = ({ onNavigate }) => {
  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const socialLinks = [
    { name: 'Facebook', url: 'https://www.facebook.com', icon: 'M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z' },
    { name: 'Instagram', url: 'https://www.instagram.com', icon: 'M16 4H8a4 4 0 0 0-4 4v8a4 4 0 0 0 4 4h8a4 4 0 0 0 4-4V8a4 4 0 0 0-4-4zm-4 11a3 3 0 1 1 0-6 3 3 0 0 1 0 6zm4.5-7.5a1 1 0 1 1 0-2 1 1 0 0 1 0 2z' },
    { name: 'YouTube', url: 'https://www.youtube.com', icon: 'M22.54 6.42a2.78 2.78 0 0 0-1.94-2C18.88 4 12 4 12 4s-6.88 0-8.6.46a2.78 2.78 0 0 0-1.94 2A29 29 0 0 0 1 11.75a29 29 0 0 0 .46 5.33A2.78 2.78 0 0 0 3.4 19c1.72.46 8.6.46 8.6.46s6.88 0 8.6-.46a2.78 2.78 0 0 0 1.94-2 29 29 0 0 0 .46-5.25 29 29 0 0 0-.46-5.33z M9.75 15.02l5.75-3.27-5.75-3.27v6.54z' },
    { name: 'X / Twitter', url: 'https://www.x.com', icon: 'M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z' },
    { name: 'LinkedIn', url: 'https://www.linkedin.com', icon: 'M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z M2 9h4v12H2z M4 2a2 2 0 1 1 0 4 2 2 0 0 1 0-4z' },
    { name: 'TikTok', url: 'https://www.tiktok.com', icon: 'M12.53 2a8.5 8.5 0 0 0 5.47 5.47V11a5.5 5.5 0 0 1-5.47-5.47V17.5a6.5 6.5 0 1 1-6.5-6.5c.34 0 .68.03 1 .08V15a3.5 3.5 0 1 0 3.5 3.5V2z' }
  ];

  const quickLinks = [
    { name: 'Home HQ', path: '/' },
    { name: 'About Us', path: '/about' },
    { name: 'Clan Directory', path: '/clans' },
    { name: 'Village Pulse', path: '/pulse' },
    { name: 'Code of Nations', path: '/rules' },
    { name: 'FWA Alliance 💎', path: '/fwa' }
  ];

  return (
    <footer className="bg-zinc-950 border-t border-zinc-800 text-zinc-400 pt-16 pb-12 px-4 sm:px-6 lg:px-8 relative">
      <div className="max-w-7xl mx-auto">
        {/* Top Grid */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-12 border-b border-zinc-800/80">
          {/* Brand Info */}
          <div className="md:col-span-4 space-y-4">
            <div className="flex items-center gap-3">
              <img
                src="https://static.wixstatic.com/media/d4294f_f5e05a451b624cfa95a287c55cafba05~mv2.jpeg/v1/fill/w_100,h_100,al_c,q_85/d4294f_f5e05a451b624cfa95a287c55cafba05~mv2.jpeg"
                alt="The Nations"
                className="w-10 h-10 rounded-full border border-neon-cyan/50"
              />
              <span className="text-lg font-black text-white tracking-wider">
                『 THE ✧ NATIONS 』
              </span>
            </div>
            <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed max-w-sm">
              A united Clash of Clans family alliance committed to high-level farm wars, CWL excellence, and camaraderie.
            </p>
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-300">
              <ShieldCheck className="w-4 h-4 text-neon-cyan" />
              <span>Vibrant Clash Community Since 2017</span>
            </div>
          </div>

          {/* Quick Page Links */}
          <div className="md:col-span-2 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-widest text-zinc-200">
              EXPLORE:
            </h4>
            <ul className="space-y-2 text-xs">
              {quickLinks.map((item) => (
                <li key={item.name}>
                  {onNavigate ? (
                    <button
                      onClick={() => onNavigate(item.path)}
                      className="hover:text-neon-cyan transition-colors text-left"
                    >
                      {item.name}
                    </button>
                  ) : (
                    <a href={item.path} className="hover:text-neon-cyan transition-colors">
                      {item.name}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </div>

          {/* Community HQ */}
          <div className="md:col-span-3 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-widest text-zinc-200">
              COMMUNITY HQ:
            </h4>
            <div className="flex items-center gap-2 text-sm text-zinc-300">
              <Mail className="w-4 h-4 text-neon-cyan" />
              <a href="mailto:contact@thenations.gg" className="hover:text-neon-cyan transition-colors">
                contact@thenations.gg
              </a>
            </div>
            <p className="text-xs text-zinc-400">
              ESTABLISHED RULES | MONTHLY UPDATES
            </p>
            <p className="text-xs text-zinc-400">
              Official Discord &amp; Band Communications Online 24/7
            </p>
          </div>

          {/* Social Links */}
          <div className="md:col-span-3 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-widest text-zinc-200">
              CONNECT WITH US:
            </h4>
            <div className="flex flex-wrap gap-2">
              {socialLinks.map((social) => (
                <a
                  key={social.name}
                  href={social.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  aria-label={social.name}
                  className="w-9 h-9 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-400 hover:text-white hover:border-neon-cyan hover:bg-zinc-800 transition-all duration-300 hover:shadow-[0_0_12px_rgba(0,224,255,0.3)]"
                >
                  <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                    <path d={social.icon} />
                  </svg>
                </a>
              ))}
            </div>
          </div>
        </div>

        {/* Bottom Bar & Copyright */}
        <div className="pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-400 text-center sm:text-left">
          <p>© 2026 『 THE ✧NATIONS 」 PLATFORM. ALL CLAN RIGHTS RESERVED.</p>

          <div className="flex items-center gap-4">
            <span className="inline-flex items-center gap-1">
              Built with <Heart className="w-3.5 h-3.5 text-neon-red inline" /> for Clashers
            </span>
            <button
              onClick={scrollToTop}
              className="inline-flex items-center gap-1 p-2 rounded-lg bg-zinc-900 border border-zinc-800 hover:border-neon-cyan text-zinc-300 hover:text-white transition-colors"
              title="Back to top"
            >
              <ArrowUp className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
};
