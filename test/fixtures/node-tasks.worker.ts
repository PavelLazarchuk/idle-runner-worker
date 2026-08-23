import { defineWorkerTasks, transfer } from '../../src/node/index';

export const tasks = {
    double: (n: number) => n * 2,

    boom: (message: string) => {
        throw new RangeError(message);
    },

    later: async (n: number) => {
        await new Promise(resolve => setTimeout(resolve, 5));

        return n + 1;
    },

    countSlowly: function* (steps: number) {
        let total = 0;

        for (let index = 0; index < steps; index++) {
            const until = Date.now() + 2;

            while (Date.now() < until) total++;

            yield index;
        }

        return total;
    },

    fill: (buffer: ArrayBuffer) => {
        new Uint8Array(buffer).fill(7);

        return transfer(buffer, [buffer]);
    },

    vanish: () => process.exit(3),
};

defineWorkerTasks(tasks);
