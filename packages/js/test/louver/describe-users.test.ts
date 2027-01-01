import { once } from "node:events";
import type { ServerResponse } from "node:http";
import { text } from "node:stream/consumers";

import { describe, expect, it, onTestFinished, vi } from "vite-plus/test";

import { describeUsers } from "#js/louver/describe-users.ts";
import { passTime, useFakeTime } from "#test/setup/database.ts";
import { listen } from "#test/setup/listen.ts";

const body = '{"user":{"seats":"number"}}';

const oneDay = 86_400;

const queueOf = <Item>() => {
  const { readable, writable } = new TransformStream<Item, Item>(
    undefined,
    undefined,
    { highWaterMark: 10 }
  );

  const writer = writable.getWriter();
  const reader = readable.getReader();

  return {
    add: (item: Item) => {
      void writer.write(item);
    },
    next: async () => {
      const { value } = await reader.read();

      if (value === undefined) {
        throw new Error("the queue has ended");
      }

      return value;
    },
  };
};

const respond = (status: number) => (response: ServerResponse) => {
  response.writeHead(status);

  response.end();
};

const loseConnection = ({ socket }: ServerResponse) => {
  socket?.destroy();
};

const stayOpen = vi.fn<(response: ServerResponse) => void>();

const describeTo = async (
  ...answers: readonly ((response: ServerResponse) => void)[]
) => {
  useFakeTime();

  const started = Date.now();
  const waiting = [...answers];

  const requests = queueOf<{
    readonly day: number;
    readonly response: ServerResponse;
    readonly sent: string;
  }>();

  const errors = queueOf<string>();

  const { stop, url } = await listen((request, response) => {
    const answer = waiting.shift() ?? respond(204);

    const receive = async () => {
      const { headers, method, url: path } = request;

      requests.add({
        response,
        day: (Date.now() - started) / (oneDay * 1000),
        sent: [method, path, headers.authorization, await text(request)].join(
          " "
        ),
      });

      answer(response);
    };

    void receive();
  });

  onTestFinished(stop);

  const users = describeUsers(
    { body, key: "secret", url: `${url}/contexts` },
    ({ message }) => {
      errors.add(message);
    }
  );

  onTestFinished(users.stop);

  return { ...users, nextError: errors.next, nextRequest: requests.next };
};

describe("the description of the users", () => {
  it("arrives at the start and then each day, until `stop`", async () => {
    const { nextRequest, start, stop } = await describeTo();

    start();

    const first = await nextRequest();

    start();

    await passTime(oneDay);

    const second = await nextRequest();

    stop();

    await passTime(1.5 * oneDay);

    start();

    const third = await nextRequest();

    await passTime(oneDay);

    const fourth = await nextRequest();

    expect(first.sent).toBe(`PUT /contexts Bearer secret ${body}`);

    expect([first, second, third, fourth].map(({ day }) => day)).toStrictEqual([
      0, 1, 2.5, 3.5,
    ]);
  });

  it("is only one error until Louver accepts it", async () => {
    const { nextError, nextRequest, start } = await describeTo(
      respond(409),
      respond(409),
      respond(204),
      respond(409),
      loseConnection
    );

    start();

    await nextRequest();

    const first = await nextError();

    await passTime(oneDay);

    await nextRequest();

    await passTime(oneDay);

    await nextRequest();

    await passTime(oneDay);

    const second = await nextError();

    await passTime(oneDay);

    const third = await nextError();

    expect([first, second, third]).toStrictEqual([
      expect.stringContaining("too many attributes"),
      expect.stringContaining("too many attributes"),
      expect.stringContaining("did not get the description"),
    ]);
  });

  it("ends in the middle of a request after `stop`, without an error", async () => {
    const { nextError, nextRequest, start, stop } = await describeTo(
      stayOpen,
      respond(409)
    );

    start();

    const { response } = await nextRequest();

    const closed = once(response, "close");

    stop();

    await closed;

    start();

    await expect(nextError()).resolves.toContain("too many attributes");
  });
});
