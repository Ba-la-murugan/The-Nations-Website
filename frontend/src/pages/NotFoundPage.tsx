import React from 'react';
import { Home, AlertTriangle } from 'lucide-react';

interface NotFoundPageProps {
  onNavigate: (path: string) => void;
}

export const NotFoundPage: React.FC<NotFoundPageProps> = ({ onNavigate }) => {
  return (
    <div className="min-h-[70vh] flex items-center justify-center pt-24 pb-16 px-4">
      <div className="text-center max-w-md p-8 rounded-3xl bg-zinc-950/80 border border-zinc-800 shadow-2xl">
        <div className="w-16 h-16 rounded-2xl bg-neon-red/10 border border-neon-red/40 flex items-center justify-center mx-auto mb-4 text-neon-red shadow-[0_0_20px_rgba(237,9,9,0.3)]">
          <AlertTriangle className="w-8 h-8" />
        </div>
        <h1 className="text-5xl font-black text-white mb-2">404</h1>
        <h2 className="text-xl font-bold text-zinc-200 mb-3">Out of Clan Territory</h2>
        <p className="text-sm text-zinc-400 mb-6">
          The coordinates you entered do not exist on The Nations battle map.
        </p>
        <button
          onClick={() => onNavigate('/')}
          className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-neon-cyan hover:bg-cyan-300 text-black font-extrabold text-sm transition-all shadow-[0_0_15px_rgba(0,224,255,0.4)]"
        >
          <Home className="w-4 h-4" />
          <span>Return to Headquarters</span>
        </button>
      </div>
    </div>
  );
};
