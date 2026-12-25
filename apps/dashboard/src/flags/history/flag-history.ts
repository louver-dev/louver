import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { FlagConfigSchema } from "@louver/contracts/ruleset/flag";
import { UserSchema } from "@louver/contracts/user/user";
import { Button } from "@louver/ui/button";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { loadAgain, loadStatus } from "../../components/page-state/load.ts";
import { PageState } from "../../components/page-state/page-state.ts";
import { startConfig } from "../../flag-config/start-config.ts";
import { Texts } from "../../i18n.ts";
import { nameOf, segmentNameOf } from "../../projects/name-of.ts";
import { ListSegments } from "../../projects/queries/list-segments.ts";
import { ListRevisions } from "../queries/list-revisions.ts";
import { RevisionEntry } from "./revision-entry.ts";

const Events = UiSchema.TaggedEnum({
  Restored: { config: FlagConfigSchema },
});

const Message = UiSchema.TaggedEnum({
  PressedMore: {},
  PressedRestore: { config: FlagConfigSchema },
  PressedRetry: {},
});

const RetryHistory = loadAgain(ListRevisions, ListSegments);

/**
 * Who changed what in an environment, the newest change first. `revision` is the one in use.
 * `Restored` asks to put an older configuration into the draft.
 */
export const FlagHistory = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({}),
  name: "FlagHistory",
  props: Schema.Struct({
    canEdit: Schema.Boolean,
    environment: EnvironmentSchema,
    flag: FlagOverviewSchema,
    people: Schema.Array(UserSchema),
    revision: Schema.Natural,
  }),
  queries: {
    revisions: {
      args: ({ props: { environment, flag, revision } }) =>
        revision === 0
          ? undefined
          : {
              environmentId: environment.id,
              flagId: flag.id,
              projectId: flag.projectId,
              revision,
            },
      query: ListRevisions,
    },
    segments: {
      args: ({ props }) => ({ projectId: props.flag.projectId }),
      query: ListSegments,
    },
  },
  reads: { i18n: Texts },
}).make({
  init: () => ({}),
  update: {
    PressedMore: (state) => state.loadMore("revisions"),
    PressedRestore: (state, { config }) =>
      state.emit(Events.Restored({ config })),
    PressedRetry: (state) => state.run(RetryHistory.make()),
  },
  view: (html) => {
    const { canEdit, environment, flag, people, revision } = html.props;
    const { revisions, segments } = html.queries;
    const { i18n } = html.reads;

    if (revision === 0) {
      return html.p
        .class("text-soft")
        .children(
          i18n.rich(
            "history.empty",
            { environment: (name) => html.bdi.children(name) },
            { environment: environment.name }
          )
        );
    }

    const page = AsyncResult.value(revisions).pipe(
      Option.map(({ items, more }) => {
        const isComplete = Predicate.isTagged(more, "End");
        const shown = isComplete ? items : Arr.dropRight(items, 1);

        return html.section
          .attr("aria-label", i18n.text("flag.view.history"))
          .children(
            html.ol.children(
              Arr.map(shown, (item, index) =>
                RevisionEntry(html, {
                  flag,
                  i18n,
                  before: Arr.get(items, index + 1).pipe(
                    Option.map(({ config }) => config),
                    Option.getOrElse(() => startConfig(flag.defaultVariants))
                  ),
                  isCurrent: index === 0,
                  onRestore:
                    canEdit && index > 0
                      ? Message.PressedRestore({ config: item.config })
                      : undefined,
                  personOf: nameOf(people, i18n),
                  revision: item,
                  segmentName: segmentNameOf(
                    AsyncResult.value(segments).pipe(Option.getOrElse(() => []))
                  ),
                })
              )
            ),
            !isComplete &&
              html.div.class("mt-4 flex flex-wrap items-center gap-3").children(
                Button(html, {
                  busy: Predicate.isTagged(more, "Loading"),
                  onPress: Message.PressedMore(),
                }).children(i18n.text("history.more")),
                Predicate.isTagged(more, "Failed") &&
                  html.p
                    .attr("role", "alert")
                    .class("text-danger")
                    .children(i18n.text("history.failed"))
              )
          );
      }),
      Option.getOrUndefined
    );

    return PageState(html, {
      onEmit: { Retried: () => Message.PressedRetry() },
      props: { size: "page", status: loadStatus(revisions) },
      slots: { page },
    });
  },
});
