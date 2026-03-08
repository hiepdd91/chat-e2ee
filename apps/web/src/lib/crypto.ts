const ECDH_PARAMS  = { name: 'ECDH', namedCurve: 'P-256' };
const AES_PARAMS   = { name: 'AES-GCM', length: 256 };
const PBKDF2_ITERS = 300_000;

export async function generateKeyPair(): Promise<CryptoKeyPair> {
  return crypto.subtle.generateKey(
    ECDH_PARAMS,
    true,              // extractable: true — cần để encrypt bằng PIN
    ['deriveKey'],
  );
}

export async function exportPublicKey(publicKey: CryptoKey): Promise<string> {
  const spki = await crypto.subtle.exportKey('spki', publicKey);
  return btoa(String.fromCharCode(...new Uint8Array(spki)));
}

export async function importPublicKey(spkiBase64: string): Promise<CryptoKey> {
  const spki = Uint8Array.from(atob(spkiBase64), (c) => c.charCodeAt(0));
  return crypto.subtle.importKey('spki', spki, ECDH_PARAMS, true, []);
}

// Import private key từ PKCS8 bytes (khi restore từ blob)
export async function importPrivateKey(pkcs8Base64: string): Promise<CryptoKey> {
  const pkcs8 = Uint8Array.from(atob(pkcs8Base64), (c) => c.charCodeAt(0));
  return crypto.subtle.importKey(
    'pkcs8', pkcs8,
    ECDH_PARAMS,
    true,
    ['deriveKey'],
  );
}

// ─── PIN → AES key (PBKDF2) ──────────────────────────────────
async function derivePinKey(pin: string, salt: Uint8Array): Promise<CryptoKey> {
  const pinBytes = new TextEncoder().encode(pin);
  const baseKey  = await crypto.subtle.importKey('raw', pinBytes, 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERS, hash: 'SHA-256' },
    baseKey,
    AES_PARAMS,
    false,
    ['encrypt', 'decrypt'],
  );
}

// ─── Encrypt private key bằng PIN ────────────────────────────
export async function encryptPrivateKeyWithPin(
  privateKey: CryptoKey,
  pin: string,
): Promise<string> {
  const salt      = crypto.getRandomValues(new Uint8Array(16));
  const iv        = crypto.getRandomValues(new Uint8Array(12));
  const pinKey    = await derivePinKey(pin, salt);
  const pkcs8     = await crypto.subtle.exportKey('pkcs8', privateKey);
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, pinKey, pkcs8);

  // Ghép: salt(16) + iv(12) + ciphertext → Base64
  const blob = new Uint8Array(16 + 12 + encrypted.byteLength);
  blob.set(salt, 0);
  blob.set(iv, 16);
  blob.set(new Uint8Array(encrypted), 28);
  return btoa(String.fromCharCode(...blob));
}

// ─── Decrypt private key bằng PIN ────────────────────────────
export async function decryptPrivateKeyWithPin(
  encryptedBlob: string,
  pin: string,
): Promise<CryptoKey> {
  const blob   = Uint8Array.from(atob(encryptedBlob), (c) => c.charCodeAt(0));
  const salt   = blob.slice(0, 16);
  const iv     = blob.slice(16, 28);
  const cipher = blob.slice(28);

  const pinKey = await derivePinKey(pin, salt);

  let pkcs8: ArrayBuffer;
  try {
    pkcs8 = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, pinKey, cipher);
  } catch {
    throw new Error('WRONG_PIN');
  }

  return crypto.subtle.importKey('pkcs8', pkcs8, ECDH_PARAMS, true, ['deriveKey']);
}

// ─── Derive shared key ────────────────────────────────────────
export async function deriveSharedKey(
  myPrivateKey: CryptoKey,
  theirPublicKey: CryptoKey,
  conversationId: string,
): Promise<CryptoKey> {
  return crypto.subtle.deriveKey(
    { name: 'ECDH', public: theirPublicKey },
    myPrivateKey,
    AES_PARAMS,
    false,
    ['encrypt', 'decrypt'],
  );
}

// ─── Encrypt / Decrypt message ───────────────────────────────
export interface EncryptedPayload { body: string; iv: string; }

export async function encryptMessage(plaintext: string, sharedKey: CryptoKey): Promise<EncryptedPayload> {
  const iv        = crypto.getRandomValues(new Uint8Array(12));
  const encoded   = new TextEncoder().encode(plaintext);
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, sharedKey, encoded);
  return {
    body: btoa(String.fromCharCode(...new Uint8Array(ciphertext))),
    iv:   btoa(String.fromCharCode(...iv)),
  };
}

export async function decryptMessage(payload: EncryptedPayload, sharedKey: CryptoKey): Promise<string> {
  const iv         = Uint8Array.from(atob(payload.iv),   (c) => c.charCodeAt(0));
  const ciphertext = Uint8Array.from(atob(payload.body), (c) => c.charCodeAt(0));
  const decrypted  = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, sharedKey, ciphertext);
  return new TextDecoder().decode(decrypted);
}

export async function getKeyFingerprint(publicKey: CryptoKey): Promise<string> {
  const spki = await crypto.subtle.exportKey('spki', publicKey);
  const hash = await crypto.subtle.digest('SHA-256', spki);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('').match(/.{4}/g)!.join(' ');
}

// ─── File Encryption ─────────────────────────────────────────
export interface EncryptedFile {
  encryptedBlob: Blob;      // ciphertext upload lên MinIO
  encryptedKey: string;     // Base64 — AES key đã encrypt bằng shared key
  iv: string;               // Base64 IV của file
  originalName: string;
  originalType: string;
  originalSize: number;
}

// Encrypt file bằng AES-GCM với random key riêng
// Random key sau đó được encrypt bằng shared key (ECDH)
export async function encryptFile(
  file: File,
  sharedKey: CryptoKey,
): Promise<EncryptedFile> {
  // 1. Generate random AES key riêng cho file này
  const fileKey = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt'],
  );

  // 2. Encrypt file content
  const fileIv      = crypto.getRandomValues(new Uint8Array(12));
  const fileBuffer  = await file.arrayBuffer();
  const encrypted   = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: fileIv },
    fileKey,
    fileBuffer,
  );

  // 3. Export file key rồi encrypt bằng shared key
  const rawFileKey    = await crypto.subtle.exportKey('raw', fileKey);
  const keyIv         = crypto.getRandomValues(new Uint8Array(12));
  const encryptedKey  = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: keyIv },
    sharedKey,
    rawFileKey,
  );

  // 4. Pack: keyIv(12) + encryptedKey → Base64
  const keyBlob = new Uint8Array(12 + encryptedKey.byteLength);
  keyBlob.set(keyIv, 0);
  keyBlob.set(new Uint8Array(encryptedKey), 12);

  return {
    encryptedBlob: new Blob([encrypted], { type: 'application/octet-stream' }),
    encryptedKey:  btoa(String.fromCharCode(...keyBlob)),
    iv:            btoa(String.fromCharCode(...fileIv)),
    originalName:  file.name,
    originalType:  file.type,
    originalSize:  file.size,
  };
}

export async function decryptFile(
  encryptedBlob: ArrayBuffer,
  encryptedKeyB64: string,
  ivB64: string,
  sharedKey: CryptoKey,
): Promise<Blob> {
  // 1. Decrypt file key
  const keyBlob       = Uint8Array.from(atob(encryptedKeyB64), (c) => c.charCodeAt(0));
  const keyIv         = keyBlob.slice(0, 12);
  const encryptedKey  = keyBlob.slice(12);
  const rawFileKey    = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: keyIv },
    sharedKey,
    encryptedKey,
  );

  // 2. Import file key
  const fileKey = await crypto.subtle.importKey(
    'raw', rawFileKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt'],
  );

  // 3. Decrypt file content
  const fileIv    = Uint8Array.from(atob(ivB64), (c) => c.charCodeAt(0));
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fileIv },
    fileKey,
    encryptedBlob,
  );

  return new Blob([decrypted]);
}