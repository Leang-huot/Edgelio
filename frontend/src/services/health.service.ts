import { apiRequest } from '@/lib/api-client';

export interface HealthStatus {
  status: string;
  uptime: number;
  timestamp: string;
}

export async function getHealth(): Promise<HealthStatus> {
  const res = await apiRequest<HealthStatus>('/health');
  return res.data;
}
