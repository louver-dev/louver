import { describe, expect, it } from "vite-plus/test";

import { eventWith, eventsOf } from "#test/setup/handler/shop.ts";
import { startWorker } from "#test/setup/workers/start.ts";

const entry = new URL("../../setup/workers/page.ts", import.meta.url);

const visits = new URL("../../setup/workers/visits.ts", import.meta.url);

const openPage = async () => {
  const send = await startWorker(entry);

  const created = await send("create");

  const body = JSON.stringify({ context: {}, sdkKey: await created.text() });

  return {
    connect: async () => eventsOf(await send("louver/sdk/v1/flags", body)),
    send,
  };
};

const loadsAfter = async (
  times: number,
  visit: () => Promise<number>
): Promise<number> => {
  const loads = await visit();

  return times === 1 ? loads : await loadsAfter(times - 1, visit);
};

const red = eventWith({ flags: { color: "red" } });
const blue = eventWith({ flags: { color: "blue" }, removed: [] });

describe("an app on Cloudflare Workers", () => {
  it("sends a change from one request to the connection of another", async () => {
    const { connect, send } = await openPage();

    const events = await connect();

    const first = await events.next();

    await send("serve?color=blue");

    const second = await events.next();

    await events.leave();

    expect([first, second]).toStrictEqual([red, blue]);
  });

  it.each([0, 30])(
    "loads the flags once more if the request that started the load is gone, and this takes %i milliseconds",
    async (next) => {
      const { send } = await openPage();

      const [, ...others] = await Promise.all([
        send(`leave?others=4&next=${next}`),
        send("get"),
        send("get"),
        send("refresh"),
        send("refresh"),
      ]);

      const values = await Promise.all(
        others.map(async (answer) => await answer.text())
      );

      expect(values).toStrictEqual(["red", "red", "red", "red"]);

      const loads = await send("loads");

      await expect(loads.text()).resolves.toBe("2");
    }
  );

  it("sends the changes of another process, also if the request that started the load is gone", async () => {
    const { connect, send } = await openPage();

    const events = await connect();

    const first = await events.next();

    await send("leave?others=0");

    await send("serve?color=blue&elsewhere");

    const second = await events.next();

    await events.leave();

    expect([first, second]).toStrictEqual([red, blue]);
  });

  it("does not load the flags for each request if the platform stops every load", async () => {
    const visit = await startWorker(visits);

    const loads = await loadsAfter(20, async () => {
      const answer = await visit("");

      return Number(await answer.text());
    });

    expect(loads).toBeLessThan(10);
  });
});
