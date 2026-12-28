import { assert, describe, it } from "@effect/vitest";
import { RulesetUpdateSchema } from "@louver/contracts/ruleset/ruleset";
import type { Flag } from "@louver/core/ruleset/flag";
import type { Ruleset } from "@louver/core/ruleset/ruleset";
import { applyUpdate } from "@louver/core/ruleset/update";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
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

const recordedRules = `data: {"flags":{"checkout":{"clientSide":true,"fallthrough":{"type":"variant","variant":"on"},"offVariant":"off","on":false,"rules":[],"salt":"salt","targets":[],"variants":[{"id":"on","value":"ä"},{"id":"off","value":null}]}},"segments":{"beta":{"excluded":[],"included":[],"rules":[]}},"version":1}

data: {"flags":{"checkout":{"clientSide":true,"fallthrough":{"type":"variant","variant":"on"},"offVariant":"off","on":true,"rules":[],"salt":"salt","targets":[],"variants":[{"id":"on","value":"ä"},{"id":"off","value":null}]}},"segments":{"beta":{"excluded":[],"included":[],"rules":[]}},"version":2}

data: {"flags":{},"segments":{"beta":{"excluded":[],"included":[],"rules":[]}},"version":3}

`;

const recordedValues = `data: {"flags":{"checkout":null}}

data: {"flags":{"checkout":"ä"}}

data: {"flags":{}}

`;

const textOf = (response: HttpServerResponse.HttpServerResponse) =>
  Effect.promise(() => HttpServerResponse.toWeb(response).text());

const chunksOf = (response: HttpServerResponse.HttpServerResponse) =>
  Effect.promise(() =>
    Array.fromAsync<unknown>(HttpServerResponse.toWeb(response).body ?? [])
  );

const decodeUpdate = Schema.decodeEffect(
  Schema.fromJsonString(RulesetUpdateSchema)
);

const updatesIn = (text: string) =>
  Effect.forEach(
    Arr.filter(Str.split(text, "\n\n"), (event) => Str.isNonEmpty(event)),
    (event) => decodeUpdate(Str.slice("data: ".length)(event)),
    { concurrency: 1 }
  );

const nothing: Ruleset = { flags: {}, segments: {}, version: 0 };

const versionsFrom = Effect.fnUntraced(function* (
  response: HttpServerResponse.HttpServerResponse
) {
  const text = yield* textOf(response);
  const updates = yield* updatesIn(text);

  return Arr.scan(updates, nothing, applyUpdate);
});

describe("the events for SDKs", () => {
  it.effect("sends everything each time to a client that does not ask", () =>
    Effect.gen(function* () {
      const respondWith = yield* sdkResponses;
      const rulesets = Stream.fromIterable(history);

      const rules = yield* textOf(
        respondWith.rulesets(rulesets, { changesOnly: false })
      );

      const values = yield* textOf(
        respondWith.flags(rulesets, { user: { key: "u1" } })
      );

      assert.strictEqual(rules, recordedRules);

      assert.strictEqual(values, recordedValues);
    }).pipe(Effect.scoped)
  );

  it.effect.prop(
    "brings a server to the same rules with changes as with everything",
    { connections: anyConnections },
    ({ connections }) =>
      Effect.gen(function* () {
        const respondWith = yield* sdkResponses;

        const receive = (rulesets: readonly Ruleset[], changesOnly: boolean) =>
          versionsFrom(
            respondWith.rulesets(Stream.fromIterable(rulesets), { changesOnly })
          );

        yield* Effect.forEach(
          connections,
          Effect.fnUntraced(function* (rulesets) {
            const withChanges = yield* receive(rulesets, true);
            const withEverything = yield* receive(rulesets, false);

            assert.deepStrictEqual(withChanges, withEverything);

            assert.lengthOf(withChanges, rulesets.length + 1);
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
        versionsFrom(
          respondWith.rulesets(Stream.fromIterable(rulesets), {
            changesOnly: true,
          })
        );

      const withEach = yield* receive([oldest, older, newest]);
      const withOneSkipped = yield* receive([oldest, newest]);

      assert.deepStrictEqual(withEach, [nothing, oldest, older, newest]);

      assert.deepStrictEqual(withOneSkipped, [nothing, oldest, newest]);
    }).pipe(Effect.scoped)
  );

  it.effect("encodes a change once for all servers that need it", () =>
    Effect.gen(function* () {
      const respondWith = yield* sdkResponses;

      const eventsOf = (rulesets: readonly Ruleset[]) =>
        chunksOf(
          respondWith.rulesets(Stream.fromIterable(rulesets), {
            changesOnly: true,
          })
        );

      const [, ...ofOne] = yield* eventsOf(history);
      const [, ...ofAnother] = yield* eventsOf(history);

      assert.lengthOf(ofOne, 2);

      assert.isTrue(Arr.every(ofOne, (event, at) => event === ofAnother[at]));
    }).pipe(Effect.scoped)
  );
});
