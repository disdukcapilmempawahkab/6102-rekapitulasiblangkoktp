import { EncryptedCredential, SecurityConfig } from '../types/ktp';

export const DEFAULT_SECURITY_CONFIG: SecurityConfig = {
  adminCredential: null,
  petugasGudangCredential: null,
  recoveryCredential: null,
  operatorCredentials: [],
};

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Derives a salted PBKDF2-SHA256 hash using Web Crypto API.
 * Plaintext passwords are never stored.
 */
export async function hashPassword(password: string): Promise<EncryptedCredential> {
  const saltBytes = new Uint8Array(16);
  crypto.getRandomValues(saltBytes);
  const saltHex = bytesToHex(saltBytes);

  const hashHex = await derivePbkdf2Hex(password, saltBytes);
  return {
    salt: saltHex,
    hash: hashHex,
    updatedAt: new Date().toLocaleString('id-ID'),
  };
}

async function derivePbkdf2Hex(password: string, saltBytes: Uint8Array): Promise<string> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );

  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes.buffer as ArrayBuffer,
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );

  return bytesToHex(new Uint8Array(derivedBits));
}

export async function verifyPassword(
  password: string,
  stored: EncryptedCredential | null | undefined
): Promise<boolean> {
  if (!stored || !stored.salt || !stored.hash || !password) return false;
  try {
    const saltBytes = hexToBytes(stored.salt);
    const derivedHex = await derivePbkdf2Hex(password, saltBytes);
    return constantTimeEqualHex(derivedHex, stored.hash);
  } catch {
    return false;
  }
}

export function isValidHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function generateRecoveryCode(): string {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  const chars = Array.from(bytes, (b) => alphabet[b % alphabet.length]);
  return `MEMP-${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}-${chars.slice(8, 12).join('')}`;
}

export function normalizeRecoveryCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}
