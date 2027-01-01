# @louver/js

Read [Louver](../../README.md) flags in browsers and in Node. For React, use [`@louver/react`](../react/README.md). For Effect, use [`@louver/effect`](../effect/README.md).

Louver is not on npm yet.

## Quick start

You need the address of an app that serves [`Louver.routes`](../effect/README.md#read-flags-in-a-browser) and an SDK key of the kind `client`, also in Node. This key is public. Never pass a key of the kind `server` to `createClient`, because it is secret.

```ts
// browser.ts
import { Flag, createClient } from "@louver/js";

const newCheckout = Flag.boolean("new-checkout");

const client = createClient({
  context: { user: { key: "ada", plan: "pro" } },
  sdkKey: "louver_client_…",
  url: "http://localhost:3000",
});

await client.ready;
console.log(client.get(newCheckout));

client.subscribe(newCheckout, (isOn) => {
  console.log("changed to", isOn);
});
```

If you always get `false`, make sure that browsers can read the flag. In the dashboard of a Louver server, edit the flag and check "Also for browsers and mobile apps". If your own Effect app serves the flags, call `Management.allowBrowsers` once there.

| Call | What it does |
| --- | --- |
| `await client.ready` | Waits for the first flags, for at most 5 seconds |
| `client.get(flag)` | Returns the current value |
| `client.subscribe(flag, listener)` | Calls the listener after each change, and returns a function that stops it |
| `await client.identify(context)` | Loads the flags of another user, for example after a login |
| `client.close()` | Closes the connection |

Until the first flags arrive, you get the default values. If the connection is lost, you keep the last values, and the console shows a warning. The client connects again by itself, usually within a second after the browser is online again. It stops only when Louver rejects the SDK key or the context. To handle the error yourself, pass `onError`.

## Use flags with other values

```ts
const greeting = Flag.string("greeting", { default: "Hello" });
const pageSize = Flag.number("page-size", { default: 20 });

// "light" | "dark"
const theme = Flag.oneOf("theme", {
  default: "light",
  values: ["light", "dark"],
});
```

For other types, pass a [Standard Schema](https://standardschema.dev), for example from Zod or Valibot, to `Flag.make`. The schema must validate synchronously. If a value does not match, you get the default value.

## Show the correct values immediately

If your server uses `@louver/effect`, it can send the values with the page:

1. On the server, put the result of `Flags.forClient` into the page.
2. In the browser, pass it to `createClient` as `initial`.

## Good to know

- A hidden browser tab gets no changes, not even when a flag is turned off: it disconnects two seconds after a person leaves it, and loads the current flags when they return. The same is true for a picture-in-picture window of that tab.
- Each client in a visible tab keeps one connection open. Over HTTP/1.1, a browser allows six connections to one address, so the seventh visible window waits. Serve the routes over HTTP/2.
- If you declare a type for your context, use `type`. TypeScript does not accept an `interface` here.
