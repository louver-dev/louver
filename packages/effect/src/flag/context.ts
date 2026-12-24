import type { EvaluationContext } from "@louver/core/ruleset/context";
import * as Context from "effect/Context";

/** The user to evaluate flags for. For an effect, use `Flags.withContext`. For a stream, use `Stream.provideService(FlagContext, …)`. */
export const FlagContext = Context.Reference<EvaluationContext>(
  "@louver/effect/flag/context",
  { defaultValue: () => ({}) }
);
