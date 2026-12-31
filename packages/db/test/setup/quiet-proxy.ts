import { once } from "node:events";
import type { AddressInfo, Server, Socket } from "node:net";
import { connect, createServer } from "node:net";

import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Predicate from "effect/Predicate";
import * as Redacted from "effect/Redacted";

const hasPort = (
  address: ReturnType<Server["address"]>
): address is AddressInfo => Predicate.isObject(address);

/** Stands between a client and its Postgres server. After `goQuiet`, the open connections stay open, but nothing arrives any more. New connections work. `hangUp` closes all connections. */
export const startQuietProxy = Effect.fnUntraced(function* (
  url: Redacted.Redacted
) {
  const target = new URL(Redacted.value(url));
  const pairs: { readonly client: Socket; readonly server: Socket }[] = [];

  const proxy = createServer((client) => {
    const server = connect(Number(target.port), target.hostname);

    client.pipe(server);

    server.pipe(client);

    client.on("error", () => {
      server.destroy();
    });

    client.on("close", () => {
      server.destroy();
    });

    server.on("error", () => {
      client.destroy();
    });

    pairs.push({ client, server });
  });

  const hangUp = Effect.sync(() => {
    Arr.forEach(pairs, ({ client }) => {
      client.destroy();
    });
  });

  yield* Effect.acquireRelease(
    Effect.promise(() => once(proxy.listen(0, "127.0.0.1"), "listening")),
    () =>
      Effect.andThen(
        hangUp,
        Effect.promise(() => once(proxy.close(), "close"))
      )
  );

  const { port } = yield* Effect.succeed(proxy.address()).pipe(
    Effect.filterOrFail(hasPort),
    Effect.orDie
  );

  const goQuiet = Effect.sync(() => {
    Arr.forEach(pairs, ({ client, server }) => {
      client.unpipe(server).resume();

      server.unpipe(client).resume();
    });
  });

  return {
    goQuiet,
    hangUp,
    url: Redacted.make(
      `postgres://${target.username}@127.0.0.1:${port}${target.pathname}`
    ),
  };
});
