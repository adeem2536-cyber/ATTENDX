import { type ReactNode, useState } from 'react';
import {
  BarChart3,
  Bell,
  BookOpen,
  ClipboardCheck,
  FileCheck2,
  GraduationCap,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Sun,
  UserCircle,
  Users,
  X,
} from 'lucide-react';
import { Avatar } from './ui/Avatar.tsx';
import { ConfirmDialog } from './ui/ConfirmDialog.tsx';
import {
  type AuthUser,
  type InstitutionSettings,
  type NavView,
  ROLE_LABELS,
  type UserRole,
} from '../types/index.ts';

const EMBLEM_URL = '/src/assets/images/attendx_emblem_1797623356165.jpg';

interface NavItem {
  id: NavView;
  label: string;
  icon: typeof LayoutDashboard;
  roles: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: ['super_admin', 'admin', 'teacher', 'student'] },
  { id: 'register', label: 'Attendance Register', icon: ClipboardCheck, roles: ['super_admin', 'admin', 'teacher'] },
  { id: 'students', label: 'Students', icon: GraduationCap, roles: ['super_admin', 'admin', 'teacher'] },
  { id: 'teachers', label: 'Teachers', icon: Users, roles: ['super_admin', 'admin'] },
  { id: 'classes', label: 'Classes & Sections', icon: Layers, roles: ['super_admin', 'admin', 'teacher'] },
  { id: 'subjects', label: 'Subjects', icon: BookOpen, roles: ['super_admin', 'admin', 'teacher'] },
  { id: 'reports', label: 'Attendance Reports', icon: BarChart3, roles: ['super_admin', 'admin', 'teacher'] },
  { id: 'corrections', label: 'Corrections', icon: FileCheck2, roles: ['super_admin', 'admin', 'teacher', 'student'] },
  { id: 'notifications', label: 'Notifications', icon: Bell, roles: ['super_admin', 'admin', 'teacher', 'student'] },
  { id: 'settings', label: 'Settings', icon: Settings, roles: ['super_admin', 'admin'] },
  { id: 'profile', label: 'Profile', icon: UserCircle, roles: ['super_admin', 'admin', 'teacher', 'student'] },
];

interface LayoutProps {
  user: AuthUser;
  settings: InstitutionSettings;
  activeView: NavView;
  unreadNotifications: number;
  darkMode: boolean;
  onSelectView: (view: NavView) => void;
  onToggleTheme: () => void;
  onLogout: () => Promise<void>;
  children: ReactNode;
}

export function Layout({
  user,
  settings,
  activeView,
  unreadNotifications,
  darkMode,
  onSelectView,
  onToggleTheme,
  onLogout,
  children,
}: LayoutProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const visibleItems = NAV_ITEMS.filter((item) => item.roles.includes(user.role));
  const currentLabel = visibleItems.find((i) => i.id === activeView)?.label || 'Dashboard';

  const handleConfirmLogout = async () => {
    setLoggingOut(true);
    try {
      await onLogout();
    } finally {
      setLoggingOut(false);
      setLogoutOpen(false);
    }
  };

  const renderSidebarContent = (isMobile = false) => (
    <div className="flex flex-col h-full">
      {/* Brand */}
      <div className={`flex items-center gap-3 px-4 h-16 border-b border-slate-200 dark:border-slate-800/80 shrink-0 ${collapsed && !isMobile ? 'justify-center' : ''}`}>
        <img
          src={settings.institutionLogo || EMBLEM_URL}
          alt={settings.institutionName}
          referrerPolicy="no-referrer"
          className="w-8 h-8 rounded-lg object-cover ring-1 ring-blue-500/30 shrink-0"
        />
        {(!collapsed || isMobile) && (
          <div className="min-w-0 flex-1">
            <div className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-white leading-none">
              ATTENDX
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-1">
              {settings.institutionName}
            </div>
          </div>
        )}
        {isMobile && (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation menu"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Nav links */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectView(item.id);
                setMobileOpen(false);
              }}
              title={collapsed && !isMobile ? item.label : undefined}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all whitespace-nowrap ${
                collapsed && !isMobile ? 'justify-center' : ''
              } ${
                active
                  ? 'bg-gradient-to-r from-blue-600/15 to-violet-600/15 text-blue-700 dark:text-blue-300 border border-blue-500/25'
                  : 'text-slate-600 dark:text-slate-300 border border-transparent hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-blue-600 dark:text-blue-400' : ''}`} />
              {(!collapsed || isMobile) && (
                <>
                  <span className="truncate flex-1 text-left">{item.label}</span>
                  {item.id === 'notifications' && unreadNotifications > 0 && (
                    <span className="text-xs font-mono tabular-nums text-blue-600 dark:text-blue-400 font-semibold">
                      {unreadNotifications}
                    </span>
                  )}
                </>
              )}
            </button>
          );
        })}
      </nav>

      {/* Bottom account & logout */}
      <div className="p-3 border-t border-slate-200 dark:border-slate-800/80 space-y-2 shrink-0">
        {(!collapsed || isMobile) && (
          <div className="flex items-center gap-3 px-2.5 py-2 rounded-xl bg-slate-100/80 dark:bg-slate-900/60">
            <Avatar src={user.avatarUrl} name={user.fullName} size="sm" />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">{user.fullName}</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{ROLE_LABELS[user.role]}</div>
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={() => setLogoutOpen(true)}
          title={collapsed && !isMobile ? 'Sign out' : undefined}
          className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors whitespace-nowrap ${
            collapsed && !isMobile ? 'justify-center' : ''
          }`}
        >
          <LogOut className="w-4 h-4 shrink-0" />
          {(!collapsed || isMobile) && <span>Logout</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen w-full flex app-bg-mesh text-slate-900 dark:text-slate-100">
      {/* Desktop collapsible sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 h-screen sticky top-0 glass-panel border-r border-t-0 border-b-0 border-l-0 transition-[width] duration-200 no-print ${
          collapsed ? 'w-[74px]' : 'w-[256px]'
        }`}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div className="absolute inset-0 bg-slate-950/65 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <aside className="relative w-[272px] max-w-[85vw] h-full glass-panel-solid shadow-2xl">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        {/* Top bar */}
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 glass-panel border-t-0 border-l-0 border-r-0 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setCollapsed((v) => !v)}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="hidden lg:flex p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            >
              {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 dark:text-slate-500 hidden sm:inline whitespace-nowrap">
                {settings.academicYear}
              </span>
              <span className="text-slate-300 dark:text-slate-600 hidden sm:inline">/</span>
              <h1 className="font-display text-base sm:text-lg font-semibold text-slate-900 dark:text-white truncate">
                {currentLabel}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onSelectView('notifications')}
              aria-label="Open notifications"
              className="relative p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifications > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-blue-600 text-[10px] font-bold text-white flex items-center justify-center tabular-nums">
                  {unreadNotifications > 9 ? '9+' : unreadNotifications}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Toggle dark and light mode"
              className="p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => onSelectView('profile')}
              className="hidden sm:flex items-center gap-2 pl-1.5 pr-3 py-1 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <Avatar src={user.avatarUrl} name={user.fullName} size="sm" />
              <span className="text-xs font-medium text-slate-700 dark:text-slate-200 max-w-[130px] truncate whitespace-nowrap">
                {user.fullName}
              </span>
            </button>
          </div>
        </header>

        {/* Active View Content */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      <ConfirmDialog
        open={logoutOpen}
        title="Sign out of ATTENDX?"
        message="Your current session will end and you will be returned to the sign-in screen."
        confirmLabel="Sign Out"
        destructive
        loading={loggingOut}
        onConfirm={handleConfirmLogout}
        onCancel={() => setLogoutOpen(false)}
      />
    </div>
  );
}
