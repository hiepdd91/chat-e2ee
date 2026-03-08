// Lưu private key trong IndexedDB (persist across sessions)
// Public key lưu localStorage để dễ access

const DB_NAME    = 'e2ee_keystore';
const STORE_NAME = 'keys';
const DB_VERSION = 1;

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE_NAME);
    req.onsuccess = () => resolve(req.result);
    req.onerror   = () => reject(req.error);
  });
}

export async function savePrivateKey(userId: string, privateKey: CryptoKey): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(privateKey, `privateKey:${userId}`);
    tx.oncomplete = () => resolve();
    tx.onerror    = () => reject(tx.error);
  });
}

export async function loadPrivateKey(userId: string): Promise<CryptoKey | null> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx  = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(`privateKey:${userId}`);
    req.onsuccess = () => resolve(req.result ?? null);
    req.onerror   = () => reject(req.error);
  });
}

export function savePublicKeyB64(userId: string, publicKeyB64: string): void {
  localStorage.setItem(`publicKey:${userId}`, publicKeyB64);
}

export function loadPublicKeyB64(userId: string): string | null {
  return localStorage.getItem(`publicKey:${userId}`);
}

export async function clearKeys(userId: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(`privateKey:${userId}`);
    tx.oncomplete = () => {
      localStorage.removeItem(`publicKey:${userId}`);
      resolve();
    };
    tx.onerror = () => reject(tx.error);
  });
}