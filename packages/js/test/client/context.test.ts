import type { Client } from "@louver/js";
import { createClient } from "@louver/js";
import { describe, expect, it, onTestFinished } from "vite-plus/test";

import { color, serving } from "#test/setup/any-client.ts";
import { startServer } from "#test/setup/server.ts";

interface Account {
  readonly key: string;
  readonly plan?: string | undefined;
}

const wrongContexts = (
  { identify }: Client,
  visitor: { readonly key: string; readonly since?: Date }
) => {
  const options = { sdkKey: "key", url: "https://shop.example.com" };

  return [
    // @ts-expect-error This is a date and not a text, a number or a boolean.
    createClient({ ...options, context: { user: visitor } }),
    // @ts-expect-error The key of the user is missing.
    createClient({ ...options, context: { user: { plan: "pro" } } }),
    // @ts-expect-error This is a date and not a text, a number or a boolean.
    identify({ user: visitor }),
    // @ts-expect-error The key is a number and not a text.
    identify({ user: { key: 7 } }),
    // @ts-expect-error This is a text and not a context.
    identify("ada"),
  ];
};

describe("the context of a client", () => {
  it("can be an `interface` of the app, and what is `undefined` counts as missing", async () => {
    const { contexts, startWith, stop, url } = await startServer();

    onTestFinished(stop);

    startWith(`data: ${JSON.stringify(serving("red"))}\n\n`);

    const ada: Account = { key: "ada", plan: "pro" };
    const { key, plan }: Account = { key: "grace" };
    const grace: Account = { key, plan };

    const client = createClient({
      context: { user: ada },
      sdkKey: "key",
      url,
    });

    onTestFinished(client.close);

    await client.ready;

    await client.identify({ user: grace });

    expect(client.get(color)).toBe("red");

    expect(contexts).toStrictEqual([
      '{"context":{"user":{"key":"ada","plan":"pro"}},"sdkKey":"key"}',
      '{"context":{"user":{"key":"grace"}},"sdkKey":"key"}',
    ]);
  });

  it("lets TypeScript report a wrong attribute and a missing key", () => {
    expect(wrongContexts).toBeTypeOf("function");
  });
});
