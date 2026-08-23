import { availableParallelism } from 'node:os';

import { createWorkerRunner as createBrowserWorkerRunner } from '../main/worker-runner';
import { createWorkerPool as createBrowserWorkerPool } from '../main/worker-pool';
import type {
    AnyWorkerTask,
    WorkerPoolOptions,
    WorkerRunner,
    WorkerRunnerOptions,
    WorkerTasks,
} from '../shared/types';
import { fromNodeWorker } from './from-node-worker';
import type { NodeWorkerLike } from './types';

const MAX_DEFAULT_SIZE = 4;

function defaultSize(): number {
    return Math.max(1, Math.min(MAX_DEFAULT_SIZE, availableParallelism() - 1));
}

/**
 * `createWorkerRunner` for `node:worker_threads` — same runner, same protocol, same
 * `push(name, payload)`, with a factory that returns a Node worker instead of a
 * `Worker`.
 *
 * ```ts
 * import { Worker } from 'node:worker_threads';
 * import { createWorkerRunner } from '@idle-runner/worker/node';
 * import type { tasks } from './tasks.worker.js';
 *
 * const runner = createWorkerRunner<typeof tasks>(
 *     () => new Worker(new URL('./tasks.worker.js', import.meta.url))
 * );
 *
 * const rows = await runner.push('parse', csv);
 * ```
 *
 * The thread is created on the first `push`, as in the browser, and a Node thread
 * keeps the process alive while it exists — call `terminate()` when the work is done,
 * or `unref()` the worker inside the factory if it should never hold the process open.
 */
export function createWorkerRunner<T extends Record<keyof T, AnyWorkerTask> = WorkerTasks>(
    factory: () => NodeWorkerLike,
    options: WorkerRunnerOptions = {}
): WorkerRunner<T> {
    return createBrowserWorkerRunner<T>(() => fromNodeWorker(factory()), options);
}

/**
 * `createWorkerPool` for `node:worker_threads`. Defaults to one thread per core minus
 * one, capped at four — read from `os.availableParallelism()`, which respects the
 * CPU quota a container was given, rather than from `navigator.hardwareConcurrency`.
 */
export function createWorkerPool<T extends Record<keyof T, AnyWorkerTask> = WorkerTasks>(
    factory: () => NodeWorkerLike,
    options: WorkerPoolOptions = {}
): WorkerRunner<T> {
    return createBrowserWorkerPool<T>(() => fromNodeWorker(factory()), {
        ...options,
        size: options.size ?? defaultSize(),
    });
}

export { defineWorkerTasks } from './define-tasks';
export { fromNodeWorker } from './from-node-worker';
export { transfer } from '../worker/transfer';
export type { NodeMessagePort, NodeWorkerLike } from './types';
export type {
    WorkerPoolOptions,
    WorkerPushOptions,
    WorkerResult,
    WorkerRunner,
    WorkerRunnerOptions,
    WorkerTask,
    WorkerTasks,
} from '../shared/types';
