import { setTimeout as pause } from "node:timers/promises";

import { Flag, createClient } from "@louver/client";
import { createStore } from "@louver/client/store";
import { describe, expect, it, onTestFinished, vi } from "vite-plus/test";

import { startServer } from "./setup/server.ts";

const color = Flag.string("color", { default: "grey" });

const layout = Flag.make("layout", {
  default: { columns: 1 },
  schema: {
    "~standard": {
      validate: (value) =>
        typeof value === "object" && value !== null && "columns" in value
          ? { value: { columns: Number(value["columns"]) } }
          : { issues: [{ message: "not a layout" }] },
    },
  },
});

const banner = Flag.make<string | null>("banner", {
  default: "Welcome",
  schema: {
    "~standard": {
      validate: (value) =>
        typeof value === "string" || value === null
          ? { value }
          : { issues: [{ message: "not a banner" }] },
    },
  },
});

const serving = (value: string) => ({ flags: { color: value } });

const start = async (
  options: Partial<Parameters<typeof createClient>[0]> = {},
  status = 200
) => {
  vi.useFakeTimers({ toFake: ["Date", "clearTimeout", "setTimeout"] });

  const server = await startServer();

  server.answerWith(status);

  const { promise: firstError, resolve: onError } =
    Promise.withResolvers<Error>();

  const client = createClient({
    onError,
    sdkKey: "key",
    url: `${server.url}/`,
    ...options,
  });

  onTestFinished(async () => {
    client.close();
    vi.useRealTimers();
    await server.stop();
  });

  return { client, firstError, server };
};

const passSeconds = async (seconds: number) => {
  if (seconds > 0) {
    await vi.advanceTimersByTimeAsync(1000);
    await pause(5);
    await passSeconds(seconds - 1);
  }
};

describe(createClient, () => {
  it("has the default, then what Louver serves, then each different value", async () => {
    const { client, server } = await start();
    const listener = vi.fn<(value: string) => void>();
    const before = client.get(color);
    const stream = await server.stream(0);

    client.subscribe(color, listener);
    stream.send(serving("red"));
    await client.ready;
    stream.send(serving("red"));
    stream.send(serving("blue"));
    await vi.waitFor(() => {
      expect(client.get(color)).toBe("blue");
    });

    expect(before).toBe("grey");
    expect(listener.mock.calls).toStrictEqual([["red"], ["blue"]]);
  });

  it("tells a listener nothing after it stopped, even about flags that just arrived", async () => {
    const { client, server } = await start();
    const { send } = await server.stream(0);
    const stopped = vi.fn<(value: string) => void>();

    client.subscribe(color, () => {
      stop();
    });

    const stop = client.subscribe(color, stopped);

    send(serving("red"));
    await client.ready;
    send(serving("blue"));
    await vi.waitFor(() => {
      expect(client.get(color)).toBe("blue");
    });

    expect(stopped).not.toHaveBeenCalled();
  });

  it("has the default for a value of another type", async () => {
    const { client, server } = await start();
    const { send } = await server.stream(0);

    send({ flags: { color: 1, limit: "1" } });
    await client.ready;

    expect(client.get(color)).toBe("grey");
    expect(client.get(Flag.number("limit", { default: 5 }))).toBe(5);
  });

  it("reads an event that the network cuts, even inside a letter", async () => {
    const { client, server } = await start();
    const { write } = await server.stream(0);
    const event = `data: ${JSON.stringify(serving("grün"))}\n\n`;
    const bytes = new TextEncoder().encode(event);
    const middleOfLetter = event.indexOf("ü") + 1;

    write(": keepalive\n\n");
    write(bytes.slice(0, 3));
    await pause(20);
    write(bytes.slice(3, middleOfLetter));
    await pause(20);
    write(bytes.slice(middleOfLetter));
    await client.ready;

    expect(client.get(color)).toBe("grün");
  });

  it("has the default for a value with issues, even if the schema returns it", async () => {
    const { client, server } = await start();
    const { send } = await server.stream(0);

    const strict = Flag.make<number>("columns", {
      default: 1,
      schema: {
        "~standard": {
          validate: (value) => ({
            issues: [{ message: "not a number" }],
            value,
          }),
        },
      },
    });

    send({ flags: { columns: "many" } });
    await client.ready;

    expect(client.get(strict)).toBe(1);
  });

  it("has the default for a schema that answers with a promise, even a failing one", async () => {
    const { client, server } = await start();
    const { send } = await server.stream(0);

    const slow = Flag.make<number>("columns", {
      default: 1,
      schema: {
        "~standard": {
          validate: async () => {
            await Promise.reject(new Error("no lookup"));

            return { value: 2 };
          },
        },
      },
    });

    send({ flags: { columns: 2 } });
    await client.ready;

    expect(client.get(slow)).toBe(1);
  });

  it("has null when Louver serves it and the schema allows it", async () => {
    const { client, server } = await start();
    const { send } = await server.stream(0);

    send({ flags: { banner: null } });
    await client.ready;

    expect(client.get(banner)).toBeNull();
  });

  it("has the default for a schema that throws", async () => {
    const { client, server } = await start();
    const { send } = await server.stream(0);

    const home = Flag.make("home", {
      default: "https://louver.example/",
      schema: {
        "~standard": {
          validate: (value) => ({ value: new URL(JSON.stringify(value)).href }),
        },
      },
    });

    send({ flags: { home: "/start" } });
    await client.ready;

    expect(client.get(home)).toBe("https://louver.example/");
  });

  it("has the same reference in each read of an object", async () => {
    const { client, server } = await start({
      initial: { flags: { layout: { columns: 3 } } },
    });

    const { send } = await server.stream(0);

    send({ flags: { layout: { columns: 2 } } });
    await client.ready;

    expect(client.get(layout)).toStrictEqual({ columns: 2 });
    expect(client.get(layout)).toBe(client.get(layout));
  });

  it("reads events whose lines end with CRLF", async () => {
    const { client, server } = await start();
    const { write } = await server.stream(0);

    write(`data: ${JSON.stringify(serving("red"))}\r`);
    await pause(20);
    write("\n\r\n");
    await client.ready;

    expect(client.get(color)).toBe("red");
  });

  it("keeps the reference of an object that did not change", async () => {
    const { client, server } = await start();
    const listener = vi.fn<(value: { readonly columns: number }) => void>();
    const { send } = await server.stream(0);
    const flags = { layout: { columns: 2 } };

    client.subscribe(layout, listener);
    send({ flags });
    send({ flags });
    send({ flags: { ...flags, color: "red" } });
    await vi.waitFor(() => {
      expect(client.get(color)).toBe("red");
    });

    expect(listener.mock.calls).toStrictEqual([[{ columns: 2 }]]);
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

  it("connects again when Louver falls silent", async () => {
    const { client, firstError, server } = await start();
    const { send, write } = await server.stream(0);

    send(serving("red"));
    await client.ready;
    await vi.advanceTimersByTimeAsync(44_000);
    write(": keepalive\n\n");
    await pause(50);
    await vi.advanceTimersByTimeAsync(44_000);

    const connectionsWhileAlive = server.contexts.length;

    await vi.advanceTimersByTimeAsync(1000);
    await firstError;
    await vi.advanceTimersByTimeAsync(500);
    await server.stream(1);

    expect(connectionsWhileAlive).toBe(1);
  });

  it("stops when Louver refuses the key", async () => {
    const { client, firstError, server } = await start({}, 401);

    await client.ready;
    await passSeconds(5);

    await expect(firstError).resolves.toMatchObject({ name: "RefusedError" });
    expect(server.contexts).toHaveLength(1);
  });

  it("warns in the console when the app does not listen for errors", async () => {
    const warn = vi.spyOn(console, "warn");

    onTestFinished(() => {
      warn.mockRestore();
    });

    const { server } = await start({}, 401);

    await createClient({ sdkKey: "key", url: server.url }).ready;

    const [[text, error] = [], ...others] = warn.mock.calls;

    expect(text).toContain("Louver");
    expect(error).toMatchObject({ name: "RefusedError" });
    expect(others).toStrictEqual([]);
  });

  it("waits at most 5 seconds for Louver", async () => {
    const { client, server } = await start();

    await server.stream(0);
    await vi.advanceTimersByTimeAsync(5000);

    await expect(client.ready).resolves.toBeUndefined();
  });

  it("never shows a new user what still arrives for the previous one", async () => {
    const { client, server } = await start({
      context: { user: { key: "ada" } },
    });

    const listener = vi.fn<(value: string) => void>();
    const ofAda = await server.stream(0);

    client.subscribe(color, listener);
    ofAda.send(serving("of ada"));

    const switched = client.identify({ user: { key: "bob" } });
    const ofBob = await server.stream(1);

    ofBob.send(serving("of bob"));
    await switched;

    expect(server.contexts).toStrictEqual([
      '{"context":{"user":{"key":"ada"}}}',
      '{"context":{"user":{"key":"bob"}}}',
    ]);
    expect(listener.mock.calls).toStrictEqual([["of bob"]]);
  });

  it("shows a new user older flags rather than those of the previous one", async () => {
    const { client, server } = await start({ initial: serving("of ada") });

    await server.stream(0);

    const switched = client.identify({ user: { key: "bob" } });
    const { send } = await server.stream(1);

    send(serving("of bob"));
    await switched;

    expect(client.get(color)).toBe("of bob");
  });

  it("falls back to the defaults for a new user that Louver refuses", async () => {
    const { client, server } = await start({ initial: serving("of ada") });

    await server.stream(0);
    server.answerWith(400);
    await client.identify({ user: { key: "bob" } });

    expect(client.get(color)).toBe("grey");
  });

  it("falls back to the defaults for a new user without an answer for 5 seconds", async () => {
    const { client, server } = await start({ initial: serving("of ada") });

    await server.stream(0);

    const switched = client.identify({ user: { key: "bob" } });
    const meanwhile = client.get(color);

    await vi.advanceTimersByTimeAsync(5000);
    await switched;

    expect(meanwhile).toBe("of ada");
    expect(client.get(color)).toBe("grey");
  });

  it("shows nobody else's flags after 5 seconds, even if the user changes twice", async () => {
    const { client } = await start({ initial: serving("of ada") });
    const switched = client.identify({ user: { key: "bob" } });

    await vi.advanceTimersByTimeAsync(4000);
    void client.identify({ user: { key: "carol" } });
    await vi.advanceTimersByTimeAsync(1000);
    await switched;

    expect(client.get(color)).toBe("grey");
  });

  it("keeps the flags of a user that comes back before anybody else has flags", async () => {
    const ada = { user: { key: "ada" } };

    const { client } = await start({
      context: ada,
      initial: serving("of ada"),
    });

    const switched = client.identify({ user: { key: "bob" } });

    void client.identify(ada);
    await vi.advanceTimersByTimeAsync(5000);
    await switched;

    expect(client.get(color)).toBe("of ada");
  });

  it("is ready once the user that replaced the first one has flags", async () => {
    const { client, server } = await start();

    await server.stream(0);
    void client.identify({ user: { key: "bob" } });

    const { send } = await server.stream(1);

    send(serving("of bob"));
    await client.ready;

    expect(client.get(color)).toBe("of bob");
  });

  it("is ready after 5 seconds, even if the user changes in between", async () => {
    const { client } = await start();
    const startedAt = Date.now();

    await vi.advanceTimersByTimeAsync(4000);
    void client.identify({ user: { key: "bob" } });
    await vi.advanceTimersByTimeAsync(1000);
    await client.ready;

    expect(Date.now() - startedAt).toBe(5000);
  });

  it("leaves no timer behind when it is closed", async () => {
    const { client, server } = await start();

    await server.stream(0);
    client.close();
    await pause(50);

    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not connect for a new user after it was closed", async () => {
    const { client, server } = await start();

    await server.stream(0);
    client.close();
    await client.identify({ user: { key: "bob" } });
    await pause(50);

    expect(server.contexts).toHaveLength(1);
  });

  it("follows Louver from the values of the page to older ones, as after a restored backup", async () => {
    const { client, server } = await start({ initial: serving("red") });
    const listener = vi.fn<(value: string) => void>();
    const { send } = await server.stream(0);
    const atOnce = client.get(color);

    client.subscribe(color, listener);
    send(serving("blue"));
    await client.ready;
    send(serving("green"));
    await vi.waitFor(() => {
      expect(client.get(color)).toBe("green");
    });

    expect(atOnce).toBe("red");
    expect(listener.mock.calls).toStrictEqual([["blue"], ["green"]]);
  });

  it("does not connect again after it was closed", async () => {
    const { client, firstError, server } = await start({}, 503);

    await firstError;
    client.close();
    await passSeconds(5);

    expect(server.contexts).toHaveLength(1);
  });
});

describe(createStore, () => {
  it("has one reference for the value that came with the page, so nothing renders twice", () => {
    const { get, getInitial } = createStore({
      initial: { flags: { layout: { columns: 3 } } },
      sdkKey: "key",
      url: "https://louver.example",
    }).observe({
      default: { columns: 1 },
      key: "layout",
      parse: () => ({ columns: 3 }),
    });

    expect(get()).toStrictEqual({ columns: 3 });
    expect(get()).toBe(getInitial());
  });
});
