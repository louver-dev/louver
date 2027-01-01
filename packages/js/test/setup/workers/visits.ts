import { scheduler } from "node:timers/promises";

import { Flag, createLouver } from "@louver/js";

import { createMemory } from "#test/setup/memory.ts";

const color = Flag.string("color", { default: "grey" });

const startPage = () => {
  const { database } = createMemory();
  let loads = 0;

  const louver = createLouver({
    database: {
      load: async () => {
        loads += 1;

        await scheduler.wait(50);

        return await database.load();
      },
      save: database.save,
    },
    refreshSeconds: 0,
  });

  return async () => {
    await louver.get(color);

    await scheduler.wait(5);

    return loads;
  };
};

const visit = startPage();

/** An app on Cloudflare Workers without `waitUntil`. Its flags are old at each request, and it answers long before a load can end, so the platform stops the load. Returns how many loads there were. */
export const worker = {
  fetch: async () => new Response(String(await visit())),
};
