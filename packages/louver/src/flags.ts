import type { FlagDefinition } from "@louver/core/definition";
import type { ServedFlags } from "@louver/core/evaluation";
import type { Json } from "@louver/core/flag";
import type { Redacted, Effect } from "effect";
import { Context, Layer, Stream } from "effect";

import { followRulesets } from "#louver/connection.ts";
import type { WaitOptions } from "#louver/reader.ts";
import { makeReader } from "#louver/reader.ts";

const alwaysServing = (value: Json) => ({
  clientSide: true,
  fallthrough: { type: "variant", variant: "value" } as const,
  offVariant: "value",
  on: true,
  rules: [],
  salt: "test",
  targets: [],
  variants: [{ id: "value", value }],
});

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

  /** Fixed values for tests, without a database or a network. Flags that are not listed have their default. */
  static readonly layerTest = <const Values extends readonly Json[]>(values: {
    readonly [Index in keyof Values]: readonly [
      FlagDefinition<Values[Index]>,
      Values[Index],
    ];
  }) =>
    Layer.effect(
      this,
      makeReader(
        Stream.make({
          flags: Object.fromEntries(
            values.map(([{ key }, value]) => [key, alwaysServing(value)])
          ),
          segments: {},
          version: 1,
        })
      )
    );
}
