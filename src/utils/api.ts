export const SERVER_BASE = ((import.meta.env.VITE_SERVER_URL as string | undefined) || '').replace(/\/$/, '');

export function resolveServerUrl(url: string): string {
  if (!url || /^https?:\/\//i.test(url) || url.startsWith('data:')) return url;
  return `${SERVER_BASE}${url.startsWith('/') ? url : `/${url}`}`;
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
