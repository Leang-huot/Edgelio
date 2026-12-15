import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useAuth } from '@/features/auth/AuthContext';
import { ApiError } from '@/lib/api-client';
import * as accountsService from './accounts.service';
import type {
  CreateAccountPayload,
  TradingAccount,
  UpdateAccountPayload,
} from './accounts.service';

interface AccountContextValue {
  accounts: TradingAccount[];
  activeAccountId: string | null;
  activeAccount: TradingAccount | null;
  loading: boolean;
  error: string | null;
  setActiveAccountId: (accountId: string) => void;
  refreshAccounts: () => Promise<void>;
  createAccount: (payload: CreateAccountPayload) => Promise<TradingAccount>;
  updateAccount: (accountId: string, payload: UpdateAccountPayload) => Promise<TradingAccount>;
  deleteAccount: (accountId: string) => Promise<void>;
}

const AccountContext = createContext<AccountContextValue | null>(null);

function storageKey(userId: string): string {
  return `edgelio_active_account_${userId}`;
}

function readStoredAccountId(userId: string): string | null {
  try {
    return window.localStorage.getItem(storageKey(userId));
  } catch {
    return null;
  }
}

function writeStoredAccountId(userId: string, accountId: string | null): void {
  try {
    if (accountId) {
      window.localStorage.setItem(storageKey(userId), accountId);
    } else {
      window.localStorage.removeItem(storageKey(userId));
    }
  } catch {
    // Ignore storage errors (private browsing / quota).
  }
}

export function AccountProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [accounts, setAccounts] = useState<TradingAccount[]>([]);
  const [activeAccountId, setActiveAccountIdState] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reconcileSelection = useCallback(
    (userId: string, list: TradingAccount[], preferredId?: string | null) => {
      const candidate = preferredId ?? readStoredAccountId(userId);
      const valid = list.find((a) => a.id === candidate);
      const nextId = valid ? valid.id : (list[0]?.id ?? null);
      setActiveAccountIdState(nextId);
      writeStoredAccountId(userId, nextId);
    },
    [],
  );

  const refreshAccounts = useCallback(async () => {
    if (!user) return;
    try {
      const list = await accountsService.listAccounts();
      setAccounts(list);
      setError(null);
      setActiveAccountIdState((prev) => {
        const candidate = prev ?? readStoredAccountId(user.id);
        const valid = list.find((a) => a.id === candidate);
        const nextId = valid ? valid.id : (list[0]?.id ?? null);
        writeStoredAccountId(user.id, nextId);
        return nextId;
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load trading accounts');
    }
  }, [user]);

  useEffect(() => {
    if (!user) {
      setAccounts([]);
      setActiveAccountIdState(null);
      setLoading(false);
      setError(null);
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);

    accountsService
      .listAccounts()
      .then((list) => {
        if (!active) return;
        setAccounts(list);
        reconcileSelection(user.id, list);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof ApiError ? err.message : 'Failed to load trading accounts');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [user, reconcileSelection]);

  const setActiveAccountId = useCallback(
    (accountId: string) => {
      if (!user) return;
      if (!accounts.some((a) => a.id === accountId)) return;
      setActiveAccountIdState(accountId);
      writeStoredAccountId(user.id, accountId);
    },
    [user, accounts],
  );

  const createAccount = useCallback(
    async (payload: CreateAccountPayload): Promise<TradingAccount> => {
      const created = await accountsService.createAccount(payload);
      setAccounts((prev) => [...prev, created]);
      if (user) {
        setActiveAccountIdState(created.id);
        writeStoredAccountId(user.id, created.id);
      }
      return created;
    },
    [user],
  );

  const updateAccount = useCallback(
    async (accountId: string, payload: UpdateAccountPayload): Promise<TradingAccount> => {
      const updated = await accountsService.updateAccount(accountId, payload);
      setAccounts((prev) => prev.map((a) => (a.id === accountId ? updated : a)));
      return updated;
    },
    [],
  );

  const deleteAccount = useCallback(
    async (accountId: string): Promise<void> => {
      await accountsService.deleteAccount(accountId);
      setAccounts((prev) => {
        const next = prev.filter((a) => a.id !== accountId);
        if (user && activeAccountId === accountId) {
          const fallbackId = next[0]?.id ?? null;
          setActiveAccountIdState(fallbackId);
          writeStoredAccountId(user.id, fallbackId);
        }
        return next;
      });
    },
    [user, activeAccountId],
  );

  const activeAccount = useMemo(
    () => accounts.find((a) => a.id === activeAccountId) ?? null,
    [accounts, activeAccountId],
  );

  return (
    <AccountContext.Provider
      value={{
        accounts,
        activeAccountId,
        activeAccount,
        loading,
        error,
        setActiveAccountId,
        refreshAccounts,
        createAccount,
        updateAccount,
        deleteAccount,
      }}
    >
      {children}
    </AccountContext.Provider>
  );
}

export function useAccounts(): AccountContextValue {
  const ctx = useContext(AccountContext);
  if (!ctx) throw new Error('useAccounts must be used inside AccountProvider');
  return ctx;
}
