import type { FlagConfigRefSchema } from "@louver/contracts/flag/config";
import type { ServedVariantSchema } from "@louver/contracts/flag/evaluation";
import { FlagNotFound } from "@louver/contracts/flag/flag";
import { EntityKeySchema } from "@louver/contracts/key";
import type { EnvironmentNotFound } from "@louver/contracts/project/environment";
import type { ProjectNotFound } from "@louver/contracts/project/project";
import { segmentsIn } from "@louver/contracts/ruleset/flag";
import { evaluate } from "@louver/core/evaluate";
import type { EvaluationContext } from "@louver/core/ruleset/context";
import { Database } from "@louver/db/database";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";

import { segmentReader } from "#server/ruleset/read-segments.ts";

import { flagConfigStore } from "./configs.ts";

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
  const configs = yield* flagConfigStore;
  const readSegments = yield* segmentReader;
  const db = yield* Database;

  return Effect.fnUntraced(function* ({ context, ...ref }) {
    const { config, flag } = yield* configs.read(ref);
    const { clientSide, key, salt, variants } = flag;

    const keys = Arr.map(segmentsIn(config), (segment) =>
      EntityKeySchema.make(segment)
    );

    const segments =
      keys.length === 0 ? {} : yield* readSegments({ ...ref, keys });

    const evaluation = evaluate(
      {
        flags: { [key]: { ...config, clientSide, salt, variants } },
        version: 0,
        segments,
      },
      key,
      context
    );

    return evaluation.type === "served"
      ? evaluation
      : yield* new FlagNotFound({ flagId: ref.flagId });
  }, db.snapshot) satisfies EvaluateFlag;
});
