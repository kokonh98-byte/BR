import type { ReplayEndStats } from './gameRecorder';

export interface StoredReplayClip {
  id: string;
  username: string;
  blob: Blob;
  mimeType: string;
  format: 'mp4' | 'webm';
  fileName: string;
  durationSec: number;
  sizeBytes: number;
  thumbnailDataUrl: string;
  createdAt: number;
  stats: ReplayEndStats;
}

const DB_NAME = 'ballrun_video_gallery_v1';
const DB_VERSION = 1;
const STORE_NAME = 'clips';
const MAX_STORED_CLIPS = 25;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this browser.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
        store.createIndex('username', 'username', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error || new Error('Failed to open video gallery database.'));
    };
  });
  return dbPromise;
}

function requestToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB operation failed.'));
  });
}

function waitTx(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed.'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted.'));
  });
}

export async function saveReplayToGallery(clip: Omit<StoredReplayClip, 'id' | 'createdAt' | 'sizeBytes'>): Promise<StoredReplayClip | null> {
  try {
    const db = await openDb();
    const record: StoredReplayClip = {
      ...clip,
      id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      createdAt: Date.now(),
      sizeBytes: clip.blob.size,
    };

    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.put(record);
    await waitTx(tx);

    // Trim oldest clips cleanly if above cap
    const all = await listGalleryReplays();
    if (all.length > MAX_STORED_CLIPS) {
      const toRemove = all.slice(MAX_STORED_CLIPS);
      const trimTx = db.transaction(STORE_NAME, 'readwrite');
      const trimStore = trimTx.objectStore(STORE_NAME);
      for (const old of toRemove) {
        trimStore.delete(old.id);
      }
      await waitTx(trimTx);
    }

    return record;
  } catch {
    return null;
  }
}

export async function listGalleryReplays(username?: string): Promise<StoredReplayClip[]> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const items = await requestToPromise(store.getAll());
    const filtered = username
      ? items.filter(c => !c.username || c.username.toLowerCase() === username.toLowerCase())
      : items;
    return filtered.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  } catch {
    return [];
  }
}

export async function countGalleryReplays(username?: string): Promise<number> {
  const list = await listGalleryReplays(username);
  return list.length;
}

export async function deleteGalleryReplay(id: string): Promise<boolean> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    await waitTx(tx);
    return true;
  } catch {
    return false;
  }
}

export async function updateGalleryReplayClip(
  id: string,
  patch: Partial<Pick<StoredReplayClip, 'blob' | 'mimeType' | 'format' | 'fileName' | 'sizeBytes'>>,
): Promise<StoredReplayClip | null> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const existing = await requestToPromise(store.get(id));
    if (!existing) return null;
    const updated: StoredReplayClip = {
      ...existing,
      ...patch,
      sizeBytes: patch.blob ? patch.blob.size : existing.sizeBytes,
    };
    store.put(updated);
    await waitTx(tx);
    return updated;
  } catch {
    return null;
  }
}

export async function clearGalleryReplays(username?: string): Promise<boolean> {
  try {
    const db = await openDb();
    if (!username) {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      await waitTx(tx);
      return true;
    }
    const items = await listGalleryReplays(username);
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    for (const c of items) {
      store.delete(c.id);
    }
    await waitTx(tx);
    return true;
  } catch {
    return false;
  }
}
