import { describe, expect, it } from "vite-plus/test";

import { color, passSeconds } from "#test/setup/any-client.ts";
import { passTime, useFakeTime } from "#test/setup/database.ts";
import { connect } from "#test/setup/handler/connect.ts";
import { serveHandler } from "#test/setup/handler/serve.ts";

const user = { seats: "number" } as const;

const noFlags = new TextEncoder().encode(
  'data: {"flags":{},"segments":{},"version":1}\n\n'
);

const startServer = async (
  statuses: Readonly<Record<"GET" | "PUT", number>>
) => {
  const open: ReadableStreamDefaultController<Uint8Array>[] = [];
  let descriptions = 0;

  const answerRules = () =>
    new Response(
      new ReadableStream<Uint8Array>({
        start: (body) => {
          body.enqueue(noFlags);

          open.push(body);
        },
      }),
      { status: statuses.GET }
    );

  const url = await serveHandler({
    handler: async ({ method }) => {
      if (method === "GET") {
        return await Promise.resolve(answerRules());
      }

      descriptions += 1;

      return new Response(null, { status: statuses.PUT });
    },
  });

  return {
    url,
    connections: () => open.length,
    descriptions: () => descriptions,
    endAnswer: () => {
      open.at(-1)?.close();
    },
  };
};

describe("what an app says about its users", () => {
  it("arrives again with each new connection, until `close`", async () => {
    useFakeTime();

    const { connections, descriptions, endAnswer, url } = await startServer({
      GET: 200,
      PUT: 204,
    });

    const { louver } = connect(url, "key", user);

    await louver.get(color);

    await passSeconds(2);

    expect(descriptions()).toBe(1);

    endAnswer();

    await passSeconds(3);

    expect(descriptions()).toBe(2);

    louver.close();

    await passTime(86_400);

    await passSeconds(1);

    expect([connections(), descriptions()]).toStrictEqual([2, 2]);
  });

  it.each([404, 405])(
    "needs no server that knows it, but an unknown version is an error (%i)",
    async (status) => {
      useFakeTime();

      const older = await startServer({ GET: 200, PUT: status });

      const unknown = await startServer({ GET: 404, PUT: 404 });

      const toOlder = connect(older.url, "key", user);
      const toUnknown = connect(unknown.url, "key", user);

      void toUnknown.louver.get(color);

      await toOlder.louver.get(color);

      await passSeconds(20);

      expect(older.descriptions()).toBe(1);

      expect(toOlder.errors).toStrictEqual([]);

      expect(toUnknown.errors).toStrictEqual([
        "Louver is not at this `url`, or it is too old",
      ]);
    }
  );
});
