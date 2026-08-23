import { describe, expect, it, vi } from 'vitest';
import { createWorkerRunner, fromNodeWorker } from '../src/node/index';
import type { NodeWorkerLike } from '../src/node/index';

type Listener = (...args: unknown[]) => void;

class FakeNodeWorker implements NodeWorkerLike {
    readonly posted: { value: unknown; transferList: readonly unknown[] | undefined }[] = [];
    terminated = 0;

    private readonly listeners = new Map<string, Set<Listener>>();

    postMessage(value: unknown, transferList?: readonly unknown[]): void {
        this.posted.push({ value, transferList });
    }

    on(event: string, listener: Listener): this {
        let bucket = this.listeners.get(event);

        if (!bucket) this.listeners.set(event, (bucket = new Set()));

        bucket.add(listener);

        return this;
    }

    off(event: string, listener: Listener): this {
        this.listeners.get(event)?.delete(listener);

        return this;
    }

    terminate(): Promise<number> {
        this.terminated++;

        return Promise.resolve(0);
    }

    emit(event: string, ...args: unknown[]): void {
        for (const listener of [...(this.listeners.get(event) ?? [])]) listener(...args);
    }

    count(event: string): number {
        return this.listeners.get(event)?.size ?? 0;
    }

    get messages(): Record<string, unknown>[] {
        return this.posted.map(entry => entry.value as Record<string, unknown>);
    }
}

describe('fromNodeWorker', () => {
    it('delivers a message as an event with a data property', () => {
        const node = new FakeNodeWorker();
        const worker = fromNodeWorker(node);
        const seen: unknown[] = [];

        worker.addEventListener('message', event => seen.push((event as MessageEvent).data));
        node.emit('message', { id: 1, ok: true, value: 'done' });

        expect(seen).toEqual([{ id: 1, ok: true, value: 'done' }]);
    });

    it('reports a thread error with the error message', () => {
        const node = new FakeNodeWorker();
        const worker = fromNodeWorker(node);
        const seen: string[] = [];

        worker.addEventListener('error', event => seen.push((event as ErrorEvent).message));
        node.emit('error', new Error('worker blew up'));

        expect(seen).toEqual(['worker blew up']);
    });

    it('reports an exit that no error preceded — the hang a browser worker cannot have', () => {
        const node = new FakeNodeWorker();
        const worker = fromNodeWorker(node);
        const seen: string[] = [];

        worker.addEventListener('error', event => seen.push((event as ErrorEvent).message));
        node.emit('exit', 3);

        expect(seen).toEqual(['the worker thread exited with code 3']);
    });

    it('stays quiet on the exit that follows an error it already reported', () => {
        const node = new FakeNodeWorker();
        const worker = fromNodeWorker(node);
        const seen: string[] = [];

        worker.addEventListener('error', event => seen.push((event as ErrorEvent).message));
        node.emit('error', new Error('worker blew up'));
        node.emit('exit', 1);

        expect(seen).toEqual(['worker blew up']);
    });

    it('detaches both the error and the exit bridge when the listener goes', () => {
        const node = new FakeNodeWorker();
        const worker = fromNodeWorker(node);
        const listener = vi.fn();

        worker.addEventListener('error', listener);
        expect(node.count('error')).toBe(1);
        expect(node.count('exit')).toBe(1);

        worker.removeEventListener('error', listener);
        expect(node.count('error')).toBe(0);
        expect(node.count('exit')).toBe(0);

        node.emit('exit', 1);
        expect(listener).not.toHaveBeenCalled();
    });

    it('marks what it reports fatal — a Node thread does not outlive its error', () => {
        const node = new FakeNodeWorker();
        const worker = fromNodeWorker(node);
        const seen: unknown[] = [];

        worker.addEventListener('error', event => seen.push(event));
        node.emit('exit', 3);

        expect(seen).toEqual([{ message: 'the worker thread exited with code 3', fatal: true }]);
    });

    it('forwards the transfer list and terminates the thread underneath', () => {
        const node = new FakeNodeWorker();
        const worker = fromNodeWorker(node);
        const buffer = new ArrayBuffer(8);

        worker.postMessage({ id: 1, name: 'fill' }, [buffer]);
        worker.terminate();

        expect(node.posted[0]!.transferList).toEqual([buffer]);
        expect(node.terminated).toBe(1);
    });
});

describe('createWorkerRunner over node:worker_threads', () => {
    it('speaks the same protocol as the browser runner', async () => {
        const node = new FakeNodeWorker();
        const runner = createWorkerRunner(() => node);
        const call = runner.push('double', 21);

        expect(node.messages[0]).toMatchObject({ name: 'double', payload: 21 });

        node.emit('message', { id: node.messages[0]!.id, ok: true, value: 42 });

        await expect(call).resolves.toBe(42);
    });

    it('rejects a call in flight when the thread exits under it', async () => {
        const node = new FakeNodeWorker();
        const runner = createWorkerRunner(() => node);
        const call = runner.push('double', 21);

        node.emit('exit', 3);

        await expect(call).rejects.toThrow(/exited with code 3/);
        expect(runner.size).toBe(0);
    });

    it('rejects a call in flight when the thread exits after answering an earlier one', async () => {
        const node = new FakeNodeWorker();
        const runner = createWorkerRunner(() => node);
        const answered = runner.push('double', 21);

        node.emit('message', { id: node.messages[0]!.id, ok: true, value: 42 });
        await expect(answered).resolves.toBe(42);

        const call = runner.push('double', 21);
        node.emit('exit', 3);

        await expect(call).rejects.toThrow(/exited with code 3/);
        expect(runner.size).toBe(0);
    });

    it('rejects a call in flight when the thread errors after answering an earlier one', async () => {
        const node = new FakeNodeWorker();
        const runner = createWorkerRunner(() => node);
        const answered = runner.push('double', 21);

        node.emit('message', { id: node.messages[0]!.id, ok: true, value: 42 });
        await expect(answered).resolves.toBe(42);

        const call = runner.push('double', 21);
        node.emit('error', new Error('worker blew up'));

        await expect(call).rejects.toThrow(/worker blew up/);
    });

    it('starts a fresh thread after a fatal exit when autoRestart is on', async () => {
        const threads: FakeNodeWorker[] = [];
        const runner = createWorkerRunner(
            () => {
                const created = new FakeNodeWorker();
                threads.push(created);

                return created;
            },
            { autoRestart: true }
        );

        const answered = runner.push('double', 21);
        threads[0]!.emit('message', { id: threads[0]!.messages[0]!.id, ok: true, value: 42 });
        await expect(answered).resolves.toBe(42);

        const lost = runner.push('double', 1);
        threads[0]!.emit('exit', 3);
        await expect(lost).rejects.toThrow(/exited with code 3/);

        const next = runner.push('double', 2);
        expect(threads).toHaveLength(2);

        threads[1]!.emit('message', { id: threads[1]!.messages[0]!.id, ok: true, value: 4 });
        await expect(next).resolves.toBe(4);
    });
});
