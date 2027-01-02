import { createClient } from "@louver/js";
import { describe, expect, it, vi } from "vite-plus/test";

import { color, serving } from "#test/setup/any-client.ts";
import { start } from "#test/setup/client.ts";
import { passSeconds } from "#test/setup/network/pass-seconds.ts";

describe(createClient, () => {
  it("reads an event that the network cuts inside a letter", async () => {
    const { client, server } = await start();

    const { write } = await server.stream(0);

    const event = `data: ${JSON.stringify(serving("grün"))}\n\n`;
    const bytes = new TextEncoder().encode(event);
    const middleOfLetter = event.indexOf("ü") + 1;

    write(bytes.slice(0, middleOfLetter));

    await passSeconds(4);

    write(bytes.slice(middleOfLetter));

    await client.ready;

    expect(client.get(color)).toBe("grün");
  });

  it("connects again after a lost connection, with growing pauses of at most 30 seconds", async () => {
    const { client, server } = await start();

    const first = await server.stream(0);

    first.send(serving("red"));

    await client.ready;

    server.answerWith(503);

    first.cut();

    await passSeconds(60);

    const attemptsInAMinute = server.contexts.length;

    await passSeconds(91);

    const attemptsLater = server.contexts.length - attemptsInAMinute;

    server.answerWith(200);

    await passSeconds(31);

    const second = await server.stream(1);

    second.send(serving("blue"));

    await expect.poll(() => client.get(color)).toBe("blue");

    expect(attemptsInAMinute).toBeGreaterThan(5);
    expect(attemptsInAMinute).toBeLessThan(12);
    expect(attemptsLater).toBeGreaterThan(2);
  });

  it("starts with short pauses again after it got flags", async () => {
    const { client, server } = await start({}, 503);

    await passSeconds(20);

    server.answerWith(200);

    await passSeconds(31);

    const { cut, send } = await server.stream(0);

    send(serving("red"));

    await client.ready;

    await expect.poll(() => client.get(color)).toBe("red");

    cut();

    await passSeconds(3);

    await expect(server.stream(1)).resolves.toBeDefined();
  });

  it("waits longer each time while Louver sends something that it cannot read", async () => {
    const { server } = await start();

    server.startWith("data: {}\n\n");

    server.answerWith(200);

    const { cut } = await server.stream(0);

    cut();

    await passSeconds(60);

    expect(server.contexts.length).toBeGreaterThan(5);
    expect(server.contexts.length).toBeLessThan(13);
  });

  it("reports a connection that Louver closes, and connects again", async () => {
    const { client, firstError, server } = await start();

    const { end, send } = await server.stream(0);

    send(serving("red"));

    await client.ready;

    end();

    await expect(firstError).resolves.toMatchObject({
      message: "Louver closed the connection",
    });

    await vi.advanceTimersByTimeAsync(500);

    await server.stream(1);

    expect(client.get(color)).toBe("red");
  });

  it.each(["{}", "[]", "null", '"flags"', '{"flags":null}', '{"flags":[]}'])(
    "keeps its flags when Louver sends %s",
    async (data) => {
      const { client, firstError, server } = await start();

      const { send, write } = await server.stream(0);

      send(serving("red"));

      await client.ready;

      write(`data: ${data}\n\n`);

      await expect(firstError).resolves.toMatchObject({
        message: "Louver answered without flags",
      });

      expect(client.get(color)).toBe("red");
    }
  );

  it("connects again when Louver is silent for 45 seconds", async () => {
    const { promise: failed, resolve } = Promise.withResolvers<Error>();
    const errors: Error[] = [];

    const { client, server } = await start({
      onError: (error) => {
        errors.push(error);

        resolve(error);
      },
    });

    const { send } = await server.stream(0);

    send(serving("red"));

    await client.ready;

    await vi.advanceTimersByTimeAsync(44_000);

    expect(errors).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(1000);

    await failed;

    await vi.advanceTimersByTimeAsync(500);

    await server.stream(1);

    expect(server.contexts).toHaveLength(2);
  });

  it("stays connected while Louver sends only signs of life", async () => {
    const { client, server } = await start();

    const { send, write } = await server.stream(0);

    send(serving("red"));

    await client.ready;

    await passSeconds(20);

    write(": keepalive\n\n");

    await passSeconds(40);

    expect(server.contexts).toHaveLength(1);
  });

  it.each([
    { status: 400, what: "the context" },
    { status: 401, what: "the key" },
    { status: 413, what: "a long context" },
  ])("stops when Louver refuses $what", async ({ status }) => {
    const { client, firstError, server } = await start({}, status);

    await client.ready;

    await passSeconds(5);

    await expect(firstError).resolves.toMatchObject({ name: "RefusedError" });

    expect(server.contexts).toHaveLength(1);
  });

  it("keeps its flags while nothing answers at the address, says it once, and connects later", async () => {
    const errors: string[] = [];

    const { client, server } = await start({
      onError: ({ message }) => {
        errors.push(message);
      },
    });

    const first = await server.stream(0);

    first.send(serving("red"));

    await client.ready;

    server.answerWith(404);

    first.end();

    await passSeconds(60);

    const colorWithoutServer = client.get(color);

    server.answerWith(200);

    await passSeconds(31);

    const second = await server.stream(1);

    second.send(serving("blue"));

    await expect.poll(() => client.get(color)).toBe("blue");

    expect(colorWithoutServer).toBe("red");

    expect(errors).toStrictEqual([
      "Louver closed the connection",
      "Louver is not at this `url`, or it is too old",
    ]);
  });

  it("reports the same error again only after new flags", async () => {
    const errors: string[] = [];

    const { client, server } = await start({
      onError: ({ message }) => {
        errors.push(message);
      },
    });

    const first = await server.stream(0);

    first.end();

    await passSeconds(2);

    const second = await server.stream(1);

    second.end();

    await passSeconds(3);

    const third = await server.stream(2);

    third.send(serving("red"));

    await client.ready;

    const withoutFlags = [...errors];

    third.end();

    await passSeconds(1);

    expect(withoutFlags).toStrictEqual(["Louver closed the connection"]);
    expect(errors).toHaveLength(2);
  });

  it("does not connect again after it was closed", async () => {
    const { client, firstError, server } = await start({}, 503);

    await firstError;

    client.close();

    await passSeconds(5);

    expect(server.contexts).toHaveLength(1);
  });
});
