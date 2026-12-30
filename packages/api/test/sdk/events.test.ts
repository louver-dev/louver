import { assert, describe, it } from "@effect/vitest";
import { RulesetUpdateSchema } from "@louver/contracts/ruleset/ruleset";
import { ServedUpdateSchema } from "@louver/contracts/sdk/served-flags";
import { ContextSchema } from "@louver/contracts/test-arbitraries";
import type { ServedUpdate } from "@louver/core/evaluation";
import type { Flag } from "@louver/core/ruleset/flag";
import type { Ruleset } from "@louver/core/ruleset/ruleset";
import { applyUpdate } from "@louver/core/ruleset/update";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Str from "effect/String";

import { sdkResponses } from "../../src/sdk/events.ts";
import { anyConnections } from "../setup/connections.ts";

const checkout = {
  clientSide: true,
  fallthrough: { type: "variant", variant: "on" },
  offVariant: "off",
  on: false,
  rules: [],
  salt: "salt",
  targets: [],
  variants: [
    { id: "on", value: "ä" },
    { id: "off", value: null },
  ],
} satisfies Flag;

const beta = { excluded: [], included: [], rules: [] };

const history = [
  { flags: { checkout }, segments: { beta }, version: 1 },
  {
    flags: { checkout: { ...checkout, on: true } },
    segments: { beta },
    version: 2,
  },
  { flags: {}, segments: { beta }, version: 3 },
] satisfies readonly Ruleset[];

const textOf = (response: HttpServerResponse.HttpServerResponse) =>
  Effect.promise(() => HttpServerResponse.toWeb(response).text());

const chunksOf = (response: HttpServerResponse.HttpServerResponse) =>
  Effect.promise(() =>
    Array.fromAsync<unknown>(HttpServerResponse.toWeb(response).body ?? [])
  );

const eventsIn = <Event>(text: string, schema: Schema.Codec<Event, unknown>) =>
  Effect.forEach(
    Arr.filter(Str.split(text, "\n\n"), (event) => Str.isNonEmpty(event)),
    (event) =>
      Schema.decodeEffect(Schema.fromJsonString(schema))(
        Str.slice("data: ".length)(event)
      ),
    { concurrency: 1 }
  );

const ofConnectionBefore: ServedUpdate["flags"] = { gone: true };

const applyServed = (
  before: ServedUpdate["flags"],
  { flags, removed = Record.keys(before) }: ServedUpdate
) => {
  assert.includeMembers(Record.keys(before), [...removed]);

  return {
    ...Record.filter(before, (_, key) => !Arr.contains(removed, key)),
    ...flags,
  };
};

const nothing: Ruleset = { flags: {}, segments: {}, version: 0 };

const versionsFrom = Effect.fnUntraced(function* (
  response: HttpServerResponse.HttpServerResponse
) {
  const text = yield* textOf(response);
  const updates = yield* eventsIn(text, RulesetUpdateSchema);

  return Arr.scan(updates, nothing, applyUpdate);
});

const compareConnections = <A, E, R>(
  rulesets: readonly Ruleset[],
  receive: (rulesets: readonly Ruleset[]) => Effect.Effect<A, E, R>
) =>
  Effect.all(
    {
      ofNewConnections: Effect.forEach(
        rulesets,
        (ruleset) => receive([ruleset]),
        { concurrency: 1 }
      ),
      ofOneConnection: receive(rulesets),
    },
    { concurrency: 1 }
  );

describe("the events for SDKs", () => {
  it.effect("sends everything once, and then only what is different", () =>
    Effect.gen(function* () {
      const respondWith = yield* sdkResponses;
      const rulesets = Stream.fromIterable(history);

      const rules = yield* textOf(respondWith.rulesets(rulesets));

      const values = yield* textOf(
        respondWith.flags(rulesets, { user: { key: "u1" } })
      );

      const ruleUpdates = yield* eventsIn(rules, RulesetUpdateSchema);
      const valueUpdates = yield* eventsIn(values, ServedUpdateSchema);

      assert.deepStrictEqual(ruleUpdates, [
        ...Arr.take(history, 1),
        {
          flags: { checkout: { ...checkout, on: true } },
          removed: { flags: [], segments: [] },
          segments: {},
          version: 2,
        },
        {
          flags: {},
          removed: { flags: ["checkout"], segments: [] },
          segments: {},
          version: 3,
        },
      ]);

      assert.deepStrictEqual(valueUpdates, [
        { flags: { checkout: null } },
        { flags: { checkout: "ä" }, removed: [] },
        { flags: {} },
      ]);
    }).pipe(Effect.scoped)
  );

  it.effect.prop(
    "brings a server to the same rules as a new connection",
    { connections: anyConnections },
    ({ connections }) =>
      Effect.gen(function* () {
        const respondWith = yield* sdkResponses;

        const receive = (rulesets: readonly Ruleset[]) =>
          versionsFrom(respondWith.rulesets(Stream.fromIterable(rulesets)));

        yield* Effect.forEach(
          connections,
          Effect.fnUntraced(function* (rulesets) {
            const { ofNewConnections, ofOneConnection } =
              yield* compareConnections(rulesets, receive);

            assert.deepStrictEqual(ofOneConnection, [
              nothing,
              ...Arr.flatMap(ofNewConnections, Arr.drop(1)),
            ]);
          }),
          { concurrency: 1 }
        );
      }).pipe(Effect.scoped)
  );

  it.effect("brings servers with different rules to the same new rules", () =>
    Effect.gen(function* () {
      const respondWith = yield* sdkResponses;
      const oldest = { flags: { checkout }, segments: { beta }, version: 1 };

      const older = {
        ...oldest,
        flags: { checkout: { ...checkout, on: true } },
        version: 2,
      };

      const newest = { ...older, segments: {}, version: 3 };

      const receive = (rulesets: readonly Ruleset[]) =>
        versionsFrom(respondWith.rulesets(Stream.fromIterable(rulesets)));

      const withEach = yield* receive([oldest, older, newest]);
      const withOneSkipped = yield* receive([oldest, newest]);

      assert.deepStrictEqual(withEach, [nothing, oldest, older, newest]);

      assert.deepStrictEqual(withOneSkipped, [nothing, oldest, newest]);
    }).pipe(Effect.scoped)
  );

  it.effect.prop(
    "brings a browser to the same values as a new connection",
    { connections: anyConnections, context: ContextSchema },
    ({ connections, context }) =>
      Effect.gen(function* () {
        const respondWith = yield* sdkResponses;

        const receive = Effect.fnUntraced(function* (
          rulesets: readonly Ruleset[]
        ) {
          const text = yield* textOf(
            respondWith.flags(Stream.fromIterable(rulesets), context)
          );

          const updates = yield* eventsIn(text, ServedUpdateSchema);

          return Arr.scan(updates, ofConnectionBefore, applyServed);
        });

        yield* Effect.forEach(
          connections,
          Effect.fnUntraced(function* (rulesets) {
            const { ofNewConnections, ofOneConnection } =
              yield* compareConnections(rulesets, receive);

            assert.deepStrictEqual(ofOneConnection, [
              ofConnectionBefore,
              ...Arr.dedupeAdjacent(Arr.flatMap(ofNewConnections, Arr.drop(1))),
            ]);
          }),
          { concurrency: 1 }
        );
      }).pipe(Effect.scoped)
  );

  it.effect("encodes a change once for all servers that need it", () =>
    Effect.gen(function* () {
      const respondWith = yield* sdkResponses;

      const eventsOf = (rulesets: readonly Ruleset[]) =>
        chunksOf(respondWith.rulesets(Stream.fromIterable(rulesets)));

      const [, ...ofOne] = yield* eventsOf(history);
      const [, ...ofAnother] = yield* eventsOf(history);

      assert.lengthOf(ofOne, 2);

      assert.isTrue(Arr.every(ofOne, (event, at) => event === ofAnother[at]));
    }).pipe(Effect.scoped)
  );
});
