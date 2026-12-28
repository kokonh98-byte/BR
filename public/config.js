const RAILWAY_FALLBACK = 'https://br-production-97541835.up.railway.app';

export function resolveServerUrl(url: string): string {
  if (!url || /^https?:\/\//i.test(url) || url.startsWith('data:')) return url;
  const base = SERVER_URL || RAILWAY_FALLBACK;
  return `${base}${url.startsWith('/') ? url : `/${url}`}`;
}
