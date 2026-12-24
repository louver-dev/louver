import type { FlagConfigRefSchema } from "@louver/contracts/flag/config";
import type { ServedVariantSchema } from "@louver/contracts/flag/evaluation";
import { FlagNotFound } from "@louver/contracts/flag/flag";
import type { EnvironmentNotFound } from "@louver/contracts/project/environment";
import type { ProjectNotFound } from "@louver/contracts/project/project";
import { evaluate } from "@louver/core/evaluate";
import type { EvaluationContext } from "@louver/core/ruleset/context";
import { Database } from "@louver/db/database";
import * as Effect from "effect/Effect";

import { rulesetReader } from "../ruleset/read-ruleset.ts";
import { FlagConfigs } from "./configs.ts";

/** Returns the variant that an environment serves to a context, and why. Do not call it in a transaction of your app, because a change at the same time can then mix old and new rules. */
export type EvaluateFlag = (
  input: typeof FlagConfigRefSchema.Type & {
    readonly context: EvaluationContext;
  }
) => Effect.Effect<
  typeof ServedVariantSchema.Type,
  EnvironmentNotFound | FlagNotFound | ProjectNotFound
>;

/** Evaluates a flag with the same rules that the SDKs get. It does not check the role of the caller. */
export const flagEvaluator = Effect.gen(function* () {
  const configs = yield* FlagConfigs;
  const readRuleset = yield* rulesetReader;
  const { snapshot } = yield* Database;

  return Effect.fnUntraced(function* ({ context, ...ref }) {
    const { flag } = yield* configs.read(ref);
    const ruleset = yield* readRuleset(ref.environmentId);
    const evaluation = evaluate(ruleset, flag.key, context);

    return evaluation.type === "served"
      ? evaluation
      : yield* new FlagNotFound({ flagId: ref.flagId });
  }, snapshot) satisfies EvaluateFlag;
});
