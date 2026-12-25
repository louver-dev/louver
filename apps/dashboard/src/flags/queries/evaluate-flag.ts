import { FlagConfigRefSchema } from "@louver/contracts/flag/config";
import { EvaluationContextSchema } from "@louver/contracts/ruleset/context";
import { ManagementRpcs } from "@louver/rpc/management";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../../api/services/louver-client.ts";

/** A question to a flag. A new `attempt` asks again with the same context. */
export const QuestionSchema = Schema.Struct({
  attempt: Schema.Natural,
  context: EvaluationContextSchema,
});

/** The arguments of `EvaluateFlag` for a question, or nothing until somebody asks. */
export const questionTo = (
  place: typeof FlagConfigRefSchema.Type,
  revision: number,
  question: Option.Option<typeof QuestionSchema.Type>
) =>
  question.pipe(
    Option.map((asked) => ({ ...place, ...asked, revision })),
    Option.getOrUndefined
  );

/**
 * What a flag serves to a context, and why. Pass the `revision` that `WatchFlags` knows, so that
 * the answer changes by itself when somebody saves.
 */
export class EvaluateFlag extends UiRpc.QueryService<EvaluateFlag>()(
  "flags/EvaluateFlag",
  {
    args: {
      ...FlagConfigRefSchema.fields,
      ...QuestionSchema.fields,
      revision: Schema.Natural,
    },
    client: LouverClient,
    group: ManagementRpcs,
    request: ({ context, environmentId, flagId, projectId }) => ({
      payload: { context, environmentId, flagId, projectId },
    }),
    staleTime: 0,
    tag: "flags.evaluate",
  }
) {}
