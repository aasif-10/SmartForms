/**
 * SmartForm Saver — Local Web Crypto Vault
 *
 * Pure offline PBKDF2 + AES-GCM encryption helpers using the browser's
 * built-in Web Crypto API (`crypto.subtle`). Zero external dependencies
 * and zero network calls.
 */

export const PBKDF2_ITERATIONS = 120_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;

export interface EncryptedVaultPayload {
  v: 1;
  alg: 'AES-GCM';
  kdf: 'PBKDF2';
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
}

export function isEncryptedPayload(value: unknown): value is EncryptedVaultPayload {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const candidate = value as Partial<EncryptedVaultPayload>;
  return (
    candidate.v === 1 &&
    candidate.alg === 'AES-GCM' &&
    candidate.kdf === 'PBKDF2' &&
    typeof candidate.iterations === 'number' &&
    typeof candidate.salt === 'string' &&
    typeof candidate.iv === 'string' &&
    typeof candidate.ciphertext === 'string'
  );
}

export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function fromBase64(encoded: string): Uint8Array {
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function generateRandomBytes(length: number): Uint8Array {
  return globalThis.crypto.getRandomValues(new Uint8Array(length));
}

export function createSalt(): Uint8Array {
  return generateRandomBytes(SALT_BYTES);
}

/**
 * Derive an AES-GCM 256-bit CryptoKey from a user passphrase and salt.
 */
export async function deriveVaultKey(
  passphrase: string,
  salt: Uint8Array,
  iterations = PBKDF2_ITERATIONS,
): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const keyMaterial = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveKey'],
  );

  return globalThis.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: new Uint8Array(salt),
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt'],
  );
}

export async function exportKeyBase64(key: CryptoKey): Promise<string> {
  const raw = await globalThis.crypto.subtle.exportKey('raw', key);
  return toBase64(new Uint8Array(raw));
}

export async function importKeyBase64(encoded: string): Promise<CryptoKey> {
  const raw = fromBase64(encoded);
  return globalThis.crypto.subtle.importKey(
    'raw',
    new Uint8Array(raw),
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptJson<T>(
  data: T,
  key: CryptoKey,
  salt: Uint8Array,
  iterations = PBKDF2_ITERATIONS,
): Promise<EncryptedVaultPayload> {
  const iv = generateRandomBytes(IV_BYTES);
  const encoded = new TextEncoder().encode(JSON.stringify(data));
  const encrypted = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: new Uint8Array(iv) },
    key,
    encoded,
  );

  return {
    v: 1,
    alg: 'AES-GCM',
    kdf: 'PBKDF2',
    iterations,
    salt: toBase64(salt),
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(encrypted)),
  };
}

export async function decryptJson<T>(
  payload: EncryptedVaultPayload,
  keyOrPassphrase: CryptoKey | string,
): Promise<T> {
  const key =
    typeof keyOrPassphrase === 'string'
      ? await deriveVaultKey(
          keyOrPassphrase,
          fromBase64(payload.salt),
          payload.iterations,
        )
      : keyOrPassphrase;

  const iv = fromBase64(payload.iv);
  const ciphertext = fromBase64(payload.ciphertext);

  const decrypted = await globalThis.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: new Uint8Array(iv) },
    key,
    new Uint8Array(ciphertext),
  );

  return JSON.parse(new TextDecoder().decode(decrypted)) as T;
}
