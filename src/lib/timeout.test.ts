// @spec src/specs/lib/timeout.spec.md
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { TimeoutError, withTimeout } from './timeout';

const never = () => new Promise<string>(() => {});
const flush = () => new Promise(resolve => setImmediate(resolve));

/** Observa una promesa sin esperarla. */
function track<T>(promise: Promise<T>) {
    const state: { value?: T; error?: unknown; settled: boolean } = { settled: false };
    promise.then(
        value => Object.assign(state, { value, settled: true }),
        error => Object.assign(state, { error, settled: true }),
    );
    return state;
}

// setImmediate no se simula: deja avanzar las promesas sin mover el reloj
beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); });
afterEach(() => { vi.useRealTimers(); });

describe('withTimeout', () => {
    it('should resolve with the value of a promise that ends before the limit', async () => {
        const state = track(withTimeout(new Promise(resolve => setTimeout(() => resolve('listo'), 999)), 1_000));
        await vi.advanceTimersByTimeAsync(999);
        expect(state).toEqual({ settled: true, value: 'listo' });
    });

    it('should reject with the same error of a promise that fails before the limit', async () => {
        const error = new Error('original');
        await expect(withTimeout(Promise.reject(error), 1_000)).rejects.toBe(error);
    });

    it('should reject with a TimeoutError when the limit passes', async () => {
        const state = track(withTimeout(never(), 1_000));
        await vi.advanceTimersByTimeAsync(999);
        expect(state.settled).toBe(false);
        await vi.advanceTimersByTimeAsync(1);
        expect(state.error).toBeInstanceOf(TimeoutError);
        expect(state.error).toBeInstanceOf(Error);
    });

    it.each([0, -5])('should reject a pending promise with a TimeoutError when the limit is %i', async ms => {
        const state = track(withTimeout(never(), ms));
        await vi.advanceTimersByTimeAsync(1);
        expect(state.error).toBeInstanceOf(TimeoutError);
    });

    it.each([
        ['resolves', () => Promise.resolve('listo')],
        ['fails', () => Promise.reject(new Error('original'))],
    ])('should not leave an active timer when the promise %s first', async (_case, create) => {
        await withTimeout<string>(create(), 1_000).catch(() => {});
        expect(vi.getTimerCount()).toBe(0);
    });

    it.each([1_000, 0])('should not cause an unhandled rejection when the promise fails after a limit of %i', async ms => {
        const onUnhandled = vi.fn();
        process.on('unhandledRejection', onUnhandled);
        try {
            let fail: (error: Error) => void = () => {};
            const state = track(withTimeout(new Promise((_, reject) => { fail = reject; }), ms));
            await vi.advanceTimersByTimeAsync(ms + 1);
            expect(state.error).toBeInstanceOf(TimeoutError);
            fail(new Error('tarde'));
            for (let i = 0; i < 5; i++) await flush();
            expect(onUnhandled).not.toHaveBeenCalled();
        } finally {
            process.off('unhandledRejection', onUnhandled);
        }
    });
});
