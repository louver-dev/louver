import { scheduler } from "node:timers/promises";

import { Flag, createLouver } from "@louver/js";

import { createMemory, editor } from "#test/setup/memory.ts";

const size = Flag.number("size", { default: 0 });

const until = async (isTrue: () => boolean): Promise<void> => {
  if (!isTrue()) {
    await scheduler.wait(1);

    await until(isTrue);
  }
};

const startShop = () => {
  const { changes, database } = createMemory();
  let calls = 0;
  let saves = 0;
  let isOpen = false;

  const waitBeforeSave = new Map([
    [
      "1",
      async () => {
        await until(() => isOpen);
      },
    ],
    [
      "2",
      async () => {
        await scheduler.wait(200);
      },
    ],
  ]);

  const louver = createLouver({
    database: {
      load: database.load,
      save: async (next, change) => {
        saves += 1;

        await waitBeforeSave.get(change.by)?.();

        return await database.save(next, change);
      },
    },
  });

  return {
    change: async (value: number) => {
      await until(() => calls === value - 1 && saves === Math.min(calls, 1));

      calls = value;

      return {
        saved: louver.as({ ...editor, id: String(value) }).serve(size, value),
      };
    },
    finishFirstSave: () => {
      isOpen = true;
    },
    stored: () => changes.map(({ by }) => by),
  };
};

const shop = startShop();

/** An app on Cloudflare Workers. `?size=1` changes the size. The requests can arrive in any order, but the changes are called in the order 1, 2, 3. The save of 1 only ends after a request with `&finish`, and the save of 2 takes a moment. With `&leave`, the app answers before its change ends, and the platform stops the change. Without `size`, returns the changes that it stored. */
export const worker = {
  fetch: async (request: Request) => {
    const { searchParams } = new URL(request.url);

    if (!searchParams.has("size")) {
      return Response.json(shop.stored());
    }

    const { saved } = await shop.change(Number(searchParams.get("size")));

    if (searchParams.has("finish")) {
      await scheduler.wait(1);

      shop.finishFirstSave();
    }

    await (searchParams.has("leave") ? undefined : saved);

    return new Response();
  },
};
