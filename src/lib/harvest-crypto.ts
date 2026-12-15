import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const VERSION = 'v1';
const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;

const readKey = () => Buffer.from(process.env.HARVEST_ENCRYPTION_KEY ?? '', 'base64');

export const hasValidEncryptionKey = () => readKey().length === KEY_BYTES;

function getKey(): Buffer {
  const key = readKey();
  if (key.length !== KEY_BYTES) throw new Error('HARVEST_ENCRYPTION_KEY must be 32 bytes in base64');
  return key;
}

// 🛡️ SENTINEL: AES-GCM detects any change to the payload. The owner is authenticated too,
// so a row copied to another user cannot be decrypted.
export function encryptJson(value: unknown, owner: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, getKey(), iv, { authTagLength: TAG_BYTES }).setAAD(Buffer.from(owner));
  const data = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final(), cipher.getAuthTag()]);
  return [VERSION, iv.toString('base64url'), data.toString('base64url')].join('.');
}

export function decryptJson(payload: string, owner: string): unknown {
  const [version, ivText, dataText] = payload.split('.');
  if (version !== VERSION || !ivText || !dataText) throw new Error('Unknown payload format');
  const data = Buffer.from(dataText, 'base64url');
  if (data.length < TAG_BYTES) throw new Error('Payload too short');

  const decipher = createDecipheriv(ALGORITHM, getKey(), Buffer.from(ivText, 'base64url'), { authTagLength: TAG_BYTES })
    .setAAD(Buffer.from(owner))
    .setAuthTag(data.subarray(-TAG_BYTES));
  return JSON.parse(Buffer.concat([decipher.update(data.subarray(0, -TAG_BYTES)), decipher.final()]).toString('utf8'));
}
