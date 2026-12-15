import { useState } from 'react';
import { AccountProvider } from '@/features/accounts/AccountContext';
import { AuthProvider, useAuth } from '@/features/auth/AuthContext';
import { AuthPage } from '@/features/auth/AuthPage';
import { CalendarPage } from '@/features/calendar/CalendarPage';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { TradesPage } from '@/features/trades/TradesPage';
import { AppShell, type NavSection } from '@/layouts/AppShell';

function AuthenticatedApp() {
  const { user, loading } = useAuth();
  const [section, setSection] = useState<NavSection>('dashboard');

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-dark-background text-dark-on-surface-variant">
        <div className="flex items-center gap-2.5 text-sm">
          <span className="material-symbols-outlined animate-spin text-[20px] text-dark-primary">
            progress_activity
          </span>
          Checking session…
        </div>
      </main>
    );
  }

  if (!user) {
    return <AuthPage />;
  }

  return (
    <AccountProvider>
      <AppShell activeSection={section} onSelectSection={setSection}>
        {section === 'dashboard' && (
          <DashboardPage
            onOpenTrades={() => setSection('trades')}
            onOpenCalendar={() => setSection('calendar')}
          />
        )}
        {section === 'trades' && <TradesPage />}
        {section === 'calendar' && <CalendarPage />}
      </AppShell>
    </AccountProvider>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AuthenticatedApp />
    </AuthProvider>
  );
}
