import type { EvaluationContext } from "@louver/core/context";
import { Context } from "effect";

/** Who the flags are evaluated for. A server sets it once per request. */
export const FlagContext = Context.Reference<EvaluationContext>(
  "louver/flag-context",
  { defaultValue: () => ({}) }
);
