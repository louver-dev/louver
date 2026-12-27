import type { FlagRevisionSchema } from "@louver/contracts/flag/config";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { FlagConfigSchema } from "@louver/contracts/ruleset/flag";
import type { FlagConfig } from "@louver/core/ruleset/flag";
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
import * as UiStruct from "effect/ui/UiStruct";

import { BusyStatus } from "../../components/form/busy-status.ts";
import { loadAgain, loadStatus } from "../../components/page-state/load.ts";
import { PageState } from "../../components/page-state/page-state.ts";
import { VersionPropsSchema } from "../../flag-config/drafts/owner.ts";
import { startConfig } from "../../flag-config/start-config.ts";
import { nameOf, segmentNameOf } from "../../projects/name-of.ts";
import { Texts } from "../../texts/i18n.ts";
import { ListRevisions } from "../queries/list-revisions.ts";
import { RevisionEntry } from "./revision-entry.ts";

const Events = UiSchema.TaggedEnum({
  RequestedRestore: { config: FlagConfigSchema },
});

const Message = UiSchema.TaggedEnum({
  BlurredMore: {},
  FocusedMore: {},
  LoadedMore: {},
  PressedMore: {},
  PressedRestore: { config: FlagConfigSchema },
  PressedRetry: {},
});

const FirstOlder = Html.ref("FirstOlder", "h3");
const MoreButton = Html.ref("MoreButton", "button");

const RetryHistory = loadAgain("flags/RetryHistory", ListRevisions);

/** Puts each version next to the configuration before it. `start` comes before the first one. */
export const withEarlier = (
  versions: readonly (typeof FlagRevisionSchema.Type)[],
  start: FlagConfig
) =>
  Arr.map(versions, (version, index) => ({
    before: Option.match(Arr.get(versions, index + 1), {
      onNone: () => start,
      onSome: ({ config }) => config,
    }),
    version,
  }));

/**
 * Makes the component that shows who changed what in an environment, the newest change first.
 * `current` is the version in use. `RequestedRestore` asks to put an older configuration into the draft.
 */
export const historyOf = (options: {
  /** Puts what each version changed next to it. The newest version comes first. */
  readonly compare: (
    versions: readonly (typeof FlagRevisionSchema.Type)[],
    props: Pick<typeof VersionPropsSchema.Type, "current" | "flag">
  ) => ReturnType<typeof withEarlier>;
  readonly name: string;
}) =>
  Html.component({
    events: Events,
    message: Message,
    model: Schema.Struct({
      firstOlder: Schema.optional(Schema.Natural),

      isOnMore: Schema.Boolean,
    }),
    name: options.name,
    props: Schema.Struct({
      ...VersionPropsSchema.fields,
      canEdit: Schema.Boolean,
      environment: EnvironmentSchema,
    }),
    queries: {
      revisions: {
        args: ({ props: { current, place } }) =>
          current.revision === 0
            ? undefined
            : { place, revision: current.revision },
        onChange: () => Message.LoadedMore(),
        query: ListRevisions,
      },
    },
    reads: { i18n: Texts },
    restore: (model) => UiStruct.evolve(model, { isOnMore: false }),
  }).make({
    init: () => ({ isOnMore: false }),
    update: {
      BlurredMore: (state) => state.evolve({ isOnMore: false }),
      FocusedMore: (state) => state.evolve({ isOnMore: true }),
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
        state.emit(Events.RequestedRestore({ config })),
      PressedRetry: (state) => state.run(RetryHistory.make()),
    },
    view: (html, { firstOlder }) => {
      const { canEdit, current, environment, flag, people, segments } =
        html.props;

      const { revisions } = html.queries;
      const { i18n } = html.reads;

      if (current.revision === 0) {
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
          const versions = options.compare(items, { current, flag });
          const isComplete = Predicate.isTagged(more, "End");
          const shown = isComplete ? versions : Arr.dropRight(versions, 1);

          return html.section
            .attr("aria-label", i18n.text("flag.view.history"))
            .children(
              html.ol.children(
                Arr.map(shown, ({ before, version }, index) =>
                  RevisionEntry(html, {
                    flag,
                    i18n,
                    before,
                    isCurrent: index === 0,
                    onRestore:
                      canEdit && index > 0
                        ? Message.PressedRestore({ config: version.config })
                        : undefined,
                    personOf: nameOf(people, i18n),
                    revision: version,
                    titleRef:
                      version.revision === firstOlder ? FirstOlder : undefined,
                    segmentName: segmentNameOf(segments),
                  })
                )
              ),
              !isComplete &&
                html.div
                  .class("mt-4 flex flex-wrap items-center gap-3")
                  .children(
                    BusyStatus(html, {
                      i18n,
                      isBusy: Predicate.isTagged(more, "Loading"),
                    }),
                    Button(html, {
                      busy: Predicate.isTagged(more, "Loading"),
                      element: html.button
                        .ref(MoreButton)
                        .on("focus", Message.FocusedMore())
                        .on("blur", Message.BlurredMore()),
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

/** Who changed what in an environment of a flag. */
export const FlagHistory = historyOf({
  compare: (versions, { flag }) =>
    withEarlier(versions, startConfig(flag.defaultVariants)),
  name: "FlagHistory",
});
