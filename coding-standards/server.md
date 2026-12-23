---
paths:
  - "apps/worker/**"
  - "infra/**"
  - "packages/api/**"
  - "packages/auth/**"
  - "packages/contracts/**"
  - "packages/db/**"
  - "packages/louver/**"
  - "packages/mcp/**"
  - "packages/rpc/**"
  - "packages/server/**"
---

# Server

## Effect

Start with `node_modules/effect/AGENTS.md`, the guide for the installed version, and open the examples it links for your change.

- **Effect first**: reach for Effect's own API before a package. Arrays, strings and objects keep their plain JavaScript methods.
- **Promises stop at the boundary**: wrap a Promise-based library once, where it enters our code. `Effect.promise` only for Promises that cannot fail.

## RPCs, errors and logs

- **Services hold the logic**: each Domain Module has an Effect service with its queries and rules. Handlers only call it.
- **Expected failure or defect**: a failure the caller can act on is a tagged error in `packages/contracts`, next to the schemas. Everything else is a defect (`Effect.orDie`).
- **Ids only**: logs and error messages identify everything by id. Names, e-mail addresses and content stay out.
