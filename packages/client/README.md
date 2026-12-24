# @louver/client

Reads [Louver](../effect/README.md) flags in browsers and in other runtimes that have `fetch`. It has no dependencies. For React, use [`@louver/react`](../react/README.md).

You need two things:

- The address of an app that serves `Embedded.routes`. See [Run Louver in your app](../effect/README.md#run-louver-in-your-app).
- An SDK key with the kind `client`. This key is public. It returns only the values of flags with `clientSide: true`.

```ts
// src/browser.ts
import { Flag, createClient } from "@louver/client";

const newCheckout = Flag.boolean("new-checkout", { default: false });

const client = createClient({
  context: { user: { key: "ada", plan: "pro" } },
  sdkKey: "louver_client_…",
  url: "http://localhost:3000",
});

await client.ready;
console.log(client.get(newCheckout));

const stop = client.subscribe(newCheckout, (isOn) => {
  console.log("changed to", isOn);
});
```

- `client.ready` resolves when the first flags arrive, or after 5 seconds. Until then, each flag has its default value.
- `client.identify(context)` loads the flags of another user, for example after a login.
- `stop()` ends the subscription.
- `client.close()` closes the connection. The flags keep their last values.

If you declare a type for your context, use `type`. TypeScript does not accept an `interface` here.

Each client keeps one connection open. Over HTTP/1.1, a browser opens at most six connections to one address, for all tabs together. If a user opens a seventh tab, that tab waits, and so do the other requests of your app to that address. To prevent this, serve the routes over HTTP/2 or from a separate address.

If the connection is lost or Louver rejects the SDK key, the browser console shows a warning. To handle these errors in your code, pass `onError`.

## Flags with other values

`Flag.string` and `Flag.number` work like `Flag.boolean`. If a flag has a fixed list of values, use `Flag.oneOf`. TypeScript then knows each value:

```ts
const theme = Flag.oneOf("theme", {
  default: "light",
  values: ["light", "dark"],
});

const current = client.get(theme); // "light" | "dark"
```

For other types, pass a [Standard Schema](https://standardschema.dev) to `Flag.make`, for example from Zod or Valibot. The schema must validate synchronously. If a value is not in the list or does not match the schema, the flag has its default value.

## Render without flicker

If your server uses `@louver/effect`, it can send the flags with the page. Put the result of `flags.forClient` into the page and pass it to `createClient` as `initial`. The client then has the correct values immediately.
