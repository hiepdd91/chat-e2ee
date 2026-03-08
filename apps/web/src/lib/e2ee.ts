import {
  generateKeyPair,
  exportPublicKey,
  importPublicKey,
  importPrivateKey,
  encryptPrivateKeyWithPin,
  decryptPrivateKeyWithPin,
  deriveSharedKey,
  encryptMessage,
  decryptMessage,
  getKeyFingerprint,
  type EncryptedPayload,
} from "./crypto";
import { savePrivateKey, loadPrivateKey } from "./keystore";
import { api } from "./api";

import { encryptFile, decryptFile, type EncryptedFile } from './crypto';

const sharedKeyCache = new Map<string, CryptoKey>();

// ─── Setup device mới — dùng khi chưa có key trên device này ─
export async function setupNewDevice(
  userId: string,
  deviceId: string,
  pin: string,
): Promise<{ fingerprint: string }> {
  // 1. Generate key pair
  const keyPair = await generateKeyPair();

  // 2. Lưu private key vào IndexedDB (session cache)
  await savePrivateKey(userId, keyPair.privateKey);

  // 3. Export public key
  const publicKeyB64 = await exportPublicKey(keyPair.publicKey);

  // 4. Encrypt private key bằng PIN → blob
  const encryptedPrivateKeyBlob = await encryptPrivateKeyWithPin(
    keyPair.privateKey,
    pin,
  );

  // 5. Upload cả 2 lên server
  await api.post("/keys", {
    deviceId,
    publicKeySpki: publicKeyB64,
    encryptedPrivateKeyBlob,
  });

  const fingerprint = await getKeyFingerprint(keyPair.publicKey);
  return { fingerprint };
}

// ─── Restore sang device mới bằng PIN ────────────────────────
export async function restoreOnNewDevice(
  userId: string,
  oldDeviceId: string,
  pin: string,
): Promise<{ fingerprint: string }> {
  // 1. Fetch blob từ device cũ
  const { data } = await api.get("/keys/me/blob", {
    params: { deviceId: oldDeviceId },
  });
  if (!data.encryptedPrivateKeyBlob) throw new Error("NO_BLOB");

  // 2. Decrypt bằng PIN
  const privateKey = await decryptPrivateKeyWithPin(
    data.encryptedPrivateKeyBlob,
    pin,
  );

  // 3. Lưu vào IndexedDB
  await savePrivateKey(userId, privateKey);

  // 4. Export public key
  const keyPair = await crypto.subtle.exportKey("pkcs8", privateKey);
  // Lấy public key từ private key không được — dùng lại public key từ server
  const { data: keys } = await api.get(`/keys/${userId}`);
  const existingPublicKey = keys.find((k: any) => k.deviceId === oldDeviceId);

  if (existingPublicKey) {
    // 5. Đăng ký device mới với cùng public key + blob
    const newDeviceId = localStorage.getItem("deviceId") ?? crypto.randomUUID();
    localStorage.setItem("deviceId", newDeviceId);

    try {
      await api.post("/keys", {
        deviceId: newDeviceId,
        publicKeySpki: existingPublicKey.publicKeySpki,
        encryptedPrivateKeyBlob: data.encryptedPrivateKeyBlob,
      });
    } catch {} // ignore nếu device đã tồn tại
  }

  return { fingerprint: data.keyFingerprint };
}

// ─── Init E2EE — gọi khi app khởi động ──────────────────────
export async function initE2EE(
  userId: string,
  deviceId: string,
): Promise<"ready" | "need_setup"> {
  // 1. Kiểm tra IndexedDB local
  const privateKey = await loadPrivateKey(userId);
  if (privateKey) return "ready";

  // 2. Kiểm tra server có blob không
  try {
    const { data } = await api.get("/keys/me/blob", { params: { deviceId } });
    if (data.encryptedPrivateKeyBlob) {
      // Có blob → cần nhập PIN để decrypt
      return "need_setup"; // modal sẽ show restore mode
    }
  } catch {}

  // 3. Không có gì cả → setup mới
  return "need_setup";
}

// ─── Shared key management ────────────────────────────────────
export async function getSharedKey(
  myUserId: string,
  theirUserId: string,
  conversationId: string,
): Promise<CryptoKey | null> {
  const cacheKey = `${conversationId}:${theirUserId}`;
  if (sharedKeyCache.has(cacheKey)) return sharedKeyCache.get(cacheKey)!;

  try {
    const myPrivateKey = await loadPrivateKey(myUserId);
    if (!myPrivateKey) throw new Error("No private key");

    const { data } = await api.get(`/keys/${theirUserId}`);
    if (!data.length) throw new Error("No keys for recipient");

    const theirPublicKey = await importPublicKey(data[0].publicKeySpki);
    const sharedKey = await deriveSharedKey(
      myPrivateKey,
      theirPublicKey,
      conversationId,
    );
    sharedKeyCache.set(cacheKey, sharedKey);
    return sharedKey;
  } catch (err) {
    console.error("[E2EE] getSharedKey failed:", err);
    return null;
  }
}

export async function encrypt(
  plaintext: string,
  myUserId: string,
  theirUserId: string,
  conversationId: string,
): Promise<EncryptedPayload | null> {
  const key = await getSharedKey(myUserId, theirUserId, conversationId);
  if (!key) return null;
  return encryptMessage(plaintext, key);
}

export async function decrypt(
  payload: EncryptedPayload,
  myUserId: string,
  theirUserId: string,
  conversationId: string,
): Promise<string | null> {
  try {
    const key = await getSharedKey(myUserId, theirUserId, conversationId);
    if (!key) return null;
    return await decryptMessage(payload, key);
  } catch {
    return null;
  }
}

export async function uploadEncryptedFile(
  file: File,
  myUserId: string,
  theirUserId: string,
  conversationId: string,
): Promise<{
  fileKey: string;
  encryptedKey: string;
  iv: string;
  originalName: string;
  originalType: string;
  originalSize: number;
} | null> {
  try {
    const sharedKey = await getSharedKey(myUserId, theirUserId, conversationId);
    if (!sharedKey) throw new Error('No shared key');

    // 1. Encrypt file
    const encrypted = await encryptFile(file, sharedKey);

    // 2. Lấy pre-signed upload URL
    const { data } = await api.post('/media/upload-url', {
      filename:    `${file.name}.enc`,
      contentType: 'application/octet-stream',
      sizeBytes:   encrypted.encryptedBlob.size,
    });

    // 3. Upload ciphertext thẳng lên MinIO
    await fetch(data.uploadUrl, {
      method:  'PUT',
      body:    encrypted.encryptedBlob,
      headers: { 'Content-Type': 'application/octet-stream' },
    });

    return {
      fileKey:      data.fileKey,
      encryptedKey: encrypted.encryptedKey,
      iv:           encrypted.iv,
      originalName: encrypted.originalName,
      originalType: encrypted.originalType,
      originalSize: encrypted.originalSize,
    };
  } catch (err) {
    console.error('[E2EE] uploadEncryptedFile failed:', err);
    return null;
  }
}

export async function downloadDecryptedFile(
  fileKey: string,
  encryptedKey: string,
  iv: string,
  originalName: string,
  originalType: string,
  myUserId: string,
  theirUserId: string,
  conversationId: string,
): Promise<void> {
  const sharedKey = await getSharedKey(myUserId, theirUserId, conversationId);
  if (!sharedKey) throw new Error('No shared key');

  // 1. Lấy download URL
  const { data } = await api.get(`/media/download-url/${fileKey}`);

  // 2. Download ciphertext
  const response      = await fetch(data.url);
  const encryptedBlob = await response.arrayBuffer();

  // 3. Decrypt
  const decryptedBlob = await decryptFile(encryptedBlob, encryptedKey, iv, sharedKey);

  // 4. Trigger download
  const url = URL.createObjectURL(new Blob([decryptedBlob], { type: originalType }));
  const a   = document.createElement('a');
  a.href     = url;
  a.download = originalName;
  a.click();
  URL.revokeObjectURL(url);
}

export const CHUNK_SIZE = 5 * 1024 * 1024;
const PARALLEL_UPLOADS = 5;

export interface UploadProgress {
  uploadedParts: number;
  totalParts:    number;
  percentage:    number;
  speedMBps:     number;
}

export async function uploadLargeFile(
  file: File,
  myUserId: string,
  theirUserId: string,
  conversationId: string,
  onProgress?: (p: UploadProgress) => void,
): Promise<{
  fileKey: string;
  encryptedKey: string;
  chunkIVs: string[];
  totalParts: number;
  originalName: string;
  originalType: string;
  originalSize: number;
} | null> {
  try {
    const sharedKey  = await getSharedKey(myUserId, theirUserId, conversationId);
    if (!sharedKey) throw new Error('No shared key');

    const totalParts = Math.ceil(file.size / CHUNK_SIZE);

    // 1. Generate 1 AES key cho toàn bộ file
    const fileKey = await crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt'],
    );

    // 2. Encrypt file key bằng shared key
    const rawFileKey    = await crypto.subtle.exportKey('raw', fileKey);
    const keyIv         = crypto.getRandomValues(new Uint8Array(12));
    const encryptedKey  = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: keyIv }, sharedKey, rawFileKey,
    );
    const keyBlob = new Uint8Array(12 + encryptedKey.byteLength);
    keyBlob.set(keyIv, 0);
    keyBlob.set(new Uint8Array(encryptedKey), 12);
    const encryptedKeyB64 = btoa(String.fromCharCode(...keyBlob));

    // 3. Start multipart upload
    const { data: startData } = await api.post('/media/multipart/start', {
      filename:  file.name,
      sizeBytes: file.size,
    });
    const { uploadId, fileKey: remoteFileKey } = startData;

    // 4. Load progress từ localStorage (resume support)
    const progressKey    = `upload:${uploadId}`;
    const savedProgress  = localStorage.getItem(progressKey);
    const completedParts: { partNumber: number; etag: string }[] =
      savedProgress ? JSON.parse(savedProgress) : [];
    const completedNums  = new Set(completedParts.map((p) => p.partNumber));
    const chunkIVs: string[] = savedProgress
      ? JSON.parse(localStorage.getItem(`${progressKey}:ivs`) ?? '[]')
      : new Array(totalParts).fill('');

    const startTime  = Date.now();
    let uploadedCount = completedParts.length;

    // 5. Upload theo batch 5 parts song song
    const pendingParts = Array.from({ length: totalParts }, (_, i) => i + 1)
      .filter((n) => !completedNums.has(n));

    for (let i = 0; i < pendingParts.length; i += PARALLEL_UPLOADS) {
      const batch       = pendingParts.slice(i, i + PARALLEL_UPLOADS);

      // Lấy presigned URLs cho batch này
      const { data: presignData } = await api.post('/media/multipart/presign', {
        uploadId,
        fileKey:     remoteFileKey,
        partNumbers: batch,
      });

      // Upload song song
      await Promise.all(
        batch.map(async (partNumber) => {
          const start  = (partNumber - 1) * CHUNK_SIZE;
          const end    = Math.min(start + CHUNK_SIZE, file.size);
          const chunk  = file.slice(start, end);
          const buffer = await chunk.arrayBuffer();

          // Encrypt chunk
          const iv        = crypto.getRandomValues(new Uint8Array(12));
          const encrypted = await crypto.subtle.encrypt(
            { name: 'AES-GCM', iv }, fileKey, buffer,
          );

          // Upload lên MinIO
          const url      = presignData.urls[partNumber];
          const response = await fetch(url, {
            method:  'PUT',
            body:    encrypted,
            headers: { 'Content-Type': 'application/octet-stream' },
          });

          if (!response.ok) throw new Error(`Part ${partNumber} failed`);

          const etag = response.headers.get('ETag') ?? '';
          chunkIVs[partNumber - 1] = btoa(String.fromCharCode(...iv));
          completedParts.push({ partNumber, etag });
          uploadedCount++;

          // Save progress
          localStorage.setItem(progressKey, JSON.stringify(completedParts));
          localStorage.setItem(`${progressKey}:ivs`, JSON.stringify(chunkIVs));

          // Report progress
          const elapsed    = (Date.now() - startTime) / 1000;
          const uploadedMB = (uploadedCount * CHUNK_SIZE) / (1024 * 1024);
          onProgress?.({
            uploadedParts: uploadedCount,
            totalParts,
            percentage:    Math.round((uploadedCount / totalParts) * 100),
            speedMBps:     parseFloat((uploadedMB / elapsed).toFixed(1)),
          });
        }),
      );
    }

    // 6. Complete multipart
    await api.post('/media/multipart/complete', {
      uploadId,
      fileKey: remoteFileKey,
      parts:   completedParts,
    });

    // 7. Cleanup localStorage
    localStorage.removeItem(progressKey);
    localStorage.removeItem(`${progressKey}:ivs`);

    return {
      fileKey:      remoteFileKey,
      encryptedKey: encryptedKeyB64,
      chunkIVs,
      totalParts,
      originalName: file.name,
      originalType: file.type,
      originalSize: file.size,
    };
  } catch (err) {
    console.error('[E2EE] uploadLargeFile failed:', err);
    return null;
  }
}

export async function downloadLargeFile(
  fileKey: string,
  encryptedKey: string,
  chunkIVs: string[],
  totalParts: number,
  originalName: string,
  originalType: string,
  myUserId: string,
  theirUserId: string,
  conversationId: string,
  onProgress?: (p: UploadProgress) => void,
): Promise<void> {
  const sharedKey = await getSharedKey(myUserId, theirUserId, conversationId);
  if (!sharedKey) throw new Error('No shared key');

  // Decrypt file key
  const keyBlob    = Uint8Array.from(atob(encryptedKey), (c) => c.charCodeAt(0));
  const keyIv      = keyBlob.slice(0, 12);
  const encKeyData = keyBlob.slice(12);
  const rawFileKey = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: keyIv }, sharedKey, encKeyData,
  );
  const fileKey2 = await crypto.subtle.importKey(
    'raw', rawFileKey, { name: 'AES-GCM', length: 256 }, false, ['decrypt'],
  );

  // Lấy download URL
  const { data } = await api.get(`/media/download-url/${fileKey}`);

  // AES-GCM thêm 16 bytes auth tag vào mỗi chunk
  const ENCRYPTED_CHUNK_SIZE = CHUNK_SIZE + 16;

  const chunks: ArrayBuffer[] = [];
  for (let i = 0; i < totalParts; i++) {
    const start    = i * ENCRYPTED_CHUNK_SIZE;
    const end      = (i + 1) * ENCRYPTED_CHUNK_SIZE - 1;

    const response = await fetch(data.url, {
      headers: { Range: `bytes=${start}-${end}` },
    });

    if (!response.ok && response.status !== 206) {
      throw new Error(`Download chunk ${i + 1} failed: ${response.status}`);
    }

    const encrypted = await response.arrayBuffer();
    const iv        = Uint8Array.from(atob(chunkIVs[i]), (c) => c.charCodeAt(0));

    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv }, fileKey2, encrypted,
    );
    chunks.push(decrypted);

    onProgress?.({
      uploadedParts: i + 1,
      totalParts,
      percentage:    Math.round(((i + 1) / totalParts) * 100),
      speedMBps:     0,
    });
  }

  // Ghép và download
  const blob = new Blob(chunks, { type: originalType });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href     = url;
  a.download = originalName;
  a.click();
  URL.revokeObjectURL(url);
}
