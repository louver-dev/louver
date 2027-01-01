import { createLouver } from "@louver/js";

import { color } from "./any-client.ts";
import { createClock, savedColor } from "./database.ts";
import { createMemory, editor } from "./memory.ts";

/** Makes these changes in one process, on fake time. `pause` is the time after the call before, and `saveTakes` the time of each `save`, both in seconds. `stored` has the index of each stored change, in the order of the database. `storable` has the ones that the database accepts, in the order of the calls. */
export const makeChanges = async (
  calls: readonly {
    readonly isStored: boolean;
    readonly pause: number;
    readonly saveTakes: number;
  }[]
) => {
  const { changes, database } = createMemory(savedColor("red"));
  const { runUntil, wait } = createClock(1);

  const louver = createLouver({
    database: {
      load: database.load,
      save: async (next, change) => {
        const call = calls[Number(change.by)];

        await wait(call?.saveTakes ?? 0);

        return call?.isStored === true && (await database.save(next, change));
      },
    },
  });

  const make = async (index: number, calledAt: number) => {
    await wait(calledAt);

    await Promise.allSettled([
      louver.as({ ...editor, id: `${index}` }).serve(color, `color-${index}`),
    ]);

    ended += 1;
  };

  let calledAt = 0;
  let ended = 0;

  for (const [index, { pause }] of calls.entries()) {
    calledAt += pause;

    void make(index, calledAt);
  }

  await runUntil(() => ended === calls.length);

  return {
    storable: calls.flatMap(({ isStored }, index) => (isStored ? [index] : [])),
    stored: changes.map(({ by }) => Number(by)),
  };
};
