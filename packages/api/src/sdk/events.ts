import { evaluateClientSide, updateClientSide } from "@louver/core/evaluate";
import type { ServedUpdate } from "@louver/core/evaluation";
import type { EvaluationContext } from "@louver/core/ruleset/context";
import type { Ruleset } from "@louver/core/ruleset/ruleset";
import type { RulesetUpdate } from "@louver/core/ruleset/update";
import { updateBetween } from "@louver/core/ruleset/update";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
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

const eventOf = (data: RulesetUpdate | ServedUpdate) =>
  encoder.encode(`data: ${toJson(data)}\n\n`);

const sharedEventOf = Fn.memoize((ruleset: Ruleset) => eventOf(ruleset));

const sharedUpdatesTo = Fn.memoize((after: Ruleset) =>
  Fn.memoize((before: Ruleset) => {
    const update = updateBetween(before, after);

    return update === after ? sharedEventOf(after) : eventOf(update);
  })
);

const changesFor = (context: EvaluationContext) =>
  Stream.mapAccum(Option.none<Ruleset>, (before, ruleset: Ruleset) => {
    const update = Option.match(before, {
      onNone: () => evaluateClientSide(ruleset, context),
      onSome: (last) => updateClientSide(last, ruleset, context),
    });

    return [
      Option.some(ruleset),
      update === undefined ? [] : [eventOf(update)],
    ];
  });

const rulesEvent = (before: Ruleset | undefined, ruleset: Ruleset) =>
  before === undefined
    ? sharedEventOf(ruleset)
    : sharedUpdatesTo(ruleset)(before);

const problemEvent = (problem: string, { version }: Ruleset) =>
  eventOf({
    flags: {},
    removed: { flags: [], segments: [] },
    segments: {},
    problem,
    version,
  });

interface Sent {
  readonly heldProblem?: string;
  readonly ruleset?: Ruleset;
}

const nothingSent: Sent = {};

const nextRules = ({ heldProblem, ruleset: before }: Sent, ruleset: Ruleset) =>
  [
    { ruleset },
    [
      rulesEvent(before, ruleset),
      ...(heldProblem === undefined
        ? []
        : [problemEvent(heldProblem, ruleset)]),
    ],
  ] as const;

const nextProblem = ({ ruleset }: Sent, problem: string) =>
  ruleset === undefined
    ? ([{ heldProblem: problem }, []] as const)
    : ([{ ruleset }, [problemEvent(problem, ruleset)]] as const);

/** Makes the responses for the SDKs. `flags` sends the values of one context, and `rulesets` sends the rules, and the `problems` of the app after the first ones. Both send everything first, and then only what is different from the rules that this connection got last. All connections share one timer, and all servers that go from the same rules to the same rules share the bytes. */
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
      rulesets.pipe(changesFor(context), respondWith),

    rulesets: (
      rulesets: Stream.Stream<Ruleset>,
      problems: Stream.Stream<string> = Stream.empty
    ) =>
      Stream.merge(rulesets, problems, { haltStrategy: "left" }).pipe(
        Stream.mapAccum(
          () => nothingSent,
          (sent, next) =>
            Predicate.isString(next)
              ? nextProblem(sent, next)
              : nextRules(sent, next)
        ),
        respondWith
      ),
  };
});
