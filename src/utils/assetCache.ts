import { resolveServerUrl } from './api';

const imageCache = new Map<string, HTMLImageElement>();
const inflightImages = new Map<string, Promise<HTMLImageElement | null>>();
const failedAttempts = new Map<string, { at: number; count: number }>();
const MAX_AUTO_RETRIES = 3;

const assetLoadedListeners = new Set<() => void>();
let notifyScheduled = false;

function notifyAssetLoaded() {
  if (notifyScheduled || assetLoadedListeners.size === 0) return;
  notifyScheduled = true;
  window.setTimeout(() => {
    notifyScheduled = false;
    for (const fn of assetLoadedListeners) {
      try {
        fn();
      } catch {
        // ignore listener errors
      }
    }
  }, 16);
}

export function subscribeAssetLoaded(listener: () => void): () => void {
  assetLoadedListeners.add(listener);
  return () => {
    assetLoadedListeners.delete(listener);
  };
}

function canRetry(url: string): boolean {
  const fail = failedAttempts.get(url);
  if (!fail) return true;
  if (fail.count >= MAX_AUTO_RETRIES) return false;
  const cooldownMs = Math.min(12000, 2500 * fail.count);
  return Date.now() - fail.at >= cooldownMs;
}

function recordFailure(url: string) {
  const prev = failedAttempts.get(url);
  failedAttempts.set(url, { at: Date.now(), count: (prev?.count || 0) + 1 });
  // Remove broken element so the next allowed retry creates a fresh Image()
  const cur = imageCache.get(url);
  if (cur && cur.complete && cur.naturalWidth === 0) {
    imageCache.delete(url);
  }
}

function createCorsImage(url: string): HTMLImageElement {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.referrerPolicy = 'no-referrer';
  img.decoding = 'async';
  img.addEventListener(
    'load',
    () => {
      failedAttempts.delete(url);
      notifyAssetLoaded();
    },
    { once: true },
  );
  img.addEventListener(
    'error',
    () => {
      recordFailure(url);
    },
    { once: true },
  );
  img.src = url;
  imageCache.set(url, img);
  return img;
}

/**
 * Single shared CORS-safe image lookup used by drawCharacter, drawScenery,
 * PreloaderScreen, and UI canvases so every asset is fetched & decoded ONCE.
 * Automatically retries transient failures after a brief cooldown instead of
 * permanently poisoning a URL for the entire session.
 */
export function getCachedImageSync(rawUrl: string): HTMLImageElement | null {
  if (typeof window === 'undefined' || !rawUrl) return null;
  const url = resolveServerUrl(rawUrl);
  if (!url) return null;

  let img = imageCache.get(url);
  if (img && img.complete && img.naturalWidth > 0) {
    return img;
  }
  if (!img) {
    if (!canRetry(url)) return null;
    img = createCorsImage(url);
  } else if (img.complete && img.naturalWidth === 0) {
    if (!canRetry(url)) return null;
    imageCache.delete(url);
    img = createCorsImage(url);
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
  if (!url) return Promise.resolve(null);

  const cached = imageCache.get(url);
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return Promise.resolve(cached);
  }
  if (!cached && !canRetry(url)) return Promise.resolve(null);

  const existing = inflightImages.get(url);
  if (existing) return existing;

  const p = new Promise<HTMLImageElement | null>(resolve => {
    const img =
      cached && (!cached.complete || cached.naturalWidth > 0)
        ? cached
        : (() => {
            if (cached) imageCache.delete(url);
            const el = new Image();
            el.crossOrigin = 'anonymous';
            el.referrerPolicy = 'no-referrer';
            el.decoding = 'async';
            imageCache.set(url, el);
            return el;
          })();

    let settled = false;
    const finish = (val: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      inflightImages.delete(url);
      if (val) {
        failedAttempts.delete(url);
        notifyAssetLoaded();
      }
      resolve(val);
    };

    const timer = window.setTimeout(() => finish(null), timeoutMs);

    const onLoad = () => {
      if (typeof img.decode === 'function') {
        img.decode().catch(() => undefined).finally(() => finish(img));
      } else {
        finish(img);
      }
    };
    const onError = () => {
      recordFailure(url);
      finish(null);
    };

    if (img.complete) {
      if (img.naturalWidth > 0) onLoad();
      else onError();
      return;
    }

    img.addEventListener('load', onLoad, { once: true });
    img.addEventListener('error', onError, { once: true });
    if (!img.getAttribute('src')) {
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
    if (!resolved || seen.has(resolved)) continue;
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
