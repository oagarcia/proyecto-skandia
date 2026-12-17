// @spec src/specs/lib/auth.spec.md
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('next-auth', () => ({ getServerSession: vi.fn() }));

import { getServerSession } from 'next-auth';
import { authOptions, getAuthorizedEmail, getOwnerEmail, isAllowedEmail } from './auth';

beforeEach(() => vi.stubEnv('HARVEST_ALLOWED_EMAIL', ' Owner@Example.com '));
afterEach(() => vi.unstubAllEnvs());

describe('isAllowedEmail', () => {
    it('should allow only the configured email', () => {
        expect(isAllowedEmail('owner@example.com')).toBe(true);
        expect(isAllowedEmail('OWNER@example.com ')).toBe(true);
        for (const email of ['other@example.com', 'owner@example.com.evil.com', '', null, undefined, 5]) {
            expect(isAllowedEmail(email)).toBe(false);
        }
    });

    it('should reject everyone when no email is configured', () => {
        for (const value of ['', '  ', undefined]) {
            vi.stubEnv('HARVEST_ALLOWED_EMAIL', value);
            expect(isAllowedEmail('owner@example.com')).toBe(false);
            expect(isAllowedEmail('')).toBe(false);
            expect(isAllowedEmail(undefined)).toBe(false);
        }
    });
});

describe('getOwnerEmail', () => {
    it('should return the normalized owner or null', () => {
        expect(getOwnerEmail()).toBe('owner@example.com');
        vi.stubEnv('HARVEST_ALLOWED_EMAIL', ' ');
        expect(getOwnerEmail()).toBeNull();
    });
});

describe('signIn callback', () => {
    it('should require a verified Google email to sign in', async () => {
        const signIn = (profile: unknown) => authOptions.callbacks!.signIn!({ profile } as never);
        expect(await signIn({ email: 'owner@example.com', email_verified: true })).toBe(true);
        expect(await signIn({ email: 'owner@example.com', email_verified: false })).toBe(false);
        expect(await signIn({ email: 'owner@example.com' })).toBe(false);
        expect(await signIn({ email: 'other@example.com', email_verified: true })).toBe(false);
        expect(await signIn(undefined)).toBe(false);
    });
});

describe('pages', () => {
    it('should send sign-in and its errors to a section that shows them', () => {
        expect(authOptions.pages).toEqual({ signIn: '/asegurar-ganancias', error: '/asegurar-ganancias' });
    });
});

describe('getAuthorizedEmail', () => {
    it('should re-check the allowed email on every request', async () => {
        vi.mocked(getServerSession).mockResolvedValue({ user: { email: 'Owner@example.com' } });
        expect(await getAuthorizedEmail()).toBe('owner@example.com');
        vi.stubEnv('HARVEST_ALLOWED_EMAIL', 'new@example.com');
        expect(await getAuthorizedEmail()).toBeNull();
        vi.mocked(getServerSession).mockResolvedValue(null);
        expect(await getAuthorizedEmail()).toBeNull();
    });
});
