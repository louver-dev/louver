import { FlagIdSchema, ProjectIdSchema } from "@louver/contracts/id";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Rec from "effect/Record";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { hasArrived } from "../../api/known-items.ts";
import { loadAgain } from "../../components/page-state/load.ts";
import { shelfOf } from "../../flag-config/drafts/all-drafts.ts";
import type { AllDraftsSchema } from "../../flag-config/drafts/all-drafts.ts";
import { isUnsaved } from "../../flag-config/drafts/draft-entry.ts";
import { Drafts, DraftsMessage } from "../../flag-config/drafts/drafts.ts";
import { RetriedSearch } from "../../projects/components/kept-current.ts";
import { ExistingFlags } from "../queries/existing-flags.ts";

const Message = UiSchema.TaggedEnum({ ArrivedAnswer: {}, WaitedLong: {} });

const AskAgain = loadAgain("flags/AskAgain", ExistingFlags);

const flagIdOf = Schema.decodeUnknownOption(FlagIdSchema);

const flagsAt = (
  places: readonly string[],
  projectId: typeof ProjectIdSchema.Type
) => {
  const shelf = shelfOf(projectId, "flags");

  const known = Arr.map(places, (place) => {
    const [id] = Str.split(Str.slice(shelf.length)(place), "/");

    return Str.startsWith(shelf)(place) ? flagIdOf(id) : Option.none();
  });

  return Arr.dedupe(Arr.getSomes(known));
};

const flagsWithDrafts = (
  { entries }: typeof AllDraftsSchema.Type,
  projectId: typeof ProjectIdSchema.Type
) => {
  const unsaved = flagsAt(Rec.keys(Rec.filter(entries, isUnsaved)), projectId);

  return {
    unsaved,
    untouched: Arr.difference(flagsAt(Rec.keys(entries), projectId), unsaved),
  };
};

/**
 * Draws nothing. It asks the server which flags with unsaved changes still exist, for each new
 * `version` of the project, and tells the drafts, also when the project has other `environments`. A
 * page that has loaded all flags does not need it.
 */
export const CheckedDrafts = Html.component({
  message: Message,
  model: Schema.Struct({}),
  name: "CheckedDrafts",
  props: Schema.Struct({
    environments: Schema.Array(EnvironmentSchema),
    projectId: ProjectIdSchema,
    version: Schema.optional(Schema.String),
  }),
  queries: {
    existing: {
      args: ({ props: { projectId, version }, reads: { drafts } }) => {
        const { unsaved: ids } = flagsWithDrafts(drafts, projectId);

        return version !== undefined &&
          drafts.isRestored &&
          Arr.isArrayNonEmpty(ids)
          ? { ids, projectId, version }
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
  onPropsChange: (props, previous) =>
    Equal.equals(props.environments, previous.environments)
      ? undefined
      : Message.ArrivedAnswer(),
  update: {
    ArrivedAnswer: (state) => {
      const { environments, projectId } = state.props;
      const { existing } = state.queries;

      return AsyncResult.value(existing).pipe(
        Option.filter(() => hasArrived(existing)),
        Option.match({
          onNone: () => state.model,
          onSome: (ids) =>
            state.send(
              Drafts,
              DraftsMessage.ArrivedList({
                environmentIds: Arr.map(environments, ({ id }) => id),
                ids: [
                  ...ids,
                  ...flagsWithDrafts(state.reads.drafts, projectId).untouched,
                ],
                shelf: "flags",
                projectId,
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
