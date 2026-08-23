/* eslint-disable @typescript-eslint/no-explicit-any */

export interface NodeMessagePort {
    postMessage(value: any, transferList?: readonly any[]): void;
    on(event: string, listener: (...args: any[]) => void): unknown;
    off(event: string, listener: (...args: any[]) => void): unknown;
}

/* eslint-enable @typescript-eslint/no-explicit-any */

export interface NodeWorkerLike extends NodeMessagePort {
    terminate(): unknown;
}
