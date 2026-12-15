import { apiRequest } from '@/lib/api-client';

export type AnalyticsPeriod = 'day' | 'week' | 'month';

export interface AnalyticsOverview {
  totalTrades: number;
  wins: number;
  losses: number;
  breakeven: number;
  openTrades: number;
  winRate: number | null;
  netPnl: string;
  avgRiskReward: number | null;
  profitFactor: number | null;
  currency: string;
}

export interface PerformancePoint {
  periodStart: string;
  totalTrades: number;
  wins: number;
  losses: number;
  breakeven: number;
  openTrades: number;
  netPnl: string;
  cumulativePnl: string;
}

export interface PerformanceMeta {
  period: AnalyticsPeriod;
  timezone: string;
  weekStartsOn: string;
  currency: string;
}

export async function getOverview(params: {
  from?: string;
  to?: string;
  accountId?: string;
} = {}): Promise<AnalyticsOverview> {
  const qs = new URLSearchParams();
  if (params.from) qs.set('from', params.from);
  if (params.to) qs.set('to', params.to);
  if (params.accountId) qs.set('accountId', params.accountId);
  const query = qs.toString();
  const res = await apiRequest<AnalyticsOverview>(`/analytics/overview${query ? `?${query}` : ''}`);
  return res.data;
}

export async function getPerformance(params: {
  period?: AnalyticsPeriod;
  from?: string;
  to?: string;
  accountId?: string;
} = {}): Promise<{ data: PerformancePoint[]; meta: PerformanceMeta }> {
  const qs = new URLSearchParams();
  if (params.period) qs.set('period', params.period);
  if (params.from) qs.set('from', params.from);
  if (params.to) qs.set('to', params.to);
  if (params.accountId) qs.set('accountId', params.accountId);
  const query = qs.toString();
  const res = await apiRequest<PerformancePoint[], PerformanceMeta>(
    `/analytics/performance${query ? `?${query}` : ''}`,
  );
  return {
    data: res.data,
    meta: res.meta ?? {
      period: params.period ?? 'day',
      timezone: 'UTC',
      weekStartsOn: 'monday',
      currency: 'USD',
    },
  };
}
