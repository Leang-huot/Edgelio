// Single entry point for HTTP calls to the backend (/api/v1).
// In dev, VITE_API_BASE_URL is empty and Vite proxies /api to the backend.
const API_PREFIX = '/api/v1';
const baseUrl = import.meta.env.VITE_API_BASE_URL ?? '';

export interface ApiErrorDetail {
  field?: string;
  message: string;
}

export interface ApiSuccess<T, M = Record<string, unknown>> {
  data: T;
  message?: string;
  meta?: M;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details: ApiErrorDetail[] = [],
  ) {
    super(message);
  }
}

export async function apiRequest<T, M = Record<string, unknown>>(
  path: string,
  init?: RequestInit,
): Promise<ApiSuccess<T, M>> {
  const headers = new Headers(init?.headers);
  if (init?.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${baseUrl}${API_PREFIX}${path}`, {
    credentials: 'include',
    ...init,
    headers,
  });

  if (res.status === 204) {
    return { data: undefined as T };
  }

  const body = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(
      res.status,
      body?.error?.code ?? 'UNKNOWN',
      body?.error?.message ?? res.statusText,
      Array.isArray(body?.error?.details) ? body.error.details : [],
    );
  }
  return body as ApiSuccess<T, M>;
}
