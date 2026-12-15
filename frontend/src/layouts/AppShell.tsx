import { useState, type ReactNode } from 'react';
import { AccountSwitcher } from '@/features/accounts/AccountSwitcher';
import { useAuth } from '@/features/auth/AuthContext';

export type NavSection = 'trades' | 'dashboard' | 'calendar';

interface AppShellProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  children: ReactNode;
}

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: string; badge?: string }> = [
  { id: 'dashboard', label: 'Overview', icon: 'dashboard' },
  { id: 'trades', label: 'Trades Journal', icon: 'candlestick_chart' },
  { id: 'calendar', label: 'Calendar', icon: 'calendar_month' },
];

export function AppShell({ activeSection, onSelectSection, children }: AppShellProps) {
  const { user, logout } = useAuth();
  const [collapsed, setCollapsed] = useState(false);

  const initials = (user?.displayName || user?.email || 'T')
    .split(/[\s@]+/)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <div className="flex min-h-screen flex-col bg-dark-background text-dark-on-surface md:flex-row">
      {/* Collapsible Sidebar matching UI.zip design reference */}
      <aside
        className={`flex shrink-0 flex-col justify-between border-b border-dark-outline-variant/50 bg-dark-surface-container-lowest p-4 transition-all duration-200 md:sticky md:top-0 md:h-screen md:border-r md:border-b-0 ${
          collapsed ? 'md:w-20' : 'md:w-64'
        }`}
      >
        <div className="flex flex-col gap-6">
          {/* Brand + Collapse Toggle */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-dark-primary-container text-dark-on-primary-container">
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  candlestick_chart
                </span>
              </div>
              {!collapsed && (
                <div className="min-w-0">
                  <p className="truncate font-headline text-lg font-semibold leading-tight text-dark-on-surface">
                    Edgelio
                  </p>
                  <p className="truncate text-[11px] text-dark-on-surface-variant">Trading Journal</p>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-expanded={!collapsed}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="hidden h-8 w-8 items-center justify-center rounded-full text-dark-on-surface-variant transition-colors hover:bg-dark-surface-container-low hover:text-dark-on-surface md:inline-flex"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                {collapsed ? 'dock_to_left' : 'dock_to_right'}
              </span>
            </button>
          </div>

          {/* Trading Account Switcher */}
          <AccountSwitcher collapsed={collapsed} />

          {/* Primary Navigation */}
          <nav aria-label="Main navigation" className="flex gap-1 md:flex-col">
            {NAV_ITEMS.map((item) => {
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectSection(item.id)}
                  title={collapsed ? item.label : undefined}
                  className={`flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                    active
                      ? 'bg-dark-surface-container text-dark-on-surface'
                      : 'text-dark-on-surface-variant hover:bg-dark-surface-container-low hover:text-dark-on-surface'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5">
                    <span
                      className={`material-symbols-outlined text-[20px] ${active ? 'text-dark-primary' : ''}`}
                      aria-hidden="true"
                    >
                      {item.icon}
                    </span>
                    {!collapsed && <span>{item.label}</span>}
                  </span>
                  {!collapsed && item.badge && (
                    <span className="rounded-full bg-dark-surface-container-high px-2 py-0.5 text-[10px] font-medium text-dark-on-surface-variant">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Trader Profile & Sign Out */}
        <div className="mt-4 flex items-center justify-between gap-2 border-t border-dark-outline-variant/50 pt-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-dark-secondary-container font-headline text-xs font-semibold text-dark-on-secondary-container">
              {initials}
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-dark-on-surface">
                  {user?.displayName || user?.email}
                </p>
                <p className="truncate font-mono text-[11px] text-dark-on-surface-variant">
                  {user?.timezone ?? 'UTC'}
                </p>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => logout()}
            aria-label="Sign out"
            title="Sign out"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-dark-on-surface-variant transition-colors hover:bg-dark-surface-container-low hover:text-dark-on-surface"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              logout
            </span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-6 py-8 md:px-8">
        {children}
      </main>
    </div>
  );
}
