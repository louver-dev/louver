import { mostRows } from "@louver/contracts/list/answer";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import type * as Query from "effect/ui/Query";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { hasArrived } from "#dashboard/api/known-items.ts";
import { MoreRow } from "#dashboard/components/form/more-row.ts";
import { loadAgain } from "#dashboard/components/page-state/load.ts";
import { firstRows, moreRows } from "#dashboard/projects/queries/paged-list.ts";
import { segmentsTexts } from "#dashboard/texts/areas/segments/segments-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { FindUses } from "./find-uses.ts";
import { FlagLinks } from "./flag-links.ts";
import { UsesAnswer } from "./uses-answer.ts";
import { UsesPlaceSchema, usesFound, usesQuestion } from "./uses-place.ts";

const FirstNew = Html.ref("FirstNewUse", "a");
const MoreButton = Html.ref("MoreUses", "button");

const RetryMore = loadAgain("segments/RetryMoreUses", FindUses);

const moreState = (more: Query.Result<typeof FindUses>) => {
  if (more.waiting) {
    return "Loading";
  }

  return AsyncResult.isFailure(more) ? "Failed" : "Available";
};

const Message = UiSchema.TaggedEnum({
  ArrivedUses: {},
  BlurredMore: {},
  FocusedMore: {},
  LoadedMore: {},
  PressedMore: {},
});

/** The flags that use a segment in an environment. Back to them finds the same place, also when they have to load again. */
export const UsesPart = Html.component({
  message: Message,
  model: Schema.Struct({
    firstNew: Schema.Natural,
    hasReturned: Schema.Boolean,
    isOnMore: Schema.Boolean,
    rows: Schema.Natural,
    /** How many flags the person asked for. These are more than `rows` until they are there. */
    wanted: Schema.Natural,
  }),
  name: "UsesPart",
  props: UsesPlaceSchema,
  queries: {
    more: {
      args: ({ model: { rows, wanted }, props }) =>
        wanted > rows
          ? usesQuestion(props, { onlyOn: false, rows: wanted })
          : undefined,
      dropPrevious: true,
      onChange: () => Message.LoadedMore(),
      query: FindUses,
      restore: false,
    },
    uses: {
      args: ({ model, props }) =>
        usesQuestion(props, { onlyOn: false, rows: model.rows }),
      onChange: () => Message.ArrivedUses(),
      query: FindUses,
      restore: false,
    },
  },
  reads: { i18n: Texts },
  restore: (model) => ({
    ...model,
    hasReturned: true,
    isOnMore: false,
    wanted: model.rows,
  }),
}).make({
  init: () => ({
    firstNew: 0,
    hasReturned: false,
    isOnMore: false,
    rows: firstRows,
    wanted: firstRows,
  }),
  subscriptions: ({ model, queries }) => [
    model.hasReturned &&
      AsyncResult.isInitial(queries.uses) &&
      Router.unsettled,
  ],
  update: {
    ArrivedUses: (state) => {
      const { firstNew, isOnMore } = state.model;

      const isComplete = usesFound(state.queries.uses).pipe(
        Option.exists(
          ({ count, flags }) =>
            flags.length > firstNew &&
            (flags.length === count || flags.length === mostRows)
        )
      );

      return isOnMore && isComplete
        ? state
            .evolve({ isOnMore: false })
            .run(HtmlCommand.focus(FirstNew, () => Component.noop))
        : state.model;
    },
    BlurredMore: (state) => state.evolve({ isOnMore: false }),
    FocusedMore: (state) => state.evolve({ isOnMore: true }),
    LoadedMore: (state) =>
      hasArrived(state.queries.more)
        ? state.evolve({ rows: state.model.wanted })
        : state.model,
    PressedMore: (state) => {
      const { rows, wanted } = state.model;

      const next = state.run(
        HtmlCommand.focus(MoreButton, () => Component.noop)
      );

      return wanted > rows
        ? next.run(RetryMore.make())
        : next.evolve({ firstNew: rows, wanted: moreRows(rows) });
    },
  },
  view: (html, { firstNew, rows }) => {
    const { environment, projectKey } = html.props;
    const { more, uses } = html.queries;
    const { i18n } = html.reads;
    const { text } = segmentsTexts(i18n);
    const place = usesFound(uses);
    const isUsed = Option.isSome(place);

    return html.section
      .attr("aria-label", isUsed ? text("view.uses") : undefined)
      .children(
        html.div.class("max-w-[60ch] text-soft not-last:mb-3").children(
          UsesAnswer(html, {
            props: {
              answer: text(isUsed ? "uses.lead" : "uses.none"),
              question: usesQuestion(html.props, { onlyOn: false, rows }),
            },
          })
        ),
        Option.match(place, {
          onNone: () => false,
          onSome: (known) => {
            const { count, flags } = known;
            const isLast = flags.length === mostRows;

            return html.div.children(
              FlagLinks(html, {
                environment,
                i18n,
                projectKey,
                focus: { place: firstNew, ref: FirstNew },
                isCounted: isLast,
                place: known,
              }),
              count > flags.length &&
                !isLast &&
                MoreRow(html, {
                  i18n,
                  buttonRef: MoreButton,
                  failed: text("uses.failed"),
                  more: i18n.text("flags.more"),
                  onBlur: Message.BlurredMore(),
                  onFocus: Message.FocusedMore(),
                  onPress: Message.PressedMore(),
                  state: moreState(more),
                }).class("mt-4")
            );
          },
        })
      );
  },
});
