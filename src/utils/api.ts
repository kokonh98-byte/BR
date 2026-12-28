declare global {
  interface Window {
    __BALLRUN_CONFIG__?: {
      SERVER_URL?: string;
    };
  }
}

const RUNTIME_SERVER_URL =
  typeof window !== 'undefined' && typeof window.__BALLRUN_CONFIG__?.SERVER_URL === 'string'
    ? window.__BALLRUN_CONFIG__.SERVER_URL
    : '';

// Single source of truth for connecting the client to the Socket.IO / Express backend.
// Priority: public/config.js (window.__BALLRUN_CONFIG__.SERVER_URL) -> VITE_SERVER_URL env -> same origin ('').
export const SERVER_URL = (
  RUNTIME_SERVER_URL ||
  (import.meta.env.VITE_SERVER_URL as string | undefined) ||
  ''
)
  .trim()
  .replace(/\/+$/, '');

// Backwards-compatible alias used across components.
export const SERVER_BASE = SERVER_URL;

export function resolveServerUrl(url: string): string {
  if (!url || /^https?:\/\//i.test(url) || url.startsWith('data:')) return url;
  return `${SERVER_URL}${url.startsWith('/') ? url : `/${url}`}`;
}

export async function apiFetch<T>(
  url: string,
  options: { method?: string; body?: unknown; token?: string | null } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  const res = await fetch(resolveServerUrl(url), {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}
