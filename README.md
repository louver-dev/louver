# Louver

> [!WARNING]
> Louver is still under development, and its packages are not on npm yet. An update can break your app or your data, so make a backup first.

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

## Start here

| You want to | Read |
| --- | --- |
| Add flags to an [Effect](https://effect.website) app, without another server | [`@louver/effect`](packages/effect/README.md) |
| Run one Louver server with a [dashboard](infra/README.md#what-the-dashboard-can-do) for all your apps, with Docker or on Cloudflare | [Louver server](infra/README.md) |
| Read flags in React | [`@louver/react`](packages/react/README.md) |
| Read flags in other TypeScript code | [`@louver/client`](packages/client/README.md) |
| Let an AI assistant manage the flags of your Effect app | [`@louver/mcp`](packages/mcp/README.md) |

Your apps get a change within seconds, without a restart. If Louver is not available, they keep the last values.

## Terms

- A project is usually one app. It has flags and environments.
- An environment is, for example, `production` or `staging`. Each environment turns a flag on or off on its own.
- A segment is a group, such as beta testers, that the rules of many flags can use. Each environment has its own members.
- An SDK key lets an app read the flags of one environment. A `client` key is for browsers and public. A `server` key is secret.

## Security, contributions, and license

Report security problems [privately](SECURITY.md), not in an issue. To change Louver itself, read [CONTRIBUTING.md](CONTRIBUTING.md). Louver has the [ISC license](LICENSE).
