import { resolveServerUrl } from './api';

const imageCache = new Map<string, HTMLImageElement>();
const inflightImages = new Map<string, Promise<HTMLImageElement | null>>();
const failedUrls = new Set<string>();

/**
 * Single shared CORS-safe image lookup used by drawCharacter, drawScenery,
 * PreloaderScreen, and UI canvases so every asset is fetched & decoded ONCE.
 */
export function getCachedImageSync(rawUrl: string): HTMLImageElement | null {
  if (typeof window === 'undefined' || !rawUrl) return null;
  const url = resolveServerUrl(rawUrl);
  if (!url) return null;

  let img = imageCache.get(url);
  if (!img) {
    if (failedUrls.has(url)) return null;
    img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onerror = () => {
      failedUrls.add(url);
    };
    img.src = url;
    imageCache.set(url, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

export function getCachedImage(rawUrl: string): HTMLImageElement | null {
  const url = resolveServerUrl(rawUrl);
  const img = imageCache.get(url);
  return img && img.complete && img.naturalWidth > 0 ? img : null;
}

export function preloadImage(rawUrl: string, timeoutMs = 4500): Promise<HTMLImageElement | null> {
  if (!rawUrl || typeof Image === 'undefined') return Promise.resolve(null);
  const url = resolveServerUrl(rawUrl);
  if (!url || failedUrls.has(url)) return Promise.resolve(null);

  const cached = imageCache.get(url);
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return Promise.resolve(cached);
  }
  const existing = inflightImages.get(url);
  if (existing) return existing;

  const p = new Promise<HTMLImageElement | null>(resolve => {
    const img = cached || new Image();
    if (!cached) {
      img.crossOrigin = 'anonymous';
      img.decoding = 'async';
      imageCache.set(url, img);
    }

    let settled = false;
    const finish = (val: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      inflightImages.delete(url);
      resolve(val);
    };

    const timer = window.setTimeout(() => finish(null), timeoutMs);

    const onLoad = () => {
      // Pre-decode off the main thread so frame 1 drawing causes zero stutter
      if (typeof img.decode === 'function') {
        img.decode().catch(() => undefined).finally(() => finish(img));
      } else {
        finish(img);
      }
    };
    const onError = () => {
      failedUrls.add(url);
      finish(null);
    };

    if (img.complete) {
      if (img.naturalWidth > 0) onLoad();
      else onError();
      return;
    }

    img.addEventListener('load', onLoad, { once: true });
    img.addEventListener('error', onError, { once: true });
    if (!cached) {
      img.src = url;
    }
  });

  inflightImages.set(url, p);
  return p;
}

export interface AssetPreloadProgress {
  loaded: number;
  total: number;
  percent: number;
  url: string;
}

export async function preloadImagesBatched(
  rawUrls: string[],
  onProgress?: (p: AssetPreloadProgress) => void,
  concurrency = 10,
): Promise<number> {
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const raw of rawUrls) {
    if (!raw || typeof raw !== 'string') continue;
    const resolved = resolveServerUrl(raw);
    if (!resolved || seen.has(resolved) || failedUrls.has(resolved)) continue;
    seen.add(resolved);
    unique.push(resolved);
  }

  const total = unique.length;
  if (total === 0) {
    onProgress?.({ loaded: 0, total: 0, percent: 100, url: '' });
    return 0;
  }

  let loaded = 0;
  let success = 0;
  let idx = 0;

  const worker = async () => {
    while (idx < total) {
      const currentIdx = idx++;
      const url = unique[currentIdx];
      const img = await preloadImage(url, 4000);
      loaded += 1;
      if (img) success += 1;
      onProgress?.({
        loaded,
        total,
        percent: Math.min(100, Math.round((loaded / total) * 100)),
        url,
      });
    }
  };

  const workers = Array.from({ length: Math.min(concurrency, total) }, () => worker());
  await Promise.all(workers);
  return success;
}

export function getPreloadedCacheSize(): number {
  return imageCache.size;
}
