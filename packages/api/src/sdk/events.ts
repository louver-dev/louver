import type { ClientSideAnswer } from "@louver/core/evaluate";
import { evaluateClientSide } from "@louver/core/evaluate";
import type { ServedFlags } from "@louver/core/evaluation";
import type { EvaluationContext } from "@louver/core/ruleset/context";
import type { Ruleset } from "@louver/core/ruleset/ruleset";
import type { RulesetUpdate } from "@louver/core/ruleset/update";
import { updateBetween } from "@louver/core/ruleset/update";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Option from "effect/Option";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { keepAlive } from "./contract.ts";

const toJson = Fn.flow(
  Schema.encodeUnknownResult(Schema.fromJsonString(Schema.Unknown)),
  Result.getOrThrow
);

const encoder = new TextEncoder();
const signOfLife = encoder.encode(": keepalive\n\n");

const eventOf = (data: RulesetUpdate | ServedFlags) =>
  encoder.encode(`data: ${toJson(data)}\n\n`);

const sharedEventOf = Fn.memoize((ruleset: Ruleset) => eventOf(ruleset));

const sharedUpdatesTo = Fn.memoize((after: Ruleset) =>
  Fn.memoize((before: Ruleset) => {
    const update = updateBetween(before, after);

    return update === after ? sharedEventOf(after) : eventOf(update);
  })
);

/** Makes the responses for the SDKs. `flags` sends the values of one context, and `rulesets` sends the rules. Both send everything again after each change, but with `changesOnly`, `rulesets` sends only what is different from the rules that this connection got last. All connections share one timer, and all servers that go from the same rules to the same rules share the bytes. */
export const sdkResponses = Effect.gen(function* () {
  const signsOfLife = yield* Stream.tick(keepAlive).pipe(
    Stream.drop(1),
    Stream.as(signOfLife),
    Stream.share({ capacity: 1, strategy: "sliding" })
  );

  const respondWith = (events: Stream.Stream<Uint8Array>) =>
    HttpServerResponse.stream(
      Stream.merge(events, signsOfLife, { haltStrategy: "left" }),
      { contentType: "text/event-stream" }
    );

  return {
    flags: (rulesets: Stream.Stream<Ruleset>, context: EvaluationContext) =>
      rulesets.pipe(
        Stream.mapAccum(Option.none<ClientSideAnswer>, (before, ruleset) => {
          const last = Option.getOrUndefined(before);
          const served = evaluateClientSide(ruleset, context, last);

          return [
            Option.some({ ruleset, served }),
            served === last?.served ? [] : [eventOf(served)],
          ];
        }),
        respondWith
      ),

    rulesets: (
      rulesets: Stream.Stream<Ruleset>,
      { changesOnly }: { readonly changesOnly: boolean }
    ) =>
      rulesets.pipe(
        Stream.mapAccum(Option.none<Ruleset>, (before, ruleset) => [
          changesOnly ? Option.some(ruleset) : before,
          [
            Option.match(before, {
              onNone: () => sharedEventOf(ruleset),
              onSome: (last) => sharedUpdatesTo(ruleset)(last),
            }),
          ],
        ]),
        respondWith
      ),
  };
});
