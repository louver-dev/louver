import { FlagConfigRefSchema } from "@louver/contracts/flag/config";
import { EvaluationContextSchema } from "@louver/contracts/ruleset/context";
import { ManagementRpcs } from "@louver/rpc/management";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { SegmentVersionsSchema } from "#dashboard/projects/queries/segments/get-segment-configs.ts";

/** A question to a flag. A new `attempt` asks again with the same context. */
export const QuestionSchema = Schema.Struct({
  attempt: Schema.Natural,
  context: EvaluationContextSchema,
});

/** The arguments of `EvaluateFlag` for a question, or nothing until somebody asks. */
export const questionTo = (
  place: typeof FlagConfigRefSchema.Type,
  revisions: Pick<typeof EvaluateFlag.args.Type, "revision" | "segments">,
  question: Option.Option<typeof QuestionSchema.Type>
) =>
  question.pipe(
    Option.map((asked) => ({ ...place, ...asked, ...revisions })),
    Option.getOrUndefined
  );

/**
 * What a flag serves to a context, and why. Pass the `revision` that the flag has now and the
 * `segments` in its rules, so that the answer changes by itself when somebody saves one of them.
 */
export class EvaluateFlag extends UiRpc.QueryService<EvaluateFlag>()(
  "flags/EvaluateFlag",
  {
    args: {
      ...FlagConfigRefSchema.fields,
      ...QuestionSchema.fields,
      revision: Schema.Natural,
      segments: SegmentVersionsSchema,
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
