import { TextField } from "@louver/ui/field";
import type * as Html from "effect/ui/html/Html";

/** The fields for the name and the key of something new. `fieldOf` has the text of a field and what is wrong with it, and `keyHint` says what a key is for. */
export const NameAndKeyFields = <M>(
  html: Html.H<M>,
  options: {
    readonly fieldOf: (
      field: "key" | "name"
    ) => Pick<
      Parameters<typeof TextField<M>>[1],
      "error" | "label" | "onUpdate" | "value"
    >;
    readonly keyHint: string;
  }
) => {
  const { fieldOf, keyHint } = options;

  return [
    TextField(html, {
      ...fieldOf("name"),
      element: html.input.attrs({ autocomplete: "off", required: "" }),
      key: "name",
    }),
    TextField(html, {
      ...fieldOf("key"),
      element: html.input
        .attrs({
          autocapitalize: "none",
          autocomplete: "off",
          autocorrect: "off",
          required: "",
          spellcheck: "false",
        })
        .class("font-mono"),
      hint: keyHint,
      key: "key",
    }),
  ];
};
