import { ProjectIdSchema } from "@louver/contracts/id";
import type { ProjectId } from "@louver/contracts/id";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import type * as Query from "effect/ui/Query";
import * as UiSchema from "effect/ui/UiSchema";

import { hasArrived } from "#dashboard/api/known-items.ts";
import { loadAgain } from "#dashboard/components/page-state/load.ts";
import { Drafts, DraftsMessage } from "#dashboard/flag-config/drafts/drafts.ts";
import {
  ExistingPlaces,
  questionAbout,
} from "#dashboard/flags/queries/existing-places.ts";
import { RetriedSearch } from "#dashboard/projects/components/kept-current.ts";
import type { WatchVersion } from "#dashboard/projects/queries/project/watch-version.ts";

const Message = UiSchema.TaggedEnum({ ArrivedAnswer: {}, WaitedLong: {} });

const AskAgain = loadAgain("flags/AskAgain", ExistingPlaces);

const PropsSchema = Schema.Struct({
  projectId: ProjectIdSchema,
  version: Schema.optional(Schema.String),
});

const Checker = Html.component({
  message: Message,
  model: Schema.Struct({}),
  name: "CheckedDrafts",
  props: PropsSchema,
  queries: {
    existing: {
      args: ({ props, reads }) => questionAbout(reads.drafts, props),
      onChange: () => Message.ArrivedAnswer(),
      query: ExistingPlaces,
      restore: false,
    },
  },
  reads: { drafts: Drafts },
  restore: false,
}).make({
  init: () => ({}),
  update: {
    ArrivedAnswer: (state) => {
      const { existing } = state.queries;

      return AsyncResult.value(existing).pipe(
        Option.filter(() => hasArrived(existing)),
        Option.match({
          onNone: () => state.model,
          onSome: (answer) =>
            state.send(Drafts, DraftsMessage.CheckedPlaces(answer)),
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

/**
 * Draws nothing. It asks the server which flags, segments and environments with unsaved changes still
 * exist, and tells the drafts. It asks again for each new `version` of the project, and once more when
 * another tab changes a draft of something that it called gone.
 */
export const CheckedDrafts = <M>(
  html: Html.H<M>,
  {
    projectId,
    version,
  }: {
    readonly projectId: ProjectId;
    readonly version: Query.Result<typeof WatchVersion>;
  }
) =>
  Checker(html, {
    props: {
      projectId,
      version: AsyncResult.value(version).pipe(Option.getOrUndefined)?.version,
    },
  });
