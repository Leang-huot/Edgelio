// Single entry point for HTTP calls to the backend (/api/v1).
// In dev, VITE_API_BASE_URL is empty and Vite proxies /api to the backend.
const API_PREFIX = '/api/v1';
const baseUrl = import.meta.env.VITE_API_BASE_URL ?? '';

export interface ApiSuccess<T> {
  data: T;
  message?: string;
  meta?: Record<string, unknown>;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export async function apiRequest<T>(path: string, init?: RequestInit): Promise<ApiSuccess<T>> {
  const res = await fetch(`${baseUrl}${API_PREFIX}${path}`, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...init?.headers },
    ...init,
  });

  const body = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(res.status, body?.error?.code ?? 'UNKNOWN', body?.error?.message ?? res.statusText);
  }
  return body as ApiSuccess<T>;
}
