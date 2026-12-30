import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { api } from './lib/api';
import type { UserProfile } from './types';
import { AppShell } from './components/Layout';
import { LandingPage } from './pages/LandingPage';
import { AuthPage } from './pages/AuthPages';
import { DashboardPage } from './pages/DashboardPage';
import { ScamScannerPage } from './pages/ScamScannerPage';
import { CyberbullyingScannerPage } from './pages/CyberbullyingScannerPage';
import { UrlScannerPage } from './pages/UrlScannerPage';
import { QrScannerPage } from './pages/QrScannerPage';
import { ImageScannerPage } from './pages/ImageScannerPage';
import { HistoryPage } from './pages/HistoryPage';
import { ProfilePage } from './pages/ProfilePage';
import { SettingsPage } from './pages/SettingsPage';
import { ResourcesPage } from './pages/ResourcesPage';

const PROTECTED_PATHS = new Set([
  '/dashboard',
  '/scan/scam',
  '/scan/cyberbullying',
  '/scan/url',
  '/scan/qr',
  '/scan/image',
  '/history',
  '/profile',
  '/settings',
]);

function getPathname(): string {
  return window.location.pathname || '/';
}

export default function App() {
  const [path, setPath] = useState<string>(getPathname);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [bootstrapping, setBootstrapping] = useState(true);

  const navigate = useCallback((nextPath: string) => {
    const cleanTarget = nextPath.startsWith('/') ? nextPath : `/${nextPath}`;
    if (window.location.pathname + window.location.search !== cleanTarget) {
      window.history.pushState({}, '', cleanTarget);
    }
    const onlyPath = cleanTarget.split('?')[0] || '/';
    setPath(onlyPath);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setPath(getPathname());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    let active = true;
    api
      .me()
      .then((res) => {
        if (active) setUser(res.user);
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setBootstrapping(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!bootstrapping && !user && PROTECTED_PATHS.has(path)) {
      navigate('/login');
    }
  }, [bootstrapping, user, path, navigate]);

  const handleLogout = async () => {
    await api.logout();
    setUser(null);
    navigate('/');
  };

  if (bootstrapping) {
    return (
      <div className="min-h-screen bg-[#080E1C] flex items-center justify-center text-slate-300 gap-2.5 text-sm">
        <Loader2 className="h-4 w-4 animate-spin text-blue-500" aria-hidden="true" />
        <span>Loading SafeGuard…</span>
      </div>
    );
  }

  // Public routes
  if (path === '/' || path === '') {
    return <LandingPage onNavigate={navigate} isAuthenticated={Boolean(user)} />;
  }

  if (path === '/login') {
    if (user) {
      return (
        <AppShell
          currentPath="/dashboard"
          user={user}
          onNavigate={navigate}
          onLogout={handleLogout}
          title="Dashboard"
          subtitle="Live summary of your personal scans, detections, and risk distribution."
        >
          <DashboardPage onNavigate={navigate} />
        </AppShell>
      );
    }
    return <AuthPage mode="login" onNavigate={navigate} onAuthenticated={setUser} />;
  }

  if (path === '/register') {
    if (user) {
      return (
        <AppShell
          currentPath="/dashboard"
          user={user}
          onNavigate={navigate}
          onLogout={handleLogout}
          title="Dashboard"
          subtitle="Live summary of your personal scans, detections, and risk distribution."
        >
          <DashboardPage onNavigate={navigate} />
        </AppShell>
      );
    }
    return <AuthPage mode="register" onNavigate={navigate} onAuthenticated={setUser} />;
  }

  if (path === '/resources') {
    if (user) {
      return (
        <AppShell
          currentPath="/resources"
          user={user}
          onNavigate={navigate}
          onLogout={handleLogout}
          title="Safety resources"
          subtitle="Official Indian cybercrime reporting channels and protective steps."
        >
          <ResourcesPage embedded isAuthenticated onNavigate={navigate} />
        </AppShell>
      );
    }
    return <ResourcesPage isAuthenticated={false} onNavigate={navigate} />;
  }

  // Guarded workspace routes
  if (!user) {
    return <AuthPage mode="login" onNavigate={navigate} onAuthenticated={setUser} />;
  }

  const routeMeta: Record<string, { title: string; subtitle: string; node: React.ReactNode }> = {
    '/dashboard': {
      title: 'Dashboard',
      subtitle: 'Live summary of your personal scans, detections, and risk distribution.',
      node: <DashboardPage onNavigate={navigate} />,
    },
    '/scan/scam': {
      title: 'Scam message scanner',
      subtitle: 'Analyze suspicious SMS, WhatsApp messages, and emails using our local TF-IDF + Linear SVM classifier.',
      node: <ScamScannerPage onNavigate={navigate} />,
    },
    '/scan/cyberbullying': {
      title: 'Cyberbullying scanner',
      subtitle: 'Detect harmful, harassing, threatening, or abusive language with transparent decision margins.',
      node: <CyberbullyingScannerPage onNavigate={navigate} />,
    },
    '/scan/url': {
      title: 'Website URL scanner',
      subtitle: 'Offline structural inspection for phishing indicators, IP hosts, shorteners, and brand spoofing.',
      node: <UrlScannerPage onNavigate={navigate} />,
    },
    '/scan/qr': {
      title: 'QR code scanner',
      subtitle: 'Decode QR code images in memory and safely inspect encoded URLs or text without opening links.',
      node: <QrScannerPage onNavigate={navigate} />,
    },
    '/scan/image': {
      title: 'Screenshot OCR scanner',
      subtitle: 'Extract text locally in your browser using Tesseract.js OCR, edit if needed, and analyze for scams or abuse.',
      node: <ImageScannerPage onNavigate={navigate} />,
    },
    '/history': {
      title: 'Scan history',
      subtitle: 'Search, filter, review, and manage your personal scan records.',
      node: <HistoryPage onNavigate={navigate} />,
    },
    '/profile': {
      title: 'Profile',
      subtitle: 'Manage your display name, bio, and password.',
      node: <ProfilePage user={user} onUserUpdated={setUser} />,
    },
    '/settings': {
      title: 'Settings',
      subtitle: 'Review local ML evaluation metrics, privacy safeguards, and account controls.',
      node: <SettingsPage user={user} onNavigate={navigate} onLogout={handleLogout} />,
    },
  };

  const active = routeMeta[path] ?? routeMeta['/dashboard'];

  return (
    <AppShell
      currentPath={path in routeMeta ? path : '/dashboard'}
      user={user}
      onNavigate={navigate}
      onLogout={handleLogout}
      title={active.title}
      subtitle={active.subtitle}
    >
      {active.node}
    </AppShell>
  );
}
