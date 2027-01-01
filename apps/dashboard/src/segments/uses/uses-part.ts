import { UsesQuestionSchema } from "@louver/contracts/flag/list/segment-uses";
import { mostRows } from "@louver/contracts/list/answer";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import type * as Query from "effect/ui/Query";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { TellRetry } from "#dashboard/api/tell-retry.ts";
import { ListSearch } from "#dashboard/components/filters/list-search.ts";
import { MoreRow } from "#dashboard/components/form/more-row.ts";
import { loadAgain } from "#dashboard/components/page-state/load.ts";
import { firstRows, moreRows } from "#dashboard/projects/queries/paged/rows.ts";
import { FindUses } from "#dashboard/projects/queries/segments/find-uses.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { segmentsTexts } from "#dashboard/texts/areas/segments/segments-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { FlagLinks } from "./flag-links.ts";
import { UsesAnswer } from "./uses-answer.ts";
import {
  UsesPlaceSchema,
  usesFound,
  usesQuestion,
  usesSearch,
} from "./uses-place.ts";

const FirstNew = Html.ref("FirstNewUse", "a");
const MoreButton = Html.ref("MoreUses", "button");
const SearchInput = Html.ref("UsesSearch", "input");

const mostWithoutSearch = 10;

type Uses = Query.Result<typeof FindUses>;

const moreState = (current: Uses) => {
  if (current.waiting) {
    return "Loading";
  }

  return AsyncResult.isFailure(current) ? "Failed" : "Available";
};

const shownOf = ({
  current,
  held,
}: {
  readonly current: Uses;
  readonly held: Uses;
}) => (current.pipe(AsyncResult.value, Option.isSome) ? current : held);

const Message = UiSchema.TaggedEnum({
  ArrivedUses: {},
  BlurredMore: {},
  ChangedSearch: {},
  FocusedMore: {},
  PressedMore: {},
  TypedSearch: { typed: Schema.String },
});

const searchedFor = (uses: Uses) =>
  AsyncResult.value(uses).pipe(
    Option.map(({ query }) => query),
    Option.filter(Str.isNonEmpty),
    Option.getOrUndefined
  );

const ModelSchema = Schema.Struct({
  firstNew: Schema.Natural,
  hasReturned: Schema.Boolean,
  hasSearched: Schema.Boolean,
  held: Schema.optional(UsesQuestionSchema),
  isOnMore: Schema.Boolean,
  rows: Schema.Natural,
});

const PropsSchema = Schema.Struct({
  ...UsesPlaceSchema.fields,
  route: AppRoute.subset(["Segment"]),
});

interface Page {
  readonly model: typeof ModelSchema.Type;
  readonly props: typeof PropsSchema.Type;
}

const questionOf = ({ model, props }: Page) =>
  usesQuestion(props, {
    onlyOn: false,
    rows: model.rows,
    typed: props.route.search.flags,
  });

const heldBy = ({ model: { held }, props }: Page) =>
  held?.environmentId === props.environment.id &&
  held.segmentId === props.segmentId
    ? held
    : undefined;

const askingForMore = (page: Page) => {
  const held = heldBy(page);
  const { query, rows } = questionOf(page);

  return held !== undefined && held.query === query && held.rows < rows
    ? held
    : undefined;
};

const start = { firstNew: 0, rows: firstRows };

/**
 * The flags that use a segment in an environment, and the search in them that the address has. Back to
 * them finds the same place, also when they have to load again. When a search or more of them do not
 * get through, the ones from before stay.
 */
export const UsesPart = Html.component({
  message: Message,
  model: ModelSchema,
  name: "UsesPart",
  props: PropsSchema,
  queries: {
    current: {
      args: questionOf,
      dropPrevious: true,
      onChange: () => Message.ArrivedUses(),
      query: FindUses,
      restore: false,
    },
    held: {
      args: heldBy,
      dropPrevious: true,
      query: FindUses,
      restore: false,
    },
  },
  reads: { i18n: Texts },
  restore: ({ held, ...model }) => ({
    ...model,
    hasReturned: true,
    isOnMore: false,
    rows: Math.min(model.rows, held?.rows ?? model.rows),
  }),
}).make({
  init: ({ props: { route } }) => ({
    ...start,
    hasReturned: false,
    hasSearched: route.search.flags !== undefined,
    isOnMore: false,
  }),
  onPropsChange: ({ route }, previous) =>
    usesSearch(route.search.flags) === usesSearch(previous.route.search.flags)
      ? undefined
      : Message.ChangedSearch(),
  subscriptions: ({ model, queries }) => [
    model.hasReturned &&
      Arr.every([queries.current, queries.held], (known) =>
        AsyncResult.isInitial(known)
      ) &&
      Router.unsettled,
  ],
  update: {
    ArrivedUses: (state) => {
      const { current } = state.queries;
      const { firstNew, isOnMore } = state.model;

      if (current.pipe(AsyncResult.value, Option.isNone)) {
        return state.model;
      }

      const next = state.evolve({ held: questionOf(state) });

      const isComplete = usesFound(current).pipe(
        Option.exists(
          ({ count, flags }) =>
            flags.length > firstNew &&
            (flags.length === count || flags.length === mostRows)
        )
      );

      return isOnMore && isComplete
        ? next
            .evolve({ isOnMore: false })
            .run(HtmlCommand.Focus.make({ ref: FirstNew }).pipe(Command.asNoop))
        : next;
    },
    BlurredMore: (state) => state.evolve({ isOnMore: false }),
    ChangedSearch: (state) => state.evolve({ ...start, hasSearched: true }),
    FocusedMore: (state) => state.evolve({ isOnMore: true }),
    PressedMore: (state) => {
      const next = state.run(
        HtmlCommand.Focus.make({ ref: MoreButton }).pipe(Command.asNoop)
      );

      if (askingForMore(state) !== undefined) {
        return next.run(
          loadAgain(
            "segments/RetryMoreUses",
            FindUses.entry(questionOf(state))
          ).make(),
          TellRetry.make()
        );
      }

      const { rows } = state.model;

      return next.evolve({ firstNew: rows, rows: moreRows(rows) });
    },
    TypedSearch: (state, { typed }) => {
      const isCleared = Str.isEmpty(typed);

      const next = state.run(
        Router.patchSearch(AppRoute, state.props.route, {
          flags: isCleared ? undefined : typed,
        }).pipe(Command.asNoop)
      );

      return isCleared
        ? next.run(
            HtmlCommand.Focus.make({ ref: SearchInput }).pipe(Command.asNoop)
          )
        : next;
    },
  },
  view: (html, model) => {
    const { firstNew, hasSearched } = model;
    const { environment, projectKey, route } = html.props;
    const { i18n } = html.reads;
    const { text } = segmentsTexts(i18n);

    const { current } = html.queries;
    const shown = shownOf(html.queries);
    const place = usesFound(shown);

    const page = { model, props: html.props };
    const question = questionOf(page);
    const before = askingForMore(page);

    const found = searchedFor(shown);
    const isSearching = current.waiting && found !== question.query;

    const answer = Option.match(place, {
      onNone: () => text("uses.none"),
      onSome: ({ count, total }) => {
        const hits =
          count === 0
            ? text("uses.noHits")
            : text("uses.found", {
                count: total,
                shown: i18n.number(count),
              });

        return found === undefined ? text("uses.lead") : hits;
      },
    });

    const isSearchable = Option.match(place, {
      onNone: () => hasSearched && shown.pipe(AsyncResult.value, Option.isNone),
      onSome: ({ total }) => hasSearched || total > mostWithoutSearch,
    });

    return html.section
      .attr("aria-label", Option.isSome(place) ? text("view.uses") : undefined)
      .children(
        html.div
          .class("flex flex-wrap items-center gap-x-4 gap-y-3 not-last:mb-3")
          .children(
            isSearchable &&
              ListSearch(html, {
                i18n,
                label: text("uses.search"),
                onUpdate: (next) => Message.TypedSearch({ typed: next }),
                ref: SearchInput,
                value: route.search.flags ?? "",
              }),
            html.div.class("max-w-[60ch] text-soft").children(
              UsesAnswer(html, {
                props: { answer, question: before ?? question },
              })
            )
          ),
        Option.match(place, {
          onNone: () => false,
          onSome: (known) => {
            const { count, flags } = known;
            const isLast = flags.length === mostRows;

            return html.div
              .attr("aria-busy", isSearching ? "true" : undefined)
              .class(
                isSearching &&
                  "opacity-60 transition-opacity delay-300 duration-200"
              )
              .children(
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
                  found === question.query &&
                  MoreRow(html, {
                    i18n,
                    buttonRef: MoreButton,
                    failed: text("uses.failed"),
                    more: i18n.text("flags.more"),
                    onBlur: Message.BlurredMore(),
                    onFocus: Message.FocusedMore(),
                    onPress: Message.PressedMore(),
                    state:
                      before === undefined ? "Available" : moreState(current),
                  }).class("mt-4")
              );
          },
        })
      );
  },
});
