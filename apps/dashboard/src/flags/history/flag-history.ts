import type { FlagRevisionSchema } from "@louver/contracts/flag/config";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { FlagConfigSchema } from "@louver/contracts/ruleset/flag";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as UiSchema from "effect/ui/UiSchema";

import { TellRetry } from "#dashboard/api/tell-retry.ts";
import { MoreRow } from "#dashboard/components/form/more-row.ts";
import {
  loadAgain,
  loadStatus,
} from "#dashboard/components/page-state/load.ts";
import { PageState } from "#dashboard/components/page-state/page-state.ts";
import { VersionPropsSchema } from "#dashboard/flag-config/drafts/owner.ts";
import { startConfig } from "#dashboard/flag-config/start-config.ts";
import { revisionNames } from "#dashboard/flags/history/revision-names.ts";
import { ListRevisions } from "#dashboard/flags/queries/list-revisions.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { HistoryRoute, historyHref } from "./linked-revision.ts";
import { HistoryRegion, MissingRevision } from "./linked-view.ts";
import { RevisionEntry } from "./revision-entry.ts";

const Events = UiSchema.TaggedEnum({
  RequestedRestore: { config: FlagConfigSchema },
});

const Message = UiSchema.TaggedEnum({
  ArrivedSegments: {},
  BlurredMore: {},
  FocusedMore: {},
  FoundOutdated: {},
  LoadedMore: {},
  PressedMore: {},
  PressedRestore: { config: FlagConfigSchema },
  PressedRetry: {},
});

const FirstOlder = Html.ref("FirstOlder", "h3");
const MoreButton = Html.ref("MoreButton", "button");

const RetryHistory = loadAgain("flags/RetryHistory", ListRevisions);

/** Puts each version next to the configuration before it. `start` comes before the first one. `hadKey` tells that the one before had a key that somebody deleted everywhere. */
export const withEarlier = (
  versions: readonly (typeof FlagRevisionSchema.Type)[],
  start: FlagConfig
) =>
  Arr.map(versions, (version, index) => ({
    version,
    ...Option.match(Arr.get(versions, index + 1), {
      onNone: () => ({ before: start, hadKey: false }),
      onSome: ({ config, keyDeletedAt }) => ({
        before: config,
        hadKey: keyDeletedAt !== null,
      }),
    }),
  }));

/**
 * Makes the component that shows who changed what in an environment, the newest change first. It
 * begins at the revision of the `route`, if there is one. `current` is the version in use.
 * `RequestedRestore` asks to put an older configuration into the draft.
 */
export const historyOf = (options: {
  /** Puts what each version changed next to it. The newest version comes first. */
  readonly compare: (
    versions: readonly (typeof FlagRevisionSchema.Type)[],
    props: Pick<typeof VersionPropsSchema.Type, "flag">
  ) => ReturnType<typeof withEarlier>;
  readonly name: string;
  /** Gives the older configuration that a draft on top of `current` starts from. */
  readonly restore: (
    config: FlagConfig,
    current: (typeof VersionPropsSchema.Type)["current"]
  ) => FlagConfig;
}) =>
  Html.component({
    events: Events,
    message: Message,
    model: Schema.Struct({
      firstOlder: Schema.optional(Schema.Natural),
      held: revisionNames.model,
      isOnMore: Schema.Boolean,
    }),
    name: options.name,
    props: Schema.Struct({
      ...VersionPropsSchema.fields,
      canEdit: Schema.Boolean,
      environment: EnvironmentSchema,
      route: HistoryRoute,
    }),
    queries: {
      ...revisionNames.queries(() => Message.ArrivedSegments()),
      revisions: {
        args: ({ props: { current, place, route } }) => {
          const { revision = current.revision } = route.search;

          return revision === 0 || revision > current.revision
            ? undefined
            : { place, revision };
        },
        onChange: () => Message.LoadedMore(),
        query: ListRevisions,
      },
    },
    reads: { i18n: Texts },
    restore: (model) => ({ ...model, isOnMore: false }),
  }).make({
    init: () => ({ isOnMore: false }),
    update: {
      ArrivedSegments: (state) => state.evolve(revisionNames.heard(state)),
      BlurredMore: (state) => state.evolve({ isOnMore: false }),
      FocusedMore: (state) => state.evolve({ isOnMore: true }),
      FoundOutdated: (state) => state.run(revisionNames.refresh(state)),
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
          .run(TellRetry.make())
          .loadMore("revisions")
          .run(HtmlCommand.focus(MoreButton, () => Component.noop)),
      PressedRestore: (state, { config }) =>
        state.emit(
          Events.RequestedRestore({
            config: options.restore(config, state.props.current),
          })
        ),
      PressedRetry: (state) => state.run(RetryHistory.make()),
    },
    view: (html, { firstOlder }) => {
      const { canEdit, current, environment, flag } = html.props;
      const { route } = html.props;
      const { revision: linked } = route.search;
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

      const hrefOf = (revision?: number) =>
        historyHref(route, { env: environment.key, revision });

      if (linked !== undefined && linked > current.revision) {
        return MissingRevision(html, {
          i18n,
          environmentName: environment.name,
          href: hrefOf(),
          newest: current.revision,
          revision: linked,
        });
      }

      const page = AsyncResult.value(revisions).pipe(
        Option.map(({ items, more }) => {
          const versions = options.compare(items, { flag });
          const isComplete = Predicate.isTagged(more, "End");
          const shown = isComplete ? versions : Arr.dropRight(versions, 1);

          const { region, whole } = HistoryRegion(html, {
            i18n,
            wholeHref: linked === undefined ? undefined : hrefOf(),
          });

          return region.children(
            whole,
            html.ol.children(
              Arr.map(shown, ({ before, hadKey, version }) =>
                RevisionEntry(html, {
                  flag,
                  i18n,
                  before,
                  hadKey,
                  href: hrefOf(version.revision),
                  isCurrent: version.revision === current.revision,
                  isLinked: version.revision === linked,
                  onRestore:
                    canEdit && version.revision !== current.revision
                      ? Message.PressedRestore({ config: version.config })
                      : undefined,
                  revision: version,
                  titleRef:
                    version.revision === firstOlder ? FirstOlder : undefined,
                  segmentName: revisionNames.nameIn(html.queries),
                })
              )
            ),
            !isComplete &&
              MoreRow(html, {
                i18n,
                buttonRef: MoreButton,
                failed: i18n.text("history.failed"),
                more: i18n.text("history.more"),
                state: more._tag,
                onBlur: Message.BlurredMore(),
                onFocus: Message.FocusedMore(),
                onPress: Message.PressedMore(),
              }).class("mt-4")
          );
        }),
        Option.getOrUndefined
      );

      return html.div.children(
        PageState(html, {
          onEmit: { Retried: () => Message.PressedRetry() },
          props: { size: "page", status: loadStatus(revisions) },
          slots: { page },
        }),
        revisionNames.Kept(html, html.queries, Message.FoundOutdated())
      );
    },
  });

/** Who changed what in an environment of a flag. */
export const FlagHistory = historyOf({
  compare: (versions, { flag }) =>
    withEarlier(versions, startConfig(flag.defaultVariants)),
  name: "FlagHistory",
  restore: (config) => config,
});
