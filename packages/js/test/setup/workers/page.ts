import { scheduler } from "node:timers/promises";

import { Flag, createLouver } from "@louver/js";

import { createMemory } from "#test/setup/memory.ts";

import { until } from "./until.ts";

const color = Flag.string("color", { default: "grey" });

const admin = { id: "1", role: "admin" } as const;

const startPage = () => {
  const { database } = createMemory();
  const elsewhere = createLouver({ database }).as(admin);
  let isSlow = false;
  let loadTakes = 0;
  let loads = 0;
  let waiting = 0;

  const louver = createLouver({
    database: {
      load: async () => {
        loads += 1;

        if (isSlow) {
          isSlow = false;

          await scheduler.wait(60_000);
        }

        if (loadTakes > 0) {
          await scheduler.wait(loadTakes);
        }

        return await database.load();
      },
      save: database.save,
    },
    refreshSeconds: 1,
  });

  const joinLoad = async <Answer>(answer: () => Promise<Answer>) => {
    await until(() => loads > 0);

    const joined = answer();

    waiting += 1;

    return await joined;
  };

  const routes = new Map([
    [
      "/create",
      async () => {
        await elsewhere.serve(color, "red");

        await elsewhere.changeFlag(color, (flag) => ({
          ...flag,
          clientSide: true,
        }));

        return await elsewhere.createSdkKey({ kind: "client", name: "Web" });
      },
    ],
    ["/get", async () => await joinLoad(async () => await louver.get(color))],
    [
      "/refresh",
      async () =>
        await joinLoad(async () => {
          await louver.refresh();

          return await louver.get(color);
        }),
    ],
    [
      "/leave",
      async ({ searchParams }: Readonly<URL>) => {
        isSlow = true;

        loadTakes = Number(searchParams.get("next"));

        void louver.refresh();

        await until(() => waiting === Number(searchParams.get("others")));

        return "left";
      },
    ],
    [
      "/serve",
      async ({ searchParams }: Readonly<URL>) => {
        const people = searchParams.has("elsewhere")
          ? elsewhere
          : louver.as(admin);

        await people.serve(color, String(searchParams.get("color")), {
          replace: true,
        });

        return "served";
      },
    ],
    ["/loads", async () => await Promise.resolve(String(loads))],
  ]);

  return { louver, routes };
};

const { louver, routes } = startPage();

/**
 * An app on Cloudflare Workers with the flag "color". `handler` answers all paths that are not here:
 *
 * - `/create` saves the flag with the value "red", and returns an SDK key.
 * - `/leave?others=3` starts a very slow load, and answers when that many requests wait for it. The platform then stops the load. With `&next=30`, all loads after it take 30 milliseconds.
 * - `/get` and `/refresh` wait until there is a load, join it, and return the value.
 * - `/serve?color=blue` changes the value. With `&elsewhere`, another process does it.
 * - `/loads` returns how many loads there were.
 */
export const worker = {
  fetch: async (request: Request) => {
    const url = new URL(request.url);
    const route = routes.get(url.pathname);

    return route === undefined
      ? await louver.handler(request)
      : new Response(await route(url));
  },
};
