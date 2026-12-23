# @louver/client

Reads [Louver](../louver/README.md) flags in browsers and everywhere else that has `fetch`. It has no dependencies. For React, use [`@louver/react`](../react/README.md).

You need the address of an app that serves `Embedded.routes`, and an SDK key of kind `client`. That key is public. It only gives out the values of flags with `clientSide`.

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

- `client.ready` ends with the first flags, and after 5 seconds at the latest. Until then, a flag has its default.
- `client.identify(context)` switches to another user, for example after a login.
- `stop()` ends the subscription. `client.close()` ends the connection.

If you declare the type of your context yourself, use `type`. TypeScript rejects an `interface` here.

Each client keeps one connection open. Over HTTP/1.1, a browser opens at most six per address, for all tabs together. So serve the routes over HTTP/2, which every common proxy and host does, or from an address of their own. Otherwise the seventh tab waits, and your app with it.

Lost connections and a refused key are warnings in the console. Pass `onError` to handle them yourself.

## Flags with other values

`Flag.string` and `Flag.number` work like `Flag.boolean`. For everything else, `Flag.make` takes a [Standard Schema](https://standardschema.dev), such as one from Zod or Valibot. If a value does not fit the schema, the flag has its default.

## Render without flicker

A server with `louver` can evaluate the flags for the page. Put the result of `flags.forClient` into the page and pass it as `initial`. The client then has the values from the start.
