import type * as Html from "effect/ui/html/Html";
import type * as Renderer from "effect/ui/Renderer";
import type * as View from "effect/ui/View";

/** One topic of a page with settings: what it is about on the left, and its controls on the right. */
export const PagePart = <M, C extends View.Children<M>>(
  html: Html.H<M>,
  options: {
    readonly children: C;
    /** The id of the title, for a form or a group that takes its name from it. */
    readonly id: string;
    readonly lead?: string | undefined;
    readonly title: string;
    /** For the focus, after a control of the part is gone. */
    readonly titleRef?: Renderer.Ref<HTMLHeadingElement> | undefined;
  }
) => {
  const title = html.h2
    .id(options.id)
    .class("font-bold outline-none")
    .children(options.title);

  return html.section
    .attr("aria-labelledby", options.id)
    .class(
      "grid grid-cols-[minmax(0,16.25rem)_minmax(0,23.75rem)] gap-x-14 gap-y-4 border-t border-line py-7 first:border-t-0 first:pt-3 max-desktop:grid-cols-1 max-desktop:py-5.5"
    )
    .children(
      html.div.children(
        options.titleRef === undefined
          ? title
          : title.ref(options.titleRef).attr("tabindex", "-1"),
        options.lead !== undefined &&
          html.p.class("mt-0.5 text-pretty text-soft").children(options.lead)
      ),
      html.div.class("max-desktop:max-w-95").children(options.children)
    );
};
