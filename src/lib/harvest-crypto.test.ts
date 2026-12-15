// @spec src/specs/lib/harvest-crypto.spec.md
import { randomBytes } from 'node:crypto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { decryptJson, encryptJson, hasValidEncryptionKey } from './harvest-crypto';

const OWNER = 'owner@example.com';
const setKey = (value = randomBytes(32).toString('base64')) => vi.stubEnv('HARVEST_ENCRYPTION_KEY', value);

beforeEach(() => setKey());
afterEach(() => vi.unstubAllEnvs());

describe('harvest-crypto', () => {
    it('should round-trip without exposing the content', () => {
        const value = { contracts: [{ alias: 'Pensión ñ', units: 123.456 }] };
        const payload = encryptJson(value, OWNER);
        expect(payload).not.toContain('123.456');
        expect(Buffer.from(payload.split('.')[2], 'base64url').toString()).not.toContain('units');
        expect(decryptJson(payload, OWNER)).toEqual(value);
    });

    it('should produce a different payload every time', () => {
        expect(encryptJson({ a: 1 }, OWNER)).not.toBe(encryptJson({ a: 1 }, OWNER));
    });

    it('should reject tampering, another key or another owner', () => {
        const payload = encryptJson({ a: 1 }, OWNER);
        const [version, iv, data] = payload.split('.');
        const bytes = Buffer.from(data, 'base64url');
        bytes[0] ^= 1;
        expect(() => decryptJson([version, iv, bytes.toString('base64url')].join('.'), OWNER)).toThrow();
        expect(() => decryptJson([version, iv, data.slice(0, 8)].join('.'), OWNER)).toThrow();
        expect(() => decryptJson('garbage', OWNER)).toThrow();
        expect(() => decryptJson(payload, 'other@example.com')).toThrow();
        setKey();
        expect(() => decryptJson(payload, OWNER)).toThrow();
    });

    it('should refuse missing or short keys', () => {
        expect(hasValidEncryptionKey()).toBe(true);
        for (const key of ['', 'corta', randomBytes(16).toString('base64')]) {
            setKey(key);
            expect(hasValidEncryptionKey()).toBe(false);
            expect(() => encryptJson({ a: 1 }, OWNER)).toThrow();
        }
    });
});
