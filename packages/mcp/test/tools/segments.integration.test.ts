import { assert, it } from "@effect/vitest";
import type { FlagDefinition } from "@louver/effect";
import * as Effect from "effect/Effect";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";

import { App, awaitServed, production } from "#test/setup/app.ts";
import { connect } from "#test/setup/client.ts";

const newCheckout = {
  default: false,
  key: "new-checkout",
  parse: (value) => (Predicate.isBoolean(value) ? value : undefined),
} satisfies FlagDefinition<boolean>;

const testers = { project: "shop", segment: "beta-testers" };
const flag = { flag: "new-checkout", project: "shop" };

const members = {
  excluded: [{ keys: ["eve"], kind: "user" }],
  included: [{ keys: ["ada", "eve"], kind: "user" }],
  rules: [
    {
      conditions: [
        {
          attribute: "country",
          kind: "user",
          negate: false,
          test: { operator: "in", values: ["DE"] },
          type: "attribute",
        },
      ],
    },
  ],
};

const onlyForTesters = {
  fallthrough: { type: "variant", variant: "off" },
  offVariant: "off",
  on: true,
  rules: [
    {
      conditions: [{ negate: false, segment: "beta-testers", type: "segment" }],
      id: "testers",
      serve: { type: "variant", variant: "on" },
    },
  ],
  targets: [],
};

const decodeVersion = Schema.decodeUnknownEffect(
  Schema.Struct({
    result: Schema.Struct({
      environments: Schema.Tuple([Schema.Struct({ version: Schema.String })]),
    }),
  })
);

const decodeRevisions = Schema.decodeUnknownEffect(
  Schema.Struct({
    result: Schema.Struct({
      revisions: Schema.Array(
        Schema.Struct({
          actorId: Schema.String,
          config: Schema.Unknown,
          revision: Schema.Int,
        })
      ),
    }),
  })
);

const connectWithTesters = Effect.gen(function* () {
  const connection = yield* connect("editor");
  const { call, versionsOf } = connection;

  const created = yield* call("create_segment", {
    description: "They try new features",
    key: "beta-testers",
    project: "shop",
  });

  const versionOfTesters = call("get_segment", testers).pipe(
    Effect.flatMap(decodeVersion),
    Effect.map(({ result }) => result.environments[0].version)
  );

  const saveMembers = (expectedVersion: string) =>
    call("save_segment", {
      ...production,
      ...testers,
      config: members,
      expectedVersion,
    });

  const useTesters = Effect.gen(function* () {
    yield* call("create_flag", { key: "new-checkout", project: "shop" });

    const { config: expectedVersion } = yield* versionsOf(flag);

    return yield* call("save_flag_config", {
      ...flag,
      ...production,
      config: onlyForTesters,
      expectedVersion,
    });
  });

  return { ...connection, created, saveMembers, useTesters, versionOfTesters };
});

it.live("a flag serves a variant to the users in a segment", () =>
  Effect.gen(function* () {
    const { call, created, saveMembers, useTesters, versionOfTesters } =
      yield* connectWithTesters;

    const createdVersion = yield* versionOfTesters;
    const saved = yield* saveMembers(createdVersion);
    const version = yield* versionOfTesters;

    yield* useTesters;

    yield* awaitServed(newCheckout, "ada", true);

    yield* awaitServed(newCheckout, "eve", false);

    const segment = {
      description: "They try new features",
      key: "beta-testers",
      name: "beta-testers",
    };

    assert.deepStrictEqual(created, { result: segment });

    assert.deepStrictEqual(saved, { result: { version } });

    const savedSegment = yield* call("get_segment", testers);

    assert.deepStrictEqual(savedSegment, {
      result: {
        ...segment,
        environments: [{ config: members, environment: "production", version }],
      },
    });

    const listed = yield* call("list_segments", { project: "shop" });

    assert.deepStrictEqual(listed, {
      result: { segments: [segment] },
    });
  }).pipe(Effect.scoped, Effect.provide(App))
);

it.live("the assistant learns why a user gets a variant", () =>
  Effect.gen(function* () {
    const { call, saveMembers, useTesters, versionOfTesters } =
      yield* connectWithTesters;

    const createdVersion = yield* versionOfTesters;

    yield* saveMembers(createdVersion);

    yield* useTesters;

    const explain = (user: Readonly<Record<string, string>>) =>
      call("explain_flag", { ...flag, ...production, context: { user } });

    const forGerman = yield* explain({ country: "DE", key: "bob" });

    assert.deepStrictEqual(forGerman, {
      result: {
        reason: { rollout: false, rule: "testers", type: "rule" },
        value: true,
        variant: "on",
      },
    });

    const withoutCountry = yield* explain({ key: "bob" });

    assert.deepStrictEqual(withoutCountry, {
      result: {
        reason: { rollout: false, type: "fallthrough" },
        value: false,
        variant: "off",
      },
    });
  }).pipe(Effect.scoped, Effect.provide(App))
);

it.live("a refused change of a segment names what stands in the way", () =>
  Effect.gen(function* () {
    const { call, saveMembers, useTesters, versionOfTesters } =
      yield* connectWithTesters;

    const outdated = yield* versionOfTesters;

    yield* saveMembers(outdated);

    const stale = yield* saveMembers(outdated);

    yield* useTesters;

    const used = yield* call("delete_segment", testers);

    yield* call("delete_flag", flag);

    const deleted = yield* call("delete_segment", testers);
    const missing = yield* call("get_segment", testers);

    assert.deepStrictEqual(stale, {
      refused:
        "Somebody changed this after you read it, so nothing was saved. Read it again, check that your change still fits, and call the tool again.",
    });

    assert.deepStrictEqual(used, {
      refused:
        'Flags still use the segment, so nothing was deleted: "new-checkout" in the environment "production". Remove it from their rules with save_flag_config first, then call this tool again.',
    });

    assert.deepStrictEqual(deleted, { result: { deleted: true } });

    assert.deepStrictEqual(missing, {
      refused:
        'The project "shop" has no segment with this key. Call list_segments to see its segments.',
    });
  }).pipe(Effect.scoped, Effect.provide(App))
);

it.live("a new name keeps the description and the users of a segment", () =>
  Effect.gen(function* () {
    const { call, saveMembers, versionOfTesters } = yield* connectWithTesters;

    const createdVersion = yield* versionOfTesters;

    yield* saveMembers(createdVersion);

    const version = yield* versionOfTesters;

    const renamed = yield* call("update_segment", {
      ...testers,
      name: "Beta testers",
    });

    const segment = {
      description: "They try new features",
      key: "beta-testers",
      name: "Beta testers",
    };

    assert.deepStrictEqual(renamed, { result: segment });

    const afterRenaming = yield* call("get_segment", testers);

    assert.deepStrictEqual(afterRenaming, {
      result: {
        ...segment,
        environments: [{ config: members, environment: "production", version }],
      },
    });
  }).pipe(Effect.scoped, Effect.provide(App))
);

it.live("the assistant finds out who was in a segment", () =>
  Effect.gen(function* () {
    const { call, saveMembers, versionOfTesters } = yield* connectWithTesters;

    const createdVersion = yield* versionOfTesters;

    yield* saveMembers(createdVersion);

    const savedVersion = yield* versionOfTesters;

    yield* saveMembers(savedVersion);

    const history = (page: { readonly before?: number }) =>
      call("segment_history", { ...production, ...testers, ...page }).pipe(
        Effect.flatMap(decodeRevisions),
        Effect.map(({ result }) => result.revisions)
      );

    const saved = { actorId: "editor", config: members };

    const fullHistory = yield* history({});

    assert.deepStrictEqual(fullHistory, [
      { ...saved, revision: 2 },
      { ...saved, revision: 1 },
    ]);

    const olderRevisions = yield* history({ before: 2 });

    assert.deepStrictEqual(olderRevisions, [{ ...saved, revision: 1 }]);
  }).pipe(Effect.scoped, Effect.provide(App))
);
