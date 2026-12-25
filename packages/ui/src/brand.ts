import type * as Html from "effect/ui/html/Html";

/** The mark and the name of Louver. Screen readers read the name. With `isRail`, a narrow window shows only the mark. */
export const Brand = <M>(
  html: Html.H<M>,
  options: { readonly isRail?: boolean | undefined } = {}
) =>
  html.span
    .class(
      "inline-flex items-center gap-2 text-[1.1875rem] font-black tracking-[-0.04em]"
    )
    .children(
      html.svg
        .class("h-5.5 w-5.25 flex-none")
        .attrs({ "aria-hidden": "true", viewBox: "0 0 30 30" })
        .children(
          html.path
            .attr("d", "M2 7 28 1v6L2 13zm0 9 26-6v6L2 22zm0 9 26-6v6L2 31z")
            .attr("fill", "currentColor")
        ),
      html.span
        .class(options.isRail === true && "max-wide:sr-only")
        .children("Louver")
    );
