import React, { useState, useEffect } from 'react';
import { User, Menu, X } from 'lucide-react';

interface HeaderProps {
  currentPath: string;
  onNavigate: (path: string) => void;
  onOpenLogin: () => void;
}

export const Header: React.FC<HeaderProps> = ({ currentPath, onNavigate, onOpenLogin }) => {
  const [isScrolled, setIsScrolled] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 20);
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const navLinks = [
    { name: 'Home', path: '/' },
    { name: 'About', path: '/about' },
    { name: 'Clans', path: '/clans' },
    { name: 'Pulse', path: '/pulse' },
    { name: 'Code', path: '/rules' },
    { name: 'FWA 💎', path: '/fwa' },
    { name: 'Discord', path: 'https://discord.gg/DwaMjnR8Jg', external: true },
  ];

  const handleNavClick = (link: { path: string; external?: boolean }) => {
    setIsMobileMenuOpen(false);
    if (link.external) {
      window.open(link.path, '_blank', 'noopener,noreferrer');
    } else {
      onNavigate(link.path);
    }
  };

  return (
    <header
      className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 ${
        isScrolled
          ? 'bg-black/90 backdrop-blur-md border-b border-zinc-800/80 shadow-lg shadow-black/50 py-3'
          : 'bg-gradient-to-b from-black/80 via-black/40 to-transparent py-4'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between">
        {/* Brand Logo */}
        <button
          onClick={() => onNavigate('/')}
          className="flex items-center gap-3 group text-left focus:outline-none"
        >
          <div className="relative w-10 h-10 sm:w-11 sm:h-11 rounded-full overflow-hidden border-2 border-neon-cyan/50 p-0.5 group-hover:border-neon-cyan transition-all duration-300 shadow-[0_0_15px_rgba(0,224,255,0.3)]">
            <img
              src="https://static.wixstatic.com/media/d4294f_f5e05a451b624cfa95a287c55cafba05~mv2.jpeg/v1/fill/w_120,h_120,al_c,q_85/d4294f_f5e05a451b624cfa95a287c55cafba05~mv2.jpeg"
              alt="The Nations Logo"
              className="w-full h-full object-cover rounded-full"
            />
          </div>
          <div className="flex flex-col">
            <span className="text-base sm:text-lg font-extrabold tracking-wider text-white group-hover:text-neon-cyan transition-colors">
              『 THE ✧ NATIONS 』
            </span>
            <span className="text-[10px] sm:text-xs text-zinc-400 font-medium tracking-widest uppercase">
              Clash of Clans Family
            </span>
          </div>
        </button>

        {/* Desktop Navigation Links */}
        <nav className="hidden md:flex items-center gap-6 lg:gap-8">
          {navLinks.map((link) => {
            const isActive = !link.external && currentPath === link.path;
            return (
              <button
                key={link.name}
                onClick={() => handleNavClick(link)}
                className={`text-sm font-semibold tracking-wide py-1 transition-all relative ${
                  isActive
                    ? 'text-neon-cyan after:w-full drop-shadow-[0_0_8px_rgba(0,224,255,0.6)]'
                    : 'text-zinc-300 hover:text-white after:w-0 hover:after:w-full'
                } after:content-[''] after:absolute after:bottom-0 after:left-0 after:h-[2px] after:bg-neon-cyan after:transition-all after:duration-300`}
              >
                {link.name}
              </button>
            );
          })}
        </nav>

        {/* Actions (Login / Mobile Menu) */}
        <div className="flex items-center gap-3">
          <button
            onClick={onOpenLogin}
            className="flex items-center gap-2 px-4 py-2 rounded-full border border-zinc-700 bg-zinc-900/80 hover:bg-zinc-800 hover:border-neon-cyan/70 text-zinc-200 hover:text-white text-xs sm:text-sm font-semibold transition-all duration-300 shadow-sm hover:shadow-[0_0_15px_rgba(0,224,255,0.25)]"
          >
            <User className="w-4 h-4 text-neon-cyan" />
            <span>Log In</span>
          </button>

          {/* Mobile menu button */}
          <button
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            className="md:hidden p-2 rounded-lg bg-zinc-900/80 border border-zinc-800 text-zinc-300 hover:text-white focus:outline-none"
            aria-label="Toggle navigation menu"
          >
            {isMobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {isMobileMenuOpen && (
        <div className="md:hidden bg-black/95 border-b border-zinc-800 px-6 py-5 mt-2 space-y-4 animate-in fade-in slide-in-from-top-4 duration-200">
          {navLinks.map((link) => {
            const isActive = !link.external && currentPath === link.path;
            return (
              <button
                key={link.name}
                onClick={() => handleNavClick(link)}
                className={`block w-full text-left text-base font-semibold py-1.5 transition-colors ${
                  isActive ? 'text-neon-cyan font-bold' : 'text-zinc-300 hover:text-white'
                }`}
              >
                {link.name}
              </button>
            );
          })}
        </div>
      )}
    </header>
  );
};
