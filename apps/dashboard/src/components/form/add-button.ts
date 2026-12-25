import { Button } from "@louver/ui/button";
import { Icon } from "@louver/ui/icon";
import type * as Html from "effect/ui/html/Html";

/** The button that adds something to a list. Make it `primary` where it stands in an empty list, because it is the next step there. */
export const AddButton = <M>(
  html: Html.H<M>,
  options: {
    readonly label: string;
    readonly onPress: M;
    readonly variant?: "framed" | "primary";
  }
) => {
  const { label, onPress, variant } = options;

  return Button(html, { onPress, variant }).children(Icon(html, "plus"), label);
};
