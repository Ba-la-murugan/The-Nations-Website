import React from 'react';
import { About } from '../components/About';

interface AboutPageProps {
  onNavigate?: (path: string) => void;
}

export const AboutPage: React.FC<AboutPageProps> = ({ onNavigate }) => {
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
            <span className="text-neon-cyan">About Us</span>
          </div>
        </div>
      )}
      <About onNavigate={onNavigate} />
    </div>
  );
};
