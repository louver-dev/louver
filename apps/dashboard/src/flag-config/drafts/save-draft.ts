import * as Effect from "effect/Effect";
import * as Match from "effect/Match";
import type * as Option from "effect/Option";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Query from "effect/ui/Query";

import { GetConfig } from "../../projects/queries/get-config.ts";
import { GetSegmentConfig } from "../../projects/queries/get-segment-config.ts";
import type { DraftPlace } from "./all-drafts.ts";
import { SaveAnswer } from "./draft-step.ts";
import type { startSave } from "./draft-step.ts";
import { RunSaveConfig } from "./run-save-config.ts";
import { RunSaveSegment } from "./run-save-segment.ts";
import { segmentOfConfig } from "./segment-config.ts";

const refusalOf = (error: { readonly _tag: string }) =>
  Match.value(error).pipe(
    Match.when({ _tag: "RevisionConflict" }, () => "conflict" as const),
    Match.when({ _tag: "Forbidden" }, () => "forbidden" as const),
    Match.when({ _tag: "InvalidConfig" }, () => "invalid" as const),
    Match.when(
      {
        _tag: Match.is(
          "EnvironmentNotFound",
          "FlagNotFound",
          "ProjectNotFound",
          "SegmentNotFound"
        ),
      },
      () => "missing" as const
    ),
    Match.when({ _tag: "Unauthorized" }, () => "signedOut" as const),
    Match.orElse(() => "unavailable" as const)
  );

const LoadConfig = Command.make("LoadConfig", {}, () =>
  Query.invalidate(GetConfig).pipe(Effect.as(Component.noop))
);

const LoadSegment = Command.make("LoadSegment", {}, () =>
  Query.invalidate(GetSegmentConfig).pipe(Effect.as(Component.noop))
);

const refused = (error: { readonly _tag: string }) =>
  SaveAnswer.Refused({ refusal: refusalOf(error) });

/** Sends the draft of a flag or a segment to the server. */
export const saveDraft = (
  place: DraftPlace,
  {
    config,
    expectedRevision,
  }: Option.Option.Value<ReturnType<typeof startSave>>["request"]
) =>
  "flagId" in place
    ? RunSaveConfig.make({ ...place, config, expectedRevision }).pipe(
        Command.match({
          onFailure: refused,
          onSuccess: (result) => SaveAnswer.Saved({ result }),
        })
      )
    : RunSaveSegment.make({
        ...place,
        config: segmentOfConfig(config),
        expectedRevision,
      }).pipe(
        Command.match({
          onFailure: refused,
          onSuccess: ({ revision }) =>
            SaveAnswer.Saved({ result: { config, revision } }),
        })
      );

/** Loads what somebody else has saved, after the server refused a save because of it. */
export const loadAfter = (
  place: DraftPlace,
  answer: typeof SaveAnswer.Type
) => {
  const hasConflict =
    SaveAnswer.guards.Refused(answer) && answer.refusal === "conflict";

  if (!hasConflict) {
    return [];
  }

  return "segmentId" in place ? [LoadSegment.make()] : [LoadConfig.make()];
};
