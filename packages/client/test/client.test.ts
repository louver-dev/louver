import { Flag, createClient } from "@louver/client";
import {
  describe,
  expect,
  expectTypeOf,
  it,
  onTestFinished,
  vi,
} from "vite-plus/test";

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

    await expect.poll(() => client.get(color)).toBe("blue");

    expect(before).toBe("grey");
    expect(listener.mock.calls).toStrictEqual([["red"], ["blue"]]);
  });

  it("returns the same object from each read", async () => {
    const { client } = await start({ initial: { flags: { layout: 3 } } });

    const layout = {
      default: { columns: 1 },
      key: "layout",
      parse: () => ({ columns: 3 }),
    };

    const first = client.get(layout);

    expect(first).toStrictEqual({ columns: 3 });
    expect(client.get(layout)).toBe(first);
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

    await expect.poll(() => client.get(color)).toBe("blue");

    expect(stopped).not.toHaveBeenCalled();
  });

  it("has the default for a value of another type", async () => {
    const { client, server } = await start();

    const { send } = await server.stream(0);

    send({ flags: { beta: "true", color: 1, limit: "1" } });

    await client.ready;

    expect(client.get(Flag.boolean("beta", { default: false }))).toBe(false);
    expect(client.get(color)).toBe("grey");
    expect(client.get(Flag.number("limit", { default: 5 }))).toBe(5);
  });

  it("has only the values in the list of the flag", async () => {
    const { client, server } = await start();

    const { send } = await server.stream(0);

    const theme = Flag.oneOf("theme", {
      default: "light",
      values: ["light", "dark"],
    });

    send({ flags: { theme: "dark" } });

    await client.ready;

    const dark = client.get(theme);

    expectTypeOf(dark).toEqualTypeOf<"dark" | "light">();

    send({ flags: { theme: "blue" } });

    await expect.poll(() => client.get(theme)).toBe("light");

    expect(dark).toBe("dark");
  });

  it("has the default for a value that the schema does not accept", async () => {
    const { client, server } = await start();

    const { send } = await server.stream(0);

    const read = (
      validate: Parameters<
        typeof Flag.make<number>
      >[1]["schema"]["~standard"]["validate"]
    ) =>
      client.get(
        Flag.make("columns", {
          default: 1,
          schema: { "~standard": { validate } },
        })
      );

    send({ flags: { columns: 2 } });

    await client.ready;

    const withIssues = read(() => ({ issues: [{}], value: 2 }));

    const later = read(async () => {
      await Promise.reject(new Error("no lookup"));

      return { value: 2 };
    });

    const broken = read(() => {
      throw new Error("not a number");
    });

    expect([withIssues, later, broken]).toStrictEqual([1, 1, 1]);
  });

  it("has null when Louver serves it and the schema allows it", async () => {
    const { client, server } = await start();

    const { send } = await server.stream(0);

    send({ flags: { banner: null } });

    await client.ready;

    expect(client.get(banner)).toBeNull();
  });

  it("warns in the console when the app does not listen for errors", async () => {
    const warn = vi.spyOn(console, "warn");

    onTestFinished(() => {
      warn.mockRestore();
    });

    const { server } = await start({}, 401);

    await createClient({ sdkKey: "key", url: server.url }).ready;

    const [[text, error] = [], ...others] = warn.mock.calls;

    expect(text).toContain(server.url);
    expect(error).toMatchObject({ name: "RefusedError" });
    expect(others).toStrictEqual([]);
  });

  it("leaves no timer behind when it is closed", async () => {
    const { client, server } = await start();

    const { ended } = await server.stream(0);

    client.close();

    await ended();

    expect(vi.getTimerCount()).toBe(0);
  });
});
