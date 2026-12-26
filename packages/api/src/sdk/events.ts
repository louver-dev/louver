import type { ClientSideAnswer } from "@louver/core/evaluate";
import { evaluateClientSide } from "@louver/core/evaluate";
import type { ServedFlags } from "@louver/core/evaluation";
import type { EvaluationContext } from "@louver/core/ruleset/context";
import type { Ruleset } from "@louver/core/ruleset/ruleset";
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

const eventOf = (data: Ruleset | ServedFlags) =>
  encoder.encode(`data: ${toJson(data)}\n\n`);

const sharedEventOf = Fn.memoize((ruleset: Ruleset) => eventOf(ruleset));

const respondWith = (events: Stream.Stream<Uint8Array>) =>
  HttpServerResponse.stream(
    Stream.merge(
      events,
      Stream.tick(keepAlive).pipe(Stream.drop(1), Stream.as(signOfLife)),
      { haltStrategy: "left" }
    ),
    { contentType: "text/event-stream" }
  );

/** Responds with the rules, and with the new rules after each change. All connections that get the same object share its bytes. */
export const rulesetEvents = (rulesets: Stream.Stream<Ruleset>) =>
  rulesets.pipe(
    Stream.map((ruleset) => sharedEventOf(ruleset)),
    respondWith
  );

/** Responds with the flags of one context, and with all of them again after a change of their values. */
export const flagEvents = (
  rulesets: Stream.Stream<Ruleset>,
  context: EvaluationContext
) =>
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
  );
