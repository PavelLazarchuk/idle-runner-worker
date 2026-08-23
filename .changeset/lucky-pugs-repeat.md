---
'@idle-runner/worker': patch
---

Fix calls hanging forever when a `node:worker_threads` thread dies after it has already answered something. The runner assumes a worker that has answered a call survives an uncaught error — true of a Web Worker, not of a Node thread, which is gone after either an `error` or an `exit`. `fromNodeWorker` now marks both reports fatal, so the calls in flight reject with the exit code or the error message whatever the thread served first, instead of waiting for a reply nobody is left to send. Browser behaviour is unchanged.
