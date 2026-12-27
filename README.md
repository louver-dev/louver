# Louver

Feature flags that you run yourself. Turn a feature on for a few users, then for everyone, without a new release.

```ts
const newCheckout = Flag.boolean("new-checkout");

const program = Effect.gen(function* () {
  // Turn it on for 10 percent of the users
  yield* Management.turnOn(newCheckout, { percent: 10 });

  // Read it for one user
  const isNew = yield* Flags.get(newCheckout).pipe(
    Flags.withContext({ user: { key: "ada" } })
  );
});
```

> [!WARNING]
> Louver is in development. It is not on npm. It uses unstable parts of Effect, a release candidate of Drizzle, and a beta of Alchemy. An update can break your app, so use fixed versions and back up your data.

## Start here

| You want to | Read |
| --- | --- |
| Add flags to an [Effect](https://effect.website) app, without another server | [`@louver/effect`](packages/effect/README.md) |
| Run one Louver server with a [dashboard](infra/README.md#what-the-dashboard-can-do) for all your apps, with Docker or on Cloudflare | [Louver server](infra/README.md) |
| Read flags in React | [`@louver/react`](packages/react/README.md) |
| Read flags in other TypeScript code | [`@louver/client`](packages/client/README.md) |
| Let an AI assistant manage the flags of your Effect app | [`@louver/mcp`](packages/mcp/README.md) |

Apps get a change within seconds and do not need a restart. If Louver is not available, they keep the last values.

## Terms

- A project is usually one app. It has flags and environments.
- An environment is, for example, `production` or `staging`. Each environment turns a flag on or off on its own.
- A segment is a group, such as beta testers, that the rules of many flags can use. Each environment has its own members.
- An SDK key lets an app read the flags of one environment. A `client` key is for browsers and public. A `server` key is secret.

## Work on Louver

You need [Vite+](https://viteplus.dev) and Docker.

```sh
vp install
vp run demo         # the server and its dashboard, with example data
vp run test:changed # tests for the files that you changed
vp run ready        # all checks and tests, except those in browsers
vp run e2e          # the tests in browsers
```

## Security and license

Report security problems [privately](SECURITY.md), not in an issue. Louver has the [ISC license](LICENSE).
