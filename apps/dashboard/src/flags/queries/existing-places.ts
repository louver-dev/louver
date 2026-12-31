import {
  ExistingQuestionSchema,
  mostPlaces,
} from "@louver/contracts/flag/list/existing";
import type { ProjectId } from "@louver/contracts/id";
import { ManagementRpcs } from "@louver/rpc/management";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as Rec from "effect/Record";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Query from "effect/ui/Query";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { DraftPlaceSchema } from "#dashboard/flag-config/drafts/all-drafts.ts";
import type { AllDraftsSchema } from "#dashboard/flag-config/drafts/all-drafts.ts";
import { entryAt } from "#dashboard/flag-config/drafts/drafts.ts";
import { unwritten } from "#dashboard/flag-config/drafts/kept-drafts.ts";

const { error } = UiRpc.schemas({
  group: ManagementRpcs,
  tag: "flags.existing",
});

const isPlace = Schema.is(DraftPlaceSchema);

const draftPlaceOf = (name: string) => {
  const [projectId, shelf, id, environmentId] = Str.split(name, "/");

  return Option.liftPredicate(isPlace)(
    shelf === "flags"
      ? { flagId: id, environmentId, projectId }
      : { segmentId: id, environmentId, projectId }
  );
};

const placesWithDrafts = (
  { entries }: typeof AllDraftsSchema.Type,
  projectId: ProjectId
) =>
  Arr.filter(
    Arr.getSomes(
      Arr.map(Rec.keys(unwritten({ entries, stored: {} })), (name) =>
        draftPlaceOf(name)
      )
    ),
    (place) => place.projectId === projectId
  );

/** What the server has to say about the drafts in a project, or nothing while there is no draft or no version. An answer does not change the question. */
export const questionAbout = (
  drafts: typeof AllDraftsSchema.Type,
  {
    projectId,
    version,
  }: { readonly projectId: ProjectId; readonly version?: string | undefined }
) => {
  const places = placesWithDrafts(drafts, projectId);

  return version !== undefined &&
    drafts.isRestored &&
    Arr.isReadonlyArrayNonEmpty(places)
    ? {
        places,
        projectId,
        version,
        doubts: Num.sumAll(
          Arr.map(places, (place) => entryAt(drafts, place).doubts)
        ),
      }
    : undefined;
};

const inGroups = <Place, Found, E, R>(
  places: readonly Place[],
  ask: (group: readonly Place[]) => Effect.Effect<readonly Found[], E, R>
) =>
  Effect.forEach(Arr.chunksOf(places, mostPlaces), (group) => ask(group), {
    concurrency: 1,
  }).pipe(Effect.map((found) => Arr.flatten(found)));

/**
 * Which of these `places` a project has in this `version` or a later one. `checked` are the places
 * of the question. It asks the server in as many requests as it needs, and fails if one of them
 * does. With another number of `doubts` it is another question, so it asks again.
 */
export class ExistingPlaces extends Query.Service<ExistingPlaces>()(
  "flags/ExistingPlaces",
  {
    error,
    args: {
      doubts: Schema.Natural,
      places: Schema.Array(DraftPlaceSchema),
      projectId: ExistingQuestionSchema.fields.projectId,
      version: Schema.String,
    },
    idleTimeToLive: "10 seconds",
    staleTime: "Infinity",
    success: Schema.Struct({
      checked: Schema.Array(DraftPlaceSchema),
      existing: Schema.Array(DraftPlaceSchema),
    }),
  }
) {
  static readonly layer = this.toLayer(
    Effect.map(LouverClient, (client) => ({ places, projectId }) => {
      const [flags, segments] = Arr.partition(places, (place) =>
        "flagId" in place ? Result.succeed(place) : Result.fail(place)
      );

      return Effect.all(
        [
          inGroups(flags, (group) =>
            UiRpc.wrap(client["flags.existing"]({ places: group, projectId }))
          ),
          inGroups(segments, (group) =>
            UiRpc.wrap(
              client["segments.existing"]({ places: group, projectId })
            )
          ),
        ],
        { concurrency: "unbounded" }
      ).pipe(
        Effect.map((found) => ({
          checked: places,
          existing: Arr.map(Arr.flatten(found), (place) => ({
            ...place,
            projectId,
          })),
        }))
      );
    })
  );
}
