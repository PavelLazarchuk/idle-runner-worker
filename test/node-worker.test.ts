import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Worker } from 'node:worker_threads';
import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

import { createWorkerPool, createWorkerRunner } from '../src/node/index';
import type { WorkerRunner } from '../src/node/index';
import type { tasks } from './fixtures/node-tasks.worker';

const here = dirname(fileURLToPath(import.meta.url));

let workerUrl: URL;

async function bundleFixture(): Promise<URL> {
    const outfile = join(here, '..', 'node_modules', '.cache', 'node-tasks.worker.mjs');

    await mkdir(dirname(outfile), { recursive: true });
    await build({
        entryPoints: [join(here, 'fixtures', 'node-tasks.worker.ts')],
        outfile,
        bundle: true,
        platform: 'node',
        format: 'esm',
        target: 'node20',
        logLevel: 'silent',
    });

    return pathToFileURL(outfile);
}

const live: WorkerRunner<typeof tasks>[] = [];

function runner(): WorkerRunner<typeof tasks> {
    const created = createWorkerRunner<typeof tasks>(() => new Worker(workerUrl));
    live.push(created);

    return created;
}

beforeAll(async () => {
    workerUrl = await bundleFixture();
}, 30_000);

afterEach(() => {
    while (live.length) live.pop()!.terminate();
});

describe('node worker_threads adapter', () => {
    it('runs a task in a real thread and resolves with its result', async () => {
        await expect(runner().push('double', 21)).resolves.toBe(42);
    });

    it('creates the thread on the first push, not with the runner', async () => {
        let created = 0;
        const lazy = createWorkerRunner<typeof tasks>(() => {
            created++;

            return new Worker(workerUrl);
        });
        live.push(lazy);

        expect(created).toBe(0);

        await lazy.push('double', 1);
        await lazy.push('double', 2);

        expect(created).toBe(1);
    });

    it('awaits an async task and keeps calls in order', async () => {
        const thread = runner();
        const results = await Promise.all([
            thread.push('later', 1),
            thread.push('later', 2),
            thread.push('double', 3),
        ]);

        expect(results).toEqual([2, 3, 6]);
    });

    it('rejects with the error the task threw, name and message intact', async () => {
        await expect(runner().push('boom', 'out of range')).rejects.toMatchObject({
            name: 'RangeError',
            message: 'out of range',
        });
    });

    it('rejects an unknown task name', async () => {
        const thread = runner() as unknown as WorkerRunner;

        await expect(thread.push('missing')).rejects.toThrow(/unknown task "missing"/);
    });

    it('aborts a running generator task through its signal', async () => {
        const thread = runner();
        const controller = new AbortController();
        const call = thread.push('countSlowly', 500, { signal: controller.signal });

        setTimeout(() => controller.abort(), 50);

        await expect(call).rejects.toMatchObject({ name: 'AbortError' });
        expect(thread.size).toBe(0);

        await expect(thread.push('double', 4)).resolves.toBe(8);
    });

    it('transfers a buffer both ways instead of copying it', async () => {
        const buffer = new ArrayBuffer(8);
        const result = await runner().push('fill', buffer, { transfer: [buffer] });

        expect(buffer.byteLength).toBe(0);
        expect([...new Uint8Array(result)]).toEqual([7, 7, 7, 7, 7, 7, 7, 7]);
    });

    it('rejects calls in flight when the thread exits without an error event', async () => {
        const thread = runner();

        await expect(thread.push('vanish')).rejects.toThrow(/exited with code 3/);
    });

    it('rejects calls in flight when a thread that already answered one exits', async () => {
        const thread = runner();

        await expect(thread.push('double', 21)).resolves.toBe(42);
        await expect(thread.push('vanish')).rejects.toThrow(/exited with code 3/);
        expect(thread.size).toBe(0);
    });

    it('spreads calls across a pool and reports one size for all of it', async () => {
        const pool = createWorkerPool<typeof tasks>(() => new Worker(workerUrl), { size: 3 });
        live.push(pool);

        const calls = [pool.push('later', 1), pool.push('later', 2), pool.push('later', 3)];

        expect(pool.size).toBe(3);
        await expect(Promise.all(calls)).resolves.toEqual([2, 3, 4]);
        expect(pool.size).toBe(0);
    });

    it('terminate() rejects what is queued and lets the next push start a new thread', async () => {
        const thread = runner();
        const call = thread.push('countSlowly', 500);

        thread.terminate();

        await expect(call).rejects.toMatchObject({ name: 'AbortError' });
        await expect(thread.push('double', 5)).resolves.toBe(10);
    });
});
