import { Tag } from "@louver/ui/tag";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

import { LoadedSection } from "../../components/page-state/guarded-section.ts";
import { loadStatus } from "../../components/page-state/load.ts";
import { WhenChanged } from "../../components/page-state/when-changed.ts";
import type { Translator } from "../../texts/i18n.ts";
import { keyOf } from "./all-drafts.ts";
import type { AllDraftsSchema, DraftPlace } from "./all-drafts.ts";
import { entryAt, hasDraft } from "./drafts.ts";

/**
 * A `LoadedSection` that shows the draft of a `place` on top of what the page has `loaded`. The server draws it with the saved version,
 * because it does not know the drafts. Where the browser has kept one, the script in `index.html`
 * hides the section until the draft is there, for at most 5 seconds. `onAsked` has to tell the
 * drafts which revision the page has loaded: a draft from the browser does not know it.
 */
export const DraftSection = <M, R, A>(
  html: Html.H<M>,
  options: Omit<Parameters<typeof LoadedSection<M, R>>[2], "status"> & {
    readonly drafts: typeof AllDraftsSchema.Type;
    readonly loaded: AsyncResult.AsyncResult<A, { readonly _tag: string }>;
    readonly onAsked: M;
    readonly place: DraftPlace;
  },
  section: (loaded: A) => View.Child<M, R>
) => {
  const { attempt, drafts, loaded, onAsked, onRetry, place } = options;
  const { isRestored } = drafts;
  const isAsking = isRestored && Option.isNone(entryAt(drafts, place).newest);

  return html.div
    .attr("data-draft", isRestored ? undefined : keyOf(place))
    .children(
      WhenChanged(html, {
        onEmit: { ChangedValue: () => onAsked },
        props: { value: isAsking },
      }),
      LoadedSection(html, Option.map(AsyncResult.value(loaded), section), {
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
  const tag = Tag(html).children(i18n.text("draft.name"));

  if (drafts.isRestored) {
    return hasDraft(drafts, place) ? tag : undefined;
  }

  return html.span
    .attr("data-draft-tag", keyOf(place))
    .class("hidden")
    .children(tag);
};
