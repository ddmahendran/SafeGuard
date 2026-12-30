import { useState, type ReactNode } from 'react';
import {
  FileImage,
  History,
  LayoutDashboard,
  LifeBuoy,
  Link2,
  LogOut,
  Menu,
  MessageSquareWarning,
  QrCode,
  Settings,
  Shield,
  ShieldAlert,
  User,
  X,
} from 'lucide-react';
import type { UserProfile } from '../types';

interface AppShellProps {
  currentPath: string;
  user: UserProfile;
  onNavigate: (path: string) => void;
  onLogout: () => Promise<void>;
  title: string;
  subtitle?: string;
  children: ReactNode;
}

const NAV_GROUPS = [
  {
    label: 'Workspace',
    items: [
      { path: '/dashboard', label: 'Dashboard', Icon: LayoutDashboard },
      { path: '/history', label: 'Scan history', Icon: History },
    ],
  },
  {
    label: 'Detection tools',
    items: [
      { path: '/scan/scam', label: 'Scam messages', Icon: ShieldAlert },
      { path: '/scan/cyberbullying', label: 'Cyberbullying', Icon: MessageSquareWarning },
      { path: '/scan/url', label: 'Website URL', Icon: Link2 },
      { path: '/scan/qr', label: 'QR code', Icon: QrCode },
      { path: '/scan/image', label: 'Screenshot OCR', Icon: FileImage },
    ],
  },
  {
    label: 'Support & account',
    items: [
      { path: '/resources', label: 'Safety resources', Icon: LifeBuoy },
      { path: '/profile', label: 'Profile', Icon: User },
      { path: '/settings', label: 'Settings', Icon: Settings },
    ],
  },
];

export function AppShell({
  currentPath,
  user,
  onNavigate,
  onLogout,
  title,
  subtitle,
  children,
}: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNav = (path: string) => {
    setMobileOpen(false);
    onNavigate(path);
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#0A1121] border-r border-[#182644]">
      {/* Brand */}
      <div className="flex items-center justify-between px-5 h-16 border-b border-[#182644]">
        <button
          type="button"
          onClick={() => handleNav('/dashboard')}
          className="flex items-center gap-2.5 text-left cursor-pointer whitespace-nowrap shrink-0"
        >
          <Shield className="h-5 w-5 text-blue-500 shrink-0" aria-hidden="true" />
          <span className="font-display text-base font-semibold tracking-tight text-white">
            SafeGuard
          </span>
        </button>
        <button
          type="button"
          aria-label="Close navigation menu"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 text-slate-400 hover:text-white cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Nav links */}
      <nav aria-label="Primary workspace navigation" className="flex-1 overflow-y-auto px-3 py-5 space-y-6">
        {NAV_GROUPS.map((group) => (
          <div key={group.label} className="space-y-1">
            <p className="px-3 pb-1.5 text-xs font-medium text-slate-500">
              {group.label}
            </p>
            {group.items.map(({ path, label, Icon }) => {
              const active = currentPath === path;
              return (
                <button
                  key={path}
                  type="button"
                  onClick={() => handleNav(path)}
                  className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#162544] text-white'
                      : 'text-slate-300 hover:bg-[#111C34] hover:text-white'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${active ? 'text-blue-400' : 'text-slate-400'}`}
                    aria-hidden="true"
                  />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Account footer */}
      <div className="border-t border-[#182644] p-4 space-y-3">
        <button
          type="button"
          onClick={() => handleNav('/profile')}
          className="w-full text-left px-2 py-1.5 rounded-lg hover:bg-[#111C34] transition-colors cursor-pointer"
        >
          <p className="text-sm font-medium text-slate-100 truncate">{user.name}</p>
          <p className="text-xs text-slate-400 truncate">{user.email}</p>
        </button>
        <button
          type="button"
          onClick={() => {
            setMobileOpen(false);
            void onLogout();
          }}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium text-slate-300 hover:bg-[#111C34] hover:text-red-300 transition-colors cursor-pointer"
        >
          <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#080E1C] text-slate-100 flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile slide-over */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 max-w-[82vw] h-full shadow-2xl">{sidebarContent}</div>
          <button
            type="button"
            aria-label="Close navigation backdrop"
            onClick={() => setMobileOpen(false)}
            className="flex-1 bg-black/60"
          />
        </div>
      )}

      {/* Main viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-[#080E1C]/90 backdrop-blur border-b border-[#182644] px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-300 hover:text-white cursor-pointer"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-base sm:text-lg font-semibold text-white truncate">
                {title}
              </h1>
            </div>
          </div>

          <button
            type="button"
            onClick={() => handleNav('/scan/scam')}
            className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            New scan
          </button>
        </header>

        <main className="flex-1 px-4 sm:px-8 py-6 sm:py-8 max-w-[1200px] w-full mx-auto space-y-6">
          {subtitle && (
            <p className="text-sm text-slate-400 max-w-3xl leading-relaxed -mt-2">
              {subtitle}
            </p>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}

interface PublicTopBarProps {
  onNavigate: (path: string) => void;
  isAuthenticated: boolean;
}

export function PublicTopBar({ onNavigate, isAuthenticated }: PublicTopBarProps) {
  return (
    <header className="sticky top-0 z-30 bg-[#080E1C]/90 backdrop-blur border-b border-[#162340]">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Brand wordmark only */}
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
        >
          SafeGuard
        </button>

        {/* Zone 2: 4 single-line nav links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-300">
          <button
            type="button"
            onClick={() => {
              onNavigate('/');
              setTimeout(() => document.getElementById('capabilities')?.scrollIntoView({ behavior: 'smooth' }), 30);
            }}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Capabilities
          </button>
          <button
            type="button"
            onClick={() => {
              onNavigate('/');
              setTimeout(() => document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth' }), 30);
            }}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            How it works
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/resources')}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Safety resources
          </button>
          <button
            type="button"
            onClick={() => onNavigate(isAuthenticated ? '/settings' : '/login')}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isAuthenticated ? 'Dashboard' : 'Sign in'}
          </button>
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={() => onNavigate(isAuthenticated ? '/dashboard' : '/register')}
            className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isAuthenticated ? 'Open workspace' : 'Get started'}
          </button>
        </div>
      </div>
    </header>
  );
}
