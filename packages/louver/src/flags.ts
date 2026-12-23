import type { FixedValues, FlagDefinition } from "@louver/core/definition";
import { fixedValue } from "@louver/core/definition";
import type { ServedFlags } from "@louver/core/evaluation";
import type { Redacted } from "effect";
import { Context, Effect, Layer, Schema, Stream } from "effect";

import { followRulesets } from "#louver/connection.ts";
import type { WaitOptions } from "#louver/reader.ts";
import { makeReader } from "#louver/reader.ts";

const isJson = Schema.is(Schema.Json);

/** Reads flags for the current `FlagContext`. Reading never fails: without an answer from Louver, a flag has its default. */
export class Flags extends Context.Service<
  Flags,
  {
    readonly get: <Value>(flag: FlagDefinition<Value>) => Effect.Effect<Value>;
    /** Emits the current value, then each different one. */
    readonly changes: <Value>(
      flag: FlagDefinition<Value>
    ) => Stream.Stream<Value>;
    /** The values that a client may see. Render a page with them and hand them to the client, so that nothing flickers. */
    readonly forClient: Effect.Effect<ServedFlags>;
  }
>()("louver/flags") {
  /** Loads the rules from Louver and evaluates them in this process. Changes arrive on their own. */
  static readonly layerRemote = (
    options: WaitOptions & {
      /** A server key of the environment. */
      readonly sdkKey: Redacted.Redacted;
      /** Where Louver runs, for example `https://louver.example.com`. */
      readonly url: string;
    }
  ) => Layer.effect(this, makeReader(followRulesets(options), options));

  /** Fixed values for tests, without a database or a network. List the same definitions that the app reads. All other flags have their default. `forClient` leaves out values that are not JSON. */
  static readonly layerTest = <Values extends readonly unknown[]>(
    values: FixedValues<Values>
  ) =>
    Layer.succeed(this, {
      changes: (flag) =>
        Stream.concat(Stream.succeed(fixedValue(values, flag)), Stream.never),
      forClient: Effect.succeed({
        flags: Object.fromEntries(
          values.flatMap(([{ key }, value]) =>
            isJson(value) ? [[key, value]] : []
          )
        ),
      }),
      get: (flag) => Effect.succeed(fixedValue(values, flag)),
    });
}
