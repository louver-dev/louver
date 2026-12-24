import type { FixedValues, FlagDefinition } from "@louver/core/definition";
import { fixedValue } from "@louver/core/definition";
import type { ServedFlags } from "@louver/core/evaluation";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Record from "effect/Record";
import type * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { followRulesets } from "./connection.ts";
import type { WaitOptions } from "./reader.ts";
import { flagsFrom } from "./reader.ts";

const isJson = Schema.is(Schema.Json);

/** Reads flags for the user in `FlagContext`. A read never fails. If Louver has no value for a flag, the flag has its default value. */
export class Flags extends Context.Service<
  Flags,
  {
    readonly get: <Value>(flag: FlagDefinition<Value>) => Effect.Effect<Value>;
    /** Emits the current value and then each new value. */
    readonly changes: <Value>(
      flag: FlagDefinition<Value>
    ) => Stream.Stream<Value>;
    /** The values of all flags with `clientSide: true`. Render the page with them and pass them to the client as `initial`. */
    readonly forClient: Effect.Effect<ServedFlags>;
  }
>()("@louver/effect/flag/flags") {
  /**
   * Loads the rules from another app that runs Louver and evaluates the flags in this process. Changes arrive automatically.
   *
   * @param options - The address of the other app, the SDK key, and how long the app waits for its first flags.
   * @returns A layer that provides `Flags`.
   */
  static readonly layerRemote = (
    options: WaitOptions & {
      /** An SDK key with the kind `server`. */
      readonly sdkKey: Redacted.Redacted;
      /** The address of the app that serves `Embedded.routes`, for example `https://louver.example.com`. */
      readonly url: string;
    }
  ) => Layer.effect(this, flagsFrom(followRulesets(options), options));

  /**
   * Returns fixed values in tests. Pass the same flag objects that your code reads. All other flags have their default value. `forClient` omits values that are not JSON.
   *
   * @param values - The flags and their values, for example `[[newCheckout, true]]`.
   * @returns A layer that provides `Flags`.
   */
  static readonly layerTest = <Values extends readonly unknown[]>(
    values: FixedValues<Values>
  ) =>
    Layer.succeed(this, {
      changes: (flag) =>
        Stream.concat(Stream.succeed(fixedValue(values, flag)), Stream.never),
      forClient: Effect.succeed({
        flags: Record.fromEntries(
          Arr.flatMap(values, ([{ key }, value]) =>
            isJson(value) ? [[key, value] as const] : []
          )
        ),
      }),
      get: (flag) => Effect.succeed(fixedValue(values, flag)),
    });
}
