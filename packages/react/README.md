# @louver/react

Read [Louver](../../README.md) flags in React 19. Louver is not on npm yet.

## Quick start

You need an SDK key of the kind `client`, and the address of a Louver server, or of an app that serves browsers with [`@louver/js`](../js/README.md#serve-browsers-and-other-services) or [`@louver/effect`](../effect/README.md#serve-browsers-and-other-services). This key is public.

```tsx
// app.tsx
import { Flag, FlagsProvider, useFlag } from "@louver/react";

const newCheckout = Flag.boolean("new-checkout");

const Checkout = () =>
  useFlag(newCheckout) ? <p>New checkout</p> : <p>Old checkout</p>;

export const App = () => (
  <FlagsProvider
    context={{ user: { key: "4711" } }}
    sdkKey="louver_client_…"
    url="http://localhost:3000"
  >
    <Checkout />
  </FlagsProvider>
);
```

When a flag changes, the component renders again. When `context` changes, for example after a login, the provider loads the flags of the new user.

Until the new flags arrive, the page shows the flags of the previous user. If they do not arrive within 5 seconds after the last change of `context`, it shows the default values. To show the default values at once, pass a `key` for each user. This example also works while nobody is signed in:

```tsx
<FlagsProvider
  key={user?.id}
  context={user ? { user: { key: user.id } } : undefined}
  sdkKey="louver_client_…"
  url="http://localhost:3000"
>
  <Checkout />
</FlagsProvider>
```

React then starts everything inside `FlagsProvider` again, so the components lose their state. If you also pass `initial`, the page shows those values until the new flags arrive, so pass the values of the new user.

If you always get `false`, make sure that browsers can read the flag. In the dashboard of a Louver server, edit the flag and check "Also for browsers and mobile apps". If your own app serves the flags, set `clientSide: true` with `changeFlag`.

`Flag` also has `string`, `number`, `oneOf`, and `make`. See [Use flags with other values](../js/README.md#use-flags-with-other-values).

## Test your components

`TestFlagsProvider` returns fixed values and opens no connection. It also works in Storybook.

```tsx
<TestFlagsProvider values={[[newCheckout, true]]}>
  <Checkout />
</TestFlagsProvider>
```

Pass the same flag object that your component reads. All other flags have their default value.

## Render on a server

Without more setup, the server and the first render in the browser use the default values. To render the correct values immediately:

1. On the server, get the values with `await louver.forClient({ user })` from [`@louver/js`](../js/README.md), or with `forClient` of the service from [`@louver/effect`](../effect/README.md#show-the-correct-values-immediately).
2. Pass them to `FlagsProvider` as `initial`, on the server and in the browser. Both must get the same values, because different values break hydration.

## Good to know

- If the connection is lost, the flags keep their last values, and the console shows a warning. To handle the error yourself, pass `onError`.
- A hidden browser tab gets no changes, not even when a flag is turned off: it disconnects two seconds after a person leaves it, and loads the current flags when they return. The same is true for a picture-in-picture window of that tab.
- Each `FlagsProvider` in a visible tab keeps one connection open. Over HTTP/1.1, a browser allows six connections to one address, so the seventh visible window waits. Serve the routes over HTTP/2.
