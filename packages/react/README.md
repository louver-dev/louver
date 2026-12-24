# @louver/react

Reads [Louver](../effect/README.md) flags in React 19.

You need two things:

- The address of an app that serves `Embedded.routes`. See [Run Louver in your app](../effect/README.md#run-louver-in-your-app).
- An SDK key with the kind `client`. This key is public. It returns only the values of flags with `clientSide: true`.

```tsx
// src/app.tsx
import { Flag, FlagsProvider, useFlag } from "@louver/react";

const newCheckout = Flag.boolean("new-checkout", { default: false });

const Checkout = () =>
  useFlag(newCheckout) ? <p>New checkout</p> : <p>Old checkout</p>;

export const App = ({ userKey }: { readonly userKey: string }) => (
  <FlagsProvider
    context={{ user: { key: userKey } }}
    sdkKey="louver_client_…"
    url="http://localhost:3000"
  >
    <Checkout />
  </FlagsProvider>
);
```

When a flag changes, each component that reads it with `useFlag` renders again. When `context` changes, for example after a login, the provider loads the flags of the new user.

Each `FlagsProvider` keeps one connection open. Over HTTP/1.1, a browser opens at most six connections to one address, for all tabs together. If a user opens a seventh tab, that tab waits, and so do the other requests of your app to that address. To prevent this, serve the routes over HTTP/2 or from a separate address.

If the connection is lost or Louver rejects the SDK key, the browser console shows a warning. To handle these errors in your code, pass `onError`.

## Render on a server

By default, the server and the first render in the browser use the default values. To render the correct values immediately:

1. Evaluate the flags on the server with `flags.forClient` from `@louver/effect`.
2. Pass the result to `FlagsProvider` as `initial` on the server and in the browser. Both must get the same result, because different values break hydration.

## Set flags in tests and stories

`TestFlagsProvider` returns fixed values and does not open a connection.

```tsx
// src/app.stories.tsx
import { Flag, TestFlagsProvider, useFlag } from "@louver/react";

const newCheckout = Flag.boolean("new-checkout", { default: false });

const Checkout = () =>
  useFlag(newCheckout) ? <p>New checkout</p> : <p>Old checkout</p>;

export const story = (
  <TestFlagsProvider values={[[newCheckout, true]]}>
    <Checkout />
  </TestFlagsProvider>
);
```

Pass the same flag objects that your components read. All other flags have their default value.
