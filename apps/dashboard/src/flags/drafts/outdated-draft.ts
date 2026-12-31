import { CurrentConfigSchema } from "@louver/contracts/flag/config";
import { Button } from "@louver/ui/button";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { BusyStatus } from "#dashboard/components/form/busy-status.ts";
import { changesBetween } from "#dashboard/flag-config/config-changes.ts";
import { DraftPropsSchema } from "#dashboard/flag-config/drafts/owner.ts";
import { changeWords } from "#dashboard/flags/change-words.ts";
import { ChangeList } from "#dashboard/flags/history/change-list.ts";
import {
  ListRevisions,
  savedBy,
} from "#dashboard/flags/queries/list-revisions.ts";
import type { Revision } from "#dashboard/flags/queries/list-revisions.ts";
import { nameOf, segmentNameOf } from "#dashboard/projects/name-of.ts";
import { editorTexts } from "#dashboard/texts/areas/editor/editor-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

const Events = UiSchema.TaggedEnum({ DiscardedDraft: {}, TookOverDraft: {} });

const Message = UiSchema.TaggedEnum({
  DiscardedDraft: {},
  LoadedRevisions: {},
  TookOverDraft: {},
});

const enoughRevisions = 20;

const namesEverybody = (
  newestFirst: readonly Pick<typeof CurrentConfigSchema.Type, "revision">[],
  base: Pick<typeof CurrentConfigSchema.Type, "revision">
) =>
  newestFirst.length >= enoughRevisions ||
  Option.exists(
    Arr.last(newestFirst),
    ({ revision }) => revision <= base.revision + 1
  );

/** Says who saved what while a person had a draft that comes from `base`, and lets them choose how to go on. */
export const OutdatedDraft = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({}),
  name: "OutdatedDraft",
  props: Schema.Struct({
    ...DraftPropsSchema.fields,
    base: CurrentConfigSchema,
    isSaving: Schema.Boolean,
  }),
  queries: {
    revisions: {
      args: ({ props: { current, place } }) => ({
        place,
        revision: current.revision,
      }),
      onChange: () => Message.LoadedRevisions(),
      query: ListRevisions,
    },
  },
  reads: { i18n: Texts },
}).make({
  init: () => ({}),
  update: {
    DiscardedDraft: (state) => state.emit(Events.DiscardedDraft()),
    LoadedRevisions: (state) => {
      const needsMore = AsyncResult.value(state.queries.revisions).pipe(
        Option.exists(
          ({ items, more }) =>
            Predicate.isTagged(more, "Available") &&
            !namesEverybody(items, state.props.base)
        )
      );

      return needsMore ? state.loadMore("revisions") : state.model;
    },
    TookOverDraft: (state) => state.emit(Events.TookOverDraft()),
  },
  view: (html) => {
    const { base, current, flag, isSaving, segments } = html.props;
    const { i18n } = html.reads;

    const newer = html.queries.revisions.pipe(
      AsyncResult.value,
      Option.map(({ items }) => items),
      Option.filter((items) => namesEverybody(items, base)),
      Option.getOrElse(Arr.empty<Revision>),
      Arr.take(enoughRevisions),
      Arr.filter(({ revision }) => revision > base.revision)
    );

    const personOf = nameOf(savedBy(newer), i18n);

    const names = Fn.pipe(
      newer,
      Arr.flatMap(({ actorId }) => Arr.fromNullishOr(actorId)),
      Arr.dedupe,
      Arr.map((userId) => personOf(userId))
    );

    const byNames = editorTexts(i18n).rich(
      names.length === 1 ? "draft.outdated.byOne" : "draft.outdated.byOthers",
      { person: (name) => html.bdi.children(name) },
      { person: i18n.list(names) }
    );

    const title = Arr.isReadonlyArrayEmpty(names)
      ? [editorTexts(i18n).text("draft.outdated.bySomebody")]
      : byNames;

    const changes = Fn.pipe(
      changesBetween(base.config, current.config),
      Arr.map((change) =>
        changeWords(change, {
          flag,
          i18n,
          segmentName: segmentNameOf(segments),
        })
      )
    );

    return html.div.class("grid gap-3").children(
      BusyStatus(html, { i18n, isBusy: isSaving }),
      html.div.children(
        html.h2.class("font-bold text-pretty wrap-anywhere").children(title),
        html.p
          .class("mt-0.5 max-w-[80ch] text-pretty text-soft")
          .children(editorTexts(i18n).text("draft.outdated.lead"))
      ),
      html.div
        .class("max-h-[30dvh] overflow-y-auto overscroll-contain")
        .children(
          Arr.isReadonlyArrayEmpty(changes)
            ? html.p.children(editorTexts(i18n).text("draft.outdated.same"))
            : ChangeList(html, { changes, i18n })
        ),
      html.div.class("flex flex-wrap gap-1.5").children(
        Button(html, {
          busy: isSaving,
          onPress: Message.TookOverDraft(),
          variant: "primary",
        }).children(editorTexts(i18n).text("draft.outdated.takeOver")),
        Button(html, {
          busy: isSaving,
          onPress: Message.DiscardedDraft(),
        }).children(editorTexts(i18n).text("draft.outdated.discard"))
      )
    );
  },
});
