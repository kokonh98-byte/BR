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

const APP_BASE_URL = (import.meta.env?.BASE_URL || '/').replace(/\/?$/, '/');

export function resolveServerUrl(url: string): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (/^(https?:\/\/|data:|blob:)/i.test(trimmed)) return trimmed;

  // Backend-served routes (Supabase uploads via Railway, API, Socket.IO)
  if (/^\/?(uploads|api|socket\.io)(\/|$)/i.test(trimmed)) {
    const pathPart = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
    return `${SERVER_URL}${pathPart}`;
  }

  // Already-relative frontend asset URLs (e.g. ./assets/images/...)
  if (trimmed.startsWith('./') || trimmed.startsWith('../')) return trimmed;

  // Static bundled frontend assets (e.g. /assets/aistudio/... or /src/assets/...)
  if (/^\/?(src\/)?assets\//i.test(trimmed)) {
    return `${APP_BASE_URL}${trimmed.replace(/^\/+/, '')}`;
  }

  // Already prefixed with Vite BASE_URL (e.g. /BR/assets/...)
  if (APP_BASE_URL !== '/' && trimmed.startsWith(APP_BASE_URL)) {
    return trimmed;
  }

  return `${SERVER_URL}${trimmed.startsWith('/') ? trimmed : `/${trimmed}`}`;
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
