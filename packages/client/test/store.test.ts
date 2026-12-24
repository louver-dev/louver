import { Flag, createClient } from "@louver/client";
import { createStore } from "@louver/client/store";
import { describe, expect, it, vi } from "vite-plus/test";

import { color, passSeconds, serving, start } from "./setup/client.ts";

const isLayout = (value: unknown): value is { readonly columns: number } =>
  typeof value === "object" && value !== null && "columns" in value;

const layout = Flag.make("layout", {
  default: { columns: 1 },
  schema: {
    "~standard": {
      validate: (value) =>
        isLayout(value)
          ? { value: { columns: value.columns } }
          : { issues: [{ message: "not a layout" }] },
    },
  },
});

describe(createClient, () => {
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

  it("does not connect for a new user after it was closed", async () => {
    const { client, server } = await start();

    await server.stream(0);
    client.close();
    await client.identify({ user: { key: "bob" } });
    await passSeconds(5);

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
