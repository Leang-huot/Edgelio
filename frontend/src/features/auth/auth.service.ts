import { apiRequest } from '@/lib/api-client';

export interface AuthUser {
  id: string;
  email: string;
  displayName: string | null;
  timezone: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterPayload {
  email: string;
  password: string;
  displayName?: string;
}

export async function getCurrentUser(): Promise<AuthUser> {
  const res = await apiRequest<AuthUser>('/auth/me');
  return res.data;
}

export async function login(payload: LoginPayload): Promise<AuthUser> {
  const res = await apiRequest<AuthUser>('/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.data;
}

export async function register(payload: RegisterPayload): Promise<AuthUser> {
  const res = await apiRequest<AuthUser>('/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.data;
}

export async function logout(): Promise<void> {
  await apiRequest<void>('/auth/logout', { method: 'POST' });
}

