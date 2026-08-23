import type { NodeWorkerLike } from './types';

type DomListener = (event: never) => void;

interface Bridge {
    _event: string;
    _listener: (...args: unknown[]) => void;
}

/**
 * Wraps a `node:worker_threads` worker in the `Worker` interface the rest of this
 * package speaks — `addEventListener`, `MessageEvent`-shaped payloads, `terminate()`
 * — so one implementation of the call protocol serves both realms.
 *
 * ```ts
 * import { Worker } from 'node:worker_threads';
 *
 * const runner = createWorkerRunner(() => fromNodeWorker(new Worker(url)));
 * ```
 *
 * The interesting part is `'exit'`. A browser worker cannot vanish without an `error`
 * event, but a Node thread can — `process.exit()` inside the worker, an OOM kill, a
 * native crash — and every call in flight would otherwise wait forever for a reply
 * that is never coming. An exit that no `'error'` preceded is reported as a worker
 * failure, so those calls reject like any other crash. Exits caused by a `terminate()`
 * from the runner are not: the runner detaches its listeners before terminating.
 *
 * Both reports are marked fatal, which is what tells the runner the thread is gone for
 * good. A browser worker outlives an uncaught error, so the runner keeps the calls in
 * flight waiting once that worker has answered anything at all; a Node thread does not
 * outlive one, and those calls have to reject however long the thread ran first.
 */
export function fromNodeWorker(worker: NodeWorkerLike): Worker {
    const bridges = new Map<string, Map<DomListener, Bridge[]>>();
    let errored = false;

    const track = (type: string, listener: DomListener, bridge: Bridge): void => {
        let byListener = bridges.get(type);

        if (!byListener) bridges.set(type, (byListener = new Map()));

        const existing = byListener.get(listener);

        if (existing) existing.push(bridge);
        else byListener.set(listener, [bridge]);

        worker.on(bridge._event, bridge._listener);
    };

    const adapter = {
        addEventListener(type: string, listener: DomListener): void {
            if (type === 'message') {
                track(type, listener, {
                    _event: 'message',
                    _listener: value =>
                        (listener as (event: { data: unknown }) => void)({ data: value }),
                });

                return;
            }

            if (type === 'messageerror') {
                track(type, listener, {
                    _event: 'messageerror',
                    _listener: () => (listener as () => void)(),
                });

                return;
            }

            if (type !== 'error') return;

            const report = (message: string) =>
                (listener as (event: { message: string; fatal: boolean }) => void)({
                    message,
                    fatal: true,
                });

            track(type, listener, {
                _event: 'error',
                _listener: error => {
                    errored = true;
                    report((error as Error | null)?.message ?? String(error));
                },
            });
            track(type, listener, {
                _event: 'exit',
                _listener: code => {
                    if (errored) return;

                    report(`the worker thread exited with code ${String(code)}`);
                },
            });
        },
        removeEventListener(type: string, listener: DomListener): void {
            const byListener = bridges.get(type);
            const attached = byListener?.get(listener);

            if (!attached) return;

            byListener!.delete(listener);

            for (const bridge of attached) worker.off(bridge._event, bridge._listener);
        },
        postMessage(message: unknown, transfer?: Transferable[]): void {
            worker.postMessage(message, transfer as readonly unknown[] | undefined);
        },
        terminate(): void {
            void Promise.resolve(worker.terminate()).catch(() => undefined);
        },
    };

    return adapter as unknown as Worker;
}
