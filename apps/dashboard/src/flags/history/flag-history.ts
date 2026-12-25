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
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as UiSchema from "effect/ui/UiSchema";

import { loadAgain, loadStatus } from "../../components/page-state/load.ts";
import { PageState } from "../../components/page-state/page-state.ts";
import { startConfig } from "../../flag-config/start-config.ts";
import { nameOf, segmentNameOf } from "../../projects/name-of.ts";
import { ListSegments } from "../../projects/queries/list-segments.ts";
import { Texts } from "../../texts/i18n.ts";
import { ListRevisions } from "../queries/list-revisions.ts";
import { RevisionEntry } from "./revision-entry.ts";

const Events = UiSchema.TaggedEnum({
  Restored: { config: FlagConfigSchema },
});

const Message = UiSchema.TaggedEnum({
  LoadedMore: {},
  MovedFocus: { isOnMore: Schema.Boolean },
  PressedMore: {},
  PressedRestore: { config: FlagConfigSchema },
  PressedRetry: {},
});

const FirstOlder = Html.ref("FirstOlder", "h3");
const MoreButton = Html.ref("MoreButton", "button");

const RetryHistory = loadAgain(ListRevisions, ListSegments);

/**
 * Who changed what in an environment, the newest change first. `revision` is the one in use.
 * `Restored` asks to put an older configuration into the draft.
 */
export const FlagHistory = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    /** The version that shows first after a press on "Show older ones". */
    firstOlder: Schema.optional(Schema.Natural),
    /** Whether the button "Show older ones" has the focus, which it loses when it goes away. */
    isOnMore: Schema.Boolean,
  }),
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
      onChange: () => Message.LoadedMore(),
      query: ListRevisions,
    },
    segments: {
      args: ({ props }) => ({ projectId: props.flag.projectId }),
      query: ListSegments,
    },
  },
  reads: { i18n: Texts },
}).make({
  init: () => ({ isOnMore: false }),
  update: {
    LoadedMore: (state) => {
      const isComplete = AsyncResult.value(state.queries.revisions).pipe(
        Option.exists(({ more }) => Predicate.isTagged(more, "End"))
      );

      return state.model.isOnMore && isComplete
        ? state
            .evolve({ isOnMore: false })
            .run(HtmlCommand.focus(FirstOlder, () => Component.noop))
        : state.model;
    },
    MovedFocus: (state, { isOnMore }) => state.evolve({ isOnMore }),
    PressedMore: (state) =>
      state
        .evolve({
          firstOlder: () =>
            AsyncResult.value(state.queries.revisions).pipe(
              Option.flatMap(({ items }) => Arr.last(items)),
              Option.map(({ revision }) => revision),
              Option.getOrUndefined
            ),
        })
        .loadMore("revisions")
        .run(HtmlCommand.focus(MoreButton, () => Component.noop)),
    PressedRestore: (state, { config }) =>
      state.emit(Events.Restored({ config })),
    PressedRetry: (state) => state.run(RetryHistory.make()),
  },
  view: (html, { firstOlder }) => {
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
                  titleRef:
                    item.revision === firstOlder ? FirstOlder : undefined,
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
                  element: html.button
                    .ref(MoreButton)
                    .on("focus", Message.MovedFocus({ isOnMore: true }))
                    .on("blur", Message.MovedFocus({ isOnMore: false })),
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
