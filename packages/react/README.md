# @louver/react

Reads [Louver](../louver/README.md) flags in React 19. You need the address of an app that serves `Embedded.routes`, and an SDK key of kind `client`. That key is public.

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

A component with `useFlag` renders again when its flag changes. A new `context`, for example after a login, loads the flags of that user.

Each `FlagsProvider` keeps one connection open. Over HTTP/1.1, a browser opens at most six per address, for all tabs together. So serve the routes over HTTP/2, which every common proxy and host does, or from an address of their own. Otherwise the seventh tab waits, and your app with it.

Lost connections and a refused key are warnings in the console. Pass `onError` to handle them yourself.

## Render on a server

Without `initial`, the server and the first render in the browser use the defaults. Evaluate the flags on the server with `flags.forClient` from `louver`, and pass the same result as `initial` on both sides. The page then shows the right values at once, and hydration matches.

## Set flags in tests and stories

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

List the same definitions that your components read. All other flags have their default.
