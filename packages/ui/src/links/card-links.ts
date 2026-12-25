import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

import { LinkGroup } from "./link-group.ts";

/**
 * Links side by side that show the same page for something else, like `SwitchLinks`, with room for
 * more than a name in each. All are equally wide, and they scroll sideways where they have too
 * little room. `label` names what they switch.
 */
export const CardLinks = <M, C extends View.Children<M>>(
  html: Html.H<M>,
  options: {
    readonly items: readonly {
      readonly children: C;
      readonly href: string;
      readonly isCurrent: boolean;
    }[];
    readonly label: string;
  }
) =>
  LinkGroup(html, {
    ...options,
    itemClass: "h-full min-h-11 flex-col py-2 max-tablet:px-2",
    listClass:
      "grid auto-cols-[minmax(6.75rem,13.625rem)] grid-flow-col [scrollbar-width:thin]",
  });
