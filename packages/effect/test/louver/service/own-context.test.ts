import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";

import {
  Flags,
  checkout,
  createMemory,
  editor,
  startServer,
} from "#test/setup/app.ts";
import { connect, openLouver } from "#test/setup/louver-server.ts";

interface User {
  readonly groups: readonly string[];
  readonly key: string;
}

const forTesters = { users: ["ada"], where: { groups: "beta" } };

const sources = [
  {
    from: "a database",
    open: Effect.gen(function* () {
      const flags = yield* startServer(createMemory().database);
      const people = flags.as(editor);

      yield* people.turnOn(checkout, forTesters);

      yield* people.changeFlag(checkout, (flag) => ({
        ...flag,
        clientSide: true,
      }));

      return flags;
    }),
  },
  {
    from: "a server",
    open: Effect.gen(function* () {
      const { edit, handler, keys } = yield* openLouver;

      yield* edit((people) => people.turnOn(checkout, forTesters));

      yield* edit((people) =>
        people.changeFlag(checkout, (flag) => ({ ...flag, clientSide: true }))
      );

      return yield* connect(handler, { sdkKey: keys.server });
    }),
  },
];

const users = [
  { part: "the key", user: { groups: ["other"], key: "ada" } },
  { part: "a list", user: { groups: ["beta"], key: "bob" } },
];

const callAndChange = <Value>(
  { groups, key }: User,
  call: (context: { readonly user: User }) => Effect.Effect<Value>
) => {
  const user = { groups: [...groups], key };
  const effect = call({ user });

  user.key = "eve";

  user.groups[0] = "other";

  return effect;
};

describe.each(sources)(
  "an app that changes its own object before the effect runs, with flags from $from",
  ({ open }) => {
    it.effect.each(users)(
      "gets the flags of the user from the call, if it changes $part",
      ({ user }) =>
        Effect.gen(function* () {
          const { changes, forClient, get } = yield* open;

          const firstChange = yield* callAndChange(user, (context) =>
            changes(checkout, context).pipe(Stream.take(1), Stream.runCollect)
          );

          const all = yield* callAndChange(user, forClient);

          const value = yield* callAndChange(user, (context) =>
            get(checkout, context)
          );

          const valueOfVisitor = yield* callAndChange(user, (context) =>
            get(checkout).pipe(Flags.withContext(context))
          );

          assert.deepStrictEqual(
            { all, firstChange, value, valueOfVisitor },
            {
              all: { flags: { checkout: true } },
              firstChange: [true],
              value: true,
              valueOfVisitor: true,
            }
          );
        })
    );
  }
);
