import { Flag } from "@louver/js";
import type { Louver } from "@louver/js";
import { describe, expect, it, vi } from "vite-plus/test";

import { color } from "#test/setup/any-client.ts";
import { createClock, passTime, useFakeTime } from "#test/setup/database.ts";
import {
  askForFlags,
  askForRules,
  eventWith,
  eventsOf,
  openShop,
} from "#test/setup/handler/shop.ts";

const checkout = Flag.boolean("checkout");

const news = eventWith({ flags: { color: "grey" }, removed: [] });

const waitForNews = async (louver: Louver, sdkKey: string) => {
  const events = eventsOf(await askForFlags(louver, sdkKey));

  await events.next();

  return { later: events.next(), leave: events.leave };
};

const startSlowly = async (
  { startOther }: Pick<Awaited<ReturnType<typeof openShop>>, "startOther">,
  {
    loadTakes,
    refreshSeconds,
  }: Readonly<Record<"loadTakes" | "refreshSeconds", number>>
) => {
  const { runFor, wait } = createClock(0.01);

  const louver = startOther({
    beforeLoad: async () => {
      await wait(loadTakes);
    },
    refreshSeconds,
  });

  const first = louver.get(checkout);

  await runFor(loadTakes + 0.01);

  await first;

  return { louver, runFor };
};

describe("the connections of a process", () => {
  it("find the changes of other processes, and stop when nobody is left", async () => {
    useFakeTime();

    const { client, loads, people, startOther } = await openShop();

    const other = startOther();

    const one = await waitForNews(other, client);

    const two = await waitForNews(other, client);

    await people.changeFlag(color, (flag) => ({ ...flag, clientSide: true }));

    await passTime(5);

    await expect(Promise.all([one.later, two.later])).resolves.toStrictEqual([
      news,
      news,
    ]);

    const last = await waitForNews(other, client);

    await Promise.all([one.leave(), two.leave(), last.leave()]);

    await expect(last.later).resolves.toBe("the end");

    expect(vi.getTimerCount()).toBe(0);

    await passTime(60);

    expect(loads()).toBe(2);
  });

  it.each([
    { loadTakes: 0.01, most: 10, refreshSeconds: 0 },
    { loadTakes: 4, most: 2, refreshSeconds: 5 },
  ])(
    "share the loads with `refreshSeconds: $refreshSeconds` if each takes $loadTakes seconds",
    async ({ loadTakes, most, refreshSeconds }) => {
      useFakeTime();

      const shop = await openShop();

      const { louver, runFor } = await startSlowly(shop, {
        loadTakes,
        refreshSeconds,
      });

      const one = await waitForNews(louver, shop.client);

      await runFor(0.3);

      const two = await waitForNews(louver, shop.client);

      await runFor(0.3);

      const three = await waitForNews(louver, shop.client);

      const before = shop.loads();

      await runFor(10);

      expect(shop.loads() - before).toBeLessThanOrEqual(most);

      await Promise.all([one.leave(), two.leave(), three.leave()]);
    }
  );

  it("get a change after `refreshSeconds`, and not a second later because a load takes a moment", async () => {
    useFakeTime();

    const shop = await openShop();

    const { louver, runFor } = await startSlowly(shop, {
      loadTakes: 0.02,
      refreshSeconds: 3,
    });

    const { later } = await waitForNews(louver, shop.client);

    await runFor(3.05);

    await shop.people.changeFlag(color, (flag) => ({
      ...flag,
      clientSide: true,
    }));

    const received: string[] = [];

    void (async () => {
      received.push(await later);
    })();

    await runFor(3.05);

    expect(received).toStrictEqual([news]);
  });

  it.each([
    { ask: askForRules, kind: "server", refreshSeconds: 5 },
    { ask: askForFlags, kind: "client", refreshSeconds: 60 },
  ] as const)(
    "send a sign of life after 8 quiet seconds with a key of the kind $kind",
    async ({ ask, kind, refreshSeconds }) => {
      useFakeTime();

      const shop = await openShop();

      const events = eventsOf(
        await ask(shop.startOther({ refreshSeconds }), shop[kind])
      );

      const received: string[] = [];

      await events.next();

      const waiting = (async () => {
        received.push(await events.next());
      })();

      await passTime(7.9);

      expect(received).toStrictEqual([]);

      await passTime(0.1);

      await waiting;

      expect(received).toStrictEqual([": keepalive\n\n"]);
    }
  );
});
