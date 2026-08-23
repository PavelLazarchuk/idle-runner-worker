import { parentPort } from 'node:worker_threads';

import type { WorkerTask, WorkerTasks } from '../shared/types';
import { type TaskHost, type WorkerScope, installTaskHost } from '../worker/task-host';
import { devWarn } from '../shared/dev';
import type { NodeMessagePort } from './types';

function scopeOf(port: NodeMessagePort): WorkerScope {
    return {
        addEventListener(type: 'message' | 'messageerror', listener: (event: never) => void): void {
            if (type === 'message') {
                port.on('message', value =>
                    (listener as unknown as (event: { data: unknown }) => void)({ data: value })
                );

                return;
            }

            port.on('messageerror', () => (listener as unknown as () => void)());
        },
        postMessage(message: unknown, transfer?: Transferable[]): void {
            port.postMessage(message, transfer as readonly unknown[] | undefined);
        },
    } as WorkerScope;
}

let host: TaskHost | null = null;

/**
 * The worker-thread half, for `node:worker_threads` — the same registry as the browser
 * entry, listening on `parentPort` instead of the worker global.
 *
 * ```ts
 * // tasks.worker.js
 * import { defineWorkerTasks } from '@idle-runner/worker/node';
 *
 * export const tasks = { parse: (csv) => parseCsv(csv) };
 *
 * defineWorkerTasks(tasks);
 * ```
 *
 * Called on the main thread — where `parentPort` is `null` — it warns and registers
 * nothing, so the module that defines the tasks stays importable from the code that
 * calls them, which is what gives `push` its types.
 */
export function defineWorkerTasks<T extends Record<keyof T, WorkerTask>>(tasks: T): void {
    if (!parentPort) {
        devWarn('defineWorkerTasks() was called outside a worker thread; no tasks registered');

        return;
    }

    host ??= installTaskHost(scopeOf(parentPort as unknown as NodeMessagePort));
    host.register(tasks as WorkerTasks);
}
