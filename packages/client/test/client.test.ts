import { Flag, createClient } from "@louver/client";
import { describe, expect, it, onTestFinished, vi } from "vite-plus/test";

import { color, serving, start } from "./setup/client.ts";

const isBannerText = (value: unknown): value is string | null =>
  typeof value === "string" || value === null;

const banner = Flag.make<string | null>("banner", {
  default: "Welcome",
  schema: {
    "~standard": {
      validate: (value) =>
        isBannerText(value)
          ? { value }
          : { issues: [{ message: "not a banner" }] },
    },
  },
});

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

  it("leaves no timer behind when it is closed", async () => {
    const { client, server } = await start();

    const { ended } = await server.stream(0);

    client.close();
    await ended();

    expect(vi.getTimerCount()).toBe(0);
  });
});
