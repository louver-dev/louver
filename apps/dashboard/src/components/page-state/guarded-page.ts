import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import type * as Html from "effect/ui/html/Html";
import * as Mount from "effect/ui/Mount";
import type * as View from "effect/ui/View";

import { PageState } from "./page-state.ts";

/** What happens when a page cannot show, because its code did not load or because it crashed. */
export const RenewApp = Context.Reference<Effect.Effect<void>>(
  "@louver/dashboard/components/page-state/guarded-page/RenewApp",
  { defaultValue: () => Effect.void }
);

const ReportCrash = Mount.make("ReportCrash", {}, (_element: HTMLElement) =>
  Effect.flatten(RenewApp)
);

export interface GuardOptions<M> {
  readonly hasCrashed: boolean;
  readonly key: string;
  readonly onCrash: M;
}

/** The `attempt` after a person pressed the button for another one. A page that crashed gets a new one, and with it a new `key`. */
export const nextAttempt = ({
  attempt,
  crashedKey,
}: {
  readonly attempt: number;
  readonly crashedKey: string;
}) => attempt + Number(crashedKey === `${attempt}`);

/**
 * Keeps an error of a page inside the page. While the code of the page loads, the page state shows
 * in its place. `onCrash` says that the page stopped with an error, or that its code did not load.
 * Then show the error yourself and set `hasCrashed`. A new `key` builds the page again.
 */
export const guardedPage = <M, C extends View.Child<M, unknown>>(
  html: Html.H<M>,
  page: C,
  options: GuardOptions<M>
) => {
  const { hasCrashed, key, onCrash } = options;

  return {
    ...page,
    fallback: (result) => {
      if (AsyncResult.isInitial(result)) {
        return PageState(html, { props: { size: "page", status: "loading" } });
      }

      return hasCrashed
        ? html.div()
        : html.div
            .key("crashed")
            .onMount(ReportCrash().pipe(Mount.map(() => onCrash)));
    },
    key,
    onFailure: () => onCrash,
  } satisfies View.Child<M, unknown>;
};
