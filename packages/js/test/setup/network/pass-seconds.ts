import { setImmediate as nextTurn } from "node:timers/promises";

import { vi } from "vite-plus/test";

import { isBusy } from "./listen.ts";

const turnsToFinish = 10;

const finishWork = async (turns = turnsToFinish): Promise<void> => {
  if (turns > 0) {
    await nextTurn();

    await finishWork(isBusy() ? turnsToFinish : turns - 1);
  }
};

/** Lets time pass for a client with fake timers. After each second, it waits until the client and its server have received all that the other one sent, and have done their work. One quiet turn of the event loop is enough today, and the other nine are a margin. The server has to come from `listen`. The client has to run in this process, use the `url` of that server and read its answers. Do not clear the mocks of Vitest while a connection opens, because they know the sockets. */
export const passSeconds = async (seconds: number): Promise<void> => {
  if (seconds > 0) {
    await vi.advanceTimersByTimeAsync(1000);

    await finishWork();

    await passSeconds(seconds - 1);
  }
};
