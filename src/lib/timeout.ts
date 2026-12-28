export class TimeoutError extends Error {
    constructor(ms: number) {
        super(`Timed out after ${ms} ms`);
        this.name = 'TimeoutError';
    }
}

/** Stops waiting after `ms`. It does not cancel the operation: the caller frees its resources. */
export async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new TimeoutError(ms)), Math.max(ms, 0));
    });
    try {
        // race() also handles a late rejection of `promise`
        return await Promise.race([promise, timeout]);
    } finally {
        clearTimeout(timer);
    }
}
