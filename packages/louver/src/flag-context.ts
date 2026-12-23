import type { EvaluationContext } from "@louver/core/context";
import * as Context from "effect/Context";

/** The user to evaluate flags for. On a server, provide it once per request. */
export const FlagContext = Context.Reference<EvaluationContext>(
  "louver/flag-context",
  { defaultValue: () => ({}) }
);
