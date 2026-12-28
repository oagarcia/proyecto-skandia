// @spec src/specs/lib/browser.spec.md
// Solo closeBrowser: getBrowser lanza un proceso real y no tiene tests unitarios.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Browser } from 'puppeteer-core';

vi.mock('puppeteer-core', () => ({ default: { launch: vi.fn() } }));
vi.mock('@sparticuz/chromium', () => ({ default: {} }));

import { closeBrowser } from './browser';

const never = () => new Promise<void>(() => {});

function createFakeBrowser(close: () => Promise<void>, process?: () => unknown) {
    const kill = vi.fn();
    const fake = { close: vi.fn(close), process: vi.fn(process ?? (() => ({ kill }))) };
    return { browser: fake as unknown as Browser, close: fake.close, kill };
}

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    for (const method of ['log', 'warn', 'error'] as const) vi.spyOn(console, method).mockImplementation(() => {});
});
afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

describe('closeBrowser', () => {
    it('should close the browser without killing its process', async () => {
        const { browser, close, kill } = createFakeBrowser(async () => {});
        await expect(closeBrowser(browser)).resolves.toBeUndefined();
        await vi.advanceTimersByTimeAsync(10_000);
        expect(close).toHaveBeenCalledTimes(1);
        expect(kill).not.toHaveBeenCalled();
    });

    it('should kill the process when close fails', async () => {
        const { browser, kill } = createFakeBrowser(async () => { throw new Error('Protocol error'); });
        await expect(closeBrowser(browser)).resolves.toBeUndefined();
        expect(kill.mock.calls).toEqual([['SIGKILL']]);
    });

    it('should kill the process when close does not end in 5 seconds', async () => {
        const { browser, kill } = createFakeBrowser(never);
        const onClosed = vi.fn();
        void closeBrowser(browser).then(onClosed);
        await vi.advanceTimersByTimeAsync(4_900);
        expect(kill).not.toHaveBeenCalled();
        expect(onClosed).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(200);
        expect(kill.mock.calls).toEqual([['SIGKILL']]);
        expect(onClosed).toHaveBeenCalledTimes(1);
    });

    const failing = async () => { throw new Error('Protocol error'); };
    it.each([
        ['close fails and there is no process', failing, () => null],
        ['close hangs and there is no process', never, () => null],
        ['close and kill fail', failing, () => ({ kill: () => { throw new Error('ESRCH'); } })],
        ['close hangs and kill fails', never, () => ({ kill: () => { throw new Error('ESRCH'); } })],
    ])('should resolve when %s', async (_case, close, process) => {
        const onClosed = vi.fn();
        const onError = vi.fn();
        void closeBrowser(createFakeBrowser(close, process).browser).then(onClosed, onError);
        await vi.advanceTimersByTimeAsync(5_100);
        expect(onError).not.toHaveBeenCalled();
        expect(onClosed).toHaveBeenCalledTimes(1);
    });
});
