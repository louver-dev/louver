import { describe, expect, it } from "vite-plus/test";

import { startWorker } from "#test/setup/workers/start.ts";

const entry = new URL("../../setup/workers/shop.ts", import.meta.url);

describe("a change on Cloudflare Workers", () => {
  it("waits for all changes before it, also if the platform stopped some of them", async () => {
    const send = await startWorker(entry);

    const alive = [send("?size=1"), send("?size=2")];

    await send("?size=3&leave");

    await send("?size=4&leave");

    await send("?size=5&finish");

    await Promise.all(alive);

    const stored = await send("");

    await expect(stored.json()).resolves.toStrictEqual(["1", "2", "5"]);
  });
});
