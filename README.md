# Louver

Feature flags that you run yourself. Turn a feature on for a few users, watch it, then turn it on for everyone, without a new release.

Louver is in development. It is not on npm yet, and the dashboard does not exist yet.

> [!WARNING]
> Louver uses APIs that can still change: the parts of Effect that are marked as unstable, a release candidate of Drizzle, and a beta of Alchemy. An update can break your app or your installation. Use fixed versions, and back up your data before you update.

## Choose how to run it

- **Inside your app.** Your [Effect](https://effect.website) app keeps the flags in its own database, SQLite or Postgres. You do not run a separate server. Start with the [README of `@louver/effect`](packages/effect/README.md).
- **As its own server.** One installation holds the flags of all your apps, with users and roles. It runs in Docker or on Cloudflare. Start with the [README of `infra`](infra/README.md).

## Read flags

| Your code | Package |
| --- | --- |
| Effect | [`@louver/effect`](packages/effect/README.md) |
| React | [`@louver/react`](packages/react/README.md) |
| Any other TypeScript, in browsers and on servers | [`@louver/client`](packages/client/README.md) |

All packages get a change within seconds. If Louver is not reachable, they keep the last values that they received.

An AI assistant can also manage flags. [`@louver/mcp`](packages/mcp/README.md) adds the endpoint for it to your app. An installation already has it.

## Projects, environments, and roles

A project is usually one app. It has environments, such as `production` and `staging`. A flag belongs to a project and has its own configuration in each environment.

An installation holds many projects. Each user has one role per project:

| Role     | Can                                             |
| -------- | ----------------------------------------------- |
| `viewer` | See the project                                 |
| `editor` | Also change flags                               |
| `admin`  | Also manage environments, SDK keys, and members |

An owner can do everything in all projects. The first user of an installation is an owner.

## Work on Louver

You need [Vite+](https://viteplus.dev) and Docker.

```sh
vp install
vp run test:changed
vp run ready
```

`test:changed` runs the tests of the files that you changed. `ready` runs all checks.
