---
'@idle-runner/worker': minor
---

The same API on the server: a `node:worker_threads` entry.

- New subpath `@idle-runner/worker/node` exporting `createWorkerRunner`, `createWorkerPool`, `defineWorkerTasks`, `transfer` and the `fromNodeWorker` adapter. Same protocol, same `push(name, payload)`, same cancellation and transferables — only the two ends differ: a factory that returns a Node `Worker`, and a task host that listens on `parentPort` instead of the worker global.
- An `exit` that no `error` preceded — `process.exit()` in the worker, an OOM kill, a native crash — is reported as a worker failure with the exit code, so calls in flight reject instead of waiting forever for a reply that is never coming. A browser worker cannot fail that way; a Node thread can. Exits caused by `terminate()` are not reported, because the runner detaches its listeners first.
- `createWorkerPool` on Node sizes itself from `os.availableParallelism()`, which respects a container's CPU quota, rather than `navigator.hardwareConcurrency`.
- The browser entry is unchanged and still free of Node builtins: `node:worker_threads` and `node:os` are imported only from the new entry.
