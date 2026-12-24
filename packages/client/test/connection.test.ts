import { createClient } from "@louver/client";
import { describe, expect, it, vi } from "vite-plus/test";

import { color, passSeconds, serving, start } from "./setup/client.ts";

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

  it("connects again after a lost connection, with growing pauses", async () => {
    const { client, server } = await start();

    const first = await server.stream(0);

    first.send(serving("red"));

    await client.ready;

    server.answerWith(503);

    first.cut();

    await passSeconds(60);

    const attemptsInAMinute = server.contexts.length;

    server.answerWith(200);

    await passSeconds(31);

    const second = await server.stream(1);

    second.send(serving("blue"));

    await vi.waitFor(() => {
      expect(client.get(color)).toBe("blue");
    });

    expect(attemptsInAMinute).toBeGreaterThan(5);
    expect(attemptsInAMinute).toBeLessThan(12);
  });

  it("starts with short pauses again after it got flags", async () => {
    const { client, server } = await start({}, 503);

    await passSeconds(20);

    server.answerWith(200);

    await passSeconds(31);

    const { cut, send } = await server.stream(0);

    send(serving("red"));

    await client.ready;

    await vi.waitFor(() => {
      expect(client.get(color)).toBe("red");
    });

    cut();

    await passSeconds(3);

    await expect(server.stream(1)).resolves.toBeDefined();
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

  it.each(["{}", "[]", '{"flags":null}', '{"flags":[]}'])(
    "keeps its flags when Louver sends %s",
    async (data) => {
      const { client, firstError, server } = await start();

      const { send, write } = await server.stream(0);

      send(serving("red"));

      await client.ready;

      write(`data: ${data}\n\n`);

      await expect(firstError).resolves.toMatchObject({
        message: "Louver sent a response that does not contain flags",
      });

      expect(client.get(color)).toBe("red");
    }
  );

  it("never pauses longer than 30 seconds", async () => {
    const { server } = await start({}, 503);

    await passSeconds(120);

    const attempts = server.contexts.length;

    await passSeconds(31);

    expect(server.contexts.length).toBeGreaterThan(attempts);
  });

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

  it("stops when Louver refuses the key", async () => {
    const { client, firstError, server } = await start({}, 401);

    await client.ready;

    await passSeconds(5);

    await expect(firstError).resolves.toMatchObject({ name: "RefusedError" });

    expect(server.contexts).toHaveLength(1);
  });

  it("does not connect again after it was closed", async () => {
    const { client, firstError, server } = await start({}, 503);

    await firstError;

    client.close();

    await passSeconds(5);

    expect(server.contexts).toHaveLength(1);
  });
});
