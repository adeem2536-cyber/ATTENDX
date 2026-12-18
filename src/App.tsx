import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { AnimatePresence, motion } from 'framer-motion';
import { Loader2 } from 'lucide-react';
import { auth, firebaseSignOut } from './lib/firebase.ts';
import { apiRequest, getSessionToken, setSessionToken } from './lib/api.ts';
import { AuthScreen } from './components/AuthScreen.tsx';
import { Layout } from './components/Layout.tsx';
import { ToastProvider } from './components/ui/ToastProvider.tsx';
import { AdminDashboard } from './components/pages/AdminDashboard.tsx';
import { TeacherDashboard } from './components/pages/TeacherDashboard.tsx';
import { StudentDashboard } from './components/pages/StudentDashboard.tsx';
import { AttendanceRegister } from './components/pages/AttendanceRegister.tsx';
import { StudentsPage } from './components/pages/StudentsPage.tsx';
import { TeachersPage } from './components/pages/TeachersPage.tsx';
import { AcademicsPage } from './components/pages/AcademicsPage.tsx';
import { ReportsPage } from './components/pages/ReportsPage.tsx';
import { CorrectionsPage } from './components/pages/CorrectionsPage.tsx';
import { NotificationsPage } from './components/pages/NotificationsPage.tsx';
import { SettingsPage } from './components/pages/SettingsPage.tsx';
import { ProfilePage } from './components/pages/ProfilePage.tsx';
import type { AuthUser, InstitutionSettings, NavView } from './types/index.ts';

interface Branding {
  institutionName: string;
  institutionLogo: string | null;
  academicYear: string;
  hasUsers: boolean;
}

const DEFAULT_SETTINGS: InstitutionSettings = {
  id: 1,
  institutionName: 'ATTENDX Institute of Technology',
  institutionLogo: null,
  academicYear: '2026-2027',
  minAttendancePct: 75,
  workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
  classStartTime: '08:30',
  classEndTime: '15:30',
  lateGraceMinutes: 15,
  allowCorrectionRequests: true,
  allowQrAttendance: true,
};

function AttendxApp() {
  const [darkMode, setDarkMode] = useState(() => {
    const saved = localStorage.getItem('attendx_theme');
    return saved ? saved === 'dark' : true;
  });

  const [branding, setBranding] = useState<Branding>({
    institutionName: 'ATTENDX Institute of Technology',
    institutionLogo: null,
    academicYear: '2026-2027',
    hasUsers: true,
  });

  const [user, setUser] = useState<AuthUser | null>(null);
  const [settings, setSettings] = useState<InstitutionSettings>(DEFAULT_SETTINGS);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [activeView, setActiveView] = useState<NavView>('dashboard');
  const [booting, setBooting] = useState(true);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('attendx_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  const loadBranding = useCallback(async () => {
    try {
      const b = await apiRequest<Branding>('/api/public/branding', {}, false);
      setBranding(b);
    } catch {
      // ignore fallback
    }
  }, []);

  const loadSession = useCallback(async () => {
    try {
      const data = await apiRequest<{
        user: AuthUser;
        settings: InstitutionSettings;
        unreadNotifications: number;
      }>('/api/auth/me');
      setUser(data.user);
      setSettings(data.settings);
      setUnreadNotifications(data.unreadNotifications);
      setActiveView('dashboard');
    } catch {
      setUser(null);
      setSessionToken(null);
    }
  }, []);

  useEffect(() => {
    void loadBranding();
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser || getSessionToken()) {
        await loadSession();
      } else {
        setUser(null);
      }
      setBooting(false);
    });
    return () => unsub();
  }, [loadBranding, loadSession]);

  const handleLogout = async () => {
    setSessionToken(null);
    await firebaseSignOut().catch(() => {});
    setUser(null);
    setActiveView('dashboard');
    void loadBranding();
  };

  if (booting) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#060b18] text-slate-200 gap-3">
        <Loader2 className="w-6 h-6 animate-spin text-blue-500" />
        <span className="font-display text-sm tracking-wide text-slate-400">Loading ATTENDX…</span>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        institutionName={branding.institutionName}
        institutionLogo={branding.institutionLogo}
        hasUsers={branding.hasUsers}
        darkMode={darkMode}
        onToggleTheme={() => setDarkMode((v) => !v)}
        onAuthenticated={loadSession}
      />
    );
  }

  const isAdmin = user.role === 'super_admin' || user.role === 'admin';
  const isTeacher = user.role === 'teacher';

  const renderView = () => {
    switch (activeView) {
      case 'dashboard':
        if (isAdmin) return <AdminDashboard onNavigate={setActiveView} />;
        if (isTeacher) return <TeacherDashboard onNavigate={setActiveView} />;
        return <StudentDashboard />;
      case 'register':
        return isAdmin || isTeacher ? (
          <AttendanceRegister allowQr={settings.allowQrAttendance} />
        ) : (
          <StudentDashboard />
        );
      case 'students':
        return isAdmin || isTeacher ? (
          <StudentsPage role={user.role} minAttendancePct={settings.minAttendancePct} />
        ) : (
          <StudentDashboard />
        );
      case 'teachers':
        return isAdmin ? <TeachersPage /> : <AdminDashboard onNavigate={setActiveView} />;
      case 'classes':
        return isAdmin || isTeacher ? (
          <AcademicsPage mode="classes" role={user.role} />
        ) : (
          <StudentDashboard />
        );
      case 'subjects':
        return isAdmin || isTeacher ? (
          <AcademicsPage mode="subjects" role={user.role} />
        ) : (
          <StudentDashboard />
        );
      case 'reports':
        return isAdmin || isTeacher ? (
          <ReportsPage institutionName={settings.institutionName} />
        ) : (
          <StudentDashboard />
        );
      case 'corrections':
        return <CorrectionsPage role={user.role} />;
      case 'notifications':
        return <NotificationsPage role={user.role} onReadAll={() => setUnreadNotifications(0)} />;
      case 'settings':
        return isAdmin ? (
          <SettingsPage
            settings={settings}
            currentUserRole={user.role}
            onSettingsUpdated={(s) => setSettings(s)}
          />
        ) : (
          <ProfilePage user={user} onUserUpdated={setUser} />
        );
      case 'profile':
        return <ProfilePage user={user} onUserUpdated={setUser} />;
      default:
        return <StudentDashboard />;
    }
  };

  return (
    <Layout
      user={user}
      settings={settings}
      activeView={activeView}
      unreadNotifications={unreadNotifications}
      darkMode={darkMode}
      onSelectView={setActiveView}
      onToggleTheme={() => setDarkMode((v) => !v)}
      onLogout={handleLogout}
    >
      <AnimatePresence mode="wait">
        <motion.div
          key={activeView}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        >
          {renderView()}
        </motion.div>
      </AnimatePresence>
    </Layout>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AttendxApp />
    </ToastProvider>
  );
}
