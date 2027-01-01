import type { Louver } from "@louver/js";
import { Flag, createLouver } from "@louver/js";
import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import { color } from "#test/setup/any-client.ts";
import { connect, recordRequests } from "#test/setup/handler/connect.ts";
import { serveHandler } from "#test/setup/handler/serve.ts";
import { openShop } from "#test/setup/handler/shop.ts";
import { createMemory } from "#test/setup/memory.ts";

const checkout = Flag.boolean("checkout");

const users = Array.from({ length: 40 }, (_, index) => ({
  user: { key: `user-${index}`, plan: "pro" },
}));

const interceptAnswers = ({ handler }: Pick<Louver, "handler">) => {
  let open: TransformStreamDefaultController<Uint8Array>[] = [];

  const forEach = (
    act: (answer: TransformStreamDefaultController<Uint8Array>) => void
  ) => {
    const answers = open;

    open = [];

    for (const answer of answers) {
      act(answer);
    }
  };

  return {
    endAnswers: () => {
      forEach((answer) => {
        answer.terminate();
      });
    },
    handler: async (request: Request) => {
      const { body, headers, status } = await handler(request);

      return new Response(
        body?.pipeThrough(
          new TransformStream<Uint8Array, Uint8Array<ArrayBuffer>>({
            start: (answer) => {
              open.push(answer);
            },
          })
        ),
        { headers, status }
      );
    },
    sendToAll: (text: string) => {
      forEach((answer) => {
        answer.enqueue(new TextEncoder().encode(text));
      });
    },
  };
};

const wrongUses = () => {
  const server = { sdkKey: "key", url: "https://louver.example.com" };
  const louver = createLouver({ ...server, user: { plan: ["free", "pro"] } });

  // @ts-expect-error No user has this plan.
  void louver.get(checkout, { user: { key: "ada", plan: "pr0" } });

  // @ts-expect-error The flags come either from a database or from a server.
  void createLouver({ ...server, ...createMemory() });

  // @ts-expect-error The SDK key is missing.
  void createLouver({ url: server.url });
};

describe("the flags of a server", () => {
  it("are the same for each user as in the app that has the database", async () => {
    const { louver, people, server } = await openShop();

    await people.turnOn(checkout, { percent: 50, where: { plan: "pro" } });

    await people.changeFlag(checkout, (flag) => ({
      ...flag,
      clientSide: true,
    }));

    const { errors, louver: remote } = connect(
      await serveHandler(louver),
      `${server}\n`
    );

    const valuesIn = async ({
      forClient,
      get,
    }: Pick<typeof louver, "forClient" | "get">) => ({
      all: await Promise.all(users.map(async (user) => await forClient(user))),
      one: await Promise.all(
        users.map(async (user) => await get(checkout, user))
      ),
    });

    const values = await valuesIn(remote);

    expect(values).toStrictEqual(await valuesIn(louver));

    expect(new Set(values.one).size).toBe(2);

    expect(errors).toStrictEqual([]);
  });

  it("change at once, and a deleted flag has its default again", async () => {
    const { louver, people, server } = await openShop();

    const { louver: remote } = connect(await serveHandler(louver), server);

    await expect(remote.get(color)).resolves.toBe("grey");

    await people.turnOn(checkout);

    await people.serve(color, "red");

    await expect.poll(async () => await remote.get(color)).toBe("red");

    await expect(remote.get(checkout)).resolves.toBe(true);

    await people.deleteFlag(color);

    await expect.poll(async () => await remote.get(color)).toBe("grey");
  });

  it("need no connection before the first `get`, and only one after it", async () => {
    const { louver, server } = await openShop();

    const { handler, paths } = recordRequests(louver);

    const url = await serveHandler({ handler });

    const { louver: remote } = connect(`${url}/`, server);

    await Promise.resolve();

    expect(paths).toStrictEqual([]);

    await Promise.all([remote.get(color), remote.get(color)]);

    await remote.forClient();

    expect(paths).toStrictEqual(["/api/louver/sdk/v1/rulesets"]);
  });

  it("keep their last values after `close`", async () => {
    const { louver, people, server } = await openShop();

    await people.serve(color, "red");

    const { promise: left, resolve } = Promise.withResolvers<undefined>();

    const url = await serveHandler(louver, () => {
      resolve(undefined);
    });

    const { louver: remote } = connect(url, server);

    await expect(remote.get(color)).resolves.toBe("red");

    remote.close();

    await left;

    await expect(remote.get(color)).resolves.toBe("red");
  });

  it("keep their last values while the connection is lost, and then get the new ones", async () => {
    const { louver, people, server } = await openShop();

    await people.serve(color, "red");

    const { endAnswers, handler } = interceptAnswers(louver);

    const { firstError, louver: remote } = connect(
      await serveHandler({ handler }),
      server
    );

    await expect(remote.get(color)).resolves.toBe("red");

    endAnswers();

    await expect(firstError).resolves.toBe("Louver closed the connection");

    await expect(remote.get(color)).resolves.toBe("red");

    await people.serve(color, "blue");

    await expect.poll(async () => await remote.get(color)).toBe("blue");
  });

  it.each([
    { kind: "client", text: "This SDK key is for browsers" },
    { kind: "nobody", text: "Louver does not know this SDK key" },
  ] as const)(
    "are the defaults with a key for $kind, and `onError` says why",
    async ({ kind, text }) => {
      const { client, louver, people } = await openShop();

      await people.serve(color, "red");

      const keys = { client, nobody: `louver_server_${"a".repeat(43)}` };

      const { firstError, louver: remote } = connect(
        await serveHandler(louver),
        keys[kind]
      );

      await expect(remote.get(color)).resolves.toBe("grey");

      await expect(firstError).resolves.toContain(text);
    }
  );

  it.each([
    { status: "ok" },
    { flags: null, segments: {}, version: 2 },
    { flags: {}, segments: {} },
    {
      flags: {},
      removed: { flags: "color", segments: [] },
      segments: {},
      version: 2,
    },
    { flags: { color: { on: true } }, segments: {}, version: 2 },
    { flags: {}, segments: { testers: {} }, version: 2 },
  ])("keep their last values if the server sends %o", async (answer) => {
    const { louver, people, server } = await openShop();

    await people.serve(color, "red");

    const { handler, sendToAll } = interceptAnswers(louver);

    const { firstError, louver: remote } = connect(
      await serveHandler({ handler }),
      server
    );

    await remote.get(color);

    sendToAll(`data: ${JSON.stringify(answer)}\n\n`);

    await expect(firstError).resolves.toContain(
      "Louver cannot read the rules from the server"
    );

    await expect(remote.get(color)).resolves.toBe("red");
  });

  it("do not accept what does not fit to the types", () => {
    expect(wrongUses).toBeTypeOf("function");

    expectTypeOf<keyof ReturnType<typeof connect>["louver"]>().toEqualTypeOf<
      "close" | "forClient" | "get"
    >();
  });
});
