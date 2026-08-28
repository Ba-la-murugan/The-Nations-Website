import React, { useState } from 'react';
import { X, Lock, Shield, ArrowRight } from 'lucide-react';

interface LoginModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const LoginModal: React.FC<LoginModalProps> = ({ isOpen, onClose }) => {
  const [tag, setTag] = useState('');
  const [password, setPassword] = useState('');

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    alert(`Welcome back, Clasher (${tag})! Member dashboard is currently synced via Discord.`);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
      <div
        className="relative w-full max-w-md rounded-2xl bg-zinc-900 border border-zinc-800 p-6 sm:p-8 shadow-2xl shadow-neon-cyan/10"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
          aria-label="Close modal"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Modal Header */}
        <div className="text-center mb-6">
          <div className="w-12 h-12 rounded-full bg-neon-cyan/10 border border-neon-cyan/40 flex items-center justify-center mx-auto mb-3 text-neon-cyan shadow-[0_0_15px_rgba(0,224,255,0.3)]">
            <Shield className="w-6 h-6" />
          </div>
          <h3 className="text-xl sm:text-2xl font-black text-white">Member Portal</h3>
          <p className="text-xs sm:text-sm text-zinc-400 mt-1">
            Access internal war rosters, base layouts &amp; alliance announcements
          </p>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5">
              Player Tag or Discord ID
            </label>
            <div className="relative">
              <input
                type="text"
                required
                placeholder="#8PY900R..."
                value={tag}
                onChange={(e) => setTag(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 focus:border-neon-cyan focus:ring-1 focus:ring-neon-cyan text-white text-sm outline-none transition-all placeholder:text-zinc-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5">
              Clan Passcode
            </label>
            <div className="relative">
              <input
                type="password"
                required
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 focus:border-neon-cyan focus:ring-1 focus:ring-neon-cyan text-white text-sm outline-none transition-all placeholder:text-zinc-600"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-gradient-to-r from-neon-cyan to-cyan-500 hover:from-cyan-400 hover:to-cyan-300 text-black font-extrabold text-sm tracking-wide transition-all duration-300 shadow-[0_0_20px_rgba(0,224,255,0.4)]"
          >
            <Lock className="w-4 h-4" />
            <span>Authenticate</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        {/* Discord alternative */}
        <div className="mt-6 pt-4 border-t border-zinc-800 text-center">
          <p className="text-xs text-zinc-400 mb-2">Don't have clan credentials yet?</p>
          <a
            href="https://discord.gg/DwaMjnR8Jg"
            target="_blank"
            rel="noreferrer noopener"
            className="text-xs font-bold text-neon-cyan hover:underline"
          >
            Request Member Role on Discord &rarr;
          </a>
        </div>
      </div>
    </div>
  );
};
