import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, SECRET_KEY_FILE } from './config';

/**
 * Provider API keys are encrypted at rest with AES-256-GCM before they are
 * written to SQLite. The encryption key comes from FOUAD_SECRET_KEY (hex or any
 * passphrase >= 32 chars) or is generated once and stored in data/.secret-key.
 */
let cachedKey: Buffer | null = null;

function getKey(): Buffer {
  if (cachedKey) return cachedKey;
  const env = process.env.FOUAD_SECRET_KEY;
  if (env && /^[0-9a-f]{64}$/i.test(env)) {
    cachedKey = Buffer.from(env, 'hex');
  } else if (env && env.length >= 32) {
    cachedKey = crypto.createHash('sha256').update(env).digest();
  } else {
    fs.mkdirSync(path.dirname(SECRET_KEY_FILE), { recursive: true });
    if (fs.existsSync(SECRET_KEY_FILE)) {
      cachedKey = Buffer.from(fs.readFileSync(SECRET_KEY_FILE, 'utf8').trim(), 'hex');
    } else {
      cachedKey = crypto.randomBytes(32);
      fs.writeFileSync(SECRET_KEY_FILE, cachedKey.toString('hex') + '\n', { mode: 0o600 });
    }
  }
  return cachedKey;
}

export function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getKey(), iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ['v1', iv.toString('base64'), enc.toString('base64'), tag.toString('base64')].join(':');
}

export function decryptSecret(payload: string | null | undefined): string | null {
  if (!payload) return null;
  try {
    const [version, iv, data, tag] = payload.split(':');
    if (version !== 'v1' || !iv || !data || !tag) return null;
    const decipher = crypto.createDecipheriv('aes-256-gcm', getKey(), Buffer.from(iv, 'base64'));
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

/** Safe to send to the client: never reveals more than the last 4 characters. */
export function maskSecret(secret: string | null | undefined): string {
  if (!secret) return '';
  return secret.length <= 4 ? '••••' : `••••••••${secret.slice(-4)}`;
}
