import * as AsyncResult from "effect/reactivity/AsyncResult";
import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

import { PageState } from "../components/page-state/page-state.ts";

/**
 * Keeps an error of a page inside the page. While the code of the page loads, or if it does not
 * load, the page state shows in its place. `onCrash` says that the page stopped with an error. Then
 * show the error yourself and set `hasCrashed`. A new `key` builds the page again.
 */
export const guardedPage = <M, R>(
  html: Html.H<M>,
  page: View.Child<M, R>,
  options: {
    readonly hasCrashed: boolean;
    readonly key: string;
    readonly onCrash: M;
    readonly onRetry: M;
  }
) => {
  const { hasCrashed, key, onCrash, onRetry } = options;

  return {
    ...page,
    fallback: (result) =>
      hasCrashed
        ? html.div()
        : PageState(html, {
            onEmit: { Retried: () => onRetry },
            props: {
              size: "page",
              status: AsyncResult.isInitial(result) ? "loading" : "unknown",
            },
          }),
    key,
    onFailure: () => onCrash,
  } satisfies View.Child<M, R>;
};
