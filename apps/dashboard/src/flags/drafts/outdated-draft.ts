import {
  CurrentConfigSchema,
  FlagConfigRefSchema,
} from "@louver/contracts/flag/config";
import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { ProjectSegmentSchema } from "@louver/contracts/segment/segment";
import { UserSchema } from "@louver/contracts/user/user";
import { Button } from "@louver/ui/button";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { changesBetween } from "../../flag-config/config-changes.ts";
import { nameOf, segmentNameOf } from "../../projects/name-of.ts";
import { Texts } from "../../texts/i18n.ts";
import { changeWords } from "../change-words.ts";
import { ChangeList } from "../history/change-list.ts";
import { ListRevisions } from "../queries/list-revisions.ts";

const Events = UiSchema.TaggedEnum({ Discarded: {}, TookOver: {} });

/** Says who saved what while a person had a draft that comes from `base`, and lets them choose how to go on. */
export const OutdatedDraft = Html.component({
  events: Events,
  message: Events,
  model: Schema.Struct({}),
  name: "OutdatedDraft",
  props: Schema.Struct({
    base: CurrentConfigSchema,
    current: CurrentConfigSchema,
    flag: FlagOverviewSchema,
    isSaving: Schema.Boolean,
    people: Schema.Array(UserSchema),
    place: FlagConfigRefSchema,
    segments: Schema.Array(ProjectSegmentSchema),
  }),
  queries: {
    revisions: {
      args: ({ props: { current, place } }) => ({
        ...place,
        revision: current.revision,
      }),
      query: ListRevisions,
    },
  },
  reads: { i18n: Texts },
}).make({
  init: () => ({}),
  update: {
    Discarded: (state) => state.emit(Events.Discarded()),
    TookOver: (state) => state.emit(Events.TookOver()),
  },
  view: (html) => {
    const { base, current, flag, isSaving, people, segments } = html.props;
    const { i18n } = html.reads;

    const personOf = nameOf(people, i18n);

    const names = html.queries.revisions.pipe(
      AsyncResult.value,
      Option.toArray,
      Arr.flatMap(({ items }) => items),
      Arr.filter(({ revision }) => revision > base.revision),
      Arr.flatMap(({ actorId }) => Arr.fromNullishOr(actorId)),
      Arr.dedupe,
      Arr.map((userId) => personOf(userId))
    );

    const byNames = i18n.rich(
      names.length === 1 ? "draft.outdated.byOne" : "draft.outdated.byOthers",
      { person: (name) => html.bdi.children(name) },
      { person: i18n.list(names) }
    );

    const title = Arr.isReadonlyArrayEmpty(names)
      ? [i18n.text("draft.outdated.bySomebody")]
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
      html.div.children(
        html.h2.class("font-bold text-pretty wrap-anywhere").children(title),
        html.p
          .class("mt-0.5 max-w-[80ch] text-pretty text-soft")
          .children(i18n.text("draft.outdated.lead"))
      ),
      html.div
        .class("max-h-[30dvh] overflow-y-auto overscroll-contain")
        .children(
          Arr.isReadonlyArrayEmpty(changes)
            ? html.p.children(i18n.text("draft.outdated.same"))
            : ChangeList(html, { changes, i18n })
        ),
      html.div.class("flex flex-wrap gap-1.5").children(
        Button(html, {
          busy: isSaving,
          onPress: Events.TookOver(),
          variant: "primary",
        }).children(i18n.text("draft.outdated.takeOver")),
        Button(html, { busy: isSaving, onPress: Events.Discarded() }).children(
          i18n.text("draft.outdated.discard")
        )
      )
    );
  },
});
