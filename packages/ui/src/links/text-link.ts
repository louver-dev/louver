import type * as Html from "effect/ui/html/Html";

const look =
  "relative underline decoration-mark underline-offset-3 hover:decoration-ink pointer-coarse:after:absolute pointer-coarse:after:-inset-3";

/**
 * A link in a text or in a row of links: `TextLink(html, { href }).children("Beta testers")`. For
 * a finger it is larger than it looks, and it does not move the text around it.
 */
export const TextLink = <M>(
  html: Html.H<M>,
  options: { readonly href: string }
) => html.a.attr("href", options.href).class(look);

/** A button in a text, for something that happens on the page. It looks like a `TextLink`. */
export const TextButton = <M>(
  html: Html.H<M>,
  options: { readonly onPress: M }
) =>
  html.button.attr("type", "button").class(look).on("click", options.onPress);
