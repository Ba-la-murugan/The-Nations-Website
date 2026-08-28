import { useState, useEffect } from 'react';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { LoginModal } from './components/LoginModal';
import { HomePage } from './pages/HomePage';
import { AboutPage } from './pages/AboutPage';
import { ClansPage } from './pages/ClansPage';
import { PulsePage } from './pages/PulsePage';
import { RulesPage } from './pages/RulesPage';
import { FwaPage } from './pages/FwaPage';
import { NotFoundPage } from './pages/NotFoundPage';

export function App() {
  const [currentPath, setCurrentPath] = useState<string>(window.location.pathname || '/');
  const [isLoginOpen, setIsLoginOpen] = useState(false);

  // Sync route with browser history (back/forward buttons)
  useEffect(() => {
    const handlePopState = () => {
      setCurrentPath(window.location.pathname || '/');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Programmatic navigation handler
  const navigate = (path: string) => {
    if (path !== currentPath) {
      window.history.pushState({}, '', path);
      setCurrentPath(path);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // Route selector
  const renderCurrentPage = () => {
    const cleanPath = currentPath.toLowerCase().replace(/\/$/, '') || '/';

    switch (cleanPath) {
      case '/':
        return <HomePage onNavigate={navigate} />;
      case '/about':
        return <AboutPage onNavigate={navigate} />;
      case '/clans':
        return <ClansPage onNavigate={navigate} />;
      case '/pulse':
        return <PulsePage onNavigate={navigate} />;
      case '/rules':
        return <RulesPage onNavigate={navigate} />;
      case '/fwa':
      case '/blank':
        return <FwaPage onNavigate={navigate} />;
      default:
        return <NotFoundPage onNavigate={navigate} />;
    }
  };

  return (
    <div className="min-h-screen bg-black text-white font-sans flex flex-col selection:bg-neon-cyan/20 selection:text-neon-cyan">
      {/* Sticky Navigation Header */}
      <Header
        currentPath={currentPath}
        onNavigate={navigate}
        onOpenLogin={() => setIsLoginOpen(true)}
      />

      {/* Main Routed Page Content */}
      <main className="flex-grow">
        {renderCurrentPage()}
      </main>

      {/* Shared Footer */}
      <Footer onNavigate={navigate} />

      {/* Member Portal Authentication Modal */}
      <LoginModal isOpen={isLoginOpen} onClose={() => setIsLoginOpen(false)} />
    </div>
  );
}

export default App;
