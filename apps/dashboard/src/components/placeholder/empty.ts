import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

/** Takes the place of a list that has nothing to show, and says why and what helps. */
export const Empty = <M, C extends View.Children<M>>(
  html: Html.H<M>,
  options: {
    readonly action: C;
    readonly lead: string;
    readonly title: string;
  }
) =>
  html.section
    .class(
      "flex flex-col items-center px-6 pt-[14vh] pb-10 text-center wrap-anywhere"
    )
    .children(
      html.svg
        .class("mb-3.5 w-16 fill-none stroke-mark stroke-[1.5]")
        .attrs({
          "aria-hidden": "true",
          "stroke-linecap": "round",
          viewBox: "0 0 64 46",
        })
        .children(
          html.path.attr(
            "d",
            "M4.75.75h54.5a4 4 0 0 1 4 4v36.5a4 4 0 0 1-4 4H4.75a4 4 0 0 1-4-4V4.75a4 4 0 0 1 4-4ZM6 9h52M6 16h52M6 23h52M6 30h52M6 37h52"
          )
        ),
      html.h2.class("text-md font-bold").children(options.title),
      html.p
        .class("mt-1 mb-4 max-w-[52ch] text-pretty text-soft")
        .children(options.lead),
      options.action
    );
