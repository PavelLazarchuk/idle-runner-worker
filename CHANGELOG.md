# @idle-runner/worker

## 1.2.3

### Patch Changes

- 87fe21a: The development toolchain moves to Vitest 5, tsup 9, size-limit 14 and Changesets 3, with minor updates across ESLint, Prettier and typescript-eslint. TypeScript stays on 6.0 because typescript-eslint does not support 6.1 and later yet.
  
  npm audit reports no vulnerabilities.

## 1.2.2

### Patch Changes

- 99b3375: `createWorkerPool` skips a worker that has crashed for good, so the pool keeps serving on the healthy ones instead of sending every call to the dead one. Calls reject only once every worker has crashed, until `terminate()`. A crashed worker is also terminated right away instead of keeping its thread alive.

## 1.2.1

### Patch Changes

- 9443437: Fix calls hanging forever when a `node:worker_threads` thread dies after it has already answered something. The runner assumes a worker that has answered a call survives an uncaught error — true of a Web Worker, not of a Node thread, which is gone after either an `error` or an `exit`. `fromNodeWorker` now marks both reports fatal, so the calls in flight reject with the exit code or the error message whatever the thread served first, instead of waiting for a reply nobody is left to send. Browser behaviour is unchanged.

## 1.2.0

### Minor Changes

- 602e7c2: The same API on the server: a `node:worker_threads` entry.

    - New subpath `@idle-runner/worker/node` exporting `createWorkerRunner`, `createWorkerPool`, `defineWorkerTasks`, `transfer` and the `fromNodeWorker` adapter. Same protocol, same `push(name, payload)`, same cancellation and transferables — only the two ends differ: a factory that returns a Node `Worker`, and a task host that listens on `parentPort` instead of the worker global.
    - An `exit` that no `error` preceded — `process.exit()` in the worker, an OOM kill, a native crash — is reported as a worker failure with the exit code, so calls in flight reject instead of waiting forever for a reply that is never coming. A browser worker cannot fail that way; a Node thread can. Exits caused by `terminate()` are not reported, because the runner detaches its listeners first.
    - `createWorkerPool` on Node sizes itself from `os.availableParallelism()`, which respects a container's CPU quota, rather than `navigator.hardwareConcurrency`.
    - The browser entry is unchanged and still free of Node builtins: `node:worker_threads` and `node:os` are imported only from the new entry.

## 1.1.1

### Patch Changes

- 1f91dd3: Keep the original failure as `cause` when a payload cannot be sent, and document two defaults that the README stated more confidently than the code did.

    - A `push` whose payload fails to clone rejects with the same explanatory message as before, now carrying the platform's own error — usually a `DataCloneError` naming the value it choked on — as `cause`.
    - The pool's `size` default is `hardwareConcurrency - 1` capped at 4, and 2 where `navigator.hardwareConcurrency` is not reported; the fallback was undocumented.
    - "Outside a worker realm" now says which realm is meant: a Web Worker global. Node's `worker_threads` communicates over `parentPort`, so `defineWorkerTasks()` there warns and registers nothing.

## 1.1.0

### Minor Changes

- 5861ed7: Worker pooling and automatic restart after a crash.

    - New `createWorkerPool(factory, options?)`: several workers behind the same `WorkerRunner` interface, each call routed to the least busy one, workers still created lazily. `size` defaults to `hardwareConcurrency - 1`, capped at 4.
    - `createWorkerRunner` accepts `autoRestart` (and `maxRestarts`, default 3): a worker that dies before it ever answers is terminated and replaced on the next push, instead of parking the runner as crashed. Calls in flight still reject and nothing is retried automatically.

## 1.0.2

### Patch Changes

- 1908ca3: Add a `size-limit` budget and enforce it in CI. `npm run size` measures the built ESM and CJS bundles (minified + brotli) and fails if they exceed the limits in `.size-limit.json` — currently 2.5 kB for the full entry point, plus separate entries for the main-thread half (`createWorkerRunner`) and the worker half (`defineWorkerTasks`, `transfer`), since neither side should ever pull in the other. Tooling only; the published bundle is unchanged.

## 1.0.1

### Patch Changes

- d5cf3a7: Remove the "Not in v1" section from the README. The scope decisions it described — no worker pool, no priorities, no automatic restart after a crash, no `timeout` — still stand; they just don't need a dedicated section to remain true.

## 1.0.0

### Major Changes

- Initial release.
- TypeScript support.
- Documentation.
