import { Brand } from "@louver/ui/brand";
import * as Arr from "effect/Array";
import * as Schema from "effect/Schema";
import type * as Html from "effect/ui/html/Html";
import type * as Renderer from "effect/ui/Renderer";
import type * as View from "effect/ui/View";

import { LanguageChoice } from "#dashboard/components/language-choice.ts";
import { ThemeSwitch } from "#dashboard/components/theme/theme-switch.ts";

/** What the window behind the form shows: at rest, light that moves through it, closed, or open. */
export const StageSchema = Schema.Literals([
  "checking",
  "closed",
  "open",
  "rest",
]);

const bladeCount = 16;
const blades = Arr.range(1, bladeCount);

export interface EntranceOptions<M, C extends View.Children<M>> {
  readonly children: C;
  readonly drawing?: View.Child<M> | undefined;
  readonly element?: Renderer.Ref<HTMLDivElement> | undefined;
  readonly lit?: number | undefined;
  readonly quarters?: number | undefined;
  readonly stage: typeof StageSchema.Type;
}

/** The page of `Entrance` with a `footer` of your own, for a page that has to work without the browser app. */
export const EntranceFrame = <
  M,
  C extends View.Children<M>,
  F extends View.Children<M>,
>(
  html: Html.H<M>,
  options: EntranceOptions<M, C> & { readonly footer: F }
) => {
  const {
    children,
    drawing,
    element,
    footer,
    lit = 0,
    quarters = 0,
    stage,
  } = options;

  const root = html.div
    .class(
      "entrance-page relative isolate flex min-h-svh flex-col overflow-clip bg-page"
    )
    .attrs({
      "data-quarters": `${quarters}`,
      "data-stage": stage,
      inert: stage === "open" ? "" : undefined,
    });

  return (element === undefined ? root : root.ref(element)).children(
    html.div
      .class("entrance-window")
      .attr("aria-hidden", "true")
      .children(
        ...(drawing === undefined
          ? [
              html.div.class("entrance-sky"),
              html.div.class("entrance-recess"),
              html.div.class("entrance-blades").children(
                Arr.map(blades, (blade) =>
                  html.div
                    .key(`${blade}`)
                    .class("entrance-blade")
                    .attr(
                      "data-lit",
                      blade <= lit * bladeCount ? "" : undefined
                    )
                )
              ),
            ]
          : [drawing])
      ),
    html.div.class("entrance-paper").attr("aria-hidden", "true"),
    html.header
      .class(
        "entrance-content flex h-15 items-center px-6 max-tablet:h-13 max-tablet:px-4"
      )
      .children(Brand(html)),
    html.main
      .id("content")
      .attr("tabindex", "-1")
      .class(
        "entrance-content grid w-1/2 grow place-items-center pt-6 pb-10 max-[1100px]:w-[54%] max-desktop:w-full max-desktop:pt-below-banner max-desktop:pb-6"
      )
      .children(
        html.div
          .class("w-[min(360px,84%)] max-desktop:w-[min(360px,100%-3rem)]")
          .children(children)
      ),
    html.footer
      .class("entrance-content flex h-19 items-center gap-1 px-6")
      .children(footer)
  );
};

/**
 * The page around a form for people who are not in Louver yet: a large window with blades, and
 * paper over its left half.
 *
 * `quarters` is how much of the form is ready, from 0 to 4. Each quarter lets in more light. `lit`
 * is the part of the blades that are open a little, from 0 to 1, for a wait that comes to its end. The stage
 * `open` takes the page away. Render the next page under it. A `drawing` takes the place of the blades.
 */
export const Entrance = <M, C extends View.Children<M>>(
  html: Html.H<M>,
  options: EntranceOptions<M, C>
) =>
  EntranceFrame(html, {
    ...options,
    footer: [LanguageChoice(html, {}), ThemeSwitch(html, {})],
  });
