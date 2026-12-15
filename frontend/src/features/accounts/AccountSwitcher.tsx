import { useEffect, useRef, useState } from 'react';
import { useAccounts } from './AccountContext';
import { AccountManagerModal } from './AccountManagerModal';

interface AccountSwitcherProps {
  collapsed: boolean;
}

export function AccountSwitcher({ collapsed }: AccountSwitcherProps) {
  const { accounts, activeAccount, activeAccountId, loading, setActiveAccountId } = useAccounts();
  const [menuOpen, setMenuOpen] = useState(false);
  const [managerOpen, setManagerOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [menuOpen]);

  return (
    <>
      <div ref={containerRef} className="relative">
        {collapsed ? (
          <button
            type="button"
            onClick={() => setManagerOpen(true)}
            title={
              activeAccount
                ? `Account: ${activeAccount.name} (${activeAccount.currency})`
                : 'Manage accounts'
            }
            aria-label="Switch or manage trading account"
            className="flex h-10 w-full items-center justify-center rounded-xl border border-dark-outline-variant/60 bg-dark-surface-container-low text-dark-primary transition-colors hover:bg-dark-surface-container"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              account_balance_wallet
            </span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-expanded={menuOpen}
            aria-haspopup="listbox"
            className="flex w-full items-center justify-between gap-2 rounded-xl border border-dark-outline-variant/60 bg-dark-surface-container-low px-3 py-2.5 text-left transition-colors hover:bg-dark-surface-container"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className="material-symbols-outlined shrink-0 text-[18px] text-dark-primary"
                aria-hidden="true"
              >
                account_balance_wallet
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-medium uppercase tracking-wider text-dark-on-surface-variant">
                  Trading Account
                </p>
                <p className="truncate text-xs font-semibold text-dark-on-surface">
                  {loading ? 'Loading…' : (activeAccount?.name ?? 'No account')}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {activeAccount && (
                <span className="rounded bg-dark-surface-container-high px-1.5 py-0.5 font-mono text-[10px] text-dark-on-surface-variant">
                  {activeAccount.currency}
                </span>
              )}
              <span
                className="material-symbols-outlined text-[18px] text-dark-on-surface-variant"
                aria-hidden="true"
              >
                {menuOpen ? 'expand_less' : 'unfold_more'}
              </span>
            </div>
          </button>
        )}

        {menuOpen && !collapsed && (
          <div
            role="listbox"
            aria-label="Select trading account"
            className="absolute left-0 right-0 top-full z-30 mt-1.5 overflow-hidden rounded-xl border border-dark-outline-variant/70 bg-dark-surface-container-lowest shadow-xl"
          >
            <div className="max-h-56 overflow-y-auto p-1">
              {accounts.map((acc) => {
                const selected = acc.id === activeAccountId;
                return (
                  <button
                    key={acc.id}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => {
                      setActiveAccountId(acc.id);
                      setMenuOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                      selected
                        ? 'bg-dark-surface-container text-dark-on-surface'
                        : 'text-dark-on-surface-variant hover:bg-dark-surface-container-low hover:text-dark-on-surface'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-dark-on-surface">{acc.name}</p>
                      <p className="truncate text-[10px] text-dark-on-surface-variant">
                        {acc.broker ? `${acc.broker} · ` : ''}
                        {acc.tradeCount} {acc.tradeCount === 1 ? 'trade' : 'trades'}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="font-mono text-[10px] text-dark-on-surface-variant">
                        {acc.currency}
                      </span>
                      {selected && (
                        <span className="material-symbols-outlined text-[16px] text-dark-primary">
                          check
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="border-t border-dark-outline-variant/50 p-1">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setManagerOpen(true);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-dark-primary transition-colors hover:bg-dark-surface-container-low"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  tune
                </span>
                Manage accounts
              </button>
            </div>
          </div>
        )}
      </div>

      {managerOpen && <AccountManagerModal onClose={() => setManagerOpen(false)} />}
    </>
  );
}
