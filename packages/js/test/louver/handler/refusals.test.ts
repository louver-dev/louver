import { Flag, createLouver } from "@louver/js";
import { describe, expect, it, vi } from "vite-plus/test";

import { color } from "#test/setup/any-client.ts";
import { passTime, useFakeTime } from "#test/setup/database.ts";
import {
  admin,
  askForFlags,
  askForRules,
  brokenBody,
  endlessBody,
  eventsOf,
  longestBody,
  openShop,
} from "#test/setup/handler/shop.ts";
import { createMemory, save } from "#test/setup/memory.ts";

const checkout = Flag.boolean("checkout");

const unknownKey = `louver_client_${"a".repeat(43)}`;

describe("a request that fails", () => {
  it.each([
    {
      how: "fails",
      load: async () =>
        await Promise.reject<object>(new Error("The database is down")),
    },
    {
      how: "does not answer",
      load: async () => await Promise.withResolvers<object>().promise,
    },
  ])("asks an SDK to come back later if `load` $how", async ({ load }) => {
    useFakeTime();

    const { promise: isAsked, resolve } = Promise.withResolvers<undefined>();

    const louver = createLouver({
      database: {
        load: async () => {
          resolve(undefined);

          return await load();
        },
        save,
      },
      onError: vi.fn<(error: Error) => void>(),
    });

    const answer = askForFlags(louver, unknownKey);

    await isAsked;

    await passTime(10);

    const { status } = await answer;

    expect(status).toBe(503);
  });

  it("asks an SDK to come back later while the database has no flags, as in the middle of a restore", async () => {
    const louver = createLouver({ database: createMemory().database });

    const { status } = await askForFlags(louver, unknownKey);

    expect(status).toBe(503);
  });

  it("asks an SDK to come back later while `load` returns older flags than before", async () => {
    useFakeTime();

    const restored = createMemory();
    let { database } = createMemory();

    const louver = createLouver({
      database: {
        load: async () => await database.load(),
        save: async (next, change) => await database.save(next, change),
      },
    });

    await louver.as(admin).turnOn(checkout);

    await louver.as(admin).turnOff(checkout);

    ({ database } = restored);

    const sdkKey = await createLouver({ database })
      .as(admin)
      .createSdkKey({ kind: "client", name: "Web" });

    const { status: early } = await askForFlags(louver, sdkKey);

    await passTime(31);

    const { status: late } = await askForFlags(louver, sdkKey);

    expect([early, late]).toStrictEqual([503, 200]);
  });

  it("refuses a key that nobody created, and a key for browsers that asks for the rules", async () => {
    const { client, louver } = await openShop();

    const answers = await Promise.all([
      askForFlags(louver, unknownKey),
      askForFlags(louver, "my key"),
      askForRules(louver, unknownKey),
      askForRules(louver, client),
    ]);

    expect(answers.map(({ status }) => status)).toStrictEqual([
      401, 401, 401, 403,
    ]);

    expect(
      answers.map(({ headers }) => headers.get("access-control-allow-origin"))
    ).toStrictEqual(["*", "*", "*", "*"]);
  });

  it("does not load the flags for a text that is no SDK key", async () => {
    const { loads, startOther } = await openShop();

    const { status } = await askForFlags(startOther(), "my key");

    expect(status).toBe(401);

    expect(loads()).toBe(0);
  });

  it("does not fail if the sender leaves in the middle of the body", async () => {
    const { louver } = await openShop();

    const { status } = await louver.handler(
      new Request("https://shop.example.com/louver/sdk/v1/flags", brokenBody())
    );

    expect(status).toBe(408);
  });

  it("can have 64 KiB, in parts that split a letter", async () => {
    const { client, louver, people } = await openShop();

    await people.serve(color, "red", { users: ["jürgen"] });

    await people.changeFlag(color, (flag) => ({ ...flag, clientSide: true }));

    const answer = await louver.handler(
      new Request(
        "https://shop.example.com/louver/sdk/v1/flags",
        longestBody(client, { user: { key: "jürgen" } })
      )
    );

    await expect(eventsOf(answer).next()).resolves.toContain('"red"');
  });

  it("is not read to the end if its body is too long", async () => {
    const { louver } = await openShop();

    const { init, sent } = endlessBody();

    const { status } = await louver.handler(
      new Request("https://shop.example.com/louver/sdk/v1/flags", init)
    );

    expect(status).toBe(413);

    expect(sent()).toBeLessThan(1_000_000);
  });

  it.each([
    { init: { body: "no JSON", method: "POST" }, path: "flags", status: 400 },
    { init: { body: "{}", method: "POST" }, path: "flags", status: 400 },
    { init: { method: "POST" }, path: "flags", status: 400 },
    {
      init: {
        body: new Uint8Array([
          ...new TextEncoder().encode(
            `{"context":{},"sdkKey":"${unknownKey}"}`
          ),
          0xc3,
        ]),
        method: "POST",
      },
      path: "flags",
      status: 400,
    },
    {
      init: { body: " ".repeat(65_537), method: "POST" },
      path: "flags",
      status: 413,
    },
    { init: { method: "GET" }, path: "flags", status: 404 },
    { init: { method: "GET" }, path: "other", status: 404 },
    { init: { method: "OPTIONS" }, path: "flags", status: 204 },
  ])(
    "answers $init.method for $path with $status",
    async ({ init, path, status }) => {
      const { louver } = await openShop();

      const answer = await louver.handler(
        new Request(`https://shop.example.com/louver/sdk/v1/${path}`, init)
      );

      expect(answer.status).toBe(status);
    }
  );
});
