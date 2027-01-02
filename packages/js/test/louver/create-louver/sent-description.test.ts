import { describe, expect, it } from "vite-plus/test";

import { color } from "#test/setup/any-client.ts";
import { savedColor, useFakeTime } from "#test/setup/database.ts";
import { connect } from "#test/setup/handler/connect.ts";
import { serveHandler } from "#test/setup/handler/serve.ts";
import { passSeconds } from "#test/setup/network/pass-seconds.ts";

const user = { seats: "number" } as const;
const sent = '{"user":{"seats":"number"}}';

const encoder = new TextEncoder();

const problemEvent = (problem: string) =>
  `data: {"flags":{},"problem":"${problem}","removed":{"flags":[],"segments":[]},"segments":{},"version":1}\n\n`;

const startServer = async (
  refused: Readonly<Partial<Record<string, number>>> = {},
  first = `data: ${JSON.stringify(savedColor("blue"))}\n\n`
) => {
  let isRefusing = true;
  const open: ReadableStreamDefaultController<Uint8Array>[] = [];
  const requests: string[] = [];

  const url = await serveHandler({
    handler: async (request) => {
      const { method } = request;
      const status = isRefusing ? (refused[method] ?? 200) : 200;

      requests.push(`${method} ${await request.text()}`.trim());

      return status === 200
        ? new Response(
            new ReadableStream<Uint8Array>({
              start: (body) => {
                body.enqueue(encoder.encode(first));

                open.push(body);
              },
            })
          )
        : new Response("no", { status });
    },
  });

  return {
    requests,
    url,
    accept: () => {
      isRefusing = false;
    },
    endAnswer: () => {
      open.at(-1)?.close();
    },
    send: (event: string) => {
      open.at(-1)?.enqueue(encoder.encode(event));
    },
  };
};

const passUntil = async (isOver: () => boolean, most = 20): Promise<void> => {
  if (!isOver() && most > 0) {
    await passSeconds(1);

    await passUntil(isOver, most - 1);
  }
};

describe("what an app says about its users", () => {
  it("arrives again with each new connection, until `close`", async () => {
    useFakeTime();

    const { endAnswer, requests, url } = await startServer();

    const { louver } = connect(url, "key", user);

    await louver.get(color);

    endAnswer();

    await passUntil(() => requests.length > 1);

    expect(requests).toStrictEqual([`POST ${sent}`, `POST ${sent}`]);

    louver.close();

    await passSeconds(60);

    expect(requests).toHaveLength(2);
  });

  it("can have problems, which `onError` gets once each", async () => {
    useFakeTime();

    const { endAnswer, requests, send, url } = await startServer();

    const { errors, louver } = connect(url, "key", user);

    await louver.get(color);

    send(problemEvent("One."));

    send(problemEvent("Two."));

    send(problemEvent("One."));

    await passUntil(() => errors.includes("Two."));

    endAnswer();

    await passUntil(() => requests.length > 1);

    send(problemEvent("Two."));

    send(problemEvent("Three."));

    await passUntil(() => errors.includes("Three."));

    expect(errors).toStrictEqual([
      "One.",
      "Two.",
      "Louver closed the connection",
      "Three.",
    ]);

    await expect(louver.get(color)).resolves.toBe("blue");
  });

  it.each([403, 404, 405, 413])(
    "costs no flags if something answers it with the status %i for a while",
    async (status) => {
      useFakeTime();

      const { accept, endAnswer, requests, url } = await startServer({
        POST: status,
      });

      const { errors, louver } = connect(url, "key", user);

      await expect(louver.get(color)).resolves.toBe("blue");

      accept();

      endAnswer();

      await passUntil(() => requests.length > 2);

      expect(requests).toStrictEqual([`POST ${sent}`, "GET", `POST ${sent}`]);

      expect(errors).toStrictEqual([
        expect.stringContaining(`status ${status}`),
        "Louver closed the connection",
      ]);
    }
  );

  it.each([
    { refused: { GET: 404, POST: 404 }, what: "nothing answers" },
    {
      first: "data: {}\n\n",
      refused: { POST: 405 },
      what: "the rules are broken",
    },
  ])("is not sent again and again while $what", async ({ first, refused }) => {
    useFakeTime();

    const { requests, url } = await startServer(refused, first);

    const { errors, louver } = connect(url, "key", user);

    void louver.get(color);

    await passSeconds(30);

    expect(requests.length).toBeLessThan(10);

    expect(errors).toHaveLength(1);
  });

  it("says only that the key is wrong if nothing else helps", async () => {
    useFakeTime();

    const { requests, url } = await startServer({ GET: 403, POST: 403 });

    const { errors, louver } = connect(url, "key", user);

    await louver.get(color);

    expect(requests).toStrictEqual([`POST ${sent}`, "GET"]);

    expect(errors).toStrictEqual([
      expect.stringContaining("This SDK key is for browsers"),
    ]);
  });

  it("is a problem if it has more than 1 MiB, and the flags still arrive", async () => {
    useFakeTime();

    const { requests, url } = await startServer();

    const { errors, louver } = connect(url, "key", {
      ["ä".repeat(600_000)]: "text",
    });

    await expect(louver.get(color)).resolves.toBe("blue");

    expect(requests).toStrictEqual(["GET"]);

    expect(errors).toStrictEqual([expect.stringContaining("more than 1 MiB")]);
  });

  it("is a problem if it is not JSON, and the flags still arrive", async () => {
    useFakeTime();

    const { requests, url } = await startServer();

    const { errors, louver } = connect(
      url,
      "key",
      Object.defineProperty({}, "seats", {
        enumerable: true,
        get: () => {
          throw new Error("It has no seats");
        },
      })
    );

    await expect(louver.get(color)).resolves.toBe("blue");

    expect(requests).toStrictEqual(["GET"]);

    expect(errors).toStrictEqual([expect.stringContaining("is not JSON")]);
  });
});
