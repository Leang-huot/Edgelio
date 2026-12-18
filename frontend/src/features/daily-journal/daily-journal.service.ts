import { apiRequest } from '@/lib/api-client';
import type {
  CreateNoTradeDayPayload,
  DailyJournalEntry,
  StreakSummary,
  UpdateDailyJournalPayload,
} from './daily-journal.types';

export async function getConsistencyStreak(historyDays = 30): Promise<StreakSummary> {
  const res = await apiRequest<StreakSummary>(`/daily-journals/streak?historyDays=${historyDays}`);
  return res.data;
}

export async function listDailyJournals(
  params: { from?: string; to?: string } = {},
): Promise<DailyJournalEntry[]> {
  const qs = new URLSearchParams();
  if (params.from) qs.set('from', params.from);
  if (params.to) qs.set('to', params.to);
  const query = qs.toString();
  const res = await apiRequest<DailyJournalEntry[]>(
    `/daily-journals${query ? `?${query}` : ''}`,
  );
  return res.data;
}

export async function createNoTradeDay(
  payload: CreateNoTradeDayPayload,
): Promise<DailyJournalEntry> {
  const res = await apiRequest<DailyJournalEntry>('/daily-journals/no-trade', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.data;
}

export async function updateDailyJournal(
  journalId: string,
  payload: UpdateDailyJournalPayload,
): Promise<DailyJournalEntry> {
  const res = await apiRequest<DailyJournalEntry>(`/daily-journals/${journalId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return res.data;
}

export async function deleteDailyJournal(journalId: string): Promise<void> {
  await apiRequest<void>(`/daily-journals/${journalId}`, {
    method: 'DELETE',
  });
}
