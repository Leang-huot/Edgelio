import { apiRequest } from '@/lib/api-client';
import type {
  CreateTradePayload,
  ListTradesParams,
  Trade,
  TradeListMeta,
  UpdateTradePayload,
} from './trades.types';

export async function listTrades(
  params: ListTradesParams = {},
): Promise<{ data: Trade[]; meta: TradeListMeta }> {
  const qs = new URLSearchParams();
  if (params.from) qs.set('from', params.from);
  if (params.to) qs.set('to', params.to);
  if (params.outcome) qs.set('outcome', params.outcome);
  if (params.instrument?.trim()) qs.set('instrument', params.instrument.trim());
  if (params.accountId) qs.set('accountId', params.accountId);
  if (params.page) qs.set('page', String(params.page));
  if (params.limit) qs.set('limit', String(params.limit));
  if (params.sort) qs.set('sort', params.sort);

  const query = qs.toString();
  const res = await apiRequest<Trade[], TradeListMeta>(`/trades${query ? `?${query}` : ''}`);
  return {
    data: res.data,
    meta: res.meta ?? { page: params.page ?? 1, limit: params.limit ?? 20, total: res.data.length },
  };
}

export async function getTrade(tradeId: string): Promise<Trade> {
  const res = await apiRequest<Trade>(`/trades/${tradeId}`);
  return res.data;
}

export async function createTrade(payload: CreateTradePayload): Promise<Trade> {
  const res = await apiRequest<Trade>('/trades', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.data;
}

export async function updateTrade(tradeId: string, payload: UpdateTradePayload): Promise<Trade> {
  const res = await apiRequest<Trade>(`/trades/${tradeId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return res.data;
}

export async function deleteTrade(tradeId: string): Promise<void> {
  await apiRequest<void>(`/trades/${tradeId}`, { method: 'DELETE' });
}
