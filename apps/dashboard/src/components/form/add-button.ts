import { Button } from "@louver/ui/button";
import { Icon } from "@louver/ui/icon";
import type * as Html from "effect/ui/html/Html";

/** The button that adds something to a list. Make it `primary` where it stands in an empty list, because it is the next step there. */
export const AddButton = <M>(
  html: Html.H<M>,
  options: {
    /** The trigger of a popup, in place of `onPress`. */
    readonly element?: Parameters<typeof Button<M>>[1]["element"];
    readonly label: string;
    readonly onPress?: M | undefined;
    readonly variant?: "framed" | "primary";
  }
) => {
  const { element, label, onPress, variant } = options;

  return Button(html, { element, onPress, variant }).children(
    Icon(html, "plus"),
    label
  );
};
