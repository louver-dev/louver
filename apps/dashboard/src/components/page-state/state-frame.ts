import type { LouverStateSchema } from "@louver/ui/louver";
import { Louver } from "@louver/ui/louver";
import * as Schema from "effect/Schema";
import type * as Html from "effect/ui/html/Html";
import type * as Renderer from "effect/ui/Renderer";
import type * as View from "effect/ui/View";

import { Entrance } from "#dashboard/components/entrance/entrance.ts";

/** How much room a state has: the `full` window, or the `page` beside the navigation. */
export const SizeSchema = Schema.Literals(["full", "page"]);

/** The window with its blades, and the text about a page that is missing, late or broken beside it. */
export const StateFrame = <M, C extends View.Children<M>>(
  html: Html.H<M>,
  options: {
    readonly children: C;
    readonly element?: Renderer.Ref<HTMLDivElement> | undefined;
    readonly size: typeof SizeSchema.Type;
    readonly state: typeof LouverStateSchema.Type;
  }
) => {
  const { children, element, size, state } = options;

  if (size === "full") {
    return Entrance(html, {
      children,
      element,
      drawing: Louver(html, { props: { size: "window", state } }),
      stage: state === "open" ? "open" : "closed",
    });
  }

  const root = html.div
    .class("state-page")
    .attrs({ "data-state": state, inert: state === "open" ? "" : undefined });

  return (element === undefined ? root : root.ref(element)).children(
    html.div
      .class("state-window")
      .children(Louver(html, { props: { size, state } })),
    html.div.class("state-text").children(children)
  );
};

/**
 * Whether a page says that its data did not load, in the HTML from the server. It looks for the
 * window of `StateFrame`. Text of users cannot look like it, because HTML escapes the `<` in a text.
 */
export const hasFailedPage = (html: string) =>
  /<[^<>]* data-state="error"/u.test(html);
