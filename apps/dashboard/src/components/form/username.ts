import type * as Html from "effect/ui/html/Html";

/** Tells a password manager whose password the form asks for. People do not see it. */
export const Username = <M>(html: Html.H<M>, email: string) =>
  html.input
    .attrs({
      "aria-hidden": "true",
      autocomplete: "username",
      readonly: "",
      tabindex: "-1",
      type: "text",
    })
    .class("sr-only")
    .prop("value", email);
