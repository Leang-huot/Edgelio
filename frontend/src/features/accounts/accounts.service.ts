import { apiRequest } from '@/lib/api-client';

export interface TradingAccount {
  id: string;
  name: string;
  broker: string | null;
  currency: string;
  tradeCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateAccountPayload {
  name: string;
  broker?: string | null;
  currency?: string;
}

export interface UpdateAccountPayload {
  name?: string;
  broker?: string | null;
  currency?: string;
}

export async function listAccounts(): Promise<TradingAccount[]> {
  const res = await apiRequest<TradingAccount[]>('/accounts');
  return res.data;
}

export async function createAccount(payload: CreateAccountPayload): Promise<TradingAccount> {
  const res = await apiRequest<TradingAccount>('/accounts', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.data;
}

export async function updateAccount(
  accountId: string,
  payload: UpdateAccountPayload,
): Promise<TradingAccount> {
  const res = await apiRequest<TradingAccount>(`/accounts/${accountId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return res.data;
}

export async function deleteAccount(accountId: string): Promise<void> {
  await apiRequest<void>(`/accounts/${accountId}`, { method: 'DELETE' });
}
