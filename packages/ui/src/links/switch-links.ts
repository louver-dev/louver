import * as Arr from "effect/Array";
import type * as Html from "effect/ui/html/Html";

import { LinkGroup } from "./link-group.ts";

/**
 * Links side by side that show the same page for something else, such as another environment.
 * `label` names what they switch. The links scroll sideways where they have too little room.
 */
export const SwitchLinks = <M>(
  html: Html.H<M>,
  options: {
    readonly items: readonly {
      readonly href: string;
      readonly isCurrent: boolean;
      readonly label: string;
    }[];
    readonly label: string;
  }
) =>
  LinkGroup(html, {
    itemClass:
      "min-h-7 items-center font-semibold whitespace-nowrap pointer-coarse:min-h-10",
    items: Arr.map(options.items, ({ href, isCurrent, label }) => ({
      children: [label],
      href,
      isCurrent,
    })),
    label: options.label,
    listClass: "flex [scrollbar-width:none]",
  });
