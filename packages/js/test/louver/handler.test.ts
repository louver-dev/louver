import { Flag, createClient, createLouver } from "@louver/js";
import { describe, expect, it } from "vite-plus/test";

import { color, startClient } from "#test/setup/any-client.ts";
import { serveHandler } from "#test/setup/handler/serve.ts";
import {
  admin,
  askForFlags,
  askForRules,
  eventWith,
  eventsOf,
  openShop,
} from "#test/setup/handler/shop.ts";
import { createMemory } from "#test/setup/memory.ts";
import { passSeconds } from "#test/setup/network/pass-seconds.ts";

const checkout = Flag.boolean("checkout");

const forBrowsers = { clientSide: true };

describe("a page with `createClient`", () => {
  it("gets the values of its user, and each change at once", async () => {
    const { client: sdkKey, louver, people } = await openShop();

    const url = await serveHandler(louver);

    await people.serve(color, "red", { where: { plan: "pro" } });

    await people.changeFlag(color, (flag) => ({ ...flag, ...forBrowsers }));

    const client = createClient({
      context: { user: { key: "ada", plan: "pro" } },
      sdkKey,
      url,
    });

    const { promise: next, resolve } = Promise.withResolvers<string>();

    await client.ready;

    client.subscribe(color, resolve);

    expect(client.get(color)).toBe("red");

    await people.serve(color, "blue", { replace: true });

    await expect(next).resolves.toBe("blue");

    client.close();
  });

  it("stops when somebody deletes its SDK key", async () => {
    const { client: sdkKey, louver, people } = await openShop();

    const url = await serveHandler(louver);

    const errors: string[] = [];
    const lost = Promise.withResolvers<string>();
    const refused = Promise.withResolvers<string>();
    const waiting = [lost, refused];

    const client = startClient(url, {
      onError: ({ name }) => {
        errors.push(name);

        waiting.shift()?.resolve(name);
      },
      sdkKey,
    });

    await client.ready;

    const { sdkKeys } = await people.read();

    const [id] = Object.keys(sdkKeys);

    await people.deleteSdkKey(String(id));

    await lost.promise;

    await passSeconds(1);

    await refused.promise;

    await passSeconds(3);

    expect(errors).toStrictEqual(["Error", "RefusedError"]);
  });
});

describe("the handler", () => {
  it("sends a service all rules, and then only what changed", async () => {
    const { louver, people, server } = await openShop();

    await people.turnOn(checkout);

    await people.serve(color, "red");

    await people.changeSegment("testers", (segment) => segment);

    const events = eventsOf(await askForRules(louver, server));

    const first = await events.next();

    await people.turnOff(checkout);

    const second = await events.next();

    expect(first).toContain('"color"');

    expect(second).toContain('"checkout"');

    expect(second).not.toContain('"color"');

    expect(second).toContain(
      '"removed":{"flags":[],"segments":[]},"segments":{},"version":6'
    );
  });

  it("never sends a secret, a hash, a name or a description", async () => {
    const { client, hashes, louver, people, server } = await openShop();

    await people.changeFlag(checkout, (flag) => ({
      ...flag,
      ...forBrowsers,
      description: "Hidden text",
      maintainer: "Hidden person",
      name: "Hidden name",
      tags: ["Hidden tag"],
    }));

    const answers = await Promise.all([
      askForRules(louver, server),
      askForFlags(louver, client),
    ]);

    const events = await Promise.all(
      answers.map(async (answer) => await eventsOf(answer).next())
    );

    const sent = events.join("");

    const secrets = [...hashes(), client, server, "Hidden", "sdkKeys"];

    expect(sent.match(/"checkout"/gu)).toHaveLength(2);

    expect(secrets).toHaveLength(6);

    expect(secrets.filter((text) => sent.includes(text))).toStrictEqual([]);
  });

  it("gives a slow reader several changes as one", async () => {
    const { client, louver, people } = await openShop();

    const events = eventsOf(await askForFlags(louver, client));

    await expect(events.next()).resolves.toBe(eventWith({ flags: {} }));

    await people.changeFlag(color, (flag) => ({ ...flag, ...forBrowsers }));

    await people.serve(color, "red");

    await people.serve(color, "blue");

    await expect(events.next()).resolves.toBe(
      eventWith({ flags: { color: "blue" }, removed: [] })
    );
  });

  it("lets every page read the answer", async () => {
    const { client, louver, server } = await openShop();

    const answers = await Promise.all([
      askForFlags(louver, client),
      askForFlags(louver, server),
      louver.handler(
        new Request("https://shop.example.com/louver/sdk/v1/flags", {
          method: "OPTIONS",
        })
      ),
    ]);

    expect(
      answers.map(({ headers, status }) => [
        status,
        headers.get("access-control-allow-origin"),
        headers.get("content-type"),
      ])
    ).toStrictEqual([
      [200, "*", "text/event-stream"],
      [200, "*", "text/event-stream"],
      [204, "*", null],
    ]);
  });

  it("knows a key at once that another process created", async () => {
    const { people, startOther } = await openShop();

    const other = startOther();

    await other.get(checkout);

    const sdkKey = await people.createSdkKey({ kind: "client", name: "New" });

    const { status } = await askForFlags(other, sdkKey);

    expect(status).toBe(200);
  });
});

describe("an SDK key", () => {
  it("needs an admin, and only shows its secret once", async () => {
    const { client, louver, people } = await openShop();

    const someone = louver.as({ id: "17", role: "editor" });

    await expect(
      someone.createSdkKey({ kind: "client", name: "Web" })
    ).rejects.toThrow('This change needs the role "admin"');

    await expect(someone.deleteSdkKey("any")).rejects.toThrow(
      'This change needs the role "admin"'
    );

    const { sdkKeys } = await people.read();

    expect(client).toMatch(/^louver_client_[\w-]{43}$/u);

    expect(Object.values(sdkKeys)).toMatchObject([
      { kind: "client", lastCharacters: client.slice(-4), name: "Web" },
      { kind: "server", name: "Mails" },
    ]);

    expect(JSON.stringify(sdkKeys)).not.toMatch(/hash|louver_/u);
  });

  it("is different each time", async () => {
    const { people } = await openShop();

    const web = { kind: "client", name: "Web" } as const;

    const one = await people.createSdkKey(web);

    const other = await people.createSdkKey(web);

    expect(one).not.toBe(other);
  });

  it("can only be deleted with its id", async () => {
    const { client, people } = await openShop();

    await expect(people.deleteSdkKey(client)).rejects.toThrow(
      /has no SDK key with this id/u
    );

    const { sdkKeys } = await people.read();

    expect(Object.keys(sdkKeys)).toHaveLength(2);
  });

  it("is created before the next call deletes the old one", async () => {
    const { changes, database } = createMemory();
    const people = createLouver({ database }).as(admin);

    await people.createSdkKey({ kind: "client", name: "Old" });

    const { sdkKeys } = await people.read();

    await Promise.all([
      people.createSdkKey({ kind: "client", name: "New" }),
      people.deleteSdkKey(Object.keys(sdkKeys).join("")),
    ]);

    expect(changes.flatMap(({ changed }) => changed)).toMatchObject([
      { how: "added" },
      { how: "added" },
      { how: "deleted" },
    ]);
  });

  it("is deleted without an error if `save` stored that and returned `false`", async () => {
    const { database, saved } = createMemory();
    const answers = [true, false];

    const people = createLouver({
      database: {
        load: database.load,
        save: async (next, change) => {
          await database.save(next, change);

          return !answers.splice(0, 1).includes(false);
        },
      },
    }).as(admin);

    await people.createSdkKey({ kind: "client", name: "Web" });

    const { sdkKeys } = await people.read();

    await people.deleteSdkKey(Object.keys(sdkKeys).join(""));

    expect(saved()?.sdkKeys).toStrictEqual({});
  });

  it("needs a name that is not too long", async () => {
    const { people } = await openShop();

    await expect(
      people.createSdkKey({ kind: "client", name: "W".repeat(101) })
    ).rejects.toThrow(/name has more than 100 characters/u);
  });
});
