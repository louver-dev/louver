import type * as Html from "effect/ui/html/Html";
import type * as KitButton from "effect/ui/kit/Button";

import { Icon } from "#ui/icon.ts";
import type { IconName } from "#ui/icon.ts";

/** How a button looks that is the title of what stands below it. */
export interface TitleLook {
  readonly icon: IconName;
  /** On a narrow window, only the icon shows. Give the button a name for screen readers. */
  readonly isRail: boolean;
}

/** The button of a menu or a list as the title of what stands below it, for example of the links in a navigation. It says what is picked, and it changes that. It has a `tabindex` for the same reason as `Button`. */
export const TitleButton = <M>(
  html: Html.H<M>,
  options: TitleLook & {
    /** The button to draw, for a ref, an attribute or an event. */
    readonly element?: KitButton.ButtonElement<M> | undefined;
    readonly label: string;
  }
) => {
  const { element = html.button, icon, isRail, label } = options;

  return element
    .attr("tabindex", "0")
    .attr("title", isRail ? label : undefined)
    .class(
      "mb-0.5 flex min-h-8.5 w-full items-center gap-2 rounded-md px-3 text-start font-semibold hover:bg-press aria-expanded:bg-press pointer-coarse:min-h-11",
      isRail && "max-wide:min-h-10 max-wide:justify-center max-wide:px-0"
    )
    .children(
      isRail && html.span.class("wide:hidden").children(Icon(html, icon)),
      html.span.class("truncate", isRail && "max-wide:sr-only").children(label),
      html.span
        .class("ms-auto text-soft", isRail && "max-wide:hidden")
        .children(Icon(html, "sort"))
    );
};
