import type { CurrentConfigSchema } from "@louver/contracts/flag/config";
import { Tag } from "@louver/ui/tag";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import type * as View from "effect/ui/View";

import { LoadedSection } from "#dashboard/components/page-state/guarded-section.ts";
import { inBrowser } from "#dashboard/components/page-state/in-browser.ts";
import { loadStatus } from "#dashboard/components/page-state/load.ts";
import { RetriedSearch } from "#dashboard/projects/components/kept-current.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { keyOf } from "./all-drafts.ts";
import type { AllDraftsSchema, DraftPlace } from "./all-drafts.ts";
import { DraftStep } from "./draft-step.ts";
import { DraftsMessage, entryAt, hasDraft } from "./drafts.ts";

/**
 * What a page asks for in a `place`, when `live` is the newest revision that the page knows. While the server
 * saves a draft, it is the revision that the page has already, because the answer brings the next one
 * without a load.
 */
export const versionToLoad = <P extends DraftPlace>(
  drafts: typeof AllDraftsSchema.Type,
  place: P,
  live: number
) => {
  const { newest, running } = entryAt(drafts, place);

  return {
    ...place,
    revision: newest.pipe(
      Option.filter(() => Option.isSome(running)),
      Option.match({
        onNone: () => live,
        onSome: ({ revision }) => revision,
      })
    ),
  };
};

/** Tells `Drafts` that a page has loaded `current` in a `place`. `key` is that of the flag or segment. */
export const lookedAt = (
  place: DraftPlace,
  key: string,
  current: typeof CurrentConfigSchema.Type
) =>
  DraftsMessage.SteppedDraft({
    current,
    place,
    flagKey: key,
    step: DraftStep.Looked(),
  });

const News = UiSchema.TaggedEnum({ Arrived: {}, Started: {} });

const RevisionNews = Html.component({
  events: UiSchema.TaggedEnum({ Arrived: {} }),
  message: News,
  model: Schema.Struct({ hasStarted: Schema.Boolean }),
  name: "RevisionNews",
  props: Schema.Struct({ about: Schema.String }),
}).make({
  init: () => ({ hasStarted: false }),
  onPropsChange: (props, previous) =>
    props.about === previous.about ? undefined : News.Arrived(),
  subscriptions: () => [inBrowser(News.Started())],
  update: {
    Arrived: (state) =>
      state.model.hasStarted ? state.emit(News.Arrived()) : state.model,
    Started: (state) => state.evolve({ hasStarted: true }).emit(News.Arrived()),
  },
  view: (html) => html.span.class("hidden"),
});

/**
 * A `LoadedSection` for what a page has `loaded` in a `place`, on which a draft can stand. `onNews` has to
 * tell the drafts what the page has loaded. It comes only in the browser, for every new revision, so that
 * the first HTML has that only once. `onRetry` has to load the page's part again. It comes when the person
 * tries again, and from time to time while there is nothing to show.
 */
export const DraftSection = <M, R, A extends { readonly revision: number }>(
  html: Html.H<M>,
  options: Omit<Parameters<typeof LoadedSection<M, R>>[2], "status"> & {
    readonly loaded: AsyncResult.AsyncResult<A, { readonly _tag: string }>;
    readonly onNews: M;
    readonly place: DraftPlace;
  },
  section: (loaded: A) => View.Child<M, R>
) => {
  const { attempt, loaded, onNews, onRetry, place } = options;
  const known = AsyncResult.value(loaded);

  const revision = Option.match(known, {
    onNone: () => "",
    onSome: (version) => `${version.revision}`,
  });

  return html.div.children(
    RevisionNews(html, {
      onEmit: { Arrived: () => onNews },
      props: { about: `${keyOf(place)}#${revision}` },
    }),
    RetriedSearch(html, {
      onRetry,
      results: Option.isSome(known) ? [] : [loaded],
    }),
    LoadedSection(html, Option.map(known, section), {
      attempt,
      onRetry,
      status: loadStatus(loaded),
    })
  );
};

/** The mark "Draft" on a place that has one. */
export const DraftTag = <M>(
  html: Html.H<M>,
  {
    drafts,
    i18n,
    place,
  }: {
    readonly drafts: typeof AllDraftsSchema.Type;
    readonly i18n: Translator;
    readonly place: DraftPlace;
  }
) => hasDraft(drafts, place) && Tag(html).children(i18n.text("draft.name"));
