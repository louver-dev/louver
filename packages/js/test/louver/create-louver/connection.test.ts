import { createLouver } from "@louver/js";
import { RefusedError } from "@louver/js/errors";
import { describe, expect, it, onTestFinished, vi } from "vite-plus/test";

import { color } from "#test/setup/any-client.ts";
import { passTime, useFakeTime } from "#test/setup/database.ts";
import { connect, recordRequests } from "#test/setup/handler/connect.ts";
import { serveHandler } from "#test/setup/handler/serve.ts";
import { openShop } from "#test/setup/handler/shop.ts";
import { listen } from "#test/setup/network/listen.ts";
import { passSeconds } from "#test/setup/network/pass-seconds.ts";

const urlWithoutEncryption = () => {
  const url = new URL("https://louver.invalid");

  url.protocol = "http:";

  return url.href;
};

const withWarning = (url: string) => url.replace("127.0.0.1", "0.0.0.0");

describe("the connection to a server", () => {
  it("makes only the first calls wait, for at most 5 seconds", async () => {
    useFakeTime();

    const { promise: never } = Promise.withResolvers<Response>();

    const url = await serveHandler({ handler: async () => await never });

    const { louver } = connect(url, "key");

    const values: string[] = [];

    const first = (async () => {
      values.push(await louver.get(color));
    })();

    await passTime(4.9);

    expect(values).toStrictEqual([]);

    await passTime(0.1);

    await first;

    await expect(louver.get(color)).resolves.toBe("grey");
  });

  it("is not needed any more after `close`", async () => {
    const { errors, louver } = connect(urlWithoutEncryption(), "secret");

    louver.close();

    await expect(louver.get(color)).resolves.toBe("grey");

    expect(errors).toStrictEqual([]);
  });

  it("needs a complete address", () => {
    expect(() => connect("louver.example.com", "key")).toThrow("Invalid URL");
  });

  it.each(["", "se\ncret"])(
    "needs a key without other characters, and the error does not show %j",
    (key) => {
      expect(() => connect("https://louver.example.com", key)).toThrow(
        new TypeError("`sdkKey` is not an SDK key of Louver")
      );
    }
  );

  it("is only one, also if `onError` reads a flag", async () => {
    const { louver, people, server } = await openShop();

    const { handler, paths } = recordRequests(louver);
    const values: Promise<string>[] = [];

    await people.serve(color, "red");

    const remote = createLouver({
      onError: () => {
        values.push(remote.get(color));
      },
      sdkKey: server,
      url: withWarning(await serveHandler({ handler })),
    });

    onTestFinished(remote.close);

    await expect(remote.get(color)).resolves.toBe("red");

    await expect(Promise.all(values)).resolves.toStrictEqual(["red"]);

    expect(paths).toHaveLength(1);
  });

  it("does not start if `onError` closes it at once", async () => {
    const { louver, server } = await openShop();

    const { handler, paths } = recordRequests(louver);

    const url = await serveHandler({ handler });

    const closed = createLouver({
      onError: () => {
        closed.close();
      },
      sdkKey: server,
      url: withWarning(url),
    });

    await expect(closed.get(color)).resolves.toBe("grey");

    await connect(url, server).louver.get(color);

    expect(paths).toHaveLength(1);
  });

  it("ends if the server rejects the key, also if the server does not end its answer", async () => {
    const { promise: left, resolve } = Promise.withResolvers<string>();

    const url = await serveHandler(
      {
        handler: async () =>
          await Promise.resolve(
            new Response(
              new ReadableStream({
                start: (controller) => {
                  controller.enqueue(new TextEncoder().encode("no"));
                },
              }),
              { status: 401 }
            )
          ),
      },
      () => {
        resolve("left");
      }
    );

    await connect(url, "key").louver.get(color);

    await expect(left).resolves.toBe("left");
  });

  it("says only once that the server has another version, and uses the flags when it has the right one", async () => {
    useFakeTime();

    const { louver, people, server } = await openShop();

    let version = "v9";

    await people.serve(color, "red");

    const url = await serveHandler({
      handler: async (request) =>
        await louver.handler(
          new Request(request.url.replace("v1", version), request)
        ),
    });

    const { errors, louver: remote } = connect(url, server);

    const value = remote.get(color);

    await passSeconds(20);

    await expect(value).resolves.toBe("grey");

    version = "v1";

    await passSeconds(31);

    await expect.poll(async () => await remote.get(color)).toBe("red");

    expect(errors).toStrictEqual([
      "Louver is not at this `url`, or it is too old",
    ]);
  });

  it("reports an error with the same message and a new cause", async () => {
    const { stop, url } = await listen(({ socket }) => {
      socket.destroy();
    });

    const first = Promise.withResolvers<string>();
    const second = Promise.withResolvers<string>();
    const waiting = [first, second];

    const louver = createLouver({
      onError: ({ cause }) => {
        waiting.shift()?.resolve(String(cause));
      },
      sdkKey: "key",
      url,
    });

    onTestFinished(louver.close);

    void louver.get(color);

    await expect(first.promise).resolves.toContain("other side closed");

    await stop();

    await expect(second.promise).resolves.toContain("ECONNREFUSED");
  });

  it.each(["http://localhost:1", "http://[::1]:1"])(
    "needs no encryption on the own computer, such as %s",
    async (url) => {
      const { firstError, louver } = connect(url, "secret");

      void louver.get(color);

      await expect(firstError).resolves.toBe("fetch failed");
    }
  );

  it("writes a warning with the address if there is no `onError`", async () => {
    const warn = vi.spyOn(console, "warn");

    const { louver } = await openShop();

    const url = await serveHandler(louver);

    await createLouver({ sdkKey: "unknown", url }).get(color);

    expect(warn.mock.calls).toStrictEqual([
      [
        `Louver has a problem with the flags from ${url}:`,
        new RefusedError(
          "Louver does not know this SDK key. Create a new one and restart the app"
        ),
      ],
    ]);
  });

  it("causes only one warning if the secret key goes to another machine without encryption", async () => {
    const { errors, louver } = connect(urlWithoutEncryption(), "secret");

    const values = [louver.get(color), louver.get(color)];

    louver.close();

    await Promise.all([...values, louver.get(color)]);

    expect(errors).toStrictEqual([
      "The SDK key goes to louver.invalid without encryption. Use https, because this key can read all rules",
    ]);
  });
});
