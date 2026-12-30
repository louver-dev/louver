import { FlagConfigRefSchema } from "@louver/contracts/flag/config";
import { mostPlaces } from "@louver/contracts/flag/list/existing";
import { ProjectIdSchema } from "@louver/contracts/id";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Rec from "effect/Record";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { hasArrived } from "#dashboard/api/known-items.ts";
import { loadAgain } from "#dashboard/components/page-state/load.ts";
import type { AllDraftsSchema } from "#dashboard/flag-config/drafts/all-drafts.ts";
import { Drafts, DraftsMessage } from "#dashboard/flag-config/drafts/drafts.ts";
import { unwritten } from "#dashboard/flag-config/drafts/kept-drafts.ts";
import { ExistingFlags } from "#dashboard/flags/queries/existing-flags.ts";
import { RetriedSearch } from "#dashboard/projects/components/kept-current.ts";

const Message = UiSchema.TaggedEnum({ ArrivedAnswer: {}, WaitedLong: {} });

const AskAgain = loadAgain("flags/AskAgain", ExistingFlags);

const isFlagPlace = Schema.is(FlagConfigRefSchema);

const flagPlaceOf = (name: string) => {
  const [projectId, shelf, flagId, environmentId] = Str.split(name, "/");

  return Option.liftPredicate(isFlagPlace)(
    shelf === "flags" ? { environmentId, flagId, projectId } : {}
  );
};

const placesWithDrafts = (
  { entries }: typeof AllDraftsSchema.Type,
  projectId: typeof ProjectIdSchema.Type
) =>
  Arr.take(
    Arr.filter(
      Arr.getSomes(
        Arr.map(Rec.keys(unwritten({ entries, stored: {} })), (name) =>
          flagPlaceOf(name)
        )
      ),
      (place) => place.projectId === projectId
    ),
    mostPlaces
  );

/**
 * Draws nothing. It asks the server which flags and environments with unsaved changes still exist,
 * and tells the drafts. It asks again for each new `version`, a text that is another one after a
 * change of the project.
 */
export const CheckedDrafts = Html.component({
  message: Message,
  model: Schema.Struct({}),
  name: "CheckedDrafts",
  props: Schema.Struct({
    projectId: ProjectIdSchema,
    version: Schema.optional(Schema.String),
  }),
  queries: {
    existing: {
      args: ({ props: { projectId, version }, reads: { drafts } }) => {
        const places = Arr.map(
          placesWithDrafts(drafts, projectId),
          ({ environmentId, flagId }) => ({ environmentId, flagId })
        );

        return version !== undefined &&
          drafts.isRestored &&
          Arr.isArrayNonEmpty(places)
          ? { places, projectId, version }
          : undefined;
      },
      onChange: () => Message.ArrivedAnswer(),
      query: ExistingFlags,
      restore: false,
    },
  },
  reads: { drafts: Drafts },
  restore: false,
}).make({
  init: () => ({}),
  update: {
    ArrivedAnswer: (state) => {
      const { projectId } = state.props;
      const { existing } = state.queries;

      return AsyncResult.value(existing).pipe(
        Option.filter(() => hasArrived(existing)),
        Option.match({
          onNone: () => state.model,
          onSome: (known) =>
            state.send(
              Drafts,
              DraftsMessage.CheckedPlaces({
                checked: placesWithDrafts(state.reads.drafts, projectId),
                existing: Arr.map(known, ({ environmentId, flagId }) => ({
                  environmentId,
                  flagId,
                  projectId,
                })),
              })
            ),
        })
      );
    },
    WaitedLong: (state) => state.run(AskAgain.make()),
  },
  view: (html) =>
    RetriedSearch(html, {
      onRetry: Message.WaitedLong(),
      results: [html.queries.existing],
    }),
});
