import { scheduler } from "node:timers/promises";

/** Waits for another request, which cannot wake this one directly. */
export const until = async (isTrue: () => boolean): Promise<void> => {
  if (!isTrue()) {
    await scheduler.wait(1);

    await until(isTrue);
  }
};
