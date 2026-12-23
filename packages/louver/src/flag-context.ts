import type { EvaluationContext } from "@louver/core/context";
import { Context } from "effect";

/** The user to evaluate flags for. On a server, provide it once per request. */
export const FlagContext = Context.Reference<EvaluationContext>(
  "louver/flag-context",
  { defaultValue: () => ({}) }
);
