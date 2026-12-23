import React, { useState, useEffect, useRef, Suspense } from 'react';
import RouteFallback from '../../components/RouteFallback';
import { Outlet, useLocation } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import Sidebar from './Sidebar';
import TopBar from './TopBar';
import AICopilotDrawer from '../../components/Copilot/AICopilotDrawer';
import { refreshCompanyProfile } from '../../services/companyProfile';
import './AppShell.css';

export default function AppShell() {
  const [isCopilotOpen, setIsCopilotOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem('freel_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });

  const location = useLocation();
  const mainRef = useRef(null);

  const handleToggleSidebar = () => {
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('freel_sidebar_collapsed', String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  // Scroll workspace to top on route navigation
  // Load the company details printed on invoices and other PDFs.
  useEffect(() => {
    refreshCompanyProfile();
  }, []);

  useEffect(() => {
    if (mainRef.current) {
      mainRef.current.scrollTo({ top: 0, behavior: 'instant' });
    }
  }, [location.pathname]);

  // Global hotkeys
  useEffect(() => {
    const handleOpenCopilot = () => setIsCopilotOpen(true);
    const handleToggleCopilot = () => setIsCopilotOpen((prev) => !prev);
    const handleKeyDown = (e) => {
      // Shortcut: Alt + C or Ctrl + / to open Copilot
      if ((e.altKey && e.key.toLowerCase() === 'c') || (e.ctrlKey && e.key === '/')) {
        e.preventDefault();
        setIsCopilotOpen((prev) => !prev);
      }
      // Shortcut: Ctrl + [ or Cmd + [ to toggle Sidebar
      if ((e.ctrlKey || e.metaKey) && e.key === '[') {
        e.preventDefault();
        handleToggleSidebar();
      }
    };

    window.addEventListener('open-copilot', handleOpenCopilot);
    window.addEventListener('toggle-copilot', handleToggleCopilot);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('open-copilot', handleOpenCopilot);
      window.removeEventListener('toggle-copilot', handleToggleCopilot);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  return (
    <div className={`app-shell ${isSidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
      <Sidebar
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={handleToggleSidebar}
      />
      <div className="app-shell-content">
        <TopBar
          isSidebarCollapsed={isSidebarCollapsed}
          onToggleSidebar={handleToggleSidebar}
        />
        <main className="app-shell-main" ref={mainRef} id="main-content-scroll">
          <div className="app-shell-container">
            <Suspense fallback={<RouteFallback />}>
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>
    </div>
  );
}
