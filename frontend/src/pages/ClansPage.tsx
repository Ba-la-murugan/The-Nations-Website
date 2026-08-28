import React from 'react';
import { ClanDirectory } from '../components/ClanDirectory';

interface ClansPageProps {
  onNavigate?: (path: string) => void;
}

export const ClansPage: React.FC<ClansPageProps> = ({ onNavigate }) => {
  return (
    <div className="pt-20">
      {/* Breadcrumb Navigation */}
      {onNavigate && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
          <div className="flex items-center gap-2 text-xs font-semibold text-zinc-400">
            <button onClick={() => onNavigate('/')} className="hover:text-neon-cyan transition-colors">
              Home
            </button>
            <span>/</span>
            <span className="text-neon-cyan">Clan Directory</span>
          </div>
        </div>
      )}
      <ClanDirectory />
    </div>
  );
};
