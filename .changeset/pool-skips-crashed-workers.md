---
'@idle-runner/worker': patch
---

`createWorkerPool` skips a worker that has crashed for good, so the pool keeps serving on the healthy ones instead of sending every call to the dead one. Calls reject only once every worker has crashed, until `terminate()`. A crashed worker is also terminated right away instead of keeping its thread alive.
