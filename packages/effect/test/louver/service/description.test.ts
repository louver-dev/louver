import { assert, describe, it } from "@effect/vitest";
import * as Louver from "@louver/effect/Louver";
import * as Effect from "effect/Effect";

import { Flags, checkout, createMemory, editor } from "#test/setup/app.ts";
import { Shop } from "#test/setup/shop.ts";
import { Teams } from "#test/setup/teams.ts";

const wrongUsers = Effect.gen(function* () {
  const { forClient, get } = yield* Shop;

  // @ts-expect-error No user has this plan.
  yield* get(checkout, { user: { key: "ada", plan: "pr0" } });

  // @ts-expect-error No user has this attribute.
  yield* get(checkout, { user: { key: "ada", plam: "pro" } });

  // @ts-expect-error This is a text and not a number.
  yield* get(checkout, { user: { key: "ada", seats: "3" } });

  // @ts-expect-error The app did not describe teams.
  yield* get(checkout, { team: { key: "shop" } });

  // @ts-expect-error No user has this plan.
  yield* forClient({ user: { key: "ada", plan: "pr0" } });

  // @ts-expect-error No user has this plan.
  Shop.withContext({ user: { key: "ada", plan: "pr0" } });
});

const wrongGroups = Effect.gen(function* () {
  const { as } = yield* Shop.Changes;
  const people = as(editor);

  // @ts-expect-error No user has this plan.
  yield* people.turnOn(checkout, { where: { plan: "pr0" } });

  // @ts-expect-error No user has this attribute.
  yield* people.turnOn(checkout, { where: [{ plan: "pro" }, { plam: "pro" }] });

  // @ts-expect-error This is a text and not a number.
  yield* people.serve(checkout, true, { where: { seats: "3" } });
});

const wrongTeams = Effect.gen(function* () {
  const { get } = yield* Teams;
  const { as } = yield* Teams.Changes;

  // @ts-expect-error This is a text and not a number.
  yield* get(checkout, { team: { key: "shop", size: "3" } });

  // @ts-expect-error The app did not describe devices.
  yield* get(checkout, { device: { key: "phone" } });

  // @ts-expect-error This is an attribute of a team and not of a user.
  yield* as(editor).turnOn(checkout, { where: { size: 3 } });
});

const wrongWithoutDescription = Effect.gen(function* () {
  const { get } = yield* Flags;

  // @ts-expect-error This is an object and not a text, a number or a boolean.
  yield* get(checkout, { user: { key: "ada", address: { city: "Berlin" } } });

  // @ts-expect-error The key of the user is missing.
  yield* get(checkout, { user: { plan: "pro" } });
});

const wrongDescriptions = () => [
  // @ts-expect-error There is no such type of an attribute.
  Louver.Service<Shop>()("test/Wrong", { user: { seats: "integer" } }),
  // @ts-expect-error Every user has a key, so it is not an attribute.
  Louver.Service<Shop>()("test/Wrong", { user: { key: "text" } }),
  // @ts-expect-error Only one of the two describes the users.
  Louver.Service<Shop>()("test/Wrong", { contexts: {}, user: {} }),
];

describe("a description of the users", () => {
  it.effect("changes only what TypeScript accepts", () =>
    Effect.gen(function* () {
      const { get } = yield* Shop;
      const { as } = yield* Shop.Changes;

      yield* as(editor).turnOn(checkout, {
        where: [{ groups: "beta", plan: ["free", "pro"] }, { seats: [3, 4] }],
      });

      const values = yield* Effect.all(
        [
          get(checkout, {
            user: { groups: ["beta", "staff"], key: "1", plan: "pro" },
          }),
          get(checkout, { user: { key: "2", seats: 3 } }),
          get(checkout, { user: { key: "3", plan: "pro" } }),
          get(checkout),
        ],
        { concurrency: 1 }
      );

      assert.deepStrictEqual(values, [true, true, false, false]);
    }).pipe(Effect.provide(Shop.layer(createMemory())))
  );

  it.effect("can name other kinds, such as a team", () =>
    Effect.gen(function* () {
      const { get } = yield* Teams;
      const { as } = yield* Teams.Changes;

      yield* as(editor).turnOn(checkout, { where: { plan: "pro" } });

      const value = yield* get(checkout, {
        team: { key: "shop", size: 3 },
        user: { key: "ada", plan: "pro" },
      });

      assert.isTrue(value);
    }).pipe(Effect.provide(Teams.layer(createMemory())))
  );

  it("lets TypeScript report a wrong attribute, value and kind", () => {
    const mistakes = [
      wrongUsers,
      wrongGroups,
      wrongTeams,
      wrongWithoutDescription,
      wrongDescriptions,
    ];

    assert.lengthOf(mistakes, 5);
  });
});
