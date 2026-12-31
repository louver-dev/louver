import type { CurrentConfigSchema } from "@louver/contracts/flag/config";
import { Tag } from "@louver/ui/tag";
import * as Arr from "effect/Array";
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
 * What a page asks for in a `place`, when the live list has the revision `live`. While the server
 * saves a draft, it is the revision that the page has already, because the answer brings the next one
 * without a load. That ends when another tab has loaded the saved revision first: the draft is then
 * gone, or on top of that revision.
 */
export const versionToLoad = <P extends DraftPlace>(
  drafts: typeof AllDraftsSchema.Type,
  place: P,
  live: number
) => {
  const { draft, newest, running } = entryAt(drafts, place);

  const isWaiting = Option.exists(running, ({ result }) =>
    Option.exists(draft, ({ base }) => base.revision < result.revision)
  );

  return {
    ...place,
    revision: newest.pipe(
      Option.filter(() => isWaiting),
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
 * A `LoadedSection` that shows the draft of a `place` on top of what the page has `loaded`. The
 * server draws it with the saved version, because it does not know the drafts. Where the browser has
 * kept one, the script in `index.html` hides the section until the draft is there, for at most
 * 5 seconds. `onNews` has to tell the drafts what the page has loaded. It comes only in the browser,
 * for every new revision, so that the first HTML has that only once. `onRetry` has to load everything
 * again that the section needs, because the person tries again. `onRepeat` has to load only `loaded`
 * again. It comes from time to time while there is nothing to show.
 */
export const DraftSection = <M, R, A extends { readonly revision: number }>(
  html: Html.H<M>,
  options: Omit<Parameters<typeof LoadedSection<M, R>>[2], "status"> & {
    readonly drafts: typeof AllDraftsSchema.Type;
    readonly loaded: AsyncResult.AsyncResult<A, { readonly _tag: string }>;
    readonly onNews: M;
    readonly onRepeat: M;
    readonly place: DraftPlace;
  },
  section: (loaded: A) => View.Child<M, R>
) => {
  const { attempt, drafts, loaded, onNews, onRepeat, onRetry, place } = options;
  const known = AsyncResult.value(loaded);
  const { isRestored } = drafts;
  const isAsking = isRestored && Option.isNone(entryAt(drafts, place).newest);

  return html.div
    .attr("data-draft", isRestored ? undefined : keyOf(place))
    .children(
      RevisionNews(html, {
        onEmit: { Arrived: () => onNews },
        props: {
          about: Arr.join(
            [
              keyOf(place),
              Option.match(known, {
                onNone: () => "",
                onSome: ({ revision }) => `${revision}`,
              }),
              `${isAsking}`,
            ],
            "#"
          ),
        },
      }),
      RetriedSearch(html, {
        onRetry: onRepeat,
        results: Option.isSome(known) ? [] : [loaded],
      }),
      LoadedSection(html, Option.map(known, section), {
        attempt,
        onRetry,
        status: loadStatus(loaded),
      })
    );
};

/**
 * The mark "Draft" on a place that has one. The server cannot know that, so its page has the mark
 * hidden, and the script in `index.html` shows it where the browser has kept a draft. Use it where a
 * late mark would move what stands below.
 */
export const DraftTag = <M>(
  html: Html.H<M>,
  options: {
    readonly drafts: typeof AllDraftsSchema.Type;
    readonly i18n: Translator;
    readonly place: DraftPlace;
  }
) => {
  const { drafts, i18n, place } = options;
  const { isRestored } = drafts;

  return html.span
    .attr("data-draft-tag", isRestored ? undefined : keyOf(place))
    .class(hasDraft(drafts, place) ? "contents" : "hidden")
    .children(Tag(html).children(i18n.text("draft.name")));
};
