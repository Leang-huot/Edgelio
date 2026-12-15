import { useState, type FormEvent } from 'react';
import { ApiError } from '@/lib/api-client';
import { useAccounts } from './AccountContext';
import type { TradingAccount } from './accounts.service';

interface AccountManagerModalProps {
  onClose: () => void;
}

const COMMON_CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'AUD', 'CAD', 'CHF'];

export function AccountManagerModal({ onClose }: AccountManagerModalProps) {
  const {
    accounts,
    activeAccountId,
    setActiveAccountId,
    createAccount,
    updateAccount,
    deleteAccount,
  } = useAccounts();

  // Create form state
  const [newName, setNewName] = useState('');
  const [newBroker, setNewBroker] = useState('');
  const [newCurrency, setNewCurrency] = useState('USD');
  const [creating, setCreating] = useState(false);

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editBroker, setEditBroker] = useState('');
  const [editCurrency, setEditCurrency] = useState('USD');
  const [savingEdit, setSavingEdit] = useState(false);

  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function startEdit(acc: TradingAccount) {
    setError(null);
    setEditingId(acc.id);
    setEditName(acc.name);
    setEditBroker(acc.broker ?? '');
    setEditCurrency(acc.currency);
  }

  function cancelEdit() {
    setEditingId(null);
    setError(null);
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmed = newName.trim();
    if (!trimmed) {
      setError('Account nickname is required.');
      return;
    }

    setCreating(true);
    try {
      await createAccount({
        name: trimmed,
        broker: newBroker.trim() ? newBroker.trim() : null,
        currency: newCurrency.trim().toUpperCase(),
      });
      setNewName('');
      setNewBroker('');
      setNewCurrency('USD');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create trading account');
    } finally {
      setCreating(false);
    }
  }

  async function handleSaveEdit(accountId: string) {
    setError(null);
    const trimmed = editName.trim();
    if (!trimmed) {
      setError('Account nickname cannot be empty.');
      return;
    }

    setSavingEdit(true);
    try {
      await updateAccount(accountId, {
        name: trimmed,
        broker: editBroker.trim() ? editBroker.trim() : null,
        currency: editCurrency.trim().toUpperCase(),
      });
      setEditingId(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update trading account');
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDelete(acc: TradingAccount) {
    setError(null);
    const ok = window.confirm(`Delete trading account "${acc.name}"? This cannot be undone.`);
    if (!ok) return;

    setDeletingId(acc.id);
    try {
      await deleteAccount(acc.id);
      if (editingId === acc.id) setEditingId(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete trading account');
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Manage Trading Accounts"
    >
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-dark-outline-variant/60 bg-dark-surface-container-lowest shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-dark-outline-variant/50 px-6 py-4">
          <div>
            <h2 className="font-headline text-lg font-semibold text-dark-on-surface">
              Trading Accounts
            </h2>
            <p className="text-xs text-dark-on-surface-variant">
              Create, rename, or switch between independent trading accounts.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-dark-on-surface-variant hover:bg-dark-surface-container-low hover:text-dark-on-surface"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {error && (
            <div className="rounded-xl border border-dark-error/40 bg-dark-error-container/30 px-4 py-3 text-xs text-dark-error">
              {error}
            </div>
          )}

          {/* Existing Accounts List */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-medium uppercase tracking-wider text-dark-on-surface-variant">
              Your Accounts ({accounts.length})
            </h3>

            {accounts.map((acc) => {
              const isActive = acc.id === activeAccountId;
              const isEditing = editingId === acc.id;
              const canDelete = accounts.length > 1 && acc.tradeCount === 0;
              const deleteReason =
                acc.tradeCount > 0
                  ? 'Delete or reassign trades in this account first'
                  : accounts.length <= 1
                    ? 'You must keep at least one account'
                    : 'Delete account';

              if (isEditing) {
                return (
                  <div
                    key={acc.id}
                    className="rounded-xl border border-dark-primary/50 bg-dark-surface-container-low p-4 space-y-3"
                  >
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <label className="sm:col-span-2 block">
                        <span className="mb-1 block text-[11px] text-dark-on-surface-variant">
                          Nickname
                        </span>
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          maxLength={100}
                          required
                          className="w-full rounded-lg border border-dark-outline-variant bg-dark-surface-container-lowest px-3 py-2 text-sm text-dark-on-surface focus:border-dark-primary focus:outline-none"
                        />
                      </label>

                      <label className="block">
                        <span className="mb-1 block text-[11px] text-dark-on-surface-variant">
                          Currency
                        </span>
                        <select
                          value={editCurrency}
                          onChange={(e) => setEditCurrency(e.target.value)}
                          className="w-full rounded-lg border border-dark-outline-variant bg-dark-surface-container-lowest px-3 py-2 text-sm text-dark-on-surface focus:border-dark-primary focus:outline-none"
                        >
                          {!COMMON_CURRENCIES.includes(editCurrency) && (
                            <option value={editCurrency}>{editCurrency}</option>
                          )}
                          {COMMON_CURRENCIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <label className="block">
                      <span className="mb-1 block text-[11px] text-dark-on-surface-variant">
                        Broker / Prop Firm (optional)
                      </span>
                      <input
                        type="text"
                        value={editBroker}
                        onChange={(e) => setEditBroker(e.target.value)}
                        maxLength={100}
                        placeholder="e.g. FTMO, IC Markets, Topstep"
                        className="w-full rounded-lg border border-dark-outline-variant bg-dark-surface-container-lowest px-3 py-2 text-sm text-dark-on-surface placeholder:text-dark-on-surface-variant/60 focus:border-dark-primary focus:outline-none"
                      />
                    </label>

                    {acc.tradeCount > 0 && editCurrency !== acc.currency && (
                      <p className="text-[11px] text-amber-400">
                        Note: Changing currency relabels existing P&amp;L without converting values.
                      </p>
                    )}

                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={cancelEdit}
                        className="rounded-lg px-3 py-1.5 text-xs font-medium text-dark-on-surface-variant hover:bg-dark-surface-container hover:text-dark-on-surface"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={savingEdit}
                        onClick={() => handleSaveEdit(acc.id)}
                        className="rounded-lg bg-dark-primary px-3.5 py-1.5 text-xs font-semibold text-dark-on-primary hover:opacity-90 disabled:opacity-50"
                      >
                        {savingEdit ? 'Saving…' : 'Save Changes'}
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={acc.id}
                  className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 transition-colors ${
                    isActive
                      ? 'border-dark-primary/60 bg-dark-surface-container'
                      : 'border-dark-outline-variant/50 bg-dark-surface-container-low'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveAccountId(acc.id)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <span
                      className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                        isActive ? 'bg-dark-primary' : 'bg-dark-outline-variant'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-medium text-dark-on-surface">
                          {acc.name}
                        </p>
                        <span className="rounded-md bg-dark-surface-container-high px-1.5 py-0.5 font-mono text-[10px] font-medium text-dark-on-surface-variant">
                          {acc.currency}
                        </span>
                        {isActive && (
                          <span className="rounded-full bg-dark-primary-container px-2 py-0.5 text-[10px] font-medium text-dark-on-primary-container">
                            Active
                          </span>
                        )}
                      </div>
                      <p className="truncate text-xs text-dark-on-surface-variant">
                        {acc.broker ? `${acc.broker} · ` : ''}
                        {acc.tradeCount} {acc.tradeCount === 1 ? 'trade' : 'trades'}
                      </p>
                    </div>
                  </button>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => startEdit(acc)}
                      title="Edit account"
                      aria-label={`Edit ${acc.name}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-dark-on-surface-variant hover:bg-dark-surface-container-high hover:text-dark-on-surface"
                    >
                      <span className="material-symbols-outlined text-[17px]">edit</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canDelete || deletingId === acc.id}
                      onClick={() => handleDelete(acc)}
                      title={deleteReason}
                      aria-label={`Delete ${acc.name}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-dark-on-surface-variant hover:bg-dark-error-container/40 hover:text-dark-error disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <span className="material-symbols-outlined text-[17px]">delete</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Create New Account Form */}
          <form
            onSubmit={handleCreate}
            className="space-y-3 rounded-xl border border-dark-outline-variant/50 bg-dark-surface-container-low p-4"
          >
            <h3 className="text-xs font-medium uppercase tracking-wider text-dark-on-surface-variant">
              Add New Trading Account
            </h3>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="sm:col-span-2 block">
                <span className="mb-1 block text-[11px] text-dark-on-surface-variant">
                  Account Nickname *
                </span>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Topstep 50K, Personal Live"
                  maxLength={100}
                  required
                  className="w-full rounded-lg border border-dark-outline-variant bg-dark-surface-container-lowest px-3 py-2 text-sm text-dark-on-surface placeholder:text-dark-on-surface-variant/60 focus:border-dark-primary focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-[11px] text-dark-on-surface-variant">
                  Currency
                </span>
                <select
                  value={newCurrency}
                  onChange={(e) => setNewCurrency(e.target.value)}
                  className="w-full rounded-lg border border-dark-outline-variant bg-dark-surface-container-lowest px-3 py-2 text-sm text-dark-on-surface focus:border-dark-primary focus:outline-none"
                >
                  {COMMON_CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block">
              <span className="mb-1 block text-[11px] text-dark-on-surface-variant">
                Broker / Prop Firm (optional)
              </span>
              <input
                type="text"
                value={newBroker}
                onChange={(e) => setNewBroker(e.target.value)}
                placeholder="e.g. FTMO, IC Markets, Interactive Brokers"
                maxLength={100}
                className="w-full rounded-lg border border-dark-outline-variant bg-dark-surface-container-lowest px-3 py-2 text-sm text-dark-on-surface placeholder:text-dark-on-surface-variant/60 focus:border-dark-primary focus:outline-none"
              />
            </label>

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={creating || !newName.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-dark-primary px-4 py-2 text-xs font-semibold text-dark-on-primary transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-[16px]">add</span>
                {creating ? 'Creating…' : 'Create Account'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
